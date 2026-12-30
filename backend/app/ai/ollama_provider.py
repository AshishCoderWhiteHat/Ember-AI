"""Local Ollama AI provider implementation using httpx."""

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
from app.core.config import get_settings

EMBEDDING_HINTS = ("embed", "minilm", "bge", "e5-", "arctic-embed", "snowflake")


def _looks_like_embedding_model(name: str, family: str | None = None) -> bool:
    haystack = f"{name} {family or ''}".lower()
    return any(hint in haystack for hint in EMBEDDING_HINTS)


class OllamaProvider(BaseAIProvider):
    """Connects EMBER to the locally running Ollama HTTP API."""

    name = "ollama"
    execution_mode = "local"

    def __init__(self, base_url: str | None = None, timeout_seconds: float | None = None):
        settings = get_settings()
        self.base_url = (base_url or settings.OLLAMA_BASE_URL).rstrip("/")
        self.timeout_seconds = timeout_seconds or settings.OLLAMA_TIMEOUT_SECONDS

    def _connect_error_message(self) -> str:
        return (
            f"Cannot connect to Ollama at {self.base_url}. "
            "Ensure Ollama is installed and running (e.g., launch Ollama or run `ollama serve`)."
        )

    async def get_version(self) -> str | None:
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.get(f"{self.base_url}/api/version")
                if response.status_code == 200:
                    data = response.json()
                    return data.get("version")
        except (httpx.HTTPError, ValueError):
            return None
        return None

    async def list_models(self) -> list[ModelInfo]:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.get(f"{self.base_url}/api/tags")
                response.raise_for_status()
                payload = response.json()
        except httpx.ConnectError as exc:
            raise ProviderUnavailableError(self._connect_error_message()) from exc
        except httpx.TimeoutException as exc:
            raise ProviderUnavailableError(
                f"Timed out while contacting Ollama at {self.base_url}."
            ) from exc
        except httpx.HTTPStatusError as exc:
            raise ProviderError(
                f"Ollama returned HTTP {exc.response.status_code} while listing models."
            ) from exc
        except (httpx.HTTPError, ValueError) as exc:
            raise ProviderError(f"Failed to read model list from Ollama: {exc}") from exc

        models: list[ModelInfo] = []
        for entry in payload.get("models", []):
            name = entry.get("name") or entry.get("model") or ""
            if not name:
                continue
            details = entry.get("details") or {}
            family = details.get("family")
            models.append(
                ModelInfo(
                    name=name,
                    provider=self.name,
                    size_bytes=entry.get("size"),
                    parameter_size=details.get("parameter_size"),
                    quantization_level=details.get("quantization_level"),
                    family=family,
                    modified_at=entry.get("modified_at"),
                    is_embedding_model=_looks_like_embedding_model(name, family),
                    details=details,
                )
            )
        return models

    async def check_status(self) -> ProviderStatus:
        try:
            models = await self.list_models()
            version = await self.get_version()
            return ProviderStatus(
                provider=self.name,
                execution_mode=self.execution_mode,
                available=True,
                base_url=self.base_url,
                version=version,
                models_count=len(models),
                error=None,
            )
        except ProviderError as exc:
            return ProviderStatus(
                provider=self.name,
                execution_mode=self.execution_mode,
                available=False,
                base_url=self.base_url,
                version=None,
                models_count=0,
                error=exc.message,
            )

    def _build_payload(
        self,
        *,
        model: str,
        messages: list[ChatMessageInput],
        stream: bool,
        temperature: float,
    ) -> dict:
        return {
            "model": model,
            "messages": [{"role": m.role, "content": m.content} for m in messages],
            "stream": stream,
            "options": {
                "temperature": temperature,
            },
        }

    def _raise_for_ollama_error(self, status_code: int, body_text: str, model: str) -> None:
        detail = body_text
        try:
            parsed = json.loads(body_text)
            if isinstance(parsed, dict) and parsed.get("error"):
                detail = str(parsed["error"])
        except ValueError:
            pass

        lowered = detail.lower()
        if status_code == 404 or "not found" in lowered:
            raise ModelNotFoundError(
                f"Model '{model}' is not available in Ollama. "
                f"Check installed models or pull it with `ollama pull {model}`."
            )
        raise ProviderError(f"Ollama error ({status_code}): {detail}")

    async def chat(
        self,
        *,
        model: str,
        messages: list[ChatMessageInput],
        temperature: float = 0.7,
    ) -> str:
        payload = self._build_payload(
            model=model, messages=messages, stream=False, temperature=temperature
        )
        timeout = httpx.Timeout(self.timeout_seconds, connect=10.0)
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                response = await client.post(f"{self.base_url}/api/chat", json=payload)
                if response.status_code != 200:
                    self._raise_for_ollama_error(response.status_code, response.text, model)
                data = response.json()
        except httpx.ConnectError as exc:
            raise ProviderUnavailableError(self._connect_error_message()) from exc
        except httpx.TimeoutException as exc:
            raise ProviderError(
                f"Ollama timed out after {self.timeout_seconds:.0f}s while generating with '{model}'.",
                status_code=504,
                code="provider_timeout",
            ) from exc
        except (ProviderError, ModelNotFoundError):
            raise
        except (httpx.HTTPError, ValueError) as exc:
            raise ProviderError(f"Unexpected error communicating with Ollama: {exc}") from exc

        message = data.get("message") or {}
        content = message.get("content", "")
        if not content:
            raise ProviderError("Ollama returned an empty response.")
        return content

    async def stream_chat(
        self,
        *,
        model: str,
        messages: list[ChatMessageInput],
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        payload = self._build_payload(
            model=model, messages=messages, stream=True, temperature=temperature
        )
        timeout = httpx.Timeout(self.timeout_seconds, connect=10.0, read=self.timeout_seconds)
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                async with client.stream(
                    "POST", f"{self.base_url}/api/chat", json=payload
                ) as response:
                    if response.status_code != 200:
                        body = await response.aread()
                        self._raise_for_ollama_error(
                            response.status_code, body.decode("utf-8", errors="replace"), model
                        )

                    async for line in response.aiter_lines():
                        if not line.strip():
                            continue
                        try:
                            chunk = json.loads(line)
                        except ValueError:
                            continue

                        if chunk.get("error"):
                            self._raise_for_ollama_error(500, str(chunk["error"]), model)

                        message = chunk.get("message") or {}
                        token = message.get("content")
                        if token:
                            yield token

                        if chunk.get("done"):
                            break
        except httpx.ConnectError as exc:
            raise ProviderUnavailableError(self._connect_error_message()) from exc
        except httpx.TimeoutException as exc:
            raise ProviderError(
                f"Ollama timed out while streaming from '{model}'.",
                status_code=504,
                code="provider_timeout",
            ) from exc
        except (ProviderError, ModelNotFoundError):
            raise
        except httpx.HTTPError as exc:
            raise ProviderError(f"Streaming error from Ollama: {exc}") from exc


def select_default_chat_model(models: list[ModelInfo], preferred: str = "") -> str | None:
    """Choose the configured model if installed, otherwise the first chat-capable model."""
    if not models:
        return None
    names = {m.name for m in models}
    if preferred and preferred in names:
        return preferred

    chat_models = [m for m in models if not m.is_embedding_model]
    if not chat_models:
        return None

    # Prefer explicit versioned tag (e.g. llama3.2:3b) over generic :latest when both exist.
    for m in chat_models:
        if not m.name.endswith(":latest"):
            return m.name
    return chat_models[0].name
