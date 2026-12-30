"""Abstract base class and common types for all EMBER AI providers."""

from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Literal


ExecutionMode = Literal["local", "cloud"]


class ProviderError(Exception):
    """Base exception for AI provider failures."""

    def __init__(self, message: str, *, status_code: int = 502, code: str = "provider_error"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class ProviderUnavailableError(ProviderError):
    """Raised when a provider service cannot be reached."""

    def __init__(self, message: str):
        super().__init__(message, status_code=503, code="provider_unavailable")


class ModelNotFoundError(ProviderError):
    """Raised when the requested model is not available on the provider."""

    def __init__(self, message: str):
        super().__init__(message, status_code=404, code="model_not_found")


@dataclass(frozen=True)
class ModelInfo:
    """Normalized metadata for a model exposed by any provider."""

    name: str
    provider: str
    size_bytes: int | None = None
    parameter_size: str | None = None
    quantization_level: str | None = None
    family: str | None = None
    modified_at: str | None = None
    is_embedding_model: bool = False
    details: dict = field(default_factory=dict)


@dataclass(frozen=True)
class ProviderStatus:
    """Live health and availability state reported by a provider."""

    provider: str
    execution_mode: ExecutionMode
    available: bool
    base_url: str | None = None
    version: str | None = None
    models_count: int = 0
    error: str | None = None


@dataclass(frozen=True)
class ChatMessageInput:
    """Single message passed to a provider chat call."""

    role: Literal["system", "user", "assistant"]
    content: str


class BaseAIProvider(ABC):
    """Common interface implemented by Ollama and future cloud providers (e.g., Gemini)."""

    name: str
    execution_mode: ExecutionMode

    @abstractmethod
    async def check_status(self) -> ProviderStatus:
        """Return live availability status for this provider."""

    @abstractmethod
    async def list_models(self) -> list[ModelInfo]:
        """Return available models from this provider."""

    @abstractmethod
    async def chat(
        self,
        *,
        model: str,
        messages: list[ChatMessageInput],
        temperature: float = 0.7,
    ) -> str:
        """Generate a complete chat response."""

    @abstractmethod
    def stream_chat(
        self,
        *,
        model: str,
        messages: list[ChatMessageInput],
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        """Stream response text chunks as they are produced."""
