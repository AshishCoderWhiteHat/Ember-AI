"""Tests for EMBER Live Resource Monitoring API."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import create_app


def test_monitoring_endpoint_reports_distinct_real_metrics() -> None:
    app = create_app()
    with TestClient(app) as client:
        resp = client.get("/api/v1/system/monitoring")
        assert resp.status_code == 200
        data = resp.json()

        # 1. System RAM sanity
        ram = data["system_ram"]
        assert ram["total_gb"] > 0
        assert 0 <= ram["used_percent"] <= 100
        assert abs((ram["used_gb"] + ram["available_gb"]) - ram["total_gb"]) < 0.1

        # 2. Backend process RSS is strictly distinct from system RAM
        backend = data["ember_backend"]
        assert backend["available"] is True
        assert backend["status"] == "running"
        assert backend["pid"] is not None
        assert backend["memory_rss_mb"] is not None
        assert backend["memory_rss_gb"] < ram["total_gb"]

        # 3. Ollama section distinguishes selected vs loaded models
        ollama = data["ollama"]
        assert ollama["loading_status"] in ("loaded", "idle", "unavailable")
        assert isinstance(ollama["loaded_models"], list)
        if ollama["loading_status"] != "loaded":
            assert ollama["loaded_models"] == []

        # 4. GPU section present (available or gracefully unavailable)
        gpu = data["gpu"]
        assert isinstance(gpu["available"], bool)
        if gpu["available"]:
            assert gpu["total_vram_mb"] > 0
            assert gpu["free_vram_mb"] >= 0
