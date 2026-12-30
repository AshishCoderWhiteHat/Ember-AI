"""Tests for Groq, OpenRouter, multi-provider consent, and Weather/Quote utilities."""

import asyncio
from pathlib import Path
import sys

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ai.groq_provider import GroqProvider
from app.ai.openrouter_provider import OpenRouterProvider
from app.ai.provider_manager import CloudConsentRequiredError, ProviderManager
from app.core.settings_store import AISettingsData
from app.main import create_app


def test_groq_and_openrouter_model_filters() -> None:
    groq = GroqProvider(api_key="test")
    g_models = groq._filter_and_sort_models(
        [
            {"id": "whisper-large-v3"},
            {"id": "llama-3.1-8b-instant"},
            {"id": "llama-3.3-70b-versatile"},
        ]
    )
    assert [m.name for m in g_models] == ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"]

    router = OpenRouterProvider(api_key="test")
    or_models = router._filter_and_sort_models(
        [
            {"id": "openai/gpt-4o", "pricing": {"prompt": "0.005", "completion": "0.015"}},
            {"id": "meta-llama/llama-3.3-70b-instruct:free", "pricing": {"prompt": "0", "completion": "0"}},
            {"id": "qwen/qwen3-8b:free"},
        ]
    )
    assert [m.name for m in or_models] == [
        "meta-llama/llama-3.3-70b-instruct:free",
        "qwen/qwen3-8b:free",
    ]


def test_provider_manager_supports_groq_and_openrouter_with_consent() -> None:
    groq_blocked = AISettingsData(
        provider_mode="groq",
        groq_api_key="gsk_dummy",
        allow_cloud_documents=False,
    )
    chat_res = asyncio.run(ProviderManager(settings_data=groq_blocked).resolve(purpose="chat"))
    assert chat_res.provider.name == "groq"
    assert chat_res.provider.execution_mode == "cloud"

    try:
        asyncio.run(ProviderManager(settings_data=groq_blocked).resolve(purpose="document"))
        raise AssertionError("Expected CloudConsentRequiredError for Groq document call")
    except CloudConsentRequiredError as exc:
        assert exc.status_code == 403

    or_allowed = AISettingsData(
        provider_mode="openrouter",
        openrouter_api_key="sk-or-dummy",
        allow_cloud_documents=True,
    )
    doc_res = asyncio.run(ProviderManager(settings_data=or_allowed).resolve(purpose="document"))
    assert doc_res.provider.name == "openrouter"
    assert doc_res.provider.execution_mode == "cloud"


def test_settings_and_utility_endpoints_shape() -> None:
    app = create_app()
    with TestClient(app) as client:
        # Provider test endpoints gracefully fail on empty key
        for path in ("/api/v1/settings/groq/test", "/api/v1/settings/openrouter/test"):
            resp = client.post(path, json={"api_key": ""})
            assert resp.status_code == 200
            assert resp.json()["ok"] is False

        # Settings response never leaks raw keys
        cfg = client.get("/api/v1/settings/ai").json()
        assert "groq_status" in cfg and "openrouter_status" in cfg
        assert "weather_city" in cfg
        assert "groq_api_key" not in cfg
        assert "openrouter_api_key" not in cfg
        assert "gemini_api_key" not in cfg

        # Quote endpoint always returns valid text (live or builtin fallback)
        quote = client.get("/api/v1/utilities/quote")
        assert quote.status_code == 200
        qdata = quote.json()
        assert qdata["text"] and qdata["author"]
        assert qdata["source"] in ("live", "builtin")
