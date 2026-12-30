"""Adaptive multi-provider manager supporting Ollama (offline), Gemini, Groq, and OpenRouter."""

from dataclasses import dataclass
from typing import Literal

from app.ai.base_provider import BaseAIProvider, ProviderError, ProviderUnavailableError
from app.ai.gemini_provider import GeminiProvider
from app.ai.groq_provider import GroqProvider
from app.ai.ollama_provider import OllamaProvider, select_default_chat_model
from app.ai.openrouter_provider import OpenRouterProvider
from app.core.config import get_settings
from app.core.settings_store import AISettingsData, load_ai_settings

RequestPurpose = Literal["chat", "document"]
CLOUD_PROVIDERS = ("gemini", "groq", "openrouter")


class CloudConsentRequiredError(ProviderError):
    """Raised when a document RAG query attempts to use cloud AI without explicit consent."""

    def __init__(self, message: str):
        super().__init__(message, status_code=403, code="cloud_consent_required")


@dataclass(frozen=True)
class ResolvedProvider:
    provider: BaseAIProvider
    model: str
    reason: str
    fallback_used: bool = False


class ProviderManager:
    """Chooses the active AI provider according to user mode, availability, and privacy rules."""

    def __init__(self, settings_data: AISettingsData | None = None):
        self.settings_data = settings_data or load_ai_settings()

    def get_ollama(self) -> OllamaProvider:
        return OllamaProvider()

    def get_gemini(self) -> GeminiProvider:
        return GeminiProvider(api_key=self.settings_data.gemini_api_key)

    def get_groq(self) -> GroqProvider:
        return GroqProvider(api_key=self.settings_data.groq_api_key)

    def get_openrouter(self) -> OpenRouterProvider:
        return OpenRouterProvider(api_key=self.settings_data.openrouter_api_key)

    def _cloud_provider_map(self) -> dict[str, tuple[BaseAIProvider, str, bool, str]]:
        prefs = self.settings_data
        return {
            "gemini": (
                self.get_gemini(),
                prefs.gemini_model,
                bool(prefs.gemini_api_key.strip()),
                "Google Gemini",
            ),
            "groq": (
                self.get_groq(),
                prefs.groq_model,
                bool(prefs.groq_api_key.strip()),
                "Groq",
            ),
            "openrouter": (
                self.get_openrouter(),
                prefs.openrouter_model,
                bool(prefs.openrouter_api_key.strip()),
                "OpenRouter",
            ),
        }

    async def resolve(
        self,
        *,
        purpose: RequestPurpose = "chat",
        requested_provider: str | None = None,
        requested_model: str | None = None,
    ) -> ResolvedProvider:
        app_settings = get_settings()
        prefs = self.settings_data
        mode = (requested_provider or prefs.provider_mode or "auto").lower()

        ollama = self.get_ollama()
        cloud_map = self._cloud_provider_map()

        def enforce_document_consent(target: str) -> None:
            if target in CLOUD_PROVIDERS and purpose == "document" and not prefs.allow_cloud_documents:
                raise CloudConsentRequiredError(
                    "Cloud document processing is disabled to protect your private files. "
                    "Switch to local Ollama or explicitly enable 'Allow cloud document processing' in AI Settings."
                )

        # Manual cloud provider selection
        if mode in cloud_map:
            enforce_document_consent(mode)
            provider, default_model, configured, label = cloud_map[mode]
            if not configured:
                raise ProviderUnavailableError(
                    f"{label} is selected, but no API key is configured. Add it in AI Settings."
                )
            model = (requested_model or default_model).strip()
            return ResolvedProvider(
                provider=provider,
                model=model,
                reason=f"Manually selected {label} (cloud).",
            )

        # Manual local Ollama selection
        if mode == "ollama":
            models = await ollama.list_models()
            model = requested_model or prefs.ollama_model or select_default_chat_model(
                models, app_settings.OLLAMA_DEFAULT_MODEL
            )
            if not model:
                raise ProviderUnavailableError(
                    "No local Ollama chat model is installed. Pull one with `ollama pull llama3.2:3b`."
                )
            return ResolvedProvider(
                provider=ollama,
                model=model,
                reason="Manually selected Ollama (local offline).",
            )

        # Auto mode: local-first via Ollama, graceful fallback to Gemini -> Groq -> OpenRouter
        try:
            models = await ollama.list_models()
            model = requested_model or prefs.ollama_model or select_default_chat_model(
                models, app_settings.OLLAMA_DEFAULT_MODEL
            )
            if model:
                if requested_model and requested_model.startswith("gemini-"):
                    enforce_document_consent("gemini")
                    gem_provider, _, gem_ok, _ = cloud_map["gemini"]
                    if gem_ok:
                        return ResolvedProvider(
                            provider=gem_provider,
                            model=requested_model,
                            reason="Auto mode routed to requested Gemini model (cloud).",
                        )
                return ResolvedProvider(
                    provider=ollama,
                    model=model,
                    reason="Auto mode selected local Ollama (private offline).",
                )
        except ProviderError:
            pass

        # Ollama unavailable — try configured cloud providers in priority order
        consent_blocked = False
        for cloud_key in CLOUD_PROVIDERS:
            provider, default_model, configured, label = cloud_map[cloud_key]
            if not configured:
                continue
            if purpose == "document" and not prefs.allow_cloud_documents:
                consent_blocked = True
                continue
            return ResolvedProvider(
                provider=provider,
                model=default_model,
                reason=f"Ollama is unavailable; falling back to {label} (cloud).",
                fallback_used=True,
            )

        if consent_blocked:
            enforce_document_consent("gemini")

        raise ProviderUnavailableError(
            "No AI provider is currently available. Start Ollama locally or configure a free API key "
            "(Gemini, Groq, or OpenRouter) in AI Settings."
        )
