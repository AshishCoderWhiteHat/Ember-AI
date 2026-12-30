"""OpenRouter cloud AI provider prioritizing free-tier (`:free`) models."""

from app.ai.base_provider import ModelInfo
from app.ai.openai_compat_provider import OpenAICompatibleProvider


class OpenRouterProvider(OpenAICompatibleProvider):
    name = "openrouter"
    display_name = "OpenRouter"
    base_url = "https://openrouter.ai/api/v1"
    preferred_model = "meta-llama/llama-3.3-70b-instruct:free"

    def _headers(self) -> dict[str, str]:
        headers = super()._headers()
        headers["HTTP-Referer"] = "https://ember-study-assistant.local"
        headers["X-Title"] = "EMBER Study Assistant"
        return headers

    def _filter_and_sort_models(self, entries: list[dict]) -> list[ModelInfo]:
        free_models: list[ModelInfo] = []
        for entry in entries:
            model_id = str(entry.get("id") or "").strip()
            if not model_id:
                continue
            # Keep free-tier models by default so students aren't surprised by paid endpoints.
            pricing = entry.get("pricing") or {}
            is_free = model_id.endswith(":free") or (
                str(pricing.get("prompt", "")) == "0" and str(pricing.get("completion", "")) == "0"
            )
            if not is_free:
                continue
            free_models.append(
                ModelInfo(
                    name=model_id,
                    provider=self.name,
                    family="openrouter",
                    details={
                        "display_name": str(entry.get("name") or model_id),
                        "context_length": entry.get("context_length"),
                    },
                )
            )

        def sort_key(m: ModelInfo) -> tuple[int, str]:
            n = m.name.lower()
            if n == self.preferred_model:
                return (0, n)
            if "llama" in n:
                return (1, n)
            if "qwen" in n or "gemini" in n:
                return (2, n)
            if "mistral" in n or "gemma" in n:
                return (3, n)
            return (4, n)

        free_models.sort(key=sort_key)
        return free_models[:40]
