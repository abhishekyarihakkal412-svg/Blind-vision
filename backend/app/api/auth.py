"""Authentication endpoints: register, login, and profile check."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.deps import get_current_user, get_db
from app.core.security import create_access_token, hash_password, verify_password
from app.models.collections import PREFERENCES_COLLECTION, USERS_COLLECTION, utc_now_iso
from app.schemas.auth import AuthResponse, LoginRequest, RegisterRequest, UserPublic

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _to_user_public(user_doc: dict) -> UserPublic:
    return UserPublic(
        id=user_doc["id"],
        full_name=user_doc["full_name"],
        email=user_doc["email"],
        preferred_language=user_doc.get("preferred_language", "en"),
        created_at=user_doc["created_at"],
    )


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register(
    payload: RegisterRequest,
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> AuthResponse:
    """Register a new VisionMate account with hashed password and default preferences."""
    email_normalized = payload.email.strip().lower()
    existing = await db[USERS_COLLECTION].find_one({"email": email_normalized})
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    now = utc_now_iso()
    user_id = f"usr_{uuid.uuid4().hex[:12]}"
    user_doc = {
        "id": user_id,
        "full_name": payload.full_name.strip(),
        "email": email_normalized,
        "password_hash": hash_password(payload.password),
        "preferred_language": payload.preferred_language,
        "created_at": now,
    }
    await db[USERS_COLLECTION].insert_one(user_doc)

    # Create default accessibility preferences record
    await db[PREFERENCES_COLLECTION].insert_one(
        {
            "user_id": user_id,
            "theme_mode": "dark",
            "high_contrast": False,
            "font_scale": 1,
            "voice_feedback_enabled": True,
            "speech_rate": 1.25,
            "haptic_feedback_enabled": True,
            "reduce_motion": False,
            "language": payload.preferred_language,
            "updated_at": now,
        }
    )

    token = create_access_token(user_id, {"email": email_normalized})
    return AuthResponse(access_token=token, user=_to_user_public(user_doc))


@router.post("/login", response_model=AuthResponse)
async def login(
    payload: LoginRequest,
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> AuthResponse:
    """Authenticate an existing user and issue a JWT bearer token."""
    email_normalized = payload.email.strip().lower()
    user_doc = await db[USERS_COLLECTION].find_one({"email": email_normalized})
    if not user_doc or not verify_password(payload.password, user_doc["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    token = create_access_token(user_doc["id"], {"email": email_normalized})
    return AuthResponse(access_token=token, user=_to_user_public(user_doc))


@router.get("/me", response_model=UserPublic)
async def get_me(current_user: dict = Depends(get_current_user)) -> UserPublic:
    """Return the currently authenticated user profile."""
    return _to_user_public(current_user)

