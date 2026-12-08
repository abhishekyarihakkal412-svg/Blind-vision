"""Contextual assistant chat, command routing, and conversation history endpoints."""

import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.deps import get_current_user, get_db, get_optional_user
from app.models.collections import CONVERSATIONS_COLLECTION, utc_now_iso
from app.schemas.assistant import (
    ChatRequest,
    ChatResponse,
    CommandRequest,
    CommandResponse,
    ConversationOut,
)
from app.services.command_service import classify_voice_command
from app.services.gemini_service import generate_chat_reply

router = APIRouter(tags=["Assistant & History"])


async def _append_conversation(
    db: AsyncIOMotorDatabase,
    user_id: str,
    conversation_id: Optional[str],
    title: str,
    source: str,
    language: str,
    user_text: str,
    assistant_text: str,
) -> str:
    now = utc_now_iso()
    conv_id = conversation_id or f"conv_{uuid.uuid4().hex[:12]}"
    new_messages = [
        {"id": f"msg_u_{uuid.uuid4().hex[:8]}", "role": "user", "text": user_text, "timestamp": now},
        {
            "id": f"msg_a_{uuid.uuid4().hex[:8]}",
            "role": "assistant",
            "text": assistant_text,
            "timestamp": now,
        },
    ]

    existing = await db[CONVERSATIONS_COLLECTION].find_one(
        {"id": conv_id, "user_id": user_id}
    )
    if existing:
        updated_messages = list(existing.get("messages", [])) + new_messages
        await db[CONVERSATIONS_COLLECTION].update_one(
            {"id": conv_id, "user_id": user_id},
            {
                "$set": {
                    "messages": updated_messages,
                    "language": language,
                    "updated_at": now,
                }
            },
        )
    else:
        await db[CONVERSATIONS_COLLECTION].insert_one(
            {
                "id": conv_id,
                "user_id": user_id,
                "title": title[:60] or "VisionMate Conversation",
                "source": source,
                "language": language,
                "messages": new_messages,
                "updated_at": now,
            }
        )
    return conv_id


@router.post("/api/assistant/chat", response_model=ChatResponse)
async def assistant_chat(
    payload: ChatRequest,
    current_user: Optional[dict] = Depends(get_optional_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> ChatResponse:
    """Process a conversational message with Gemini and save to conversation history."""
    reply, used_ai = generate_chat_reply(
        message=payload.message,
        language=payload.language,
        history=payload.history,
    )
    user_id = current_user["id"] if current_user else "guest"
    conv_id = await _append_conversation(
        db=db,
        user_id=user_id,
        conversation_id=payload.conversation_id,
        title=payload.message,
        source="voice",
        language=payload.language,
        user_text=payload.message,
        assistant_text=reply,
    )
    return ChatResponse(
        conversation_id=conv_id,
        reply=reply,
        language=payload.language,
        used_ai=used_ai,
    )


@router.post("/api/assistant/command", response_model=CommandResponse)
async def assistant_command(
    payload: CommandRequest,
    current_user: Optional[dict] = Depends(get_optional_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> CommandResponse:
    """Classify a voice command and optionally persist the interaction."""
    result = classify_voice_command(
        command=payload.command,
        language=payload.language,
        last_intent=payload.last_intent,
        current_screen=payload.current_screen,
        context=payload.context,
    )
    user_id = current_user["id"] if current_user else "guest"
    conv_id = await _append_conversation(
        db=db,
        user_id=user_id,
        conversation_id=payload.conversation_id,
        title=payload.command,
        source="voice",
        language=payload.language,
        user_text=payload.command,
        assistant_text=result.response_text,
    )
    result.conversation_id = conv_id
    return result


@router.get("/api/conversations", response_model=List[ConversationOut])
async def list_conversations(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> List[ConversationOut]:
    """List saved conversations for the authenticated user."""
    cursor = db[CONVERSATIONS_COLLECTION].find({"user_id": current_user["id"]})
    docs = await cursor.to_list(length=100)
    docs.sort(key=lambda d: d.get("updated_at", ""), reverse=True)
    return [
        ConversationOut(
            id=d["id"],
            title=d.get("title", "Conversation"),
            source=d.get("source", "voice"),
            language=d.get("language", "en"),
            messages=d.get("messages", []),
            updated_at=d.get("updated_at", ""),
        )
        for d in docs
    ]


@router.delete(
    "/api/conversations/{conversation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_conversation(
    conversation_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> None:
    """Delete a single conversation owned by the authenticated user."""
    res = await db[CONVERSATIONS_COLLECTION].delete_one(
        {"id": conversation_id, "user_id": current_user["id"]}
    )
    if res.deleted_count == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )


@router.delete("/api/conversations", status_code=status.HTTP_204_NO_CONTENT)
async def clear_conversations(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> None:
    """Delete all saved conversations for the authenticated user."""
    await db[CONVERSATIONS_COLLECTION].delete_many({"user_id": current_user["id"]})

