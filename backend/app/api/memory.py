"""Authenticated VisionMate Smart Memory REST API endpoints."""

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.deps import get_current_user, get_db
from app.schemas.memory import (
    MemoryBulkDeleteRequest,
    MemoryBulkDeleteResponse,
    MemoryCreateRequest,
    MemoryDateFilter,
    MemoryExtractRequest,
    MemoryExtractResponse,
    MemoryOut,
    MemorySearchRequest,
    MemorySearchResponse,
    MemorySyncRequest,
    MemorySyncResponse,
    MemoryUpdateRequest,
)
from app.services.memory_service import (
    create_memory,
    delete_memories_by_filter,
    delete_memory,
    extract_memory_from_utterance,
    get_memory_by_id,
    list_memories,
    search_memories,
    sync_memories,
    update_memory,
)

router = APIRouter(prefix="/api/memory", tags=["Smart Memory"])


@router.post("/extract", response_model=MemoryExtractResponse)
async def memory_extract(
    payload: MemoryExtractRequest,
    _: dict = Depends(get_current_user),
) -> MemoryExtractResponse:
    """Extract structured title, factual content, category, and keywords from voice text."""
    return extract_memory_from_utterance(payload.utterance, payload.language)


@router.post("/create", response_model=MemoryOut, status_code=status.HTTP_201_CREATED)
async def memory_create(
    payload: MemoryCreateRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> MemoryOut:
    """Save a new personal memory isolated to the authenticated user."""
    return await create_memory(db, current_user["id"], payload)


@router.get("/list", response_model=List[MemoryOut])
async def memory_list(
    category: Optional[str] = Query(default=None),
    important_only: bool = Query(default=False),
    date_filter: MemoryDateFilter = Query(default="all"),
    limit: int = Query(default=50, ge=1, le=200),
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> List[MemoryOut]:
    """List saved memories for the authenticated user, sorted by recently updated."""
    return await list_memories(
        db=db,
        user_id=current_user["id"],
        category=category,
        important_only=important_only,
        date_filter=date_filter,
        limit=limit,
    )


@router.post("/search", response_model=MemorySearchResponse)
async def memory_search(
    payload: MemorySearchRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> MemorySearchResponse:
    """Search the authenticated user's saved memories with hybrid retrieval."""
    return await search_memories(db, current_user["id"], payload)


@router.post("/sync", response_model=MemorySyncResponse)
async def memory_sync(
    payload: MemorySyncRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> MemorySyncResponse:
    """Sync offline-cached memories without overwriting newer server records."""
    memories, synced_count, skipped_older_count = await sync_memories(
        db, current_user["id"], payload.memories
    )
    return MemorySyncResponse(
        memories=memories,
        synced_count=synced_count,
        skipped_older_count=skipped_older_count,
    )


@router.post("/delete-by-filter", response_model=MemoryBulkDeleteResponse)
async def memory_bulk_delete(
    payload: MemoryBulkDeleteRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> MemoryBulkDeleteResponse:
    """Delete multiple memories for the authenticated user by date filter or ID list."""
    deleted = await delete_memories_by_filter(db, current_user["id"], payload)
    return MemoryBulkDeleteResponse(deleted_count=deleted)


@router.get("/{memory_id}", response_model=MemoryOut)
async def memory_get(
    memory_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> MemoryOut:
    """Retrieve a single memory owned by the authenticated user."""
    item = await get_memory_by_id(db, current_user["id"], memory_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Memory not found.",
        )
    return item


@router.put("/{memory_id}", response_model=MemoryOut)
async def memory_update(
    memory_id: str,
    payload: MemoryUpdateRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> MemoryOut:
    """Update a memory owned by the authenticated user."""
    updated = await update_memory(db, current_user["id"], memory_id, payload)
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Memory not found.",
        )
    return updated


@router.delete("/{memory_id}", status_code=status.HTTP_204_NO_CONTENT)
async def memory_delete(
    memory_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> None:
    """Delete a memory owned by the authenticated user."""
    deleted = await delete_memory(db, current_user["id"], memory_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Memory not found.",
        )
