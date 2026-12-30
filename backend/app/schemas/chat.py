"""Chat and conversation Pydantic schemas."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class StudyModeSchema(BaseModel):
    id: str
    label: str
    description: str


class MessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    conversation_id: int
    role: Literal["system", "user", "assistant"]
    content: str
    model: str | None = None
    provider: str | None = None
    study_mode: str | None = None
    created_at: datetime


class ConversationSummaryResponse(BaseModel):
    id: int
    title: str
    provider: str
    model: str
    study_mode: str
    message_count: int
    last_message_preview: str | None = None
    created_at: datetime
    updated_at: datetime


class ConversationDetailResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    provider: str
    model: str
    study_mode: str
    created_at: datetime
    updated_at: datetime
    messages: list[MessageResponse] = Field(default_factory=list)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=12000)
    conversation_id: int | None = Field(default=None, ge=1)
    model: str | None = Field(default=None, max_length=120)
    provider: Literal["auto", "ollama", "gemini", "groq", "openrouter"] | None = Field(default=None)
    study_mode: str = Field(default="standard", max_length=40)
    temperature: float = Field(default=0.7, ge=0.0, le=2.0)


class ChatCompletionResponse(BaseModel):
    conversation_id: int
    conversation_title: str
    provider: str
    execution_mode: Literal["local", "cloud"]
    model: str
    study_mode: str
    user_message: MessageResponse
    assistant_message: MessageResponse


from app.schemas.document import DocumentResponse


class DashboardStatsResponse(BaseModel):
    total_conversations: int
    total_messages: int
    total_documents: int = 0
    completed_quizzes: int = 0
    recent_conversations: list[ConversationSummaryResponse] = Field(default_factory=list)
    recent_documents: list[DocumentResponse] = Field(default_factory=list)
