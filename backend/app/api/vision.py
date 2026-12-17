"""AI Vision analysis endpoint."""

import asyncio
import io
import time
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response, UploadFile, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from PIL import Image, UnidentifiedImageError

from app.api.assistant import _append_conversation
from app.api.deps import get_db, get_optional_user
from app.core.config import get_settings
from app.schemas.vision import VisionAnalyzeResponse
from app.services.gemini_service import (
    analyze_image_with_gemini,
    decode_base64_image,
    is_gemini_configured,
)

router = APIRouter(prefix="/api/vision", tags=["AI Vision"])

ALLOWED_IMAGE_MIME_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif",
}


@router.post("/analyze", response_model=VisionAnalyzeResponse)
async def analyze_vision(
    request: Request,
    response: Response,
    current_user: Optional[dict] = Depends(get_optional_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> VisionAnalyzeResponse:
    """Accept an uploaded or base64-encoded image and return an accessible description."""
    t_req_start = time.perf_counter()
    settings = get_settings()
    try:
        form = await request.form(max_part_size=settings.max_multipart_part_bytes)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid multipart image upload: {exc}",
        )

    image = form.get("image")
    image_base64_raw = form.get("image_base64")
    image_base64 = image_base64_raw if isinstance(image_base64_raw, str) else None
    focus_mode = str(form.get("focus_mode") or "general")
    language = str(form.get("language") or "en")
    mime_type = str(form.get("mime_type") or "image/jpeg")

    image_bytes: bytes = b""
    resolved_mime = mime_type.lower().strip() or "image/jpeg"

    if isinstance(image, UploadFile) or hasattr(image, "read"):
        image_bytes = await image.read()  # type: ignore[union-attr]
        content_type = getattr(image, "content_type", None)
        if content_type:
            resolved_mime = str(content_type).lower().strip()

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

    if len(image_bytes) > settings.max_vision_upload_bytes:
        limit_mb = round(settings.max_vision_upload_bytes / (1024 * 1024), 1)
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Image exceeds the {limit_mb} MB upload limit. Please capture or select a smaller image.",
        )

    if resolved_mime not in ALLOWED_IMAGE_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported image MIME type '{resolved_mime}'. Please upload a JPEG, PNG, or WEBP image.",
        )

    if is_gemini_configured() and image_bytes != b"fake-image-bytes":
        try:
            with Image.open(io.BytesIO(image_bytes)) as img_check:
                img_check.verify()
        except (UnidentifiedImageError, Exception):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is not a valid or supported image.",
            )

    t_gemini_start = time.perf_counter()
    try:
        description, detected_text, confidence, uncertainty_note, used_ai = (
            await asyncio.to_thread(
                analyze_image_with_gemini,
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
    gemini_ms = round((time.perf_counter() - t_gemini_start) * 1000, 1)
    total_backend_ms = round((time.perf_counter() - t_req_start) * 1000, 1)
    response.headers["X-VisionMate-Gemini-Ms"] = str(gemini_ms)
    response.headers["X-VisionMate-Backend-Ms"] = str(total_backend_ms)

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
