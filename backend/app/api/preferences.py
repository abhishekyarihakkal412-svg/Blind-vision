"""Accessibility and voice preferences endpoints."""

from fastapi import APIRouter, Depends
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.deps import get_current_user, get_db
from app.models.collections import PREFERENCES_COLLECTION, USERS_COLLECTION, utc_now_iso
from app.schemas.preferences import PreferencesPayload, PreferencesResponse

router = APIRouter(prefix="/api/preferences", tags=["Preferences"])


@router.get("", response_model=PreferencesResponse)
async def get_preferences(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> PreferencesResponse:
    """Retrieve stored accessibility preferences for the authenticated user."""
    user_id = current_user["id"]
    doc = await db[PREFERENCES_COLLECTION].find_one({"user_id": user_id})
    if not doc:
        now = utc_now_iso()
        doc = {
            "user_id": user_id,
            "theme_mode": "dark",
            "high_contrast": False,
            "font_scale": 1,
            "voice_feedback_enabled": True,
            "speech_rate": 1.25,
            "haptic_feedback_enabled": True,
            "reduce_motion": False,
            "language": current_user.get("preferred_language", "en"),
            "updated_at": now,
        }
        await db[PREFERENCES_COLLECTION].insert_one(doc)

    return PreferencesResponse(
        user_id=user_id,
        theme_mode=doc.get("theme_mode", "dark"),
        high_contrast=bool(doc.get("high_contrast", False)),
        font_scale=doc.get("font_scale", 1),
        voice_feedback_enabled=bool(doc.get("voice_feedback_enabled", True)),
        speech_rate=doc.get("speech_rate", 1),
        haptic_feedback_enabled=bool(doc.get("haptic_feedback_enabled", True)),
        reduce_motion=bool(doc.get("reduce_motion", False)),
        language=doc.get("language", "en"),
        updated_at=doc.get("updated_at", utc_now_iso()),
    )


@router.put("", response_model=PreferencesResponse)
async def update_preferences(
    payload: PreferencesPayload,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> PreferencesResponse:
    """Update accessibility preferences for the authenticated user."""
    user_id = current_user["id"]
    now = utc_now_iso()
    record = {
        "user_id": user_id,
        **payload.model_dump(),
        "updated_at": now,
    }
    await db[PREFERENCES_COLLECTION].update_one(
        {"user_id": user_id},
        {"$set": record},
        upsert=True,
    )
    await db[USERS_COLLECTION].update_one(
        {"id": user_id},
        {"$set": {"preferred_language": payload.language}},
    )
    return PreferencesResponse(**record)

