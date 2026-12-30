"""Local backend hardware detection using psutil and NVIDIA nvidia-smi when available."""

from dataclasses import dataclass, field
import os
import platform
import shutil
import subprocess

import psutil


@dataclass(frozen=True)
class GPUInfo:
    name: str
    vendor: str
    total_vram_mb: int
    free_vram_mb: int
    used_vram_mb: int
    utilization_percent: float | None = None
    driver_version: str | None = None

    @property
    def total_vram_gb(self) -> float:
        return round(self.total_vram_mb / 1024, 2)

    @property
    def free_vram_gb(self) -> float:
        return round(self.free_vram_mb / 1024, 2)

    @property
    def used_percent(self) -> float:
        if self.total_vram_mb <= 0:
            return 0.0
        return round((self.used_vram_mb / self.total_vram_mb) * 100, 1)


@dataclass(frozen=True)
class HardwareProfile:
    os_name: str
    os_release: str
    os_version: str
    architecture: str
    cpu_name: str
    cpu_physical_cores: int
    cpu_logical_cores: int
    cpu_usage_percent: float
    ram_total_gb: float
    ram_available_gb: float
    ram_used_percent: float
    has_dedicated_gpu: bool
    gpus: list[GPUInfo] = field(default_factory=list)
    gpu_detection_note: str | None = None

    @property
    def primary_gpu(self) -> GPUInfo | None:
        return self.gpus[0] if self.gpus else None


def _get_cpu_name() -> str:
    # Prefer OS-friendly CPU label on Windows without blocking WMI calls.
    if platform.system() == "Windows":
        try:
            import winreg

            key = winreg.OpenKey(
                winreg.HKEY_LOCAL_MACHINE,
                r"HARDWARE\DESCRIPTION\System\CentralProcessor\0",
            )
            name, _ = winreg.QueryValueEx(key, "ProcessorNameString")
            winreg.CloseKey(key)
            if name and str(name).strip():
                return " ".join(str(name).split())
        except Exception:
            pass

    proc = platform.processor()
    if proc and proc.strip():
        return " ".join(proc.split())
    return os.environ.get("PROCESSOR_IDENTIFIER") or "Unknown CPU"


def _detect_nvidia_gpus() -> tuple[list[GPUInfo], str | None]:
    nvidia_smi = shutil.which("nvidia-smi")
    if not nvidia_smi:
        return [], "No NVIDIA GPU tool (nvidia-smi) detected; assuming CPU/integrated graphics."

    cmd = [
        nvidia_smi,
        "--query-gpu=name,memory.total,memory.free,memory.used,utilization.gpu,driver_version",
        "--format=csv,noheader,nounits",
    ]
    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
    except Exception as exc:
        return [], f"Unable to query nvidia-smi: {exc}"

    if result.returncode != 0 or not result.stdout.strip():
        stderr = (result.stderr or "").strip()
        return [], stderr or "No active NVIDIA GPU reported by nvidia-smi."

    gpus: list[GPUInfo] = []
    for raw_line in result.stdout.strip().splitlines():
        parts = [p.strip() for p in raw_line.split(",")]
        if len(parts) < 4:
            continue
        try:
            name = parts[0]
            total_mb = int(float(parts[1]))
            free_mb = int(float(parts[2]))
            used_mb = int(float(parts[3]))
            util = None
            if len(parts) >= 5 and parts[4] not in ("", "N/A", "[N/A]"):
                try:
                    util = float(parts[4])
                except ValueError:
                    util = None
            driver = parts[5] if len(parts) >= 6 and parts[5] not in ("", "N/A") else None
            gpus.append(
                GPUInfo(
                    name=name,
                    vendor="NVIDIA",
                    total_vram_mb=total_mb,
                    free_vram_mb=free_mb,
                    used_vram_mb=used_mb,
                    utilization_percent=util,
                    driver_version=driver,
                )
            )
        except ValueError:
            continue

    if not gpus:
        return [], "nvidia-smi did not return parseable GPU metrics."
    return gpus, None


def detect_hardware() -> HardwareProfile:
    """Inspect live local system hardware specs on the backend."""
    vm = psutil.virtual_memory()
    physical_cores = psutil.cpu_count(logical=False) or 1
    logical_cores = psutil.cpu_count(logical=True) or physical_cores
    cpu_usage = float(psutil.cpu_percent(interval=0.1))

    gpus, note = _detect_nvidia_gpus()

    return HardwareProfile(
        os_name=platform.system(),
        os_release=platform.release(),
        os_version=platform.version(),
        architecture=platform.machine(),
        cpu_name=_get_cpu_name(),
        cpu_physical_cores=physical_cores,
        cpu_logical_cores=logical_cores,
        cpu_usage_percent=round(cpu_usage, 1),
        ram_total_gb=round(vm.total / (1024**3), 1),
        ram_available_gb=round(vm.available / (1024**3), 1),
        ram_used_percent=round(float(vm.percent), 1),
        has_dedicated_gpu=len(gpus) > 0,
        gpus=gpus,
        gpu_detection_note=note,
    )
