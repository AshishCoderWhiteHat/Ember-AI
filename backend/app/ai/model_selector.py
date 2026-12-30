"""Hardware-aware local model recommendations and resource-fit evaluation."""

from dataclasses import dataclass, field
import re

from app.ai.base_provider import ModelInfo
from app.hardware.detector import HardwareProfile


@dataclass(frozen=True)
class RecommendedModel:
    name: str
    display_name: str
    approx_size_gb: float
    min_vram_gb: float
    min_ram_gb: float
    quantization: str
    purpose: str
    installed: bool = False
    fit: str = "fits_comfortably"  # fits_comfortably | tight_fit | exceeds_vram


@dataclass(frozen=True)
class HardwareRecommendation:
    tier: str  # high_vram | mid_vram | entry_vram | cpu_only
    tier_label: str
    recommended_provider: str  # ollama | gemini
    recommended_execution_mode: str  # local | cloud
    summary: str
    preferred_ollama_model: str
    recommended_models: list[RecommendedModel] = field(default_factory=list)
    cautions: list[str] = field(default_factory=list)


# Curated compact Q4-quantized models suitable for academic study tasks.
MODEL_CATALOG: list[dict] = [
    {
        "name": "llama3.2:3b",
        "display_name": "Llama 3.2 3B",
        "approx_size_gb": 2.0,
        "min_vram_gb": 3.0,
        "min_ram_gb": 6.0,
        "quantization": "Q4_K_M",
        "purpose": "Fast general tutoring, summaries, and grounded RAG chat.",
    },
    {
        "name": "qwen2.5:3b",
        "display_name": "Qwen 2.5 3B",
        "approx_size_gb": 1.9,
        "min_vram_gb": 3.0,
        "min_ram_gb": 6.0,
        "quantization": "Q4_K_M",
        "purpose": "Strong reasoning, math, and structured study notes in a compact footprint.",
    },
    {
        "name": "phi3.5:3.8b",
        "display_name": "Phi-3.5 Mini 3.8B",
        "approx_size_gb": 2.2,
        "min_vram_gb": 3.5,
        "min_ram_gb": 8.0,
        "quantization": "Q4_K_M",
        "purpose": "Concise textbook-style explanations and coding concepts.",
    },
    {
        "name": "qwen2.5:7b",
        "display_name": "Qwen 2.5 7B",
        "approx_size_gb": 4.7,
        "min_vram_gb": 5.5,
        "min_ram_gb": 12.0,
        "quantization": "Q4_K_M",
        "purpose": "Higher-depth academic reasoning and multi-document synthesis.",
    },
    {
        "name": "llama3.1:8b",
        "display_name": "Llama 3.1 8B",
        "approx_size_gb": 4.9,
        "min_vram_gb": 6.0,
        "min_ram_gb": 14.0,
        "quantization": "Q4_K_M",
        "purpose": "Strong all-around tutoring when >= 8 GB VRAM is available.",
    },
    {
        "name": "llama3.2:1b",
        "display_name": "Llama 3.2 1B",
        "approx_size_gb": 1.3,
        "min_vram_gb": 1.8,
        "min_ram_gb": 4.0,
        "quantization": "Q4_K_M",
        "purpose": "Ultra-light fallback for low-memory laptops or CPU-only inference.",
    },
]


def _estimate_model_gb_from_info(model: ModelInfo) -> float:
    if model.size_bytes and model.size_bytes > 0:
        return model.size_bytes / (1024**3)
    param = (model.parameter_size or "").upper()
    match = re.search(r"(\d+(?:\.\d+)?)\s*B", param)
    if match:
        return float(match.group(1)) * 0.65
    return 2.5


def evaluate_model_fit(model: ModelInfo, hardware: HardwareProfile) -> str:
    """Assess whether an installed Ollama model fits comfortably in available memory."""
    est_gb = _estimate_model_gb_from_info(model)
    gpu = hardware.primary_gpu

    if gpu is not None:
        vram_gb = gpu.total_vram_gb
        if est_gb <= vram_gb * 0.65:
            return "fits_comfortably"
        if est_gb <= vram_gb * 0.92:
            return "tight_fit"
        return "exceeds_vram"

    # CPU-only path evaluated against total RAM.
    if est_gb <= hardware.ram_total_gb * 0.30:
        return "fits_comfortably"
    if est_gb <= hardware.ram_total_gb * 0.50:
        return "tight_fit"
    return "exceeds_vram"


def _evaluate_catalog_fit(entry: dict, hardware: HardwareProfile) -> str:
    gpu = hardware.primary_gpu
    if gpu is not None:
        vram_gb = gpu.total_vram_gb
        if vram_gb >= entry["min_vram_gb"] + 1.5:
            return "fits_comfortably"
        if vram_gb >= entry["min_vram_gb"]:
            return "tight_fit"
        return "exceeds_vram"

    if hardware.ram_total_gb >= entry["min_ram_gb"] + 4.0 and entry["approx_size_gb"] <= 2.2:
        return "fits_comfortably"
    if hardware.ram_total_gb >= entry["min_ram_gb"]:
        return "tight_fit"
    return "exceeds_vram"


def _is_installed(catalog_name: str, installed_names: set[str]) -> bool:
    if catalog_name in installed_names:
        return True
    base = catalog_name.split(":")[0]
    return any(n == f"{base}:latest" for n in installed_names)


def recommend_configuration(
    hardware: HardwareProfile,
    installed_models: list[ModelInfo] | None = None,
) -> HardwareRecommendation:
    """Compute realistic local/cloud AI recommendations from live hardware specs."""
    installed_list = installed_models or []
    installed_names = {m.name for m in installed_list if not m.is_embedding_model}

    gpu = hardware.primary_gpu
    vram_gb = gpu.total_vram_gb if gpu else 0.0
    ram_gb = hardware.ram_total_gb

    cautions: list[str] = []

    if gpu and vram_gb >= 8.0 and ram_gb >= 16.0:
        tier = "high_vram"
        tier_label = "Capable Local GPU"
        recommended_provider = "ollama"
        recommended_execution_mode = "local"
        summary = (
            f"{gpu.name} ({vram_gb:.1f} GB VRAM) and {ram_gb:.1f} GB RAM easily run "
            "quantized 7B–8B local models with fast streaming."
        )
        candidate_names = ["qwen2.5:7b", "llama3.1:8b", "llama3.2:3b", "qwen2.5:3b"]
    elif gpu and vram_gb >= 5.0 and ram_gb >= 12.0:
        tier = "mid_vram"
        tier_label = "Balanced Local GPU"
        recommended_provider = "ollama"
        recommended_execution_mode = "local"
        summary = (
            f"{gpu.name} ({vram_gb:.1f} GB VRAM) with {ram_gb:.1f} GB RAM is well suited for "
            "compact Q4 quantized 3B–4B models locally. Smaller 7B Q4 models work with limited context; "
            "use Gemini when you want cloud speed or deeper reasoning."
        )
        candidate_names = ["llama3.2:3b", "qwen2.5:3b", "phi3.5:3.8b", "qwen2.5:7b"]
        cautions.append("Avoid loading 13B+ models locally — they exceed 6 GB VRAM and will offload heavily to CPU.")
        if hardware.ram_available_gb < 5.0:
            cautions.append(
                f"Only {hardware.ram_available_gb:.1f} GB RAM is currently free. Close heavy apps before loading larger models."
            )
    elif gpu and vram_gb >= 3.0 and ram_gb >= 8.0:
        tier = "entry_vram"
        tier_label = "Entry Local GPU"
        recommended_provider = "ollama"
        recommended_execution_mode = "local"
        summary = (
            f"{gpu.name} ({vram_gb:.1f} GB VRAM) can run lightweight 1B–3B quantized models. "
            "Google Gemini is a great optional cloud boost for complex academic prompts."
        )
        candidate_names = ["llama3.2:3b", "qwen2.5:3b", "llama3.2:1b"]
        cautions.append("Stick to 3B or smaller Q4 models to avoid out-of-memory slowdowns.")
    else:
        tier = "cpu_only"
        tier_label = "CPU / Cloud-First"
        recommended_provider = "gemini"
        recommended_execution_mode = "cloud"
        summary = (
            f"No dedicated GPU was detected ({ram_gb:.1f} GB RAM). Google Gemini is recommended "
            "for responsive tutoring, with ultra-light 1B–3B Ollama models available offline."
        )
        candidate_names = ["llama3.2:1b", "llama3.2:3b", "qwen2.5:3b"]
        cautions.append("CPU-only inference can be slow for large prompts and multi-document RAG.")

    by_name = {entry["name"]: entry for entry in MODEL_CATALOG}
    recommendations = [
        RecommendedModel(
            name=by_name[name]["name"],
            display_name=by_name[name]["display_name"],
            approx_size_gb=by_name[name]["approx_size_gb"],
            min_vram_gb=by_name[name]["min_vram_gb"],
            min_ram_gb=by_name[name]["min_ram_gb"],
            quantization=by_name[name]["quantization"],
            purpose=by_name[name]["purpose"],
            installed=_is_installed(name, installed_names),
            fit=_evaluate_catalog_fit(by_name[name], hardware),
        )
        for name in candidate_names
        if name in by_name
    ]

    # Prefer an installed recommendation if available.
    preferred_model = recommendations[0].name
    for rec in recommendations:
        if rec.installed and rec.fit != "exceeds_vram":
            preferred_model = rec.name
            break

    return HardwareRecommendation(
        tier=tier,
        tier_label=tier_label,
        recommended_provider=recommended_provider,
        recommended_execution_mode=recommended_execution_mode,
        summary=summary,
        preferred_ollama_model=preferred_model,
        recommended_models=recommendations,
        cautions=cautions,
    )
