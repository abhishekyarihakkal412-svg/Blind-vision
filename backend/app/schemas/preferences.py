"""Pydantic schemas for user accessibility preferences."""

from typing import Literal

from pydantic import BaseModel

from app.utils.language import SupportedLanguage


class PreferencesPayload(BaseModel):
    theme_mode: Literal["dark", "light", "system"] = "dark"
    high_contrast: bool = False
    font_scale: Literal[1, 1.2, 1.4, 1.6] = 1
    voice_feedback_enabled: bool = True
    speech_rate: Literal[0.75, 1, 1.25, 1.75, 2] = 1.25
    haptic_feedback_enabled: bool = True
    reduce_motion: bool = False
    language: SupportedLanguage = "en"


class PreferencesResponse(PreferencesPayload):
    user_id: str
    updated_at: str

