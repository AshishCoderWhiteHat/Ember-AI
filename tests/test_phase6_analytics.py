"""Tests for Phase 6 Study Analytics & Weak-Topic Detection."""

from collections.abc import Generator
import json
from pathlib import Path
import sys

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.database.session import Base, get_db
from app.main import create_app
from app.models.study import Flashcard, FlashcardDeck, Quiz, QuizAttempt, StudyNote


@pytest.fixture()
def analytics_env(tmp_path: Path) -> Generator[tuple[TestClient, sessionmaker], None, None]:
    db_path = tmp_path / "analytics_test.db"
    engine = create_engine(f"sqlite:///{db_path.as_posix()}", connect_args={"check_same_thread": False})
    TestingSession = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    Base.metadata.create_all(bind=engine)

    def override_get_db() -> Generator[Session, None, None]:
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as client:
        yield client, TestingSession

    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def test_analytics_overview_empty_state(analytics_env) -> None:
    client, _ = analytics_env
    resp = client.get("/api/v1/analytics/overview")
    assert resp.status_code == 200
    data = resp.json()
    assert data["totals"]["completed_quizzes"] == 0
    assert data["totals"]["average_quiz_score"] is None
    assert len(data["daily_activity"]) == 14
    assert data["weak_topics"] == []


def test_analytics_detects_weak_topics_and_mastery(analytics_env) -> None:
    client, SessionLocal = analytics_env
    with SessionLocal() as db:
        db.add(
            StudyNote(
                title="OS Deadlocks",
                topic="Deadlocks",
                length="short",
                difficulty="beginner",
                content_markdown="## Definitions\nDeadlock.",
                provider="ollama",
                model="llama3.2:3b",
            )
        )
        quiz = Quiz(
            title="Systems Quiz",
            topic="Operating Systems",
            difficulty="medium",
            question_type="mixed",
            questions_json="[]",
            question_count=3,
            provider="ollama",
            model="llama3.2:3b",
        )
        db.add(quiz)
        db.flush()
        db.add(
            QuizAttempt(
                quiz_id=quiz.id,
                score=33.3,
                correct_count=1,
                total_questions=3,
                results_json=json.dumps(
                    [
                        {"topic": "Deadlocks", "is_correct": True},
                        {"topic": "Scheduling", "is_correct": False},
                        {"topic": "Scheduling", "is_correct": False},
                    ]
                ),
            )
        )
        deck = FlashcardDeck(
            title="Core Deck",
            topic="OS",
            card_count=2,
            provider="ollama",
            model="llama3.2:3b",
        )
        db.add(deck)
        db.flush()
        db.add(Flashcard(deck_id=deck.id, question="Q1", answer="A1", status="known"))
        db.add(Flashcard(deck_id=deck.id, question="Q2", answer="A2", status="needs_revision"))
        db.commit()

    resp = client.get("/api/v1/analytics/overview?days=14")
    assert resp.status_code == 200
    data = resp.json()

    assert data["totals"]["completed_quizzes"] == 1
    assert data["totals"]["average_quiz_score"] == 33.3
    assert data["totals"]["flashcard_mastery_percent"] == 50.0
    assert data["totals"]["active_days_last_14"] >= 1
    assert len(data["quiz_score_trend"]) == 1
    assert [t["topic"] for t in data["weak_topics"]] == ["Scheduling"]
    assert len(data["recent_activity"]) >= 3
