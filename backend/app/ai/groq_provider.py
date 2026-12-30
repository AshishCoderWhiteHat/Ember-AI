"""Groq free-tier cloud AI provider (fast Llama / Qwen inference via OpenAI-compatible API)."""

from app.ai.base_provider import ModelInfo
from app.ai.openai_compat_provider import OpenAICompatibleProvider

GROQ_EXCLUDED_HINTS = ("whisper", "distil-whisper", "tts", "guard", "orpheus", "playai")


class GroqProvider(OpenAICompatibleProvider):
    name = "groq"
    display_name = "Groq"
    base_url = "https://api.groq.com/openai/v1"
    preferred_model = "llama-3.3-70b-versatile"

    def _filter_and_sort_models(self, entries: list[dict]) -> list[ModelInfo]:
        models: list[ModelInfo] = []
        for entry in entries:
            model_id = str(entry.get("id") or "").strip()
            if not model_id:
                continue
            lower = model_id.lower()
            if any(hint in lower for hint in GROQ_EXCLUDED_HINTS):
                continue
            models.append(
                ModelInfo(
                    name=model_id,
                    provider=self.name,
                    family="groq",
                    details={"display_name": model_id},
                )
            )

        def sort_key(m: ModelInfo) -> tuple[int, str]:
            n = m.name.lower()
            if n == self.preferred_model:
                return (0, n)
            if "llama-3.1-8b-instant" in n:
                return (1, n)
            if "qwen" in n:
                return (2, n)
            if "llama" in n:
                return (3, n)
            return (4, n)

        models.sort(key=sort_key)
        return models
