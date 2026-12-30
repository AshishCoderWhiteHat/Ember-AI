"""Health check endpoint verifying FastAPI, SQLite, and live Ollama status."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.ai.ollama_provider import OllamaProvider, select_default_chat_model
from app.core.config import get_settings
from app.database.session import get_db
from app.schemas.health import HealthResponse, ProviderStatusSchema

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def get_health(db: Session = Depends(get_db)) -> HealthResponse:
    settings = get_settings()

    # Check live SQLite connectivity.
    db_connected = False
    try:
        db.execute(text("SELECT 1"))
        db_connected = True
    except Exception:
        db_connected = False

    # Check live Ollama status and models without any hardcoded fallback.
    ollama_provider = OllamaProvider()
    default_model: str | None = None
    models_count = 0
    version: str | None = None
    available = False
    error: str | None = None

    try:
        models = await ollama_provider.list_models()
        version = await ollama_provider.get_version()
        default_model = select_default_chat_model(models, settings.OLLAMA_DEFAULT_MODEL)
        models_count = len(models)
        available = True
    except Exception as exc:
        error = getattr(exc, "message", str(exc))

    ollama_status = ProviderStatusSchema(
        provider="ollama",
        execution_mode="local",
        available=available,
        base_url=ollama_provider.base_url,
        version=version,
        models_count=models_count,
        default_model=default_model,
        error=error,
    )

    overall_status = "healthy" if db_connected and available else "degraded"
    return HealthResponse(
        status=overall_status,
        app_name=settings.APP_NAME,
        tagline=settings.APP_TAGLINE,
        version=settings.APP_VERSION,
        phase=settings.PHASE,
        database_connected=db_connected,
        ollama=ollama_status,
        timestamp=datetime.now(timezone.utc),
    )
