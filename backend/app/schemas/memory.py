"""Pydantic schemas for VisionMate Smart Memory notes, extraction, search, and sync."""

from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from app.utils.language import SupportedLanguage

STANDARD_MEMORY_CATEGORIES = (
    "Contacts and Phone Numbers",
    "Addresses and Locations",
    "Education and Study Notes",
    "Work and Professional Information",
    "Tasks and Reminders",
    "Personal Information",
    "Important Documents",
    "General Notes",
)

MemoryDateFilter = Literal["all", "today", "yesterday", "last_week", "last_month"]


class MemoryCreateRequest(BaseModel):
    title: str = Field(default="", max_length=160)
    content: str = Field(..., min_length=1, max_length=4000)
    category: str = Field(default="General Notes", min_length=1, max_length=80)
    keywords: List[str] = Field(default_factory=list, max_length=25)
    is_important: bool = False
    language: SupportedLanguage = "en"
    raw_utterance: Optional[str] = Field(default=None, max_length=4000)
    memory_id: Optional[str] = Field(default=None, max_length=64)
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class MemoryUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=160)
    content: Optional[str] = Field(default=None, min_length=1, max_length=4000)
    category: Optional[str] = Field(default=None, min_length=1, max_length=80)
    keywords: Optional[List[str]] = Field(default=None, max_length=25)
    is_important: Optional[bool] = None
    language: Optional[SupportedLanguage] = None
    updated_at: Optional[str] = None


class MemoryOut(BaseModel):
    memory_id: str
    user_id: str
    title: str
    content: str
    category: str
    keywords: List[str] = Field(default_factory=list)
    is_important: bool = False
    language: SupportedLanguage = "en"
    created_at: str
    updated_at: str


class MemoryExtractRequest(BaseModel):
    utterance: str = Field(..., min_length=1, max_length=4000)
    language: SupportedLanguage = "en"


class MemoryExtractResponse(BaseModel):
    title: str
    content: str
    category: str
    keywords: List[str] = Field(default_factory=list)
    is_important: bool = False
    used_ai: bool = False


class MemorySearchRequest(BaseModel):
    query: str = Field(default="", max_length=1000)
    category: Optional[str] = Field(default=None, max_length=80)
    date_filter: MemoryDateFilter = "all"
    important_only: bool = False
    language: SupportedLanguage = "en"
    limit: int = Field(default=10, ge=1, le=50)


class MemorySearchMatch(BaseModel):
    memory: MemoryOut
    score: float


class MemorySearchResponse(BaseModel):
    matches: List[MemorySearchMatch] = Field(default_factory=list)
    answer_text: str
    multiple_matches: bool = False
    clarification_prompt: Optional[str] = None
    used_ai: bool = False


class MemoryBulkDeleteRequest(BaseModel):
    date_filter: Optional[MemoryDateFilter] = None
    memory_ids: Optional[List[str]] = None


class MemoryBulkDeleteResponse(BaseModel):
    deleted_count: int


class MemorySyncRequest(BaseModel):
    memories: List[MemoryCreateRequest] = Field(default_factory=list, max_length=200)


class MemorySyncResponse(BaseModel):
    memories: List[MemoryOut]
    synced_count: int
    skipped_older_count: int
