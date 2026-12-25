"""Pydantic schemas for Emergency Contacts, SOS Preferences, and Live Location Sharing."""

from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from app.utils.language import SupportedLanguage


class EmergencyContactIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    phone: str = Field(..., min_length=3, max_length=40)
    relationship: str = Field(default="Family", max_length=60)
    priority: Literal["primary", "secondary", "other"] = "other"
    email: Optional[str] = Field(default=None, max_length=160)
    source: Literal["manual", "device"] = "manual"


class EmergencyContactOut(EmergencyContactIn):
    id: str
    created_at: str


class EmergencyContactsSyncRequest(BaseModel):
    contacts: List[EmergencyContactIn] = Field(default_factory=list, max_length=25)


class EmergencyPreferencesPayload(BaseModel):
    location_sharing_consent: bool = False
    share_duration_minutes: Literal[15, 30, 60] = 30
    require_voice_confirmation: bool = True
    allow_direct_sos_button: bool = False
    custom_message: str = Field(
        default="I need urgent assistance. Please check my live location and contact me.",
        max_length=300,
    )


class EmergencyPreferencesResponse(EmergencyPreferencesPayload):
    user_id: str
    updated_at: str


class SosStartRequest(BaseModel):
    latitude: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    location_available: bool = True
    accuracy_meters: Optional[float] = Field(default=None, ge=0.0)
    duration_minutes: Literal[15, 30, 60] = 30
    consent_confirmed: bool = False
    language: SupportedLanguage = "en"
    custom_message: Optional[str] = Field(default=None, max_length=300)
    event_id: Optional[str] = Field(default=None, max_length=120)


class SosLocationUpdateRequest(BaseModel):
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    accuracy_meters: Optional[float] = Field(default=None, ge=0.0)


class SosSessionResponse(BaseModel):
    session_id: str
    event_id: Optional[str] = None
    is_active: bool
    started_at: str
    expires_at: str
    remaining_seconds: int
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    accuracy_meters: Optional[float] = None
    map_url: str
    alert_message: str
    notified_contacts: List[EmergencyContactOut] = Field(default_factory=list)
    server_delivery_status: Literal[
        "not_configured", "accepted", "failed", "unknown", "delivered"
    ] = "not_configured"
    server_delivery_detail: str = ""
    last_updated_at: str


class SosTestResponse(BaseModel):
    ready: bool
    contacts_count: int
    consent_granted: bool
    summary: str
