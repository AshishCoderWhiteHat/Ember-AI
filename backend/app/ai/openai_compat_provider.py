"""Shared OpenAI-compatible REST provider base (used by Groq and OpenRouter).

API keys remain exclusively on the backend and are passed via Authorization header.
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


class OpenAICompatibleProvider(BaseAIProvider):
    """Reusable provider for OpenAI-compatible /models and /chat/completions APIs."""

    execution_mode = "cloud"
    display_name = "Cloud AI"
    base_url = ""
    preferred_model = ""

    def __init__(self, api_key: str, timeout_seconds: float = 90.0):
        self.api_key = (api_key or "").strip()
        self.timeout_seconds = timeout_seconds

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

    def _require_key(self) -> None:
        if not self.api_key:
            raise ProviderUnavailableError(
                f"{self.display_name} API key is not configured. Add your key in AI Settings."
            )

    def _handle_http_error(self, status_code: int, body_text: str, model: str = "") -> None:
        detail = body_text
        try:
            parsed = json.loads(body_text)
            if isinstance(parsed, dict):
                err = parsed.get("error")
                if isinstance(err, dict):
                    detail = str(err.get("message") or detail)
                elif isinstance(err, str):
                    detail = err
        except ValueError:
            pass

        lowered = detail.lower()
        if status_code in (401, 403) or "invalid api key" in lowered or "unauthorized" in lowered:
            raise ProviderError(
                f"Invalid or unauthorized {self.display_name} API key. Verify your key in AI Settings.",
                status_code=401,
                code="invalid_api_key",
            )
        if status_code == 429 or "rate limit" in lowered or "quota" in lowered:
            raise ProviderError(
                f"{self.display_name} rate limit or free-tier quota exceeded. "
                "Wait briefly or switch to another provider (e.g., Ollama, Gemini, Groq, or OpenRouter).",
                status_code=429,
                code="rate_limit_exceeded",
            )
        if status_code == 404:
            raise ModelNotFoundError(
                f"{self.display_name} model '{model}' was not found or is unavailable for your key."
            )
        raise ProviderError(f"{self.display_name} API error ({status_code}): {detail}", status_code=502)

    def _filter_and_sort_models(self, entries: list[dict]) -> list[ModelInfo]:
        models: list[ModelInfo] = []
        for entry in entries:
            model_id = str(entry.get("id") or "").strip()
            if not model_id:
                continue
            models.append(
                ModelInfo(
                    name=model_id,
                    provider=self.name,
                    family=self.name,
                    details={
                        "display_name": str(entry.get("name") or model_id),
                        "context_length": entry.get("context_length"),
                    },
                )
            )
        models.sort(key=lambda m: (0 if m.name == self.preferred_model else 1, m.name.lower()))
        return models

    async def list_models(self) -> list[ModelInfo]:
        self._require_key()
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                response = await client.get(
                    f"{self.base_url.rstrip('/')}/models",
                    headers=self._headers(),
                )
        except httpx.ConnectError as exc:
            raise ProviderUnavailableError(
                f"Unable to reach {self.display_name} API. Check your internet connection."
            ) from exc
        except httpx.TimeoutException as exc:
            raise ProviderUnavailableError(f"Timed out contacting {self.display_name} API.") from exc
        except httpx.HTTPError as exc:
            raise ProviderError(f"Network error contacting {self.display_name} API: {exc}") from exc

        if response.status_code != 200:
            self._handle_http_error(response.status_code, response.text)

        payload = response.json()
        return self._filter_and_sort_models(payload.get("data") or [])

    async def check_status(self) -> ProviderStatus:
        if not self.api_key:
            return ProviderStatus(
                provider=self.name,
                execution_mode=self.execution_mode,
                available=False,
                base_url=self.base_url,
                models_count=0,
                error="API key not configured.",
            )
        try:
            models = await self.list_models()
            return ProviderStatus(
                provider=self.name,
                execution_mode=self.execution_mode,
                available=True,
                base_url=self.base_url,
                models_count=len(models),
                error=None,
            )
        except ProviderError as exc:
            return ProviderStatus(
                provider=self.name,
                execution_mode=self.execution_mode,
                available=False,
                base_url=self.base_url,
                models_count=0,
                error=exc.message,
            )

    def _build_body(
        self,
        *,
        model: str,
        messages: list[ChatMessageInput],
        temperature: float,
        stream: bool,
    ) -> dict:
        return {
            "model": model,
            "messages": [{"role": m.role, "content": m.content} for m in messages],
            "temperature": temperature,
            "stream": stream,
        }

    async def chat(
        self,
        *,
        model: str,
        messages: list[ChatMessageInput],
        temperature: float = 0.7,
    ) -> str:
        self._require_key()
        body = self._build_body(model=model, messages=messages, temperature=temperature, stream=False)
        timeout = httpx.Timeout(self.timeout_seconds, connect=10.0)
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                response = await client.post(
                    f"{self.base_url.rstrip('/')}/chat/completions",
                    headers=self._headers(),
                    json=body,
                )
        except httpx.ConnectError as exc:
            raise ProviderUnavailableError(
                f"Unable to connect to {self.display_name} API. Check your internet connection."
            ) from exc
        except httpx.TimeoutException as exc:
            raise ProviderError(
                f"{self.display_name} timed out while generating with '{model}'.",
                status_code=504,
                code="provider_timeout",
            ) from exc
        except httpx.HTTPError as exc:
            raise ProviderError(f"Network error communicating with {self.display_name}: {exc}") from exc

        if response.status_code != 200:
            self._handle_http_error(response.status_code, response.text, model)

        data = response.json()
        choices = data.get("choices") or []
        content = ((choices[0].get("message") or {}).get("content") or "") if choices else ""
        content = str(content).strip()
        if not content:
            raise ProviderError(f"{self.display_name} returned an empty response.")
        return content

    async def stream_chat(
        self,
        *,
        model: str,
        messages: list[ChatMessageInput],
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        self._require_key()
        body = self._build_body(model=model, messages=messages, temperature=temperature, stream=True)
        timeout = httpx.Timeout(self.timeout_seconds, connect=10.0, read=self.timeout_seconds)
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                async with client.stream(
                    "POST",
                    f"{self.base_url.rstrip('/')}/chat/completions",
                    headers=self._headers(),
                    json=body,
                ) as response:
                    if response.status_code != 200:
                        raw = await response.aread()
                        self._handle_http_error(
                            response.status_code,
                            raw.decode("utf-8", errors="replace"),
                            model,
                        )

                    async for line in response.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        data_str = line[5:].strip()
                        if not data_str or data_str == "[DONE]":
                            break
                        try:
                            chunk = json.loads(data_str)
                        except ValueError:
                            continue
                        if isinstance(chunk, dict) and chunk.get("error"):
                            self._handle_http_error(500, json.dumps(chunk), model)
                        choices = chunk.get("choices") or []
                        if not choices:
                            continue
                        delta = choices[0].get("delta") or {}
                        token = delta.get("content")
                        if token:
                            yield str(token)
        except httpx.ConnectError as exc:
            raise ProviderUnavailableError(
                f"Unable to connect to {self.display_name} API. Check your internet connection."
            ) from exc
        except httpx.TimeoutException as exc:
            raise ProviderError(
                f"{self.display_name} timed out while streaming from '{model}'.",
                status_code=504,
                code="provider_timeout",
            ) from exc
        except (ProviderError, ModelNotFoundError):
            raise
        except httpx.HTTPError as exc:
            raise ProviderError(f"Streaming error from {self.display_name}: {exc}") from exc
