"""Phase 1 integration and unit tests for EMBER FastAPI backend."""

from collections.abc import Generator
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
from app.api.chat import get_chat_service
from app.database.session import Base, get_db
from app.main import create_app
from app.services.chat_service import ChatService


class StubTestProvider(BaseAIProvider):
    """Test-only stub used exclusively in pytest to isolate DB and route logic."""

    name = "ollama"
    execution_mode = "local"

    async def check_status(self) -> ProviderStatus:
        return ProviderStatus(
            provider=self.name,
            execution_mode=self.execution_mode,
            available=True,
            models_count=1,
        )

    async def list_models(self) -> list[ModelInfo]:
        return [ModelInfo(name="llama3.2:3b", provider="ollama")]

    async def chat(
        self,
        *,
        model: str,
        messages: list[ChatMessageInput],
        temperature: float = 0.7,
    ) -> str:
        assert any(m.role == "system" for m in messages)
        return f"Test reply from {model} for: {messages[-1].content}"

    async def stream_chat(
        self,
        *,
        model: str,
        messages: list[ChatMessageInput],
        temperature: float = 0.7,
    ):
        yield "Part 1. "
        yield "Part 2."


@pytest.fixture()
def client(tmp_path: Path) -> Generator[TestClient, None, None]:
    test_db = tmp_path / "test_ember.db"
    engine = create_engine(f"sqlite:///{test_db.as_posix()}", connect_args={"check_same_thread": False})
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
    app.dependency_overrides[get_chat_service] = lambda: ChatService(provider=StubTestProvider())

    with TestClient(app) as test_client:
        yield test_client

    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def test_root_endpoint(client: TestClient) -> None:
    resp = client.get("/")
    assert resp.status_code == 200
    data = resp.json()
    assert data["app"] == "EMBER"
    assert data["health"] == "/api/v1/health"


def test_health_endpoint_shape(client: TestClient) -> None:
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["app_name"] == "EMBER"
    assert data["database_connected"] is True
    assert "ollama" in data
    assert data["ollama"]["execution_mode"] == "local"


def test_study_modes_endpoint(client: TestClient) -> None:
    resp = client.get("/api/v1/chat/modes")
    assert resp.status_code == 200
    ids = {m["id"] for m in resp.json()}
    assert {"standard", "beginner", "intermediate", "advanced", "step_by_step", "eli5", "examples"} <= ids


def test_chat_and_conversation_lifecycle(client: TestClient) -> None:
    # Create chat turn
    chat_resp = client.post(
        "/api/v1/chat",
        json={
            "message": "What is gradient descent?",
            "model": "llama3.2:3b",
            "study_mode": "eli5",
        },
    )
    assert chat_resp.status_code == 200
    payload = chat_resp.json()
    conv_id = payload["conversation_id"]
    assert payload["provider"] == "ollama"
    assert payload["execution_mode"] == "local"
    assert payload["study_mode"] == "eli5"
    assert "gradient descent" in payload["assistant_message"]["content"].lower()

    # Stats reflect persisted chat
    stats_resp = client.get("/api/v1/dashboard/stats")
    assert stats_resp.status_code == 200
    stats = stats_resp.json()
    assert stats["total_conversations"] == 1
    assert stats["total_messages"] == 2

    # Conversation detail
    detail_resp = client.get(f"/api/v1/conversations/{conv_id}")
    assert detail_resp.status_code == 200
    assert len(detail_resp.json()["messages"]) == 2

    # Delete conversation
    del_resp = client.delete(f"/api/v1/conversations/{conv_id}")
    assert del_resp.status_code == 204
    assert client.get(f"/api/v1/conversations/{conv_id}").status_code == 404


def test_stream_chat_sse(client: TestClient) -> None:
    resp = client.post(
        "/api/v1/chat/stream",
        json={
            "message": "Explain recursion simply.",
            "model": "llama3.2:3b",
            "study_mode": "step_by_step",
        },
    )
    assert resp.status_code == 200
    assert "text/event-stream" in resp.headers["content-type"]
    body = resp.text
    assert '"type": "meta"' in body
    assert '"type": "token"' in body
    assert '"type": "done"' in body
    assert "Part 1. Part 2." in body


def test_chat_validation_rejects_empty_message(client: TestClient) -> None:
    resp = client.post(
        "/api/v1/chat",
        json={"message": "", "model": "llama3.2:3b"},
    )
    assert resp.status_code == 422
