"""AI Vision analysis endpoint."""

from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.assistant import _append_conversation
from app.api.deps import get_db, get_optional_user
from app.core.config import get_settings
from app.schemas.vision import VisionAnalyzeResponse
from app.services.gemini_service import (
    analyze_image_with_gemini,
    decode_base64_image,
)

router = APIRouter(prefix="/api/vision", tags=["AI Vision"])


@router.post("/analyze", response_model=VisionAnalyzeResponse)
async def analyze_vision(
    image: Optional[UploadFile] = File(default=None),
    image_base64: Optional[str] = Form(default=None),
    focus_mode: str = Form(default="general"),
    language: str = Form(default="en"),
    mime_type: str = Form(default="image/jpeg"),
    current_user: Optional[dict] = Depends(get_optional_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> VisionAnalyzeResponse:
    """Accept an uploaded or base64-encoded image and return an accessible description."""
    settings = get_settings()
    image_bytes: bytes = b""
    resolved_mime = mime_type or "image/jpeg"

    if image is not None:
        image_bytes = await image.read()
        if image.content_type:
            resolved_mime = image.content_type

    if not image_bytes and image_base64:
        try:
            image_bytes = decode_base64_image(image_base64)
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid base64 image payload.",
            )

    if not image_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide an image file or base64 image payload.",
        )

    if len(image_bytes) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image exceeds the 10 MB upload limit.",
        )

    try:
        description, detected_text, confidence, uncertainty_note, used_ai = (
            analyze_image_with_gemini(
                image_bytes=image_bytes,
                mime_type=resolved_mime,
                focus_mode=focus_mode,
                language=language,
            )
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gemini vision analysis failed: {exc}",
        )

    user_id = current_user["id"] if current_user else "guest"
    await _append_conversation(
        db=db,
        user_id=user_id,
        conversation_id=None,
        title=f"AI Vision ({focus_mode})",
        source="vision",
        language=language,
        user_text=f"Analyzed image ({focus_mode})",
        assistant_text=description,
    )

    return VisionAnalyzeResponse(
        description=description,
        detected_text=detected_text,
        confidence=confidence,  # type: ignore[arg-type]
        uncertainty_note=uncertainty_note,
        used_ai=used_ai,
    )

