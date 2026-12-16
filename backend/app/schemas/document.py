"""Pydantic schemas for document upload, structured extraction, and Q&A."""

from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from app.utils.language import SupportedLanguage


class DocumentUploadResponse(BaseModel):
    document_id: str
    file_name: str
    mime_type: str
    size_bytes: int
    created_at: str


class DocumentListItem(BaseModel):
    document_id: str
    file_name: str
    mime_type: str
    size_bytes: int
    page_count: Optional[int] = None
    created_at: str


class DocumentPageItem(BaseModel):
    page_number: int
    text: str
    exact_content: str = ""
    summary: str = ""
    main_topic: str = ""
    key_points: List[str] = Field(default_factory=list)
    headings: List[str] = Field(default_factory=list)
    paragraphs: List[str] = Field(default_factory=list)
    tables: List[str] = Field(default_factory=list)


class DocumentReadRequest(BaseModel):
    document_id: str = Field(..., min_length=1)
    language: SupportedLanguage = "en"


class DocumentReadResponse(BaseModel):
    document_id: str
    document_name: str = ""
    file_name: str
    extraction_method: Literal[
        "pdf-text", "tesseract-ocr", "gemini-ocr", "plain-text"
    ]
    extracted_text: str
    summary: str
    key_points: List[str]
    uncertainty_note: str
    total_pages: int = 1
    page_count: int = 1
    pages: List[DocumentPageItem] = Field(default_factory=list)
    headings: List[str] = Field(default_factory=list)
    tables: List[str] = Field(default_factory=list)
    was_truncated: bool = False


class DocumentAskRequest(BaseModel):
    document_id: str = Field(..., min_length=1)
    question: str = Field(..., min_length=1, max_length=1000)
    language: SupportedLanguage = "en"


class DocumentAskResponse(BaseModel):
    document_id: str
    question: str
    answer: str
    confidence_note: str
