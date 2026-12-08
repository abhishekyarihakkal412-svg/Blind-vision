"""Pydantic schemas for AI Vision image understanding."""

from typing import Literal, Optional

from pydantic import BaseModel


class VisionAnalyzeResponse(BaseModel):
    description: str
    detected_text: Optional[str] = None
    confidence: Literal["high", "moderate", "low"]
    uncertainty_note: str
    used_ai: bool

