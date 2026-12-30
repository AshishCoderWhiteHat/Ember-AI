"""Centralized application settings loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict

# Paths
BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_DIR.parent
STORAGE_DIR = PROJECT_ROOT / "storage"
DEFAULT_DB_PATH = STORAGE_DIR / "ember.db"
DOCUMENTS_DIR = STORAGE_DIR / "documents"
CHROMA_DIR = STORAGE_DIR / "chroma_db"


class Settings(BaseSettings):
    """EMBER backend settings."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "EMBER"
    APP_TAGLINE: str = "Learn Smarter. Think Deeper. Go Further."
    APP_VERSION: str = "0.2.0"
    PHASE: str = "Phase 1 + Document Intelligence (RAG)"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False

    HOST: str = "127.0.0.1"
    PORT: int = 8000
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    DATABASE_URL: str = f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"

    OLLAMA_BASE_URL: str = "http://127.0.0.1:11434"
    OLLAMA_TIMEOUT_SECONDS: float = 120.0
    OLLAMA_DEFAULT_MODEL: str = ""
    OLLAMA_EMBED_MODEL: str = ""

    MAX_UPLOAD_SIZE_MB: int = 25
    RAG_CHUNK_SIZE: int = 900
    RAG_CHUNK_OVERLAP: int = 180
    RAG_MIN_SIMILARITY: float = 0.22

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def resolved_database_url(self) -> str:
        """Ensure relative sqlite:/// paths resolve consistently to project storage."""
        if self.DATABASE_URL.startswith("sqlite:///") and not self.DATABASE_URL.startswith(
            "sqlite:///:memory:"
        ):
            raw_path = self.DATABASE_URL.removeprefix("sqlite:///")
            candidate = Path(raw_path)
            if not candidate.is_absolute():
                resolved = (BACKEND_DIR / candidate).resolve()
                resolved.parent.mkdir(parents=True, exist_ok=True)
                return f"sqlite:///{resolved.as_posix()}"
            candidate.parent.mkdir(parents=True, exist_ok=True)
        return self.DATABASE_URL


@lru_cache
def get_settings() -> Settings:
    """Return cached settings instance."""
    STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    DOCUMENTS_DIR.mkdir(parents=True, exist_ok=True)
    CHROMA_DIR.mkdir(parents=True, exist_ok=True)
    return Settings()
