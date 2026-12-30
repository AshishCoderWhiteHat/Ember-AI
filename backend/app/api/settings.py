"""Hardware intelligence, multi-provider AI settings (Ollama/Gemini/Groq/OpenRouter), and tests."""

from fastapi import APIRouter

from app.ai.base_provider import ProviderError
from app.ai.gemini_provider import GeminiProvider
from app.ai.groq_provider import GroqProvider
from app.ai.model_selector import evaluate_model_fit, recommend_configuration
from app.ai.ollama_provider import OllamaProvider, select_default_chat_model
from app.ai.openrouter_provider import OpenRouterProvider
from app.ai.provider_manager import ProviderManager
from app.core.config import get_settings
from app.core.settings_store import load_ai_settings, mask_api_key, save_ai_settings
from app.hardware.detector import detect_hardware
from app.schemas.settings import (
    AISettingsResponse,
    ActiveRouteSchema,
    CloudModelSchema,
    GPUInfoSchema,
    HardwareProfileSchema,
    HardwareRecommendationSchema,
    InstalledOllamaModelFitSchema,
    ProviderSummarySchema,
    ProviderTestRequest,
    ProviderTestResponse,
    RecommendedModelSchema,
    UpdateAISettingsRequest,
)

router = APIRouter(tags=["settings"])


def _serialize_hardware(hw) -> HardwareProfileSchema:
    return HardwareProfileSchema(
        os_name=hw.os_name,
        os_release=hw.os_release,
        os_version=hw.os_version,
        architecture=hw.architecture,
        cpu_name=hw.cpu_name,
        cpu_physical_cores=hw.cpu_physical_cores,
        cpu_logical_cores=hw.cpu_logical_cores,
        cpu_usage_percent=hw.cpu_usage_percent,
        ram_total_gb=hw.ram_total_gb,
        ram_available_gb=hw.ram_available_gb,
        ram_used_percent=hw.ram_used_percent,
        has_dedicated_gpu=hw.has_dedicated_gpu,
        gpus=[
            GPUInfoSchema(
                name=g.name,
                vendor=g.vendor,
                total_vram_mb=g.total_vram_mb,
                free_vram_mb=g.free_vram_mb,
                used_vram_mb=g.used_vram_mb,
                total_vram_gb=g.total_vram_gb,
                free_vram_gb=g.free_vram_gb,
                used_percent=g.used_percent,
                utilization_percent=g.utilization_percent,
                driver_version=g.driver_version,
            )
            for g in hw.gpus
        ],
        gpu_detection_note=hw.gpu_detection_note,
    )


async def _probe_cloud_provider(
    name: str, provider, configured: bool
) -> tuple[ProviderSummarySchema, list[CloudModelSchema]]:
    if not configured:
        return (
            ProviderSummarySchema(
                provider=name,
                execution_mode="cloud",
                available=False,
                configured=False,
                models_count=0,
                error="API key not configured.",
            ),
            [],
        )
    try:
        raw_models = await provider.list_models()
        models = [
            CloudModelSchema(
                name=m.name,
                display_name=m.details.get("display_name") or m.name,
                input_token_limit=m.details.get("input_token_limit"),
                output_token_limit=m.details.get("output_token_limit"),
            )
            for m in raw_models
        ]
        return (
            ProviderSummarySchema(
                provider=name,
                execution_mode="cloud",
                available=True,
                configured=True,
                models_count=len(models),
                error=None,
            ),
            models,
        )
    except ProviderError as exc:
        return (
            ProviderSummarySchema(
                provider=name,
                execution_mode="cloud",
                available=False,
                configured=True,
                models_count=0,
                error=exc.message,
            ),
            [],
        )


async def _build_settings_response() -> AISettingsResponse:
    app_settings = get_settings()
    prefs = load_ai_settings()
    hw = detect_hardware()

    # Live Ollama check
    ollama = OllamaProvider()
    ollama_models = []
    ollama_error = None
    ollama_ok = False
    try:
        ollama_models = await ollama.list_models()
        ollama_ok = True
    except ProviderError as exc:
        ollama_error = exc.message

    ollama_model_items = [
        InstalledOllamaModelFitSchema(
            name=m.name,
            size_bytes=m.size_bytes,
            parameter_size=m.parameter_size,
            quantization_level=m.quantization_level,
            is_embedding_model=m.is_embedding_model,
            fit=evaluate_model_fit(m, hw) if not m.is_embedding_model else "fits_comfortably",
        )
        for m in ollama_models
    ]

    gemini_configured = bool(prefs.gemini_api_key.strip())
    groq_configured = bool(prefs.groq_api_key.strip())
    openrouter_configured = bool(prefs.openrouter_api_key.strip())

    gemini_status, gemini_models = await _probe_cloud_provider(
        "gemini", GeminiProvider(api_key=prefs.gemini_api_key), gemini_configured
    )
    groq_status, groq_models = await _probe_cloud_provider(
        "groq", GroqProvider(api_key=prefs.groq_api_key), groq_configured
    )
    openrouter_status, openrouter_models = await _probe_cloud_provider(
        "openrouter", OpenRouterProvider(api_key=prefs.openrouter_api_key), openrouter_configured
    )

    # Effective active route for chat
    manager = ProviderManager(settings_data=prefs)
    try:
        resolved = await manager.resolve(purpose="chat")
        active_route = ActiveRouteSchema(
            provider=resolved.provider.name,
            execution_mode=resolved.provider.execution_mode,
            model=resolved.model,
            reason=resolved.reason,
            fallback_used=resolved.fallback_used,
            available=True,
        )
    except ProviderError as exc:
        active_route = ActiveRouteSchema(
            provider=None,
            execution_mode=None,
            model=None,
            reason=exc.message,
            fallback_used=False,
            available=False,
        )

    effective_ollama_model = (
        prefs.ollama_model
        or select_default_chat_model(ollama_models, app_settings.OLLAMA_DEFAULT_MODEL)
        or ""
    )

    return AISettingsResponse(
        provider_mode=prefs.provider_mode,
        ollama_model=effective_ollama_model,
        gemini_model=prefs.gemini_model,
        gemini_configured=gemini_configured,
        gemini_key_masked=mask_api_key(prefs.gemini_api_key),
        groq_model=prefs.groq_model,
        groq_configured=groq_configured,
        groq_key_masked=mask_api_key(prefs.groq_api_key),
        openrouter_model=prefs.openrouter_model,
        openrouter_configured=openrouter_configured,
        openrouter_key_masked=mask_api_key(prefs.openrouter_api_key),
        weather_city=prefs.weather_city,
        allow_cloud_documents=prefs.allow_cloud_documents,
        ollama_status=ProviderSummarySchema(
            provider="ollama",
            execution_mode="local",
            available=ollama_ok,
            configured=True,
            models_count=len([m for m in ollama_models if not m.is_embedding_model]),
            error=ollama_error,
        ),
        gemini_status=gemini_status,
        groq_status=groq_status,
        openrouter_status=openrouter_status,
        active_chat_route=active_route,
        installed_ollama_models=ollama_model_items,
        gemini_models=gemini_models,
        groq_models=groq_models,
        openrouter_models=openrouter_models,
    )


@router.get("/hardware", response_model=HardwareProfileSchema)
def get_hardware_profile() -> HardwareProfileSchema:
    return _serialize_hardware(detect_hardware())


@router.get("/hardware/recommendations", response_model=HardwareRecommendationSchema)
async def get_hardware_recommendations() -> HardwareRecommendationSchema:
    hw = detect_hardware()
    installed = []
    try:
        installed = await OllamaProvider().list_models()
    except ProviderError:
        installed = []

    rec = recommend_configuration(hw, installed)
    return HardwareRecommendationSchema(
        tier=rec.tier,
        tier_label=rec.tier_label,
        recommended_provider=rec.recommended_provider,
        recommended_execution_mode=rec.recommended_execution_mode,
        summary=rec.summary,
        preferred_ollama_model=rec.preferred_ollama_model,
        recommended_models=[
            RecommendedModelSchema(
                name=m.name,
                display_name=m.display_name,
                approx_size_gb=m.approx_size_gb,
                min_vram_gb=m.min_vram_gb,
                min_ram_gb=m.min_ram_gb,
                quantization=m.quantization,
                purpose=m.purpose,
                installed=m.installed,
                fit=m.fit,
            )
            for m in rec.recommended_models
        ],
        cautions=rec.cautions,
    )


@router.get("/settings/ai", response_model=AISettingsResponse)
async def read_ai_settings() -> AISettingsResponse:
    return await _build_settings_response()


@router.put("/settings/ai", response_model=AISettingsResponse)
async def update_ai_settings(payload: UpdateAISettingsRequest) -> AISettingsResponse:
    current = load_ai_settings()

    if payload.provider_mode is not None:
        current.provider_mode = payload.provider_mode
    if payload.ollama_model is not None:
        current.ollama_model = payload.ollama_model.strip()

    if payload.gemini_model is not None and payload.gemini_model.strip():
        current.gemini_model = payload.gemini_model.strip()
    if payload.clear_gemini_api_key:
        current.gemini_api_key = ""
    elif payload.gemini_api_key is not None and payload.gemini_api_key.strip():
        current.gemini_api_key = payload.gemini_api_key.strip()

    if payload.groq_model is not None and payload.groq_model.strip():
        current.groq_model = payload.groq_model.strip()
    if payload.clear_groq_api_key:
        current.groq_api_key = ""
    elif payload.groq_api_key is not None and payload.groq_api_key.strip():
        current.groq_api_key = payload.groq_api_key.strip()

    if payload.openrouter_model is not None and payload.openrouter_model.strip():
        current.openrouter_model = payload.openrouter_model.strip()
    if payload.clear_openrouter_api_key:
        current.openrouter_api_key = ""
    elif payload.openrouter_api_key is not None and payload.openrouter_api_key.strip():
        current.openrouter_api_key = payload.openrouter_api_key.strip()

    if payload.weather_city is not None and payload.weather_city.strip():
        current.weather_city = payload.weather_city.strip()

    if payload.allow_cloud_documents is not None:
        current.allow_cloud_documents = payload.allow_cloud_documents

    save_ai_settings(current)
    return await _build_settings_response()


async def _run_provider_test(label: str, provider, key: str) -> ProviderTestResponse:
    if not key:
        return ProviderTestResponse(
            ok=False,
            message=f"Enter a {label} API key first to test the connection.",
            models_count=0,
            models=[],
        )
    try:
        raw_models = await provider.list_models()
        models = [
            CloudModelSchema(
                name=m.name,
                display_name=m.details.get("display_name") or m.name,
                input_token_limit=m.details.get("input_token_limit"),
                output_token_limit=m.details.get("output_token_limit"),
            )
            for m in raw_models
        ]
        return ProviderTestResponse(
            ok=True,
            message=f"Connected to {label} ({len(models)} models available).",
            models_count=len(models),
            models=models,
        )
    except ProviderError as exc:
        return ProviderTestResponse(
            ok=False,
            message=exc.message,
            models_count=0,
            models=[],
        )


@router.post("/settings/gemini/test", response_model=ProviderTestResponse)
async def test_gemini_connection(payload: ProviderTestRequest) -> ProviderTestResponse:
    prefs = load_ai_settings()
    key = (payload.api_key or "").strip() or prefs.gemini_api_key
    return await _run_provider_test("Google Gemini API", GeminiProvider(api_key=key), key)


@router.post("/settings/groq/test", response_model=ProviderTestResponse)
async def test_groq_connection(payload: ProviderTestRequest) -> ProviderTestResponse:
    prefs = load_ai_settings()
    key = (payload.api_key or "").strip() or prefs.groq_api_key
    return await _run_provider_test("Groq API", GroqProvider(api_key=key), key)


@router.post("/settings/openrouter/test", response_model=ProviderTestResponse)
async def test_openrouter_connection(payload: ProviderTestRequest) -> ProviderTestResponse:
    prefs = load_ai_settings()
    key = (payload.api_key or "").strip() or prefs.openrouter_api_key
    return await _run_provider_test("OpenRouter API", OpenRouterProvider(api_key=key), key)
