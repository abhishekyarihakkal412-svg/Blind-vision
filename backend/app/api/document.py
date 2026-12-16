"""Document upload, OCR/PDF extraction, and document Q&A endpoints."""

import base64
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.deps import get_db, get_optional_user
from app.core.config import get_settings
from app.models.collections import DOCUMENTS_COLLECTION, utc_now_iso
from app.schemas.document import (
    DocumentAskRequest,
    DocumentAskResponse,
    DocumentListItem,
    DocumentReadRequest,
    DocumentReadResponse,
    DocumentUploadResponse,
)
from app.services.gemini_service import summarize_and_answer_document
from app.services.ocr_service import (
    extract_structured_document,
    extract_text_from_document,
)

router = APIRouter(prefix="/api/document", tags=["Document Assistant"])


@router.get("", response_model=List[DocumentListItem])
async def list_documents(
    current_user: Optional[dict] = Depends(get_optional_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> List[DocumentListItem]:
    """List recently uploaded documents so blind users can reopen them by voice."""
    query = (
        {"user_id": {"$in": [current_user["id"], "guest"]}}
        if current_user
        else {"user_id": "guest"}
    )
    cursor = db[DOCUMENTS_COLLECTION].find(query)
    docs = await cursor.to_list(length=25)
    docs.sort(key=lambda d: d.get("created_at", ""), reverse=True)
    return [
        DocumentListItem(
            document_id=d["id"],
            file_name=d.get("file_name", "Document"),
            mime_type=d.get("mime_type", "application/octet-stream"),
            size_bytes=int(d.get("size_bytes", 0)),
            page_count=d.get("page_count"),
            created_at=d.get("created_at", ""),
        )
        for d in docs
    ]


@router.post(
    "/upload",
    response_model=DocumentUploadResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_document(
    file: UploadFile = File(...),
    language: str = Form(default="en"),
    current_user: Optional[dict] = Depends(get_optional_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> DocumentUploadResponse:
    """Upload a PDF, image, or text document and store metadata/content for reading."""
    settings = get_settings()
    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(file_bytes) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Document exceeds the 10 MB upload limit.",
        )

    doc_id = f"doc_{uuid.uuid4().hex[:12]}"
    now = utc_now_iso()
    user_id = current_user["id"] if current_user else "guest"
    file_name = file.filename or f"document_{doc_id}"
    mime_type = file.content_type or "application/octet-stream"

    await db[DOCUMENTS_COLLECTION].insert_one(
        {
            "id": doc_id,
            "user_id": user_id,
            "file_name": file_name,
            "mime_type": mime_type,
            "size_bytes": len(file_bytes),
            "language": language,
            "content_b64": base64.b64encode(file_bytes).decode("ascii"),
            "extracted_text": None,
            "created_at": now,
        }
    )

    return DocumentUploadResponse(
        document_id=doc_id,
        file_name=file_name,
        mime_type=mime_type,
        size_bytes=len(file_bytes),
        created_at=now,
    )


@router.post("/read", response_model=DocumentReadResponse)
async def read_document(
    payload: DocumentReadRequest,
    current_user: Optional[dict] = Depends(get_optional_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> DocumentReadResponse:
    """Extract text (PDF / Tesseract OCR / plain text) and summarize the document."""
    doc = await db[DOCUMENTS_COLLECTION].find_one({"id": payload.document_id})
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    if current_user and doc["user_id"] not in (current_user["id"], "guest"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have access to this document.",
        )

    file_bytes = base64.b64decode(doc["content_b64"])
    try:
        structured = extract_structured_document(
            file_bytes=file_bytes,
            file_name=doc["file_name"],
            mime_type=doc["mime_type"],
            language=payload.language,
        )
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unable to read this document format ({type(exc).__name__}). Try uploading a clear PDF, text file, or page image.",
        )

    method = structured["method"]
    extracted_text = str(structured["extracted_text"])
    pages = structured["pages"]
    page_count = int(structured["page_count"])
    headings = list(structured["headings"])
    tables = list(structured["tables"])
    was_truncated = len(extracted_text) > 18000

    summary, key_points, _, _ = summarize_and_answer_document(
        extracted_text=extracted_text,
        language=payload.language,
    )

    enriched_pages = []
    for idx, page in enumerate(pages):
        page_dict = dict(page) if isinstance(page, dict) else page.model_dump()
        page_text = str(page_dict.get("text", ""))
        page_headings = list(page_dict.get("headings") or [])
        if not page_text.strip():
            p_summary = "No readable text could be extracted from this page."
            p_points: List[str] = []
        elif len(pages) == 1:
            p_summary = summary
            p_points = list(key_points)
        elif idx < 15:
            p_summary, p_points, _, _ = summarize_and_answer_document(
                extracted_text=page_text,
                language=payload.language,
            )
        else:
            # For very large documents beyond 15 pages, build a fast extractive summary
            first_sentences = [s.strip() for s in page_text.replace("\n", " ").split(".") if s.strip()]
            p_summary = ". ".join(first_sentences[:2]) + ("." if first_sentences else "")
            p_points = first_sentences[:3]

        main_topic = (
            page_headings[0]
            if page_headings
            else (p_points[0][:80] if p_points else f"Page {page_dict.get('page_number', idx + 1)}")
        )
        page_dict["exact_content"] = page_text
        page_dict["summary"] = p_summary
        page_dict["main_topic"] = main_topic
        page_dict["key_points"] = p_points
        enriched_pages.append(page_dict)

    await db[DOCUMENTS_COLLECTION].update_one(
        {"id": payload.document_id},
        {
            "$set": {
                "extracted_text": extracted_text,
                "summary": summary,
                "page_count": page_count,
            }
        },
    )

    truncation_warning = (
        " Note: This long document was summarized from the first 18,000 characters; use page-by-page reading for the full text."
        if was_truncated
        else ""
    )

    return DocumentReadResponse(
        document_id=doc["id"],
        document_name=doc["file_name"],
        file_name=doc["file_name"],
        extraction_method=method,
        extracted_text=extracted_text,
        summary=summary,
        key_points=key_points,
        uncertainty_note=(
            "OCR and AI summaries may misread faded print, handwriting, or complex tables. "
            "Always verify critical names, amounts, and dates." + truncation_warning
        ),
        total_pages=page_count,
        page_count=page_count,
        pages=enriched_pages,
        headings=headings,
        tables=tables,
        was_truncated=was_truncated,
    )


@router.post("/ask", response_model=DocumentAskResponse)
async def ask_document(
    payload: DocumentAskRequest,
    current_user: Optional[dict] = Depends(get_optional_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> DocumentAskResponse:
    """Answer a user question grounded in the extracted document text."""
    doc = await db[DOCUMENTS_COLLECTION].find_one({"id": payload.document_id})
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )
    if current_user and doc["user_id"] not in (current_user["id"], "guest"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have access to this document.",
        )

    extracted_text = doc.get("extracted_text")
    if not extracted_text:
        file_bytes = base64.b64decode(doc["content_b64"])
        try:
            _, extracted_text = extract_text_from_document(
                file_bytes=file_bytes,
                file_name=doc["file_name"],
                mime_type=doc["mime_type"],
                language=payload.language,
            )
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Unable to extract text from document: {exc}",
            )
        await db[DOCUMENTS_COLLECTION].update_one(
            {"id": payload.document_id},
            {"$set": {"extracted_text": extracted_text}},
        )

    _, _, answer, used_ai = summarize_and_answer_document(
        extracted_text=extracted_text,
        language=payload.language,
        question=payload.question,
    )

    return DocumentAskResponse(
        document_id=doc["id"],
        question=payload.question,
        answer=answer or "No answer could be generated from this document.",
        confidence_note=(
            "Answer generated from extracted document text via Gemini. Verify important details directly."
            if used_ai
            else "Matched from extracted document text locally. Verify surrounding context."
        ),
    )


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    document_id: str,
    current_user: Optional[dict] = Depends(get_optional_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> None:
    """Delete an uploaded document from MongoDB."""
    query = {"id": document_id}
    if current_user:
        query["user_id"] = current_user["id"]
    res = await db[DOCUMENTS_COLLECTION].delete_one(query)
    if res.deleted_count == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

