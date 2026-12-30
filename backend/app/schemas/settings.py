"""Pydantic schemas for hardware detection, model recommendations, and multi-provider AI settings."""

from typing import Literal

from pydantic import BaseModel, Field

ProviderMode = Literal["auto", "ollama", "gemini", "groq", "openrouter"]


class GPUInfoSchema(BaseModel):
    name: str
    vendor: str
    total_vram_mb: int
    free_vram_mb: int
    used_vram_mb: int
    total_vram_gb: float
    free_vram_gb: float
    used_percent: float
    utilization_percent: float | None = None
    driver_version: str | None = None


class HardwareProfileSchema(BaseModel):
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
    gpus: list[GPUInfoSchema] = Field(default_factory=list)
    gpu_detection_note: str | None = None


class RecommendedModelSchema(BaseModel):
    name: str
    display_name: str
    approx_size_gb: float
    min_vram_gb: float
    min_ram_gb: float
    quantization: str
    purpose: str
    installed: bool
    fit: str


class HardwareRecommendationSchema(BaseModel):
    tier: str
    tier_label: str
    recommended_provider: str
    recommended_execution_mode: Literal["local", "cloud"]
    summary: str
    preferred_ollama_model: str
    recommended_models: list[RecommendedModelSchema] = Field(default_factory=list)
    cautions: list[str] = Field(default_factory=list)


class InstalledOllamaModelFitSchema(BaseModel):
    name: str
    size_bytes: int | None = None
    parameter_size: str | None = None
    quantization_level: str | None = None
    is_embedding_model: bool = False
    fit: str = "fits_comfortably"


class CloudModelSchema(BaseModel):
    name: str
    display_name: str
    input_token_limit: int | None = None
    output_token_limit: int | None = None


# Alias kept for backward compatibility
GeminiModelSchema = CloudModelSchema


class ProviderSummarySchema(BaseModel):
    provider: str
    execution_mode: Literal["local", "cloud"]
    available: bool
    configured: bool = True
    models_count: int = 0
    error: str | None = None


class ActiveRouteSchema(BaseModel):
    provider: str | None = None
    execution_mode: Literal["local", "cloud"] | None = None
    model: str | None = None
    reason: str
    fallback_used: bool = False
    available: bool = False


class AISettingsResponse(BaseModel):
    provider_mode: ProviderMode
    ollama_model: str
    gemini_model: str
    gemini_configured: bool
    gemini_key_masked: str | None = None
    groq_model: str
    groq_configured: bool
    groq_key_masked: str | None = None
    openrouter_model: str
    openrouter_configured: bool
    openrouter_key_masked: str | None = None
    weather_city: str
    allow_cloud_documents: bool
    ollama_status: ProviderSummarySchema
    gemini_status: ProviderSummarySchema
    groq_status: ProviderSummarySchema
    openrouter_status: ProviderSummarySchema
    active_chat_route: ActiveRouteSchema
    installed_ollama_models: list[InstalledOllamaModelFitSchema] = Field(default_factory=list)
    gemini_models: list[CloudModelSchema] = Field(default_factory=list)
    groq_models: list[CloudModelSchema] = Field(default_factory=list)
    openrouter_models: list[CloudModelSchema] = Field(default_factory=list)


class UpdateAISettingsRequest(BaseModel):
    provider_mode: ProviderMode | None = None
    ollama_model: str | None = Field(default=None, max_length=120)
    gemini_model: str | None = Field(default=None, max_length=120)
    gemini_api_key: str | None = Field(default=None, max_length=256)
    clear_gemini_api_key: bool = False
    groq_model: str | None = Field(default=None, max_length=160)
    groq_api_key: str | None = Field(default=None, max_length=256)
    clear_groq_api_key: bool = False
    openrouter_model: str | None = Field(default=None, max_length=160)
    openrouter_api_key: str | None = Field(default=None, max_length=256)
    clear_openrouter_api_key: bool = False
    weather_city: str | None = Field(default=None, max_length=100)
    allow_cloud_documents: bool | None = None


class ProviderTestRequest(BaseModel):
    api_key: str | None = Field(default=None, max_length=256)


GeminiTestRequest = ProviderTestRequest


class ProviderTestResponse(BaseModel):
    ok: bool
    message: str
    models_count: int = 0
    models: list[CloudModelSchema] = Field(default_factory=list)


GeminiTestResponse = ProviderTestResponse
