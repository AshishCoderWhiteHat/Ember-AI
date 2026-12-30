"""Lightweight live resource monitoring using psutil, nvidia-smi, and Ollama /api/ps.

Strictly reports real measured values only; never substitutes system-wide RAM
for EMBER's backend process memory and never fabricates missing telemetry.
"""

from datetime import datetime, timezone
import os
import shutil
import subprocess

import httpx
import psutil

from app.core.config import get_settings
from app.core.settings_store import load_ai_settings
from app.schemas.monitoring import (
    GPUMetricsSchema,
    LiveResourceMonitoringResponse,
    OllamaLoadedModelSchema,
    OllamaMonitoringSchema,
    ProcessMetricsSchema,
    SystemRAMMetricsSchema,
)

OLLAMA_PROCESS_NAMES = {
    "ollama",
    "ollama.exe",
    "ollama app",
    "ollama app.exe",
    "ollama_llama_server",
    "ollama_llama_server.exe",
}


def _collect_system_ram() -> SystemRAMMetricsSchema:
    vm = psutil.virtual_memory()
    return SystemRAMMetricsSchema(
        total_gb=round(vm.total / (1024**3), 2),
        used_gb=round((vm.total - vm.available) / (1024**3), 2),
        available_gb=round(vm.available / (1024**3), 2),
        used_percent=round(float(vm.percent), 1),
    )


def _collect_backend_process() -> ProcessMetricsSchema:
    try:
        proc = psutil.Process(os.getpid())
        rss_bytes = proc.memory_info().rss
        return ProcessMetricsSchema(
            available=True,
            status="running",
            pid=proc.pid,
            process_count=1,
            memory_rss_mb=round(rss_bytes / (1024**2), 1),
            memory_rss_gb=round(rss_bytes / (1024**3), 3),
            note="FastAPI backend process RSS (private working memory only).",
        )
    except (psutil.Error, OSError) as exc:
        return ProcessMetricsSchema(
            available=False,
            status="unavailable",
            pid=os.getpid(),
            process_count=0,
            memory_rss_mb=None,
            memory_rss_gb=None,
            note=f"Unable to inspect EMBER backend process: {exc}",
        )


def _collect_ollama_process() -> ProcessMetricsSchema:
    total_rss = 0
    matched_pids: list[int] = []
    seen_pids: set[int] = set()

    try:
        for proc in psutil.process_iter(["pid", "name"]):
            try:
                pid = proc.info.get("pid")
                if pid in seen_pids:
                    continue
                name = (proc.info.get("name") or "").strip().lower()
                if name in OLLAMA_PROCESS_NAMES or name.startswith("ollama_llama_server"):
                    mem = proc.memory_info()
                    total_rss += mem.rss
                    seen_pids.add(pid)
                    matched_pids.append(pid)
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
                continue
    except (psutil.Error, OSError) as exc:
        return ProcessMetricsSchema(
            available=False,
            status="unavailable",
            process_count=0,
            note=f"Unable to inspect Ollama processes: {exc}",
        )

    if not matched_pids:
        return ProcessMetricsSchema(
            available=True,
            status="not_running",
            process_count=0,
            memory_rss_mb=None,
            memory_rss_gb=None,
            note="No local Ollama process detected.",
        )

    return ProcessMetricsSchema(
        available=True,
        status="running",
        pid=matched_pids[0],
        process_count=len(matched_pids),
        memory_rss_mb=round(total_rss / (1024**2), 1),
        memory_rss_gb=round(total_rss / (1024**3), 3),
        note=(
            f"Combined RSS across {len(matched_pids)} Ollama process"
            f"{'' if len(matched_pids) == 1 else 'es'}."
        ),
    )


async def _collect_ollama_loaded_models(base_url: str) -> tuple[bool, list[OllamaLoadedModelSchema], str | None]:
    url = f"{base_url.rstrip('/')}/api/ps"
    try:
        async with httpx.AsyncClient(timeout=2.5) as client:
            response = await client.get(url)
    except httpx.ConnectError:
        return False, [], f"Ollama service is unreachable at {base_url}."
    except httpx.TimeoutException:
        return False, [], "Timed out querying Ollama loaded models (/api/ps)."
    except httpx.HTTPError as exc:
        return False, [], f"Failed to query Ollama /api/ps: {exc}"

    if response.status_code != 200:
        return False, [], f"Ollama /api/ps returned HTTP {response.status_code}."

    try:
        payload = response.json()
    except ValueError:
        return False, [], "Invalid JSON response from Ollama /api/ps."

    loaded: list[OllamaLoadedModelSchema] = []
    for entry in payload.get("models") or []:
        name = str(entry.get("name") or entry.get("model") or "").strip()
        if not name:
            continue
        size_bytes = entry.get("size")
        size_vram_bytes = entry.get("size_vram")
        size_ram_bytes = None
        if isinstance(size_bytes, (int, float)) and isinstance(size_vram_bytes, (int, float)):
            size_ram_bytes = max(0, int(size_bytes) - int(size_vram_bytes))
        details = entry.get("details") or {}
        loaded.append(
            OllamaLoadedModelSchema(
                name=name,
                size_bytes=int(size_bytes) if isinstance(size_bytes, (int, float)) else None,
                size_vram_bytes=(
                    int(size_vram_bytes) if isinstance(size_vram_bytes, (int, float)) else None
                ),
                size_ram_bytes=size_ram_bytes,
                parameter_size=details.get("parameter_size"),
                quantization_level=details.get("quantization_level"),
                expires_at=entry.get("expires_at"),
            )
        )
    return True, loaded, None


def _collect_gpu_metrics() -> GPUMetricsSchema:
    nvidia_smi = shutil.which("nvidia-smi")
    if not nvidia_smi:
        return GPUMetricsSchema(
            available=False,
            note="No NVIDIA GPU monitoring tool (nvidia-smi) detected.",
        )

    cmd = [
        nvidia_smi,
        "--query-gpu=name,memory.total,memory.used,memory.free,utilization.gpu,driver_version",
        "--format=csv,noheader,nounits",
    ]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=2.5, check=False)
    except Exception as exc:
        return GPUMetricsSchema(
            available=False,
            note=f"Failed to query nvidia-smi: {exc}",
        )

    if result.returncode != 0 or not result.stdout.strip():
        return GPUMetricsSchema(
            available=False,
            note=(result.stderr or "").strip() or "No active NVIDIA GPU metrics reported.",
        )

    first_line = result.stdout.strip().splitlines()[0]
    parts = [p.strip() for p in first_line.split(",")]
    if len(parts) < 4:
        return GPUMetricsSchema(
            available=False,
            note="Unexpected output format from nvidia-smi.",
        )

    try:
        name = parts[0]
        total_mb = int(float(parts[1]))
        used_mb = int(float(parts[2]))
        free_mb = int(float(parts[3]))
    except ValueError:
        return GPUMetricsSchema(
            available=False,
            note="Could not parse VRAM values from nvidia-smi.",
        )

    util = None
    if len(parts) >= 5 and parts[4] not in ("", "N/A", "[N/A]"):
        try:
            util = round(float(parts[4]), 1)
        except ValueError:
            util = None

    driver = parts[5] if len(parts) >= 6 and parts[5] not in ("", "N/A", "[N/A]") else None
    used_pct = round((used_mb / total_mb) * 100, 1) if total_mb > 0 else None

    return GPUMetricsSchema(
        available=True,
        name=name,
        total_vram_mb=total_mb,
        used_vram_mb=used_mb,
        free_vram_mb=free_mb,
        total_vram_gb=round(total_mb / 1024, 2),
        used_vram_gb=round(used_mb / 1024, 2),
        free_vram_gb=round(free_mb / 1024, 2),
        used_percent=used_pct,
        utilization_percent=util,
        driver_version=driver,
        note=None,
    )


async def collect_live_monitoring() -> LiveResourceMonitoringResponse:
    """Gather a single lightweight snapshot of RAM, backend RSS, Ollama, and GPU telemetry."""
    app_settings = get_settings()
    ai_prefs = load_ai_settings()

    system_ram = _collect_system_ram()
    backend_proc = _collect_backend_process()
    ollama_proc = _collect_ollama_process()
    service_ok, loaded_models, ollama_error = await _collect_ollama_loaded_models(
        app_settings.OLLAMA_BASE_URL
    )
    gpu = _collect_gpu_metrics()

    if not service_ok:
        loading_status = "unavailable"
    elif loaded_models:
        loading_status = "loaded"
    else:
        loading_status = "idle"

    selected_model = (ai_prefs.ollama_model or app_settings.OLLAMA_DEFAULT_MODEL or "").strip() or None

    return LiveResourceMonitoringResponse(
        timestamp=datetime.now(timezone.utc),
        system_ram=system_ram,
        ember_backend=backend_proc,
        ollama=OllamaMonitoringSchema(
            service_available=service_ok,
            process=ollama_proc,
            selected_model=selected_model,
            loaded_models=loaded_models,
            loading_status=loading_status,
            error=ollama_error,
        ),
        gpu=gpu,
    )
