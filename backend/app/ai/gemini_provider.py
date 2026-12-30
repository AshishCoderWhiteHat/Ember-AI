"""Google Gemini API provider implementation using the official v1beta REST API.

API keys stay strictly on the backend and are passed via the x-goog-api-key header
so keys never appear in URLs or logs.
"""

import json
from collections.abc import AsyncIterator

import httpx

from app.ai.base_provider import (
    BaseAIProvider,
    ChatMessageInput,
    ModelInfo,
    ModelNotFoundError,
    ProviderError,
    ProviderStatus,
    ProviderUnavailableError,
)
from app.core.settings_store import DEFAULT_GEMINI_MODEL

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta"
EXCLUDED_MODEL_HINTS = (
    "embedding",
    "aqa",
    "imagen",
    "veo",
    "tts",
    "audio",
    "live",
    "robotics",
    "computer-use",
    "deep-research",
    "gemini-1.",
    "gemini-2.0",
)


class GeminiProvider(BaseAIProvider):
    """Cloud AI provider powered by Google Gemini API."""

    name = "gemini"
    execution_mode = "cloud"

    def __init__(self, api_key: str, timeout_seconds: float = 90.0):
        self.api_key = (api_key or "").strip()
        self.timeout_seconds = timeout_seconds

    def _headers(self) -> dict[str, str]:
        return {
            "x-goog-api-key": self.api_key,
            "Content-Type": "application/json",
        }

    def _require_key(self) -> None:
        if not self.api_key:
            raise ProviderUnavailableError(
                "Google Gemini API key is not configured. Add your key in AI Settings."
            )

    def _handle_http_error(self, status_code: int, body_text: str, model: str = "") -> None:
        detail = body_text
        try:
            parsed = json.loads(body_text)
            if isinstance(parsed, dict) and isinstance(parsed.get("error"), dict):
                detail = str(parsed["error"].get("message") or detail)
        except ValueError:
            pass

        lowered = detail.lower()
        if status_code in (401, 403) or "api key not valid" in lowered or "api_key_invalid" in lowered:
            raise ProviderError(
                "Invalid or unauthorized Google Gemini API key. Verify your key in AI Settings.",
                status_code=401,
                code="invalid_api_key",
            )
        if status_code == 429 or "quota" in lowered or "rate limit" in lowered:
            raise ProviderError(
                "Gemini API rate limit or quota exceeded. Wait briefly or switch to local Ollama.",
                status_code=429,
                code="rate_limit_exceeded",
            )
        if status_code == 404:
            raise ModelNotFoundError(
                f"Gemini model '{model}' was not found or is unavailable for your API key."
            )
        raise ProviderError(f"Gemini API error ({status_code}): {detail}", status_code=502)

    async def list_models(self) -> list[ModelInfo]:
        self._require_key()
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                response = await client.get(
                    f"{GEMINI_API_BASE}/models",
                    headers=self._headers(),
                    params={"pageSize": 100},
                )
        except httpx.ConnectError as exc:
            raise ProviderUnavailableError(
                "Unable to reach Google Gemini API. Check your internet connection."
            ) from exc
        except httpx.TimeoutException as exc:
            raise ProviderUnavailableError("Timed out contacting Google Gemini API.") from exc
        except httpx.HTTPError as exc:
            raise ProviderError(f"Network error contacting Gemini API: {exc}") from exc

        if response.status_code != 200:
            self._handle_http_error(response.status_code, response.text)

        payload = response.json()
        models: list[ModelInfo] = []
        for entry in payload.get("models", []):
            raw_name = str(entry.get("name") or "")
            short_name = raw_name.removeprefix("models/")
            methods = entry.get("supportedGenerationMethods") or []
            if "generateContent" not in methods:
                continue
            lower = short_name.lower()
            if not lower.startswith("gemini-"):
                continue
            if any(hint in lower for hint in EXCLUDED_MODEL_HINTS):
                continue

            models.append(
                ModelInfo(
                    name=short_name,
                    provider=self.name,
                    family="gemini",
                    details={
                        "display_name": entry.get("displayName") or short_name,
                        "input_token_limit": entry.get("inputTokenLimit"),
                        "output_token_limit": entry.get("outputTokenLimit"),
                    },
                )
            )

        # Put recommended current Flash models first for clean UX.
        def sort_key(m: ModelInfo) -> tuple[int, str]:
            n = m.name.lower()
            if n == DEFAULT_GEMINI_MODEL:
                return (0, n)
            if "flash" in n and "lite" not in n:
                return (1, n)
            if "flash-lite" in n:
                return (2, n)
            if "pro" in n:
                return (3, n)
            return (4, n)

        models.sort(key=sort_key)
        return models

    async def check_status(self) -> ProviderStatus:
        if not self.api_key:
            return ProviderStatus(
                provider=self.name,
                execution_mode=self.execution_mode,
                available=False,
                base_url=GEMINI_API_BASE,
                models_count=0,
                error="API key not configured.",
            )
        try:
            models = await self.list_models()
            return ProviderStatus(
                provider=self.name,
                execution_mode=self.execution_mode,
                available=True,
                base_url=GEMINI_API_BASE,
                models_count=len(models),
                error=None,
            )
        except ProviderError as exc:
            return ProviderStatus(
                provider=self.name,
                execution_mode=self.execution_mode,
                available=False,
                base_url=GEMINI_API_BASE,
                models_count=0,
                error=exc.message,
            )

    def _build_body(self, messages: list[ChatMessageInput], temperature: float) -> dict:
        system_parts: list[str] = []
        contents: list[dict] = []

        for msg in messages:
            if msg.role == "system":
                if msg.content.strip():
                    system_parts.append(msg.content.strip())
                continue
            role = "model" if msg.role == "assistant" else "user"
            contents.append({"role": role, "parts": [{"text": msg.content}]})

        body: dict = {
            "contents": contents,
            "generationConfig": {"temperature": temperature},
        }
        if system_parts:
            body["systemInstruction"] = {"parts": [{"text": "\n\n".join(system_parts)}]}
        return body

    @staticmethod
    def _extract_text(payload: dict) -> str:
        candidates = payload.get("candidates") or []
        if not candidates:
            return ""
        content = candidates[0].get("content") or {}
        parts = content.get("parts") or []
        return "".join(str(p.get("text") or "") for p in parts if isinstance(p, dict))

    async def chat(
        self,
        *,
        model: str,
        messages: list[ChatMessageInput],
        temperature: float = 0.7,
    ) -> str:
        self._require_key()
        clean_model = model.removeprefix("models/")
        body = self._build_body(messages, temperature)
        timeout = httpx.Timeout(self.timeout_seconds, connect=10.0)

        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                response = await client.post(
                    f"{GEMINI_API_BASE}/models/{clean_model}:generateContent",
                    headers=self._headers(),
                    json=body,
                )
        except httpx.ConnectError as exc:
            raise ProviderUnavailableError(
                "Unable to connect to Google Gemini API. Check your internet connection."
            ) from exc
        except httpx.TimeoutException as exc:
            raise ProviderError(
                f"Gemini API timed out while generating with '{clean_model}'.",
                status_code=504,
                code="provider_timeout",
            ) from exc
        except httpx.HTTPError as exc:
            raise ProviderError(f"Network error communicating with Gemini API: {exc}") from exc

        if response.status_code != 200:
            self._handle_http_error(response.status_code, response.text, clean_model)

        text = self._extract_text(response.json()).strip()
        if not text:
            raise ProviderError("Gemini API returned an empty response.")
        return text

    async def stream_chat(
        self,
        *,
        model: str,
        messages: list[ChatMessageInput],
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        self._require_key()
        clean_model = model.removeprefix("models/")
        body = self._build_body(messages, temperature)
        timeout = httpx.Timeout(self.timeout_seconds, connect=10.0, read=self.timeout_seconds)

        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                async with client.stream(
                    "POST",
                    f"{GEMINI_API_BASE}/models/{clean_model}:streamGenerateContent",
                    params={"alt": "sse"},
                    headers=self._headers(),
                    json=body,
                ) as response:
                    if response.status_code != 200:
                        raw = await response.aread()
                        self._handle_http_error(
                            response.status_code,
                            raw.decode("utf-8", errors="replace"),
                            clean_model,
                        )

                    async for line in response.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        data_str = line[5:].strip()
                        if not data_str or data_str == "[DONE]":
                            continue
                        try:
                            chunk = json.loads(data_str)
                        except ValueError:
                            continue
                        if isinstance(chunk, dict) and chunk.get("error"):
                            self._handle_http_error(500, json.dumps(chunk), clean_model)
                        token = self._extract_text(chunk)
                        if token:
                            yield token
        except httpx.ConnectError as exc:
            raise ProviderUnavailableError(
                "Unable to connect to Google Gemini API. Check your internet connection."
            ) from exc
        except httpx.TimeoutException as exc:
            raise ProviderError(
                f"Gemini API timed out while streaming from '{clean_model}'.",
                status_code=504,
                code="provider_timeout",
            ) from exc
        except (ProviderError, ModelNotFoundError):
            raise
        except httpx.HTTPError as exc:
            raise ProviderError(f"Streaming error from Gemini API: {exc}") from exc
