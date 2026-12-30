"""Live Ollama status and model discovery endpoints."""

from fastapi import APIRouter

from app.ai.base_provider import ProviderError
from app.ai.ollama_provider import OllamaProvider, select_default_chat_model
from app.core.config import get_settings
from app.schemas.health import (
    OllamaModelSchema,
    OllamaModelsResponse,
    ProviderStatusSchema,
)

router = APIRouter(prefix="/ollama", tags=["ollama"])


@router.get("/status", response_model=ProviderStatusSchema)
async def ollama_status() -> ProviderStatusSchema:
    settings = get_settings()
    provider = OllamaProvider()
    try:
        models = await provider.list_models()
        version = await provider.get_version()
        return ProviderStatusSchema(
            provider=provider.name,
            execution_mode=provider.execution_mode,
            available=True,
            base_url=provider.base_url,
            version=version,
            models_count=len(models),
            default_model=select_default_chat_model(models, settings.OLLAMA_DEFAULT_MODEL),
            error=None,
        )
    except ProviderError as exc:
        return ProviderStatusSchema(
            provider=provider.name,
            execution_mode=provider.execution_mode,
            available=False,
            base_url=provider.base_url,
            version=None,
            models_count=0,
            default_model=None,
            error=exc.message,
        )


@router.get("/models", response_model=OllamaModelsResponse)
async def list_ollama_models() -> OllamaModelsResponse:
    settings = get_settings()
    provider = OllamaProvider()
    try:
        models = await provider.list_models()
        return OllamaModelsResponse(
            available=True,
            base_url=provider.base_url,
            default_model=select_default_chat_model(models, settings.OLLAMA_DEFAULT_MODEL),
            models=[
                OllamaModelSchema(
                    name=m.name,
                    provider=m.provider,
                    size_bytes=m.size_bytes,
                    parameter_size=m.parameter_size,
                    quantization_level=m.quantization_level,
                    family=m.family,
                    modified_at=m.modified_at,
                    is_embedding_model=m.is_embedding_model,
                )
                for m in models
            ],
            error=None,
        )
    except ProviderError as exc:
        return OllamaModelsResponse(
            available=False,
            base_url=provider.base_url,
            default_model=None,
            models=[],
            error=exc.message,
        )
