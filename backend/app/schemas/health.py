"""Health check and Ollama provider status schemas."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class OllamaModelSchema(BaseModel):
    name: str
    provider: str = "ollama"
    size_bytes: int | None = None
    parameter_size: str | None = None
    quantization_level: str | None = None
    family: str | None = None
    modified_at: str | None = None
    is_embedding_model: bool = False


class ProviderStatusSchema(BaseModel):
    provider: str
    execution_mode: Literal["local", "cloud"]
    available: bool
    base_url: str | None = None
    version: str | None = None
    models_count: int = 0
    default_model: str | None = None
    error: str | None = None


class OllamaModelsResponse(BaseModel):
    available: bool
    base_url: str
    default_model: str | None = None
    models: list[OllamaModelSchema] = Field(default_factory=list)
    error: str | None = None


class HealthResponse(BaseModel):
    status: Literal["healthy", "degraded"]
    app_name: str
    tagline: str
    version: str
    phase: str
    database_connected: bool
    ollama: ProviderStatusSchema
    timestamp: datetime
