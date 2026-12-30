"""Unit and integration tests for Phase 5 Study Tools (Notes, Summarizer, Quizzes, Flashcards)."""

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

from app.ai.base_provider import BaseAIProvider, ChatMessageInput, ModelInfo, ProviderStatus
from app.api.study import get_study_service
from app.database.session import Base, get_db
from app.main import create_app
from app.services.json_parser import extract_json_object
from app.services.study_service import StudyService


class StubStudyProvider(BaseAIProvider):
    name = "ollama"
    execution_mode = "local"

    async def check_status(self) -> ProviderStatus:
        return ProviderStatus(provider=self.name, execution_mode=self.execution_mode, available=True)

    async def list_models(self) -> list[ModelInfo]:
        return [ModelInfo(name="llama3.2:3b", provider="ollama")]

    async def chat(
        self,
        *,
        model: str,
        messages: list[ChatMessageInput],
        temperature: float = 0.5,
    ) -> str:
        combined = " ".join(m.content for m in messages).lower()
        if "flashcard" in combined:
            return (
                "```json\n"
                + json.dumps(
                    {
                        "title": "OS Deadlock Deck",
                        "cards": [
                            {
                                "question": "Name one Coffman condition.",
                                "answer": "Mutual exclusion.",
                                "hint": "Only one process holds the resource.",
                            },
                            {
                                "question": "What is circular wait?",
                                "answer": "A cycle of processes waiting on each other's resources.",
                                "hint": "Think of a ring.",
                            },
                        ],
                    }
                )
                + "\n```"
            )
        if "quiz" in combined:
            return json.dumps(
                {
                    "title": "Deadlock Quiz",
                    "questions": [
                        {
                            "type": "mcq",
                            "question": "Which is a Coffman condition?",
                            "options": ["Circular wait", "Paging", "Caching", "Pooling"],
                            "correct_answer": "Circular wait",
                            "explanation": "Circular wait is one of the four necessary conditions.",
                            "topic": "Deadlocks",
                        },
                        {
                            "type": "true_false",
                            "question": "Deadlock can occur without mutual exclusion.",
                            "options": ["True", "False"],
                            "correct_answer": "False",
                            "explanation": "All four Coffman conditions must hold.",
                            "topic": "Deadlocks",
                        },
                        {
                            "type": "short_answer",
                            "question": "What term describes a cycle of waiting processes?",
                            "options": [],
                            "correct_answer": "Circular wait",
                            "explanation": "Each process waits for a resource held by the next.",
                            "topic": "Deadlocks",
                        },
                    ],
                }
            )
        return "## Definitions\n- Sample academic content.\n\n## Quick Revision Summary\n- Key takeaway."

    async def stream_chat(self, *, model: str, messages: list[ChatMessageInput], temperature: float = 0.7):
        yield "ok"


@pytest.fixture()
def study_client(tmp_path: Path) -> Generator[TestClient, None, None]:
    db_path = tmp_path / "study_test.db"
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
    app.dependency_overrides[get_study_service] = lambda: StudyService(provider=StubStudyProvider())

    with TestClient(app) as client:
        yield client

    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def test_json_extractor_strips_fences_and_chatter() -> None:
    raw = 'Here is your JSON:\n```json\n{"a": 1, "b": "ok"}\n```\nHope this helps!'
    assert extract_json_object(raw) == {"a": 1, "b": "ok"}


def test_notes_and_summary_crud(study_client: TestClient) -> None:
    note_resp = study_client.post(
        "/api/v1/study/notes",
        json={"topic": "Operating System Deadlocks", "length": "short", "difficulty": "beginner"},
    )
    assert note_resp.status_code == 201
    note_id = note_resp.json()["id"]
    assert "## Definitions" in note_resp.json()["content_markdown"]
    assert len(study_client.get("/api/v1/study/notes").json()) == 1
    assert study_client.delete(f"/api/v1/study/notes/{note_id}").status_code == 204

    sum_resp = study_client.post(
        "/api/v1/study/summaries",
        json={
            "source_text": "Deadlocks happen when four Coffman conditions hold simultaneously.",
            "style": "short_revision",
        },
    )
    assert sum_resp.status_code == 201
    sum_id = sum_resp.json()["id"]
    assert study_client.delete(f"/api/v1/study/summaries/{sum_id}").status_code == 204

    bad_sum = study_client.post("/api/v1/study/summaries", json={"style": "chapter"})
    assert bad_sum.status_code == 400


def test_quiz_generate_grade_and_dashboard_count(study_client: TestClient) -> None:
    quiz_resp = study_client.post(
        "/api/v1/study/quizzes",
        json={
            "topic": "Deadlocks",
            "difficulty": "medium",
            "question_type": "mixed",
            "question_count": 3,
        },
    )
    assert quiz_resp.status_code == 201
    quiz = quiz_resp.json()
    assert quiz["question_count"] == 3
    # Public detail must NOT leak correct_answer
    assert "correct_answer" not in quiz["questions"][0]

    submit_resp = study_client.post(
        f"/api/v1/study/quizzes/{quiz['id']}/submit",
        json={"answers": {"1": "Circular wait", "2": "False", "3": "It is called circular wait."}},
    )
    assert submit_resp.status_code == 200
    attempt = submit_resp.json()
    assert attempt["correct_count"] == 3
    assert attempt["score"] == 100.0

    # Dashboard reflects completed quiz count
    stats = study_client.get("/api/v1/dashboard/stats").json()
    assert stats["completed_quizzes"] == 1

    assert study_client.delete(f"/api/v1/study/quizzes/{quiz['id']}").status_code == 204


def test_flashcards_generate_and_update_status(study_client: TestClient) -> None:
    deck_resp = study_client.post(
        "/api/v1/study/flashcards/decks",
        json={"topic": "Deadlocks", "card_count": 2},
    )
    assert deck_resp.status_code == 201
    deck = deck_resp.json()
    assert deck["card_count"] == 2
    assert deck["known_count"] == 0

    card_id = deck["cards"][0]["id"]
    patch_resp = study_client.patch(
        f"/api/v1/study/flashcards/{card_id}",
        json={"status": "known"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["status"] == "known"

    detail = study_client.get(f"/api/v1/study/flashcards/decks/{deck['id']}").json()
    assert detail["known_count"] == 1
    assert detail["needs_revision_count"] == 1

    assert study_client.delete(f"/api/v1/study/flashcards/decks/{deck['id']}").status_code == 204
