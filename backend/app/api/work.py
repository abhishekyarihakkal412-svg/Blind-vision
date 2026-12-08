"""Professional Work Assistant endpoints: resume builder, email drafts, and tasks."""

import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.deps import get_current_user, get_db, get_optional_user
from app.models.collections import TASKS_COLLECTION, utc_now_iso
from app.schemas.work import (
    EmailDraftRequest,
    EmailDraftResponse,
    ResumeRequest,
    ResumeResponse,
    TaskCreateRequest,
    TaskOut,
    TaskUpdateRequest,
)
from app.services.gemini_service import generate_email_text, generate_resume_text

router = APIRouter(prefix="/api/work", tags=["Work Assistant"])


@router.post("/resume", response_model=ResumeResponse)
async def create_resume(
    payload: ResumeRequest,
    _: Optional[dict] = Depends(get_optional_user),
) -> ResumeResponse:
    """Generate a structured resume from user-supplied information."""
    text, used_ai = generate_resume_text(payload)
    return ResumeResponse(formatted_text=text, used_ai=used_ai)


@router.post("/email/draft", response_model=EmailDraftResponse)
async def draft_email(
    payload: EmailDraftRequest,
    _: Optional[dict] = Depends(get_optional_user),
) -> EmailDraftResponse:
    """Draft a professional email (never sent automatically)."""
    subject, body, used_ai = generate_email_text(payload)
    return EmailDraftResponse(
        subject=subject,
        body=body,
        requires_confirmation=True,
        used_ai=used_ai,
    )


@router.get("/tasks", response_model=List[TaskOut])
async def list_tasks(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> List[TaskOut]:
    """List personal work tasks for the authenticated user."""
    docs = await db[TASKS_COLLECTION].find({"user_id": current_user["id"]}).to_list(
        length=200
    )
    docs.sort(key=lambda d: d.get("created_at", ""), reverse=True)
    return [
        TaskOut(
            id=d["id"],
            title=d["title"],
            notes=d.get("notes"),
            priority=d.get("priority", "medium"),
            completed=bool(d.get("completed", False)),
            created_at=d["created_at"],
        )
        for d in docs
    ]


@router.post("/tasks", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
async def create_task(
    payload: TaskCreateRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> TaskOut:
    """Create a new personal task in MongoDB."""
    now = utc_now_iso()
    task_doc = {
        "id": f"tsk_{uuid.uuid4().hex[:12]}",
        "user_id": current_user["id"],
        "title": payload.title.strip(),
        "notes": payload.notes.strip() if payload.notes else None,
        "priority": payload.priority,
        "completed": False,
        "created_at": now,
    }
    await db[TASKS_COLLECTION].insert_one(task_doc)
    return TaskOut(**{k: v for k, v in task_doc.items() if k != "user_id" and k != "_id"})


@router.patch("/tasks/{task_id}", response_model=TaskOut)
async def update_task(
    task_id: str,
    payload: TaskUpdateRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> TaskOut:
    """Update a task's completion status, title, or priority."""
    existing = await db[TASKS_COLLECTION].find_one(
        {"id": task_id, "user_id": current_user["id"]}
    )
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found.",
        )

    updates = {}
    if payload.completed is not None:
        updates["completed"] = payload.completed
    if payload.title is not None:
        updates["title"] = payload.title.strip()
    if payload.priority is not None:
        updates["priority"] = payload.priority

    if updates:
        await db[TASKS_COLLECTION].update_one(
            {"id": task_id, "user_id": current_user["id"]},
            {"$set": updates},
        )
        existing.update(updates)

    return TaskOut(
        id=existing["id"],
        title=existing["title"],
        notes=existing.get("notes"),
        priority=existing.get("priority", "medium"),
        completed=bool(existing.get("completed", False)),
        created_at=existing["created_at"],
    )


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(
    task_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> None:
    """Delete a task owned by the authenticated user."""
    res = await db[TASKS_COLLECTION].delete_one(
        {"id": task_id, "user_id": current_user["id"]}
    )
    if res.deleted_count == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found.",
        )

