"""Unit and integration tests for EMBER Document Intelligence (RAG)."""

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
from app.api.documents import get_document_service
from app.database.session import Base, get_db
from app.main import create_app
from app.rag.chunker import chunk_segments
from app.rag.extractor import extract_document
from app.rag.vector_store import ChromaVectorStore
from app.services.document_service import DocumentService


class StubEmbedder:
    """Deterministic lightweight embedder for unit tests (4-dim keyword buckets)."""

    async def get_model(self) -> str:
        return "stub-embed"

    def _encode(self, text: str) -> list[float]:
        lower = text.lower()
        return [
            1.0 + lower.count("gradient") + lower.count("neural") + lower.count("loss"),
            1.0 + lower.count("photosynthesis") + lower.count("chlorophyll") + lower.count("plant"),
            1.0 + lower.count("http") + lower.count("tcp") + lower.count("network"),
            0.2,
        ]

    async def embed_texts(self, texts: list[str], batch_size: int = 32) -> list[list[float]]:
        return [self._encode(t) for t in texts]

    async def embed_query(self, query: str) -> list[float]:
        return self._encode(query)


class StubLLMProvider(BaseAIProvider):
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
        temperature: float = 0.3,
    ) -> str:
        return f"Grounded answer using {len(messages)} messages."

    async def stream_chat(
        self,
        *,
        model: str,
        messages: list[ChatMessageInput],
        temperature: float = 0.3,
    ):
        yield "Grounded "
        yield "stream answer."


@pytest.fixture()
def rag_client(tmp_path: Path) -> Generator[TestClient, None, None]:
    test_db = tmp_path / "rag_test.db"
    chroma_dir = tmp_path / "chroma_test"
    engine = create_engine(f"sqlite:///{test_db.as_posix()}", connect_args={"check_same_thread": False})
    TestingSession = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    Base.metadata.create_all(bind=engine)

    store = ChromaVectorStore(persist_dir=chroma_dir, collection_name="test_docs")
    service = DocumentService(
        provider=StubLLMProvider(),
        vector_store=store,
        embedding_client=StubEmbedder(),
    )

    def override_get_db() -> Generator[Session, None, None]:
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_document_service] = lambda: service

    with TestClient(app) as client:
        yield client

    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def _create_sample_pdf(path: Path) -> None:
    import pymupdf

    doc = pymupdf.open()
    page1 = doc.new_page()
    page1.insert_text((72, 72), "Gradient descent updates neural network weights to minimize loss.")
    page2 = doc.new_page()
    page2.insert_text((72, 72), "HTTP runs over TCP for reliable network communication.")
    doc.save(str(path))
    doc.close()


def _create_sample_pptx(path: Path) -> None:
    from pptx import Presentation

    prs = Presentation()
    slide1 = prs.slides.add_slide(prs.slide_layouts[1])
    slide1.shapes.title.text = "Photosynthesis Basics"
    slide1.placeholders[1].text = "Plants use chlorophyll to convert sunlight into chemical energy."
    slide1.notes_slide.notes_text_frame.text = "Key exam slide about chloroplasts."
    prs.save(str(path))


def test_extract_pdf_and_pptx_preserve_citations(tmp_path: Path) -> None:
    pdf_path = tmp_path / "ml_notes.pdf"
    pptx_path = tmp_path / "bio_deck.pptx"
    _create_sample_pdf(pdf_path)
    _create_sample_pptx(pptx_path)

    pdf_result = extract_document(pdf_path)
    assert pdf_result.file_type == "pdf"
    assert pdf_result.unit_count == 2
    assert pdf_result.segments[0].unit_label == "Page"
    assert pdf_result.segments[1].unit_number == 2

    pptx_result = extract_document(pptx_path)
    assert pptx_result.file_type == "pptx"
    assert pptx_result.unit_count == 1
    assert pptx_result.segments[0].unit_label == "Slide"
    assert "chloroplasts" in pptx_result.segments[0].text.lower()

    chunks = chunk_segments(pdf_result.segments, chunk_size=100, chunk_overlap=20)
    assert len(chunks) >= 2


def test_upload_query_stream_and_delete_lifecycle(rag_client: TestClient, tmp_path: Path) -> None:
    pdf_path = tmp_path / "lecture1.pdf"
    pptx_path = tmp_path / "bio_slides.pptx"
    _create_sample_pdf(pdf_path)
    _create_sample_pptx(pptx_path)

    # Reject unsupported file
    bad = rag_client.post(
        "/api/v1/documents/upload",
        files={"file": ("malware.exe", b"binary", "application/octet-stream")},
    )
    assert bad.status_code == 400

    # Upload PDF
    with pdf_path.open("rb") as fh:
        up1 = rag_client.post(
            "/api/v1/documents/upload",
            files={"file": ("lecture1.pdf", fh, "application/pdf")},
        )
    assert up1.status_code == 201
    doc1 = up1.json()
    assert doc1["file_type"] == "pdf"
    assert doc1["page_count"] == 2

    # Upload PPTX
    with pptx_path.open("rb") as fh:
        up2 = rag_client.post(
            "/api/v1/documents/upload",
            files={
                "file": (
                    "bio_slides.pptx",
                    fh,
                    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                )
            },
        )
    assert up2.status_code == 201
    doc2 = up2.json()
    assert doc2["file_type"] == "pptx"
    assert doc2["unit_label"] == "Slide"

    # List documents & verify count
    docs = rag_client.get("/api/v1/documents").json()
    assert len(docs) == 2

    # Non-streaming ask filtered to PPTX only
    ask = rag_client.post(
        "/api/v1/documents/ask",
        json={
            "question": "How does photosynthesis work in plants?",
            "model": "llama3.2:3b",
            "document_ids": [doc2["id"]],
            "answer_mode": "hybrid",
        },
    )
    assert ask.status_code == 200
    payload = ask.json()
    assert payload["found_relevant_context"] is True
    assert payload["answer_mode"] == "hybrid"
    assert payload["used_general_knowledge"] is True
    assert all(s["filename"] == "bio_slides.pptx" for s in payload["sources"])

    # Strict mode check keeps used_general_knowledge False
    strict_ask = rag_client.post(
        "/api/v1/documents/ask",
        json={
            "question": "How does photosynthesis work in plants?",
            "model": "llama3.2:3b",
            "document_ids": [doc2["id"]],
            "answer_mode": "strict",
        },
    )
    assert strict_ask.status_code == 200
    assert strict_ask.json()["used_general_knowledge"] is False
    assert strict_ask.json()["answer_mode"] == "strict"

    # Streaming ask
    stream = rag_client.post(
        "/api/v1/documents/ask/stream",
        json={"question": "What is gradient descent?", "model": "llama3.2:3b"},
    )
    assert stream.status_code == 200
    assert '"type": "sources"' in stream.text
    assert '"type": "token"' in stream.text
    assert '"type": "done"' in stream.text

    # Delete both documents
    assert rag_client.delete(f"/api/v1/documents/{doc1['id']}").status_code == 204
    assert rag_client.delete(f"/api/v1/documents/{doc2['id']}").status_code == 204
    assert rag_client.get("/api/v1/documents").json() == []

    # When no documents are indexed: strict refuses, hybrid still answers using AI knowledge
    empty_strict = rag_client.post(
        "/api/v1/documents/ask",
        json={"question": "What is osmosis?", "model": "llama3.2:3b", "answer_mode": "strict"},
    )
    assert empty_strict.status_code == 200
    assert empty_strict.json()["found_relevant_context"] is False
    assert empty_strict.json()["used_general_knowledge"] is False

    empty_hybrid = rag_client.post(
        "/api/v1/documents/ask",
        json={"question": "What is osmosis?", "model": "llama3.2:3b", "answer_mode": "hybrid"},
    )
    assert empty_hybrid.status_code == 200
    assert empty_hybrid.json()["found_relevant_context"] is False
    assert empty_hybrid.json()["used_general_knowledge"] is True
