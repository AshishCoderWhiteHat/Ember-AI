"""Study Analytics & Personalization API endpoint (Phase 6)."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.schemas.analytics import StudyAnalyticsResponse
from app.services.analytics_service import build_study_analytics

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/overview", response_model=StudyAnalyticsResponse)
def read_analytics_overview(
    days: int = Query(default=14, ge=7, le=30),
    db: Session = Depends(get_db),
) -> StudyAnalyticsResponse:
    return build_study_analytics(db, days=days)
