"""Pydantic schemas for contextual voice/text chat and command routing."""

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

from app.utils.language import SupportedLanguage


class ChatTurnInput(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(..., min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    language: SupportedLanguage = "en"
    conversation_id: Optional[str] = None
    history: List[ChatTurnInput] = Field(default_factory=list)


class ChatResponse(BaseModel):
    conversation_id: str
    reply: str
    language: SupportedLanguage
    used_ai: bool


class CommandRequest(BaseModel):
    command: str = Field(..., min_length=1, max_length=1000)
    language: SupportedLanguage = "en"
    conversation_id: Optional[str] = None
    last_intent: Optional[str] = None
    current_screen: Optional[str] = None
    context: Optional[Dict[str, Any]] = None


class CommandResponse(BaseModel):
    intent: str
    response_text: str
    target_route: Optional[str] = None
    action_type: Optional[str] = None
    conversation_id: Optional[str] = None
    params: Dict[str, Any] = Field(default_factory=dict)
    requires_confirmation: bool = False
    confidence: float = 1.0
    used_ai: bool = False


class ConversationMessageOut(BaseModel):
    id: str
    role: Literal["user", "assistant"]
    text: str
    timestamp: str


class ConversationOut(BaseModel):
    id: str
    title: str
    source: str
    language: SupportedLanguage
    messages: List[ConversationMessageOut]
    updated_at: str

