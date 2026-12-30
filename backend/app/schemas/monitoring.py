"""Pydantic schemas for real-time local resource monitoring."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class SystemRAMMetricsSchema(BaseModel):
    total_gb: float
    used_gb: float
    available_gb: float
    used_percent: float


class ProcessMetricsSchema(BaseModel):
    available: bool
    status: Literal["running", "not_running", "unavailable"]
    pid: int | None = None
    process_count: int = 0
    memory_rss_mb: float | None = None
    memory_rss_gb: float | None = None
    note: str | None = None


class OllamaLoadedModelSchema(BaseModel):
    name: str
    size_bytes: int | None = None
    size_vram_bytes: int | None = None
    size_ram_bytes: int | None = None
    parameter_size: str | None = None
    quantization_level: str | None = None
    expires_at: str | None = None


class OllamaMonitoringSchema(BaseModel):
    service_available: bool
    process: ProcessMetricsSchema
    selected_model: str | None = None
    loaded_models: list[OllamaLoadedModelSchema] = Field(default_factory=list)
    loading_status: Literal["loaded", "idle", "unavailable"]
    error: str | None = None


class GPUMetricsSchema(BaseModel):
    available: bool
    name: str | None = None
    total_vram_mb: int | None = None
    used_vram_mb: int | None = None
    free_vram_mb: int | None = None
    total_vram_gb: float | None = None
    used_vram_gb: float | None = None
    free_vram_gb: float | None = None
    used_percent: float | None = None
    utilization_percent: float | None = None
    driver_version: str | None = None
    note: str | None = None


class LiveResourceMonitoringResponse(BaseModel):
    timestamp: datetime
    system_ram: SystemRAMMetricsSchema
    ember_backend: ProcessMetricsSchema
    ollama: OllamaMonitoringSchema
    gpu: GPUMetricsSchema
