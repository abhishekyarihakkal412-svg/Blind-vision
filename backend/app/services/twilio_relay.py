"""Twilio Emergency SOS webhook adapter with HMAC-SHA256 auth, E.164/Indian phone
normalization, persistent idempotency, and delivery receipt reconciliation."""

import base64
import hashlib
import hmac
import re
import time
from typing import Any, Dict, List, Literal, Optional, Tuple

import httpx
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import DuplicateKeyError

from app.core.config import get_settings
from app.models.collections import (
    EMERGENCY_RELAY_EVENTS_COLLECTION,
    EMERGENCY_SESSIONS_COLLECTION,
    utc_now_iso,
)

RelayStatus = Literal["not_configured", "accepted", "failed", "unknown", "delivered"]

_MAX_SIGNATURE_AGE_SECONDS = 300


def compute_hmac_signature(
    raw_body: bytes,
    timestamp: str,
    secret: str,
) -> str:
    """Compute hex-encoded HMAC-SHA256 signature over `<timestamp>.<raw_body>`."""
    msg = f"{timestamp}.".encode("utf-8") + raw_body
    digest = hmac.new(secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def verify_visionmate_hmac_signature(
    raw_body: bytes,
    timestamp: Optional[str],
    signature: Optional[str],
    secret: str,
    now_epoch: Optional[int] = None,
) -> bool:
    """Constant-time verification of VisionMate webhook HMAC-SHA256 signature."""
    if not secret or not timestamp or not signature:
        return False

    try:
        ts_int = int(timestamp.strip())
    except ValueError:
        return False

    current = int(time.time()) if now_epoch is None else now_epoch
    if abs(current - ts_int) > _MAX_SIGNATURE_AGE_SECONDS:
        return False

    expected = compute_hmac_signature(raw_body, timestamp.strip(), secret)
    return hmac.compare_digest(expected, signature.strip())


def verify_twilio_status_signature(
    request_url: str,
    form_params: Dict[str, str],
    twilio_signature: Optional[str],
    auth_token: str,
) -> bool:
    """Verify Twilio X-Twilio-Signature using constant-time HMAC-SHA1 comparison."""
    if not auth_token or not twilio_signature:
        return False
    concatenated = request_url + "".join(
        f"{k}{form_params[k]}" for k in sorted(form_params.keys())
    )
    mac = hmac.new(
        auth_token.encode("utf-8"),
        concatenated.encode("utf-8"),
        hashlib.sha1,
    ).digest()
    expected = base64.b64encode(mac).decode("utf-8")
    return hmac.compare_digest(expected, twilio_signature.strip())


def normalize_indian_phone(
    raw_phone: str,
    default_country_code: str = "+91",
) -> Optional[str]:
    """Validate and normalize Indian and E.164 phone numbers."""
    if not raw_phone:
        return None
    stripped = re.sub(r"[\s\-().]", "", raw_phone.strip())
    if not stripped:
        return None

    # Handle explicit international prefix 00...
    if stripped.startswith("00"):
        stripped = "+" + stripped[2:]

    if stripped.startswith("+"):
        digits = stripped[1:]
        if not digits.isdigit():
            return None
        # Indian +91 validation: must be +91 followed by 10 digits starting 6-9
        if digits.startswith("91"):
            local = digits[2:]
            if len(local) == 10 and local[0] in "6789":
                return f"+91{local}"
            return None
        if 7 <= len(digits) <= 15 and digits[0] != "0":
            return f"+{digits}"
        return None

    # Digits only (no leading +)
    if not stripped.isdigit():
        return None

    if default_country_code == "+91":
        # 10-digit Indian mobile number starting 6-9
        if len(stripped) == 10 and stripped[0] in "6789":
            return f"+91{stripped}"
        # 11-digit with leading 0 (e.g., 09876543210)
        if len(stripped) == 11 and stripped.startswith("0") and stripped[1] in "6789":
            return f"+91{stripped[1:]}"
        # 12-digit with leading 91 (e.g., 919876543210)
        if len(stripped) == 12 and stripped.startswith("91") and stripped[2] in "6789":
            return f"+91{stripped[2:]}"
        return None

    return None


async def dispatch_twilio_sos_relay(
    db: AsyncIOMotorDatabase,
    payload: Dict[str, Any],
    http_client: Optional[httpx.AsyncClient] = None,
) -> Tuple[RelayStatus, str, List[Dict[str, Any]]]:
    """Process an emergency SOS webhook payload via Twilio REST API with persistent idempotency."""
    settings = get_settings()
    event_id = str(payload.get("event_id") or "").strip()
    if not event_id:
        return ("failed", "Missing event_id in emergency relay payload.", [])

    sid = settings.twilio_account_sid.strip()
    token = settings.twilio_auth_token.strip()
    from_number = settings.twilio_from_number.strip()
    messaging_sid = settings.twilio_messaging_service_sid.strip()

    if not sid or not token or (not from_number and not messaging_sid):
        return (
            "not_configured",
            "Twilio SMS credentials are not configured on the server.",
            [],
        )

    alert_message = str(payload.get("alert_message") or "").strip()
    contacts = payload.get("contacts") or []
    if not alert_message or not isinstance(contacts, list) or len(contacts) == 0:
        return ("failed", "No emergency message or contacts provided.", [])

    existing_fast = await db[EMERGENCY_RELAY_EVENTS_COLLECTION].find_one(
        {"event_id": event_id}
    )
    if existing_fast:
        fast_status = str(existing_fast.get("status") or "unknown")
        if fast_status == "in_progress":
            return (
                "unknown",
                "Emergency SMS dispatch is already in progress for this event; duplicate prevented.",
                list(existing_fast.get("contact_results", [])),
            )
        if fast_status in ("accepted", "delivered", "unknown"):
            return (
                fast_status,  # type: ignore[return-value]
                str(existing_fast.get("detail", "Duplicate event_id reconciled without re-sending.")),
                list(existing_fast.get("contact_results", [])),
            )

    claim_time = utc_now_iso()
    try:
        await db[EMERGENCY_RELAY_EVENTS_COLLECTION].insert_one(
            {
                "event_id": event_id,
                "status": "in_progress",
                "detail": "Emergency SMS dispatch is in progress.",
                "contact_results": [],
                "created_at": claim_time,
                "updated_at": claim_time,
            }
        )
    except DuplicateKeyError:
        existing = await db[EMERGENCY_RELAY_EVENTS_COLLECTION].find_one(
            {"event_id": event_id}
        )
        if existing:
            existing_status = str(existing.get("status") or "unknown")
            if existing_status == "in_progress":
                return (
                    "unknown",
                    "Emergency SMS dispatch is already in progress for this event; duplicate prevented.",
                    list(existing.get("contact_results", [])),
                )
            if existing_status in ("accepted", "delivered", "unknown"):
                return (
                    existing_status,  # type: ignore[return-value]
                    str(existing.get("detail", "Duplicate event_id reconciled without re-sending.")),
                    list(existing.get("contact_results", [])),
                )
            # Prior attempt failed cleanly before provider acceptance; re-claim for retry
            await db[EMERGENCY_RELAY_EVENTS_COLLECTION].update_one(
                {"event_id": event_id, "status": "failed"},
                {"$set": {"status": "in_progress", "updated_at": claim_time}},
            )

    twilio_url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
    default_cc = settings.twilio_default_country_code.strip() or "+91"
    status_cb = settings.twilio_status_callback_url.strip()

    contact_results: List[Dict[str, Any]] = []
    accepted_count = 0
    failed_count = 0
    unknown_count = 0

    own_client = http_client is None
    client = http_client or httpx.AsyncClient(timeout=8.0)
    try:
        for contact in contacts:
            raw_phone = str((contact or {}).get("phone") or "")
            name = str((contact or {}).get("name") or "Contact")
            normalized = normalize_indian_phone(raw_phone, default_cc)
            if not normalized:
                failed_count += 1
                contact_results.append(
                    {
                        "name": name,
                        "status": "failed",
                        "reason": "invalid_phone_number",
                    }
                )
                continue

            form_data: Dict[str, str] = {
                "To": normalized,
                "Body": alert_message,
            }
            if messaging_sid:
                form_data["MessagingServiceSid"] = messaging_sid
            else:
                form_data["From"] = from_number
            if status_cb:
                form_data["StatusCallback"] = status_cb

            try:
                res = await client.post(
                    twilio_url,
                    data=form_data,
                    auth=(sid, token),
                )
                if 200 <= res.status_code < 300:
                    body = res.json()
                    msg_sid = body.get("sid")
                    accepted_count += 1
                    contact_results.append(
                        {
                            "name": name,
                            "status": "accepted",
                            "message_sid": msg_sid,
                            "provider_status": body.get("status", "queued"),
                        }
                    )
                elif res.status_code in (401, 403):
                    failed_count += 1
                    contact_results.append(
                        {
                            "name": name,
                            "status": "failed",
                            "reason": "twilio_authentication_failed",
                        }
                    )
                else:
                    failed_count += 1
                    contact_results.append(
                        {
                            "name": name,
                            "status": "failed",
                            "reason": f"twilio_http_{res.status_code}",
                        }
                    )
            except (httpx.TimeoutException, httpx.ReadError):
                # Twilio may have received and queued the SMS before the response arrived.
                unknown_count += 1
                contact_results.append(
                    {
                        "name": name,
                        "status": "unknown",
                        "reason": "provider_request_timeout",
                    }
                )
            except Exception:
                failed_count += 1
                contact_results.append(
                    {
                        "name": name,
                        "status": "failed",
                        "reason": "provider_network_error",
                    }
                )
    finally:
        if own_client:
            await client.aclose()

    total = len(contacts)
    if unknown_count > 0 and accepted_count == 0:
        final_status: RelayStatus = "unknown"
        detail = (
            "SMS provider request timed out; Twilio may have accepted the message. "
            "Reconcile event before retrying to prevent duplicate SMS."
        )
    elif accepted_count > 0:
        final_status = "accepted"
        if failed_count == 0 and unknown_count == 0:
            detail = (
                f"Emergency SMS accepted by Twilio for {accepted_count} contact"
                f"{'s' if accepted_count != 1 else ''} (actual recipient delivery depends on carrier)."
            )
        else:
            detail = (
                f"Emergency SMS accepted by Twilio for {accepted_count} of {total} contacts; "
                f"{failed_count} failed, {unknown_count} uncertain (actual recipient delivery depends on carrier)."
            )
    else:
        final_status = "failed"
        detail = "Emergency SMS could not be accepted by Twilio for any configured contact."

    now = utc_now_iso()
    record = {
        "event_id": event_id,
        "status": final_status,
        "detail": detail,
        "contact_results": contact_results,
        "created_at": now,
        "updated_at": now,
    }
    await db[EMERGENCY_RELAY_EVENTS_COLLECTION].update_one(
        {"event_id": event_id},
        {"$set": record},
        upsert=True,
    )
    return (final_status, detail, contact_results)


async def apply_twilio_delivery_receipt(
    db: AsyncIOMotorDatabase,
    message_sid: str,
    message_status: str,
) -> Optional[str]:
    """Update relay event and SOS session status from Twilio StatusCallback."""
    if not message_sid:
        return None
    normalized_status = message_status.strip().lower()
    if normalized_status == "delivered":
        mapped: RelayStatus = "delivered"
        detail = "Recipient carrier confirmed SMS delivery (Twilio delivery receipt)."
    elif normalized_status in ("undelivered", "failed", "canceled"):
        mapped = "failed"
        detail = f"Twilio delivery receipt reported failure ({normalized_status})."
    else:
        # queued / sending / sent -> still provider-accepted, not yet handset-delivered
        return None

    ev = await db[EMERGENCY_RELAY_EVENTS_COLLECTION].find_one(
        {"contact_results.message_sid": message_sid}
    )
    if not ev:
        return None

    matched_event_id: Optional[str] = ev.get("event_id")
    results = ev.get("contact_results") or []
    updated_any = False
    for item in results:
        if item.get("message_sid") == message_sid:
            if item.get("status") == mapped and item.get("provider_status") == normalized_status:
                return matched_event_id
            item["status"] = mapped
            item["provider_status"] = normalized_status
            updated_any = True

    if updated_any:
        statuses = {r.get("status") for r in results}
        overall: RelayStatus = (
            "delivered"
            if "delivered" in statuses
            else "accepted"
            if "accepted" in statuses
            else "failed"
        )
        now = utc_now_iso()
        await db[EMERGENCY_RELAY_EVENTS_COLLECTION].update_one(
            {"event_id": matched_event_id},
            {
                "$set": {
                    "status": overall,
                    "detail": detail,
                    "contact_results": results,
                    "updated_at": now,
                }
            },
        )
        if matched_event_id:
            await db[EMERGENCY_SESSIONS_COLLECTION].update_one(
                {"event_id": matched_event_id},
                {
                    "$set": {
                        "server_delivery_status": overall,
                        "server_delivery_detail": detail,
                        "last_updated_at": now,
                    }
                },
            )
    return matched_event_id
