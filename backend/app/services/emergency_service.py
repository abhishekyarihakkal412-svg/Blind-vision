"""Emergency contacts, consent preferences, and time-limited SOS live location service."""

from datetime import datetime, timedelta, timezone
import asyncio
import json
import time
import uuid
from typing import Dict, List, Optional, Tuple

import httpx
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import DuplicateKeyError

from app.core.config import get_settings
from app.models.collections import (
    EMERGENCY_CONTACTS_COLLECTION,
    EMERGENCY_PREFS_COLLECTION,
    EMERGENCY_RELAY_EVENTS_COLLECTION,
    EMERGENCY_SESSIONS_COLLECTION,
    utc_now_iso,
)
from app.services.twilio_relay import compute_hmac_signature
from app.schemas.emergency import (
    EmergencyContactIn,
    EmergencyContactOut,
    EmergencyPreferencesPayload,
    EmergencyPreferencesResponse,
    SosSessionResponse,
    SosStartRequest,
)


def _compute_remaining_seconds(expires_at_iso: str) -> int:
    try:
        expires_at = datetime.fromisoformat(expires_at_iso)
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        delta = (expires_at - datetime.now(timezone.utc)).total_seconds()
        return max(0, int(round(delta)))
    except Exception:
        return 0


def _build_map_url(latitude: float, longitude: float) -> str:
    return f"https://www.google.com/maps?q={latitude:.6f},{longitude:.6f}"


def _format_contact(doc: dict) -> EmergencyContactOut:
    return EmergencyContactOut(
        id=doc["id"],
        name=doc["name"],
        phone=doc["phone"],
        relationship=doc.get("relationship", "Family"),
        priority=doc.get("priority", "other"),
        email=doc.get("email"),
        source=doc.get("source", "manual"),
        created_at=doc.get("created_at", utc_now_iso()),
    )


async def list_emergency_contacts(
    db: AsyncIOMotorDatabase,
    user_id: str,
) -> List[EmergencyContactOut]:
    docs = await db[EMERGENCY_CONTACTS_COLLECTION].find({"user_id": user_id}).to_list(
        length=50
    )
    docs.sort(key=lambda d: d.get("created_at", ""))
    return [_format_contact(d) for d in docs]


async def add_emergency_contact(
    db: AsyncIOMotorDatabase,
    user_id: str,
    payload: EmergencyContactIn,
) -> EmergencyContactOut:
    now = utc_now_iso()
    contact_id = f"ec_{uuid.uuid4().hex[:12]}"
    doc = {
        "id": contact_id,
        "user_id": user_id,
        "name": payload.name.strip(),
        "phone": payload.phone.strip(),
        "relationship": payload.relationship.strip() or "Family",
        "priority": payload.priority,
        "email": payload.email.strip() if payload.email else None,
        "source": payload.source,
        "created_at": now,
    }
    await db[EMERGENCY_CONTACTS_COLLECTION].insert_one(doc)
    return _format_contact(doc)


async def replace_emergency_contacts(
    db: AsyncIOMotorDatabase,
    user_id: str,
    contacts: List[EmergencyContactIn],
) -> List[EmergencyContactOut]:
    await db[EMERGENCY_CONTACTS_COLLECTION].delete_many({"user_id": user_id})
    created: List[EmergencyContactOut] = []
    for item in contacts:
        created.append(await add_emergency_contact(db, user_id, item))
    return created


async def delete_emergency_contact(
    db: AsyncIOMotorDatabase,
    user_id: str,
    contact_id: str,
) -> bool:
    res = await db[EMERGENCY_CONTACTS_COLLECTION].delete_one(
        {"id": contact_id, "user_id": user_id}
    )
    return res.deleted_count > 0


async def get_emergency_preferences(
    db: AsyncIOMotorDatabase,
    user_id: str,
) -> EmergencyPreferencesResponse:
    doc = await db[EMERGENCY_PREFS_COLLECTION].find_one({"user_id": user_id})
    if not doc:
        now = utc_now_iso()
        doc = {
            "user_id": user_id,
            "location_sharing_consent": False,
            "share_duration_minutes": 30,
            "require_voice_confirmation": True,
            "allow_direct_sos_button": False,
            "custom_message": "I need urgent assistance. Please check my live location and contact me.",
            "updated_at": now,
        }
        await db[EMERGENCY_PREFS_COLLECTION].insert_one(doc)

    return EmergencyPreferencesResponse(
        user_id=user_id,
        location_sharing_consent=bool(doc.get("location_sharing_consent", False)),
        share_duration_minutes=doc.get("share_duration_minutes", 30),
        require_voice_confirmation=bool(doc.get("require_voice_confirmation", True)),
        allow_direct_sos_button=bool(doc.get("allow_direct_sos_button", False)),
        custom_message=doc.get(
            "custom_message",
            "I need urgent assistance. Please check my live location and contact me.",
        ),
        updated_at=doc.get("updated_at", utc_now_iso()),
    )


async def update_emergency_preferences(
    db: AsyncIOMotorDatabase,
    user_id: str,
    payload: EmergencyPreferencesPayload,
) -> EmergencyPreferencesResponse:
    now = utc_now_iso()
    record = {
        "user_id": user_id,
        **payload.model_dump(),
        "updated_at": now,
    }
    await db[EMERGENCY_PREFS_COLLECTION].update_one(
        {"user_id": user_id},
        {"$set": record},
        upsert=True,
    )
    return EmergencyPreferencesResponse(**record)


async def _dispatch_server_webhook(
    user: dict,
    contacts: List[EmergencyContactOut],
    alert_message: str,
    map_url: str,
    latitude: Optional[float],
    longitude: Optional[float],
    expires_at: str,
    event_id: str,
) -> Tuple[str, str]:
    settings = get_settings()
    webhook_url = settings.emergency_webhook_url.strip()
    if not webhook_url:
        return (
            "not_configured",
            "Server webhook/SMS gateway is not configured; device SMS fallback is used.",
        )

    payload = {
        "event": "visionmate_emergency_sos",
        "event_id": event_id,
        "sender_name": user.get("full_name", "VisionMate User"),
        "alert_message": alert_message,
        "map_url": map_url,
        "latitude": latitude,
        "longitude": longitude,
        "expires_at": expires_at,
        "contacts": [c.model_dump() for c in contacts],
    }
    raw_body = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    headers: Dict[str, str] = {"Content-Type": "application/json"}
    secret = settings.emergency_webhook_secret.strip()
    if secret:
        ts = str(int(time.time()))
        headers["X-VisionMate-Timestamp"] = ts
        headers["X-VisionMate-Signature"] = compute_hmac_signature(raw_body, ts, secret)

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            res = await client.post(webhook_url, content=raw_body, headers=headers)
            if 200 <= res.status_code < 300:
                parsed_status = "accepted"
                parsed_detail = (
                    "Emergency alert accepted by configured SMS/relay provider "
                    "(actual recipient delivery depends on carrier)."
                )
                try:
                    body = res.json()
                    if isinstance(body, dict):
                        candidate = str(body.get("status") or "").strip()
                        if candidate in (
                            "accepted",
                            "delivered",
                            "failed",
                            "unknown",
                            "not_configured",
                        ):
                            parsed_status = candidate
                        if body.get("detail"):
                            parsed_detail = str(body["detail"])
                except Exception:
                    pass
                return (parsed_status, parsed_detail)
            return (
                "failed",
                f"Configured emergency relay returned status {res.status_code}.",
            )
    except (httpx.TimeoutException, httpx.ReadError):
        return (
            "unknown",
            "Emergency relay request timed out; SMS provider may have accepted the message. Reconcile event before retrying.",
        )
    except httpx.ConnectError as exc:
        return ("failed", f"Emergency relay unreachable before submission: {exc}")
    except Exception as exc:
        return ("failed", f"Emergency relay request failed: {exc}")


def _to_session_response(doc: dict) -> SosSessionResponse:
    remaining = _compute_remaining_seconds(doc["expires_at"]) if doc.get("is_active") else 0
    is_active = bool(doc.get("is_active")) and remaining > 0
    return SosSessionResponse(
        session_id=doc["id"],
        event_id=doc.get("event_id"),
        is_active=is_active,
        started_at=doc["started_at"],
        expires_at=doc["expires_at"],
        remaining_seconds=remaining,
        latitude=float(doc["latitude"]) if doc.get("latitude") is not None else None,
        longitude=float(doc["longitude"]) if doc.get("longitude") is not None else None,
        accuracy_meters=doc.get("accuracy_meters"),
        map_url=doc["map_url"],
        alert_message=doc["alert_message"],
        notified_contacts=[
            EmergencyContactOut(**c) for c in doc.get("notified_contacts", [])
        ],
        server_delivery_status=doc.get("server_delivery_status", "not_configured"),
        server_delivery_detail=doc.get("server_delivery_detail", ""),
        last_updated_at=doc.get("last_updated_at", doc["started_at"]),
    )


_event_locks: Dict[str, asyncio.Lock] = {}


def _get_event_lock(user_id: str, event_id: str) -> asyncio.Lock:
    key = f"{user_id}:{event_id}"
    lock = _event_locks.get(key)
    if lock is None:
        lock = asyncio.Lock()
        _event_locks[key] = lock
    return lock


async def start_sos_session(
    db: AsyncIOMotorDatabase,
    user: dict,
    payload: SosStartRequest,
) -> SosSessionResponse:
    user_id = user["id"]
    prefs = await get_emergency_preferences(db, user_id)
    if not (payload.consent_confirmed or prefs.location_sharing_consent):
        raise ValueError(
            "Explicit consent is required in Emergency Settings before sharing your live location."
        )

    contacts = await list_emergency_contacts(db, user_id)
    if not contacts:
        raise ValueError(
            "No trusted emergency contacts are configured. Please add at least one emergency contact in Settings."
        )

    event_id = (payload.event_id or "").strip() or f"sos_evt_{uuid.uuid4().hex[:12]}"
    async with _get_event_lock(user_id, event_id):
        existing_event = await db[EMERGENCY_SESSIONS_COLLECTION].find_one(
            {"user_id": user_id, "event_id": event_id}
        )
        if existing_event:
            return _to_session_response(existing_event)

        # Stop any prior active SOS session so only one scoped session runs at a time.
        await db[EMERGENCY_SESSIONS_COLLECTION].update_many(
            {"user_id": user_id, "is_active": True},
            {"$set": {"is_active": False, "last_updated_at": utc_now_iso()}},
        )

        now_dt = datetime.now(timezone.utc)
        expires_dt = now_dt + timedelta(minutes=int(payload.duration_minutes))
        started_at = now_dt.isoformat()
        expires_at = expires_dt.isoformat()
        has_coords = (
            payload.location_available
            and payload.latitude is not None
            and payload.longitude is not None
        )
        map_url = _build_map_url(payload.latitude, payload.longitude) if has_coords else ""
        custom_msg = (payload.custom_message or prefs.custom_message).strip()
        if map_url:
            alert_message = (
                f"EMERGENCY SOS: I need assistance. Please contact me immediately. "
                f"My current location is: {map_url}."
            )
        else:
            alert_message = (
                "EMERGENCY SOS: I need assistance. Please contact me immediately. "
                "Current GPS location is unavailable."
            )
        if custom_msg and custom_msg != "I need urgent assistance. Please check my live location and contact me.":
            alert_message = f"{alert_message} {custom_msg}"

        delivery_status, delivery_detail = await _dispatch_server_webhook(
            user=user,
            contacts=contacts,
            alert_message=alert_message,
            map_url=map_url,
            latitude=payload.latitude if has_coords else None,
            longitude=payload.longitude if has_coords else None,
            expires_at=expires_at,
            event_id=event_id,
        )

        session_id = f"sos_{uuid.uuid4().hex[:12]}"
        doc: Dict[str, object] = {
            "id": session_id,
            "user_id": user_id,
            "event_id": event_id,
            "is_active": True,
            "started_at": started_at,
            "expires_at": expires_at,
            "latitude": payload.latitude if has_coords else None,
            "longitude": payload.longitude if has_coords else None,
            "accuracy_meters": payload.accuracy_meters if has_coords else None,
            "map_url": map_url,
            "alert_message": alert_message,
            "notified_contacts": [c.model_dump() for c in contacts],
            "server_delivery_status": delivery_status,
            "server_delivery_detail": delivery_detail,
            "last_updated_at": started_at,
        }
        try:
            await db[EMERGENCY_SESSIONS_COLLECTION].insert_one(doc)
        except DuplicateKeyError:
            dup = await db[EMERGENCY_SESSIONS_COLLECTION].find_one(
                {"user_id": user_id, "event_id": event_id}
            )
            if dup:
                return _to_session_response(dup)
            raise
        return _to_session_response(doc)


async def update_sos_location(
    db: AsyncIOMotorDatabase,
    user_id: str,
    session_id: str,
    latitude: float,
    longitude: float,
    accuracy_meters: Optional[float],
) -> Optional[SosSessionResponse]:
    doc = await db[EMERGENCY_SESSIONS_COLLECTION].find_one(
        {"id": session_id, "user_id": user_id}
    )
    if not doc:
        return None

    remaining = _compute_remaining_seconds(doc["expires_at"])
    now = utc_now_iso()
    if not doc.get("is_active") or remaining <= 0:
        await db[EMERGENCY_SESSIONS_COLLECTION].update_one(
            {"id": session_id, "user_id": user_id},
            {"$set": {"is_active": False, "last_updated_at": now}},
        )
        doc["is_active"] = False
        doc["last_updated_at"] = now
        return _to_session_response(doc)

    map_url = _build_map_url(latitude, longitude)
    await db[EMERGENCY_SESSIONS_COLLECTION].update_one(
        {"id": session_id, "user_id": user_id},
        {
            "$set": {
                "latitude": latitude,
                "longitude": longitude,
                "accuracy_meters": accuracy_meters,
                "map_url": map_url,
                "last_updated_at": now,
            }
        },
    )
    doc["latitude"] = latitude
    doc["longitude"] = longitude
    doc["accuracy_meters"] = accuracy_meters
    doc["map_url"] = map_url
    doc["last_updated_at"] = now
    return _to_session_response(doc)


async def stop_sos_session(
    db: AsyncIOMotorDatabase,
    user_id: str,
    session_id: str,
) -> Optional[SosSessionResponse]:
    doc = await db[EMERGENCY_SESSIONS_COLLECTION].find_one(
        {"id": session_id, "user_id": user_id}
    )
    if not doc:
        return None
    now = utc_now_iso()
    await db[EMERGENCY_SESSIONS_COLLECTION].update_one(
        {"id": session_id, "user_id": user_id},
        {
            "$set": {
                "is_active": False,
                "latitude": 0.0,
                "longitude": 0.0,
                "accuracy_meters": None,
                "map_url": "",
                "last_updated_at": now,
            }
        },
    )
    doc["is_active"] = False
    doc["latitude"] = 0.0
    doc["longitude"] = 0.0
    doc["accuracy_meters"] = None
    doc["map_url"] = ""
    doc["last_updated_at"] = now
    return _to_session_response(doc)


async def get_active_sos_session(
    db: AsyncIOMotorDatabase,
    user_id: str,
) -> Optional[SosSessionResponse]:
    docs = await db[EMERGENCY_SESSIONS_COLLECTION].find(
        {"user_id": user_id, "is_active": True}
    ).to_list(length=10)
    if not docs:
        return None
    docs.sort(key=lambda d: d.get("started_at", ""), reverse=True)
    latest = docs[0]
    if _compute_remaining_seconds(latest["expires_at"]) <= 0:
        await db[EMERGENCY_SESSIONS_COLLECTION].update_one(
            {"id": latest["id"], "user_id": user_id},
            {"$set": {"is_active": False, "last_updated_at": utc_now_iso()}},
        )
        return None
    return _to_session_response(latest)


async def reconcile_sos_session(
    db: AsyncIOMotorDatabase,
    user_id: str,
    session_id: str,
) -> Optional[SosSessionResponse]:
    """Reconcile an SOS session's server delivery status against persisted relay records."""
    doc = await db[EMERGENCY_SESSIONS_COLLECTION].find_one(
        {"id": session_id, "user_id": user_id}
    )
    if not doc:
        return None
    event_id = doc.get("event_id")
    if event_id:
        relay_doc = await db[EMERGENCY_RELAY_EVENTS_COLLECTION].find_one(
            {"event_id": event_id}
        )
        if relay_doc and relay_doc.get("status"):
            now = utc_now_iso()
            doc["server_delivery_status"] = relay_doc["status"]
            doc["server_delivery_detail"] = relay_doc.get(
                "detail", doc.get("server_delivery_detail", "")
            )
            doc["last_updated_at"] = now
            await db[EMERGENCY_SESSIONS_COLLECTION].update_one(
                {"id": session_id, "user_id": user_id},
                {
                    "$set": {
                        "server_delivery_status": doc["server_delivery_status"],
                        "server_delivery_detail": doc["server_delivery_detail"],
                        "last_updated_at": now,
                    }
                },
            )
    return _to_session_response(doc)
