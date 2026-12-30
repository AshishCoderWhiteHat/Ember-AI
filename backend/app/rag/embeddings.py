"""Local Ollama embeddings with optional Google Gemini cloud fallback for hosted deployments."""

import httpx

from app.ai.base_provider import ProviderError, ProviderUnavailableError
from app.ai.gemini_provider import GEMINI_API_BASE
from app.ai.ollama_provider import OllamaProvider
from app.core.config import get_settings
from app.core.settings_store import load_ai_settings

PREFERRED_EMBED_ORDER = ("nomic-embed-text", "mxbai-embed-large", "all-minilm", "bge-")
DEFAULT_GEMINI_EMBED_MODEL = "gemini-embedding-001"


async def resolve_embedding_model(preferred: str = "") -> str:
    """Pick the configured or best available embedding model (Ollama local, else Gemini if allowed)."""
    settings = get_settings()
    prefs = load_ai_settings()
    target = (preferred or settings.OLLAMA_EMBED_MODEL).strip()

    try:
        provider = OllamaProvider()
        models = await provider.list_models()
        embed_models = [m for m in models if m.is_embedding_model]

        if target:
            for m in models:
                if m.name == target or m.name.split(":")[0] == target:
                    return m.name

        if embed_models:
            for hint in PREFERRED_EMBED_ORDER:
                for m in embed_models:
                    if hint in m.name.lower():
                        return m.name
            return embed_models[0].name
    except ProviderError:
        pass

    # Cloud fallback for hosted free-tier deployments (Render) without local Ollama.
    if prefs.gemini_api_key.strip() and prefs.allow_cloud_documents:
        return DEFAULT_GEMINI_EMBED_MODEL

    raise ProviderError(
        "No embedding model is available. Pull `all-minilm` in Ollama for offline RAG, "
        "or configure a Gemini API key and enable 'Allow cloud document processing' in AI Settings.",
        status_code=503,
        code="embedding_model_missing",
    )


class OllamaEmbeddingClient:
    """Generates vector embeddings locally through Ollama /api/embed (or Gemini if Ollama is offline)."""

    def __init__(self, base_url: str | None = None, model: str | None = None):
        settings = get_settings()
        self.base_url = (base_url or settings.OLLAMA_BASE_URL).rstrip("/")
        self.model = model

    async def get_model(self) -> str:
        if not self.model:
            self.model = await resolve_embedding_model()
        return self.model

    async def _embed_with_gemini(self, texts: list[str], model: str) -> list[list[float]]:
        prefs = load_ai_settings()
        api_key = prefs.gemini_api_key.strip()
        if not api_key:
            raise ProviderUnavailableError(
                "Gemini API key is required for cloud embeddings when Ollama is unavailable."
            )
        headers = {"x-goog-api-key": api_key, "Content-Type": "application/json"}
        vectors: list[list[float]] = []
        clean_model = model.removeprefix("models/")
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=10.0)) as client:
                for text in texts:
                    resp = await client.post(
                        f"{GEMINI_API_BASE}/models/{clean_model}:embedContent",
                        headers=headers,
                        json={
                            "model": f"models/{clean_model}",
                            "content": {"parts": [{"text": text}]},
                        },
                    )
                    if resp.status_code != 200:
                        raise ProviderError(
                            f"Gemini embedding error ({resp.status_code}): {resp.text}"
                        )
                    values = (resp.json().get("embedding") or {}).get("values")
                    if not values:
                        raise ProviderError("Gemini returned an empty embedding vector.")
                    vectors.append(values)
        except httpx.HTTPError as exc:
            raise ProviderError(f"Failed to generate Gemini embeddings: {exc}") from exc
        return vectors

    async def embed_texts(self, texts: list[str], batch_size: int = 32) -> list[list[float]]:
        """Embed texts in batches using local Ollama, or Gemini cloud fallback if selected."""
        if not texts:
            return []
        model = await self.get_model()

        if model.startswith("gemini-embedding"):
            return await self._embed_with_gemini(texts, model)

        all_vectors: list[list[float]] = []
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(120.0, connect=10.0)) as client:
                for start in range(0, len(texts), batch_size):
                    batch = texts[start : start + batch_size]
                    response = await client.post(
                        f"{self.base_url}/api/embed",
                        json={"model": model, "input": batch},
                    )
                    if response.status_code == 404:
                        for item in batch:
                            single = await client.post(
                                f"{self.base_url}/api/embeddings",
                                json={"model": model, "prompt": item},
                            )
                            single.raise_for_status()
                            all_vectors.append(single.json()["embedding"])
                        continue

                    if response.status_code != 200:
                        raise ProviderError(
                            f"Ollama embedding error ({response.status_code}): {response.text}"
                        )
                    payload = response.json()
                    embeddings = payload.get("embeddings")
                    if not embeddings or len(embeddings) != len(batch):
                        raise ProviderError("Ollama returned an unexpected embeddings payload.")
                    all_vectors.extend(embeddings)
        except httpx.ConnectError as exc:
            raise ProviderUnavailableError(
                f"Cannot connect to Ollama at {self.base_url} for document embeddings."
            ) from exc
        except httpx.TimeoutException as exc:
            raise ProviderError(
                "Timed out while generating local document embeddings with Ollama.",
                status_code=504,
            ) from exc
        except ProviderError:
            raise
        except (httpx.HTTPError, KeyError, ValueError) as exc:
            raise ProviderError(f"Failed to generate embeddings via Ollama: {exc}") from exc

        return all_vectors

    async def embed_query(self, query: str) -> list[float]:
        vectors = await self.embed_texts([query], batch_size=1)
        return vectors[0]
