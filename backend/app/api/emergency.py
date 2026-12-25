"""Authenticated Emergency Contacts & SOS Live Location Sharing endpoints."""

import re
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.deps import get_current_user, get_db
from app.core.config import get_settings
from app.schemas.emergency import (
    EmergencyContactIn,
    EmergencyContactOut,
    EmergencyContactsSyncRequest,
    EmergencyPreferencesPayload,
    EmergencyPreferencesResponse,
    SosLocationUpdateRequest,
    SosSessionResponse,
    SosStartRequest,
    SosTestResponse,
)
from app.services.emergency_service import (
    add_emergency_contact,
    delete_emergency_contact,
    get_active_sos_session,
    get_emergency_preferences,
    list_emergency_contacts,
    reconcile_sos_session,
    replace_emergency_contacts,
    start_sos_session,
    stop_sos_session,
    update_emergency_preferences,
    update_sos_location,
)
from app.services.twilio_relay import (
    apply_twilio_delivery_receipt,
    dispatch_twilio_sos_relay,
    verify_twilio_status_signature,
    verify_visionmate_hmac_signature,
)

router = APIRouter(prefix="/api/emergency", tags=["Emergency SOS"])


@router.get("/contacts", response_model=List[EmergencyContactOut])
async def get_contacts(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> List[EmergencyContactOut]:
    """List saved trusted emergency contacts for the authenticated user."""
    return await list_emergency_contacts(db, current_user["id"])


@router.post(
    "/contacts",
    response_model=EmergencyContactOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_contact(
    payload: EmergencyContactIn,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> EmergencyContactOut:
    """Add a trusted family member or emergency contact."""
    return await add_emergency_contact(db, current_user["id"], payload)


@router.put("/contacts", response_model=List[EmergencyContactOut])
async def sync_contacts(
    payload: EmergencyContactsSyncRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> List[EmergencyContactOut]:
    """Replace the trusted emergency contacts list for the authenticated user."""
    return await replace_emergency_contacts(db, current_user["id"], payload.contacts)


@router.delete("/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_contact(
    contact_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> None:
    """Delete a trusted emergency contact owned by the authenticated user."""
    deleted = await delete_emergency_contact(db, current_user["id"], contact_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Emergency contact not found.",
        )


@router.get("/preferences", response_model=EmergencyPreferencesResponse)
async def fetch_emergency_prefs(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> EmergencyPreferencesResponse:
    """Get emergency location-sharing consent and duration preferences."""
    return await get_emergency_preferences(db, current_user["id"])


@router.put("/preferences", response_model=EmergencyPreferencesResponse)
async def save_emergency_prefs(
    payload: EmergencyPreferencesPayload,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> EmergencyPreferencesResponse:
    """Update emergency location-sharing consent and duration preferences."""
    return await update_emergency_preferences(db, current_user["id"], payload)


@router.post("/sos/start", response_model=SosSessionResponse, status_code=status.HTTP_201_CREATED)
async def sos_start(
    payload: SosStartRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> SosSessionResponse:
    """Start an authenticated, time-limited emergency live location sharing session."""
    try:
        return await start_sos_session(db, current_user, payload)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


@router.post("/sos/{session_id}/location", response_model=SosSessionResponse)
async def sos_update_location(
    session_id: str,
    payload: SosLocationUpdateRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> SosSessionResponse:
    """Update live GPS coordinates for an active SOS session owned by the user."""
    updated = await update_sos_location(
        db=db,
        user_id=current_user["id"],
        session_id=session_id,
        latitude=payload.latitude,
        longitude=payload.longitude,
        accuracy_meters=payload.accuracy_meters,
    )
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Emergency SOS session not found.",
        )
    return updated


@router.post("/sos/{session_id}/stop", response_model=SosSessionResponse)
async def sos_stop(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> SosSessionResponse:
    """Immediately stop live location sharing and clear temporary location coordinates."""
    stopped = await stop_sos_session(db, current_user["id"], session_id)
    if not stopped:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Emergency SOS session not found.",
        )
    return stopped


@router.get("/sos/active", response_model=Optional[SosSessionResponse])
async def sos_active(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Optional[SosSessionResponse]:
    """Retrieve the active SOS sharing session for the authenticated user, if any."""
    return await get_active_sos_session(db, current_user["id"])


@router.post("/sos/test", response_model=SosTestResponse)
async def sos_test(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> SosTestResponse:
    """Safely validate SOS contacts and consent without sending any real alert."""
    contacts = await list_emergency_contacts(db, current_user["id"])
    prefs = await get_emergency_preferences(db, current_user["id"])
    ready = len(contacts) > 0 and prefs.location_sharing_consent
    if ready:
        summary = (
            f"Emergency test passed. {len(contacts)} trusted contact(s) configured "
            f"with a {prefs.share_duration_minutes}-minute sharing limit. No real alert was sent."
        )
    elif not contacts:
        summary = "Emergency test incomplete: please add at least one trusted emergency contact first."
    else:
        summary = "Emergency test incomplete: please enable location-sharing consent in Emergency Settings."

    return SosTestResponse(
        ready=ready,
        contacts_count=len(contacts),
        consent_granted=prefs.location_sharing_consent,
        summary=summary,
    )


@router.get("/sos/{session_id}/reconcile", response_model=SosSessionResponse)
async def sos_reconcile(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> SosSessionResponse:
    """Reconcile an SOS session's delivery status without re-sending alerts."""
    reconciled = await reconcile_sos_session(db, current_user["id"], session_id)
    if not reconciled:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Emergency SOS session not found.",
        )
    return reconciled


@router.post("/relay/twilio")
async def twilio_webhook_relay(
    request: Request,
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> dict:
    """HMAC-SHA256 authenticated webhook adapter forwarding VisionMate SOS alerts to Twilio."""
    settings = get_settings()
    secret = settings.emergency_webhook_secret.strip()
    raw_body = await request.body()
    ts = request.headers.get("X-VisionMate-Timestamp")
    sig = request.headers.get("X-VisionMate-Signature")

    if not verify_visionmate_hmac_signature(raw_body, ts, sig, secret):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing webhook signature.",
        )

    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid JSON payload.",
        )

    relay_status, detail, results = await dispatch_twilio_sos_relay(db, payload)
    if relay_status == "failed":
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=detail,
        )
    return {
        "status": relay_status,
        "detail": detail,
        "results": results,
    }


_SAFE_HOST_RE = re.compile(r"^[a-zA-Z0-9.\-:]+$")


def _resolve_twilio_callback_url(request: Request, configured_url: str) -> str:
    """Resolve the canonical callback URL for Twilio signature validation."""
    explicit = configured_url.strip()
    if explicit:
        return explicit

    proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip().lower()
    scheme = proto if proto in ("http", "https") else request.url.scheme

    raw_host = (request.headers.get("host") or "").strip()
    netloc = raw_host if raw_host and _SAFE_HOST_RE.match(raw_host) else request.url.netloc
    query = f"?{request.url.query}" if request.url.query else ""
    return f"{scheme}://{netloc}{request.url.path}{query}"


@router.post("/relay/twilio/status")
async def twilio_delivery_status_callback(
    request: Request,
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> dict:
    """Twilio StatusCallback endpoint updating persisted status on confirmed delivery."""
    settings = get_settings()
    auth_token = settings.twilio_auth_token.strip()
    if not auth_token:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Twilio callback authentication is not configured.",
        )

    form = await request.form()
    params = {str(k): str(v) for k, v in form.items()}
    sig = request.headers.get("X-Twilio-Signature")
    callback_url = _resolve_twilio_callback_url(request, settings.twilio_status_callback_url)
    if not verify_twilio_status_signature(callback_url, params, sig, auth_token):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Twilio status signature.",
        )

    matched_event = await apply_twilio_delivery_receipt(
        db=db,
        message_sid=params.get("MessageSid", ""),
        message_status=params.get("MessageStatus", ""),
    )
    return {"updated": bool(matched_event), "event_id": matched_event}
