"""Persistent local AI & utility configuration store (gitignored under storage/).

Keeps user-configured cloud API keys exclusively on the backend and enforces
privacy-first defaults (allow_cloud_documents=False).
"""

from dataclasses import asdict, dataclass
import json
import os
from pathlib import Path
from typing import Literal

from app.core.config import STORAGE_DIR

ProviderMode = Literal["auto", "ollama", "gemini", "groq", "openrouter"]

SETTINGS_FILE: Path = STORAGE_DIR / "ai_settings.json"
DEFAULT_GEMINI_MODEL = "gemini-3.6-flash"
DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile"
DEFAULT_OPENROUTER_MODEL = "meta-llama/llama-3.3-70b-instruct:free"
DEFAULT_WEATHER_CITY = "New Delhi"

VALID_PROVIDER_MODES = ("auto", "ollama", "gemini", "groq", "openrouter")


@dataclass
class AISettingsData:
    provider_mode: ProviderMode = "auto"  # auto | ollama | gemini | groq | openrouter
    ollama_model: str = ""
    gemini_model: str = DEFAULT_GEMINI_MODEL
    gemini_api_key: str = ""
    groq_model: str = DEFAULT_GROQ_MODEL
    groq_api_key: str = ""
    openrouter_model: str = DEFAULT_OPENROUTER_MODEL
    openrouter_api_key: str = ""
    weather_city: str = DEFAULT_WEATHER_CITY
    allow_cloud_documents: bool = False  # Strict explicit consent gate for RAG cloud calls


def mask_api_key(api_key: str) -> str | None:
    """Return a non-sensitive preview of a configured API key."""
    key = (api_key or "").strip()
    if not key:
        return None
    if len(key) <= 8:
        return "*" * len(key)
    return f"{key[:4]}...{key[-4:]}"


def load_ai_settings(settings_path: Path | None = None) -> AISettingsData:
    """Load persisted AI settings, falling back to environment variables for API keys."""
    path = settings_path or SETTINGS_FILE
    data = AISettingsData()

    if path.exists():
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                mode = raw.get("provider_mode", "auto")
                if mode in VALID_PROVIDER_MODES:
                    data.provider_mode = mode
                data.ollama_model = str(raw.get("ollama_model") or "")
                data.gemini_model = str(raw.get("gemini_model") or DEFAULT_GEMINI_MODEL)
                data.gemini_api_key = str(raw.get("gemini_api_key") or "").strip()
                data.groq_model = str(raw.get("groq_model") or DEFAULT_GROQ_MODEL)
                data.groq_api_key = str(raw.get("groq_api_key") or "").strip()
                data.openrouter_model = str(raw.get("openrouter_model") or DEFAULT_OPENROUTER_MODEL)
                data.openrouter_api_key = str(raw.get("openrouter_api_key") or "").strip()
                data.weather_city = str(raw.get("weather_city") or DEFAULT_WEATHER_CITY).strip()
                data.allow_cloud_documents = bool(raw.get("allow_cloud_documents", False))
        except (OSError, ValueError):
            pass

    if not data.gemini_api_key:
        data.gemini_api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not data.groq_api_key:
        data.groq_api_key = os.environ.get("GROQ_API_KEY", "").strip()
    if not data.openrouter_api_key:
        data.openrouter_api_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    env_city = os.environ.get("DEFAULT_WEATHER_CITY", "").strip()
    if env_city and not path.exists():
        data.weather_city = env_city
    if not path.exists():
        env_cloud_docs = os.environ.get("ALLOW_CLOUD_DOCUMENTS", "").strip().lower()
        if env_cloud_docs in ("true", "1", "yes"):
            data.allow_cloud_documents = True

    return data


def save_ai_settings(settings: AISettingsData, settings_path: Path | None = None) -> AISettingsData:
    """Persist AI settings locally as JSON."""
    path = settings_path or SETTINGS_FILE
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(asdict(settings), indent=2), encoding="utf-8")
    return settings
