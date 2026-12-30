"""Pydantic schemas for Study Analytics & Personalization (Phase 6)."""

from datetime import datetime

from pydantic import BaseModel, Field


class AnalyticsTotalsSchema(BaseModel):
    total_conversations: int = 0
    total_messages: int = 0
    total_documents: int = 0
    total_notes: int = 0
    total_summaries: int = 0
    total_quizzes: int = 0
    completed_quizzes: int = 0
    average_quiz_score: float | None = None
    total_flashcards: int = 0
    known_flashcards: int = 0
    needs_revision_flashcards: int = 0
    flashcard_mastery_percent: float | None = None
    active_days_last_14: int = 0


class QuizTrendPointSchema(BaseModel):
    attempt_id: int
    quiz_id: int
    quiz_title: str
    score: float
    correct_count: int
    total_questions: int
    label: str
    completed_at: datetime


class TopicPerformanceSchema(BaseModel):
    topic: str
    total_questions: int
    correct_questions: int
    accuracy_percent: float
    is_weak: bool


class DailyActivityPointSchema(BaseModel):
    date: str  # YYYY-MM-DD
    label: str  # e.g. Dec 25
    chats: int = 0
    study_items: int = 0
    quizzes: int = 0
    documents: int = 0
    total: int = 0


class RecentActivityItemSchema(BaseModel):
    kind: str  # chat | document | note | summary | quiz | flashcards
    title: str
    detail: str
    route: str
    timestamp: datetime


class StudyAnalyticsResponse(BaseModel):
    totals: AnalyticsTotalsSchema
    quiz_score_trend: list[QuizTrendPointSchema] = Field(default_factory=list)
    topic_performance: list[TopicPerformanceSchema] = Field(default_factory=list)
    weak_topics: list[TopicPerformanceSchema] = Field(default_factory=list)
    daily_activity: list[DailyActivityPointSchema] = Field(default_factory=list)
    recent_activity: list[RecentActivityItemSchema] = Field(default_factory=list)
