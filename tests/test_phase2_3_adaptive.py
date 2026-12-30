"""Tests for Phase 2 (Hardware Intelligence) and Phase 3 (Multi-Provider AI & Privacy)."""

import asyncio
from pathlib import Path
import sys

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ai.base_provider import ModelInfo
from app.ai.model_selector import evaluate_model_fit, recommend_configuration
from app.ai.provider_manager import CloudConsentRequiredError, ProviderManager
from app.core.settings_store import (
    AISettingsData,
    load_ai_settings,
    mask_api_key,
    save_ai_settings,
)
from app.hardware.detector import GPUInfo, HardwareProfile, detect_hardware
from app.main import create_app


def _make_rtx3050_profile() -> HardwareProfile:
    return HardwareProfile(
        os_name="Windows",
        os_release="11",
        os_version="10.0.26300",
        architecture="AMD64",
        cpu_name="Test 12-Core CPU",
        cpu_physical_cores=8,
        cpu_logical_cores=12,
        cpu_usage_percent=20.0,
        ram_total_gb=15.7,
        ram_available_gb=8.0,
        ram_used_percent=49.0,
        has_dedicated_gpu=True,
        gpus=[
            GPUInfo(
                name="NVIDIA GeForce RTX 3050 6GB Laptop GPU",
                vendor="NVIDIA",
                total_vram_mb=6144,
                free_vram_mb=5800,
                used_vram_mb=344,
                driver_version="610.62",
            )
        ],
    )


def _make_cpu_only_profile() -> HardwareProfile:
    return HardwareProfile(
        os_name="Windows",
        os_release="11",
        os_version="10.0.26300",
        architecture="AMD64",
        cpu_name="Laptop CPU",
        cpu_physical_cores=4,
        cpu_logical_cores=8,
        cpu_usage_percent=15.0,
        ram_total_gb=8.0,
        ram_available_gb=3.5,
        ram_used_percent=56.0,
        has_dedicated_gpu=False,
        gpus=[],
    )


def test_detect_hardware_returns_valid_profile() -> None:
    hw = detect_hardware()
    assert hw.os_name
    assert hw.cpu_logical_cores >= 1
    assert hw.ram_total_gb > 0
    assert hw.ram_available_gb >= 0


def test_model_recommendations_and_fit_for_6gb_vram() -> None:
    hw = _make_rtx3050_profile()
    installed = [ModelInfo(name="llama3.2:3b", provider="ollama", size_bytes=int(2.0 * 1024**3))]
    rec = recommend_configuration(hw, installed)
    assert rec.tier == "mid_vram"
    assert rec.recommended_provider == "ollama"
    assert rec.preferred_ollama_model == "llama3.2:3b"
    assert any(m.installed and m.name == "llama3.2:3b" for m in rec.recommended_models)

    assert evaluate_model_fit(installed[0], hw) == "fits_comfortably"
    large = ModelInfo(name="mixtral:13b", provider="ollama", parameter_size="13B")
    assert evaluate_model_fit(large, hw) == "exceeds_vram"


def test_model_recommendations_for_cpu_only_prefers_cloud() -> None:
    hw = _make_cpu_only_profile()
    rec = recommend_configuration(hw, [])
    assert rec.tier == "cpu_only"
    assert rec.recommended_provider == "gemini"
    assert rec.recommended_execution_mode == "cloud"


def test_settings_store_masks_keys_and_defaults_privacy(tmp_path: Path) -> None:
    path = tmp_path / "ai_settings.json"
    saved = AISettingsData(
        provider_mode="auto",
        ollama_model="llama3.2:3b",
        gemini_api_key="AIzaSyExampleSecretKey1234",
        allow_cloud_documents=False,
    )
    save_ai_settings(saved, path)
    loaded = load_ai_settings(path)
    assert loaded.allow_cloud_documents is False
    assert loaded.gemini_api_key == "AIzaSyExampleSecretKey1234"
    assert mask_api_key(loaded.gemini_api_key) == "AIza...1234"
    assert mask_api_key("") is None


def test_provider_manager_enforces_cloud_document_consent() -> None:
    # Cloud document query blocked when allow_cloud_documents=False
    blocked_prefs = AISettingsData(
        provider_mode="gemini",
        gemini_api_key="AIzaDummyKeyForTest",
        allow_cloud_documents=False,
    )
    manager_blocked = ProviderManager(settings_data=blocked_prefs)
    try:
        asyncio.run(manager_blocked.resolve(purpose="document"))
        raise AssertionError("Expected CloudConsentRequiredError when consent is False")
    except CloudConsentRequiredError as exc:
        assert exc.status_code == 403
        assert exc.code == "cloud_consent_required"

    # Allowed when allow_cloud_documents=True
    allowed_prefs = AISettingsData(
        provider_mode="gemini",
        gemini_api_key="AIzaDummyKeyForTest",
        allow_cloud_documents=True,
    )
    resolved = asyncio.run(ProviderManager(settings_data=allowed_prefs).resolve(purpose="document"))
    assert resolved.provider.name == "gemini"
    assert resolved.provider.execution_mode == "cloud"

    # General chat (non-document) allowed on Gemini without document consent
    chat_resolved = asyncio.run(ProviderManager(settings_data=blocked_prefs).resolve(purpose="chat"))
    assert chat_resolved.provider.name == "gemini"


def test_hardware_and_settings_endpoints() -> None:
    app = create_app()
    with TestClient(app) as client:
        hw_resp = client.get("/api/v1/hardware")
        assert hw_resp.status_code == 200
        hw = hw_resp.json()
        assert hw["ram_total_gb"] > 0
        assert "gpus" in hw

        rec_resp = client.get("/api/v1/hardware/recommendations")
        assert rec_resp.status_code == 200
        rec = rec_resp.json()
        assert "tier" in rec
        assert len(rec["recommended_models"]) >= 1

        settings_resp = client.get("/api/v1/settings/ai")
        assert settings_resp.status_code == 200
        cfg = settings_resp.json()
        assert "provider_mode" in cfg
        assert "allow_cloud_documents" in cfg
        assert "gemini_api_key" not in cfg  # Raw key must never be returned!

        test_resp = client.post("/api/v1/settings/gemini/test", json={"api_key": ""})
        assert test_resp.status_code == 200
        assert test_resp.json()["ok"] is False
