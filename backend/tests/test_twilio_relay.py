"""Tests for Twilio Emergency SOS webhook adapter, HMAC auth, Indian phone normalization,
persistent idempotency, timeout/unknown handling, and delivery receipts."""

import asyncio
import base64
import hashlib
import hmac
import json
import time
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from pymongo.errors import DuplicateKeyError

from app.core.config import get_settings
from app.core.database import ensure_database_indexes, get_database, set_database_override
from app.core.in_memory_db import InMemoryDatabase
from app.main import app
from app.models.collections import (
    EMERGENCY_RELAY_EVENTS_COLLECTION,
    EMERGENCY_SESSIONS_COLLECTION,
)


def _register_in_memory_indexes(fake_db: InMemoryDatabase) -> None:
    fake_db["emergency_relay_events"]._unique_indexes.append((("event_id",), True))
    fake_db["emergency_sessions"]._unique_indexes.append((("user_id", "event_id"), True))


@pytest.fixture()
async def client():
    fake_db = InMemoryDatabase()
    _register_in_memory_indexes(fake_db)
    set_database_override(fake_db)  # type: ignore[arg-type]
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(
        transport=transport, base_url="http://testserver"
    ) as async_client:
        yield async_client
    set_database_override(None)


@pytest.fixture(autouse=True)
def _use_in_memory_db():
    fake_db = InMemoryDatabase()
    _register_in_memory_indexes(fake_db)
    set_database_override(fake_db)  # type: ignore[arg-type]
    yield
    set_database_override(None)
from app.services.emergency_service import _dispatch_server_webhook
from app.services.twilio_relay import (
    apply_twilio_delivery_receipt,
    compute_hmac_signature,
    dispatch_twilio_sos_relay,
    normalize_indian_phone,
    verify_visionmate_hmac_signature,
)


def _mock_twilio_response(status_code: int, body: dict) -> httpx.Response:
    req = httpx.Request("POST", "https://api.twilio.com/2010-04-01/Accounts/AC_TEST/Messages.json")
    return httpx.Response(status_code, json=body, request=req)


def test_indian_phone_normalization_and_validation():
    assert normalize_indian_phone("9876543210") == "+919876543210"
    assert normalize_indian_phone("09876543210") == "+919876543210"
    assert normalize_indian_phone("919876543210") == "+919876543210"
    assert normalize_indian_phone("+91 98765-43210") == "+919876543210"
    assert normalize_indian_phone("+14155552671") == "+14155552671"
    # Invalid numbers rejected
    assert normalize_indian_phone("12345") is None
    assert normalize_indian_phone("5876543210") is None  # Indian mobile cannot start with 5
    assert normalize_indian_phone("not-a-phone") is None


def test_hmac_signature_verification():
    raw = b'{"event_id":"evt_1"}'
    ts = str(int(time.time()))
    secret = "test-webhook-secret-xyz"
    sig = compute_hmac_signature(raw, ts, secret)

    assert verify_visionmate_hmac_signature(raw, ts, sig, secret, now_epoch=int(ts)) is True
    assert verify_visionmate_hmac_signature(raw, ts, "sha256=deadbeef", secret, now_epoch=int(ts)) is False
    assert verify_visionmate_hmac_signature(raw, str(int(ts) - 600), sig, secret, now_epoch=int(ts)) is False


@pytest.mark.anyio
async def test_twilio_webhook_endpoint_rejects_invalid_signature(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "emergency_webhook_secret", "super-secret-key")
    res = await client.post(
        "/api/emergency/relay/twilio",
        content=b'{"event_id":"evt_bad"}',
        headers={
            "Content-Type": "application/json",
            "X-VisionMate-Timestamp": str(int(time.time())),
            "X-VisionMate-Signature": "sha256=invalid",
        },
    )
    assert res.status_code == 401


@pytest.mark.anyio
async def test_twilio_relay_multiple_contacts_partial_acceptance_and_idempotency(monkeypatch):
    db = get_database()
    settings = get_settings()
    monkeypatch.setattr(settings, "twilio_account_sid", "AC_TEST_SID")
    monkeypatch.setattr(settings, "twilio_auth_token", "test_auth_token")
    monkeypatch.setattr(settings, "twilio_from_number", "+15005550006")

    mock_client = MagicMock(spec=httpx.AsyncClient)
    mock_client.post = AsyncMock(
        return_value=_mock_twilio_response(201, {"sid": "SM_TEST_001", "status": "queued"})
    )

    payload = {
        "event_id": "evt_partial_001",
        "alert_message": "EMERGENCY SOS: I need assistance.",
        "contacts": [
            {"name": "Mom", "phone": "9876543210"},
            {"name": "Bad", "phone": "123"},
        ],
    }

    status1, detail1, results1 = await dispatch_twilio_sos_relay(db, payload, http_client=mock_client)
    assert status1 == "accepted"  # Never 'delivered' before delivery receipt
    assert "1 of 2" in detail1
    assert mock_client.post.call_count == 1
    assert results1[0]["message_sid"] == "SM_TEST_001"
    assert results1[1]["reason"] == "invalid_phone_number"

    # Duplicate event_id must NOT call Twilio again
    status2, detail2, _ = await dispatch_twilio_sos_relay(db, payload, http_client=mock_client)
    assert status2 == "accepted"
    assert detail2 == detail1
    assert mock_client.post.call_count == 1


@pytest.mark.anyio
async def test_twilio_auth_failure_returns_failed(monkeypatch):
    db = get_database()
    settings = get_settings()
    monkeypatch.setattr(settings, "twilio_account_sid", "AC_TEST_SID")
    monkeypatch.setattr(settings, "twilio_auth_token", "bad_token")
    monkeypatch.setattr(settings, "twilio_from_number", "+15005550006")

    mock_client = MagicMock(spec=httpx.AsyncClient)
    mock_client.post = AsyncMock(
        return_value=_mock_twilio_response(401, {"message": "Authenticate"})
    )

    status, _, results = await dispatch_twilio_sos_relay(
        db,
        {
            "event_id": "evt_auth_fail_001",
            "alert_message": "EMERGENCY SOS",
            "contacts": [{"name": "Mom", "phone": "+919876543210"}],
        },
        http_client=mock_client,
    )
    assert status == "failed"
    assert results[0]["reason"] == "twilio_authentication_failed"


@pytest.mark.anyio
async def test_twilio_timeout_marks_unknown_and_prevents_duplicate_retry(monkeypatch):
    db = get_database()
    settings = get_settings()
    monkeypatch.setattr(settings, "twilio_account_sid", "AC_TEST_SID")
    monkeypatch.setattr(settings, "twilio_auth_token", "test_token")
    monkeypatch.setattr(settings, "twilio_from_number", "+15005550006")

    mock_client = MagicMock(spec=httpx.AsyncClient)
    mock_client.post = AsyncMock(side_effect=httpx.ReadTimeout("Timed out waiting for Twilio"))

    payload = {
        "event_id": "evt_timeout_001",
        "alert_message": "EMERGENCY SOS",
        "contacts": [{"name": "Mom", "phone": "9876543210"}],
    }
    status1, _, _ = await dispatch_twilio_sos_relay(db, payload, http_client=mock_client)
    assert status1 == "unknown"
    assert mock_client.post.call_count == 1

    # Retrying same event_id reconciles the persisted 'unknown' record instead of re-sending
    status2, _, _ = await dispatch_twilio_sos_relay(db, payload, http_client=mock_client)
    assert status2 == "unknown"
    assert mock_client.post.call_count == 1


@pytest.mark.anyio
async def test_webhook_dispatcher_timeout_returns_unknown(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "emergency_webhook_url", "https://example.invalid/webhook")
    monkeypatch.setattr(settings, "emergency_webhook_secret", "secret_123")

    with patch("app.services.emergency_service.httpx.AsyncClient") as mock_cls:
        instance = mock_cls.return_value.__aenter__.return_value
        instance.post = AsyncMock(side_effect=httpx.ReadTimeout("Webhook timed out"))
        status, detail = await _dispatch_server_webhook(
            user={"full_name": "Test User"},
            contacts=[],
            alert_message="EMERGENCY SOS",
            map_url="",
            latitude=None,
            longitude=None,
            expires_at="2026-12-25T12:00:00+00:00",
            event_id="evt_wh_timeout",
        )
    assert status == "unknown"
    assert "Reconcile" in detail


@pytest.mark.anyio
async def test_delivery_receipt_updates_status_to_delivered(client, monkeypatch):
    db = get_database()
    auth_token = "test_twilio_token_dlr"
    monkeypatch.setattr(get_settings(), "twilio_auth_token", auth_token)
    monkeypatch.setattr(get_settings(), "twilio_status_callback_url", "")

    # Insert >200 older events to verify direct contact_results.message_sid lookup (no 200-row cap)
    for i in range(205):
        await db[EMERGENCY_RELAY_EVENTS_COLLECTION].insert_one(
            {
                "event_id": f"evt_old_{i}",
                "status": "accepted",
                "contact_results": [{"name": "Other", "status": "accepted", "message_sid": f"SM_OLD_{i}"}],
            }
        )

    await db[EMERGENCY_RELAY_EVENTS_COLLECTION].insert_one(
        {
            "event_id": "evt_dlr_001",
            "status": "accepted",
            "detail": "Accepted by Twilio",
            "contact_results": [
                {"name": "Mom", "status": "accepted", "message_sid": "SM_DLR_999"}
            ],
        }
    )
    await db[EMERGENCY_SESSIONS_COLLECTION].insert_one(
        {
            "id": "sos_dlr_001",
            "user_id": "u_dlr",
            "event_id": "evt_dlr_001",
            "is_active": True,
            "started_at": "2026-12-25T11:00:00+00:00",
            "expires_at": "2026-12-25T12:00:00+00:00",
            "map_url": "",
            "alert_message": "SOS",
            "server_delivery_status": "accepted",
            "server_delivery_detail": "Accepted",
        }
    )

    form_params = {"MessageSid": "SM_DLR_999", "MessageStatus": "delivered"}
    # Sign against Render HTTPS forwarded URL
    render_url = "https://testserver/api/emergency/relay/twilio/status"
    concatenated = render_url + "".join(f"{k}{form_params[k]}" for k in sorted(form_params.keys()))
    valid_sig = base64.b64encode(
        hmac.new(auth_token.encode("utf-8"), concatenated.encode("utf-8"), hashlib.sha1).digest()
    ).decode("utf-8")

    res = await client.post(
        "/api/emergency/relay/twilio/status",
        data=form_params,
        headers={
            "X-Forwarded-Proto": "https",
            "X-Twilio-Signature": valid_sig,
        },
    )
    assert res.status_code == 200
    assert res.json()["updated"] is True

    updated_session = await db[EMERGENCY_SESSIONS_COLLECTION].find_one({"id": "sos_dlr_001"})
    assert updated_session["server_delivery_status"] == "delivered"


@pytest.mark.anyio
async def test_twilio_callback_fails_closed_when_token_missing_or_sig_invalid(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "twilio_auth_token", "")
    res_missing = await client.post(
        "/api/emergency/relay/twilio/status",
        data={"MessageSid": "SM_1", "MessageStatus": "delivered"},
    )
    assert res_missing.status_code == 503

    monkeypatch.setattr(get_settings(), "twilio_auth_token", "real_secret_token")
    res_invalid = await client.post(
        "/api/emergency/relay/twilio/status",
        data={"MessageSid": "SM_1", "MessageStatus": "delivered"},
        headers={"X-Twilio-Signature": "invalid-sig"},
    )
    assert res_invalid.status_code == 401


@pytest.mark.anyio
async def test_concurrent_same_event_id_and_unique_indexes(monkeypatch):
    db = get_database()
    await ensure_database_indexes(db)

    settings = get_settings()
    monkeypatch.setattr(settings, "twilio_account_sid", "AC_TEST_SID")
    monkeypatch.setattr(settings, "twilio_auth_token", "test_auth_token")
    monkeypatch.setattr(settings, "twilio_from_number", "+15005550006")

    # Verify duplicate DB insertion raises DuplicateKeyError
    await db[EMERGENCY_RELAY_EVENTS_COLLECTION].insert_one({"event_id": "evt_dup_db", "status": "accepted"})
    with pytest.raises(DuplicateKeyError):
        await db[EMERGENCY_RELAY_EVENTS_COLLECTION].insert_one({"event_id": "evt_dup_db", "status": "accepted"})

    # Verify two simultaneous requests with the same event_id only call Twilio ONCE
    call_count = 0

    async def slow_post(*args, **kwargs):
        nonlocal call_count
        call_count += 1
        await asyncio.sleep(0.05)
        return _mock_twilio_response(201, {"sid": "SM_CONC_1", "status": "queued"})

    mock_client = MagicMock(spec=httpx.AsyncClient)
    mock_client.post = AsyncMock(side_effect=slow_post)

    payload = {
        "event_id": "evt_concurrent_001",
        "alert_message": "EMERGENCY SOS",
        "contacts": [{"name": "Mom", "phone": "9876543210"}],
    }
    res1, res2 = await asyncio.gather(
        dispatch_twilio_sos_relay(db, payload, http_client=mock_client),
        dispatch_twilio_sos_relay(db, payload, http_client=mock_client),
    )
    assert call_count == 1
    statuses = {res1[0], res2[0]}
    assert "accepted" in statuses
    assert statuses.issubset({"accepted", "unknown"})


@pytest.mark.anyio
async def test_ensure_database_indexes_registers_required_indexes():
    mock_db = MagicMock()
    collections_mock = {}

    def get_col(name: str):
        if name not in collections_mock:
            col = MagicMock()
            col.create_index = AsyncMock()
            collections_mock[name] = col
        return collections_mock[name]

    mock_db.__getitem__.side_effect = get_col
    await ensure_database_indexes(mock_db)

    collections_mock["emergency_relay_events"].create_index.assert_any_call(
        "event_id",
        unique=True,
        partialFilterExpression={"event_id": {"$type": "string"}},
    )
    collections_mock["emergency_relay_events"].create_index.assert_any_call(
        "contact_results.message_sid", sparse=True
    )
    collections_mock["emergency_sessions"].create_index.assert_any_call(
        [("user_id", 1), ("event_id", 1)],
        unique=True,
        partialFilterExpression={"event_id": {"$type": "string"}},
    )
