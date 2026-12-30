"""Aggregates all API v1 routers."""

from fastapi import APIRouter

from app.api import analytics, chat, documents, health, monitoring, ollama, settings, study, utilities

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health.router)
api_router.include_router(ollama.router)
api_router.include_router(chat.router)
api_router.include_router(documents.router)
api_router.include_router(settings.router)
api_router.include_router(monitoring.router)
api_router.include_router(study.router)
api_router.include_router(analytics.router)
api_router.include_router(utilities.router)
