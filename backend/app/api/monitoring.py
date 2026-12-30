"""Dedicated real-time resource monitoring API endpoint."""

from fastapi import APIRouter

from app.hardware.monitor import collect_live_monitoring
from app.schemas.monitoring import LiveResourceMonitoringResponse

router = APIRouter(prefix="/system", tags=["monitoring"])


@router.get("/monitoring", response_model=LiveResourceMonitoringResponse)
async def get_live_resource_monitoring() -> LiveResourceMonitoringResponse:
    return await collect_live_monitoring()
