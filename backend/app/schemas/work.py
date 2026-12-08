"""Pydantic schemas for resume builder, email drafting, and tasks."""

from typing import Literal, Optional

from pydantic import BaseModel, Field

from app.utils.language import SupportedLanguage


class ResumeRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    target_role: str = Field(..., min_length=2, max_length=120)
    email: str = ""
    phone: str = ""
    summary: str = ""
    skills: str = ""
    experience: str = ""
    education: str = ""
    language: SupportedLanguage = "en"


class ResumeResponse(BaseModel):
    formatted_text: str
    used_ai: bool


class EmailDraftRequest(BaseModel):
    recipient: str = ""
    subject: str = ""
    purpose: str = Field(..., min_length=2, max_length=2000)
    tone: Literal["formal", "friendly", "concise"] = "formal"
    sender_name: Optional[str] = None
    language: SupportedLanguage = "en"


class EmailDraftResponse(BaseModel):
    subject: str
    body: str
    requires_confirmation: bool = True
    used_ai: bool


class TaskCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=240)
    notes: Optional[str] = Field(default=None, max_length=1000)
    priority: Literal["high", "medium", "low"] = "medium"


class TaskUpdateRequest(BaseModel):
    completed: Optional[bool] = None
    title: Optional[str] = Field(default=None, min_length=1, max_length=240)
    priority: Optional[Literal["high", "medium", "low"]] = None


class TaskOut(BaseModel):
    id: str
    title: str
    notes: Optional[str] = None
    priority: Literal["high", "medium", "low"]
    completed: bool
    created_at: str

