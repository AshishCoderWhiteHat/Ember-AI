"""Pydantic schemas for document upload, listing, and RAG Q&A."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

AnswerMode = Literal["hybrid", "strict"]


class DocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    filename: str
    file_type: str
    file_size_bytes: int
    page_count: int
    unit_label: str
    chunk_count: int
    embedding_model: str | None = None
    status: str
    error_message: str | None = None
    created_at: datetime


class DocumentConfigResponse(BaseModel):
    supported_extensions: list[str]
    max_file_size_mb: int
    embedding_model: str | None = None
    embedding_available: bool
    embedding_error: str | None = None
    total_indexed_chunks: int = 0


class SourceCitationSchema(BaseModel):
    document_id: int
    filename: str
    file_type: str
    unit_label: str
    unit_number: int
    chunk_index: int
    score: float
    excerpt: str


class DocumentAskRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=6000)
    model: str | None = Field(default=None, max_length=120)
    provider: str | None = Field(default=None, max_length=30)
    document_ids: list[int] | None = Field(default=None)
    answer_mode: AnswerMode = Field(default="hybrid")
    top_k: int = Field(default=5, ge=1, le=12)
    temperature: float = Field(default=0.3, ge=0.0, le=1.5)


class DocumentAskResponse(BaseModel):
    question: str
    answer: str
    model: str
    provider: str = "ollama"
    execution_mode: str = "local"
    answer_mode: AnswerMode = "hybrid"
    found_relevant_context: bool
    used_general_knowledge: bool = False
    sources: list[SourceCitationSchema] = Field(default_factory=list)
