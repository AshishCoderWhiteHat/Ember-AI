"""Service layer coordinating document ingestion, local vector search, and grounded RAG chat."""

import json
import re
import uuid
from collections.abc import AsyncIterator
from pathlib import Path

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.base_provider import BaseAIProvider, ChatMessageInput, ProviderError
from app.core.config import DOCUMENTS_DIR, get_settings
from app.models.document import Document
from app.prompts.rag_prompts import (
    HYBRID_NO_CONTEXT_SYSTEM_PROMPT,
    HYBRID_RAG_SYSTEM_PROMPT,
    RAG_SYSTEM_PROMPT,
    RetrievedContext,
    build_hybrid_rag_user_prompt,
    build_rag_user_prompt,
)
from app.rag.chunker import chunk_segments
from app.rag.embeddings import OllamaEmbeddingClient, resolve_embedding_model
from app.rag.extractor import (
    SUPPORTED_EXTENSIONS,
    DocumentExtractionError,
    extract_document,
)
from app.rag.vector_store import ChromaVectorStore
from app.schemas.document import (
    DocumentAskResponse,
    DocumentConfigResponse,
    SourceCitationSchema,
)


def sanitize_filename(filename: str) -> str:
    """Keep a clean, human-readable filename without directory components."""
    base = Path(filename).name.strip()
    cleaned = re.sub(r"[^\w.\- ()]+", "_", base)
    return cleaned[:180] or "document"


def _to_citation(ctx: RetrievedContext) -> SourceCitationSchema:
    excerpt = ctx.text.strip().replace("\n", " ")
    if len(excerpt) > 320:
        excerpt = excerpt[:317].rstrip() + "..."
    return SourceCitationSchema(
        document_id=ctx.document_id,
        filename=ctx.filename,
        file_type=ctx.file_type,
        unit_label=ctx.unit_label,
        unit_number=ctx.unit_number,
        chunk_index=ctx.chunk_index,
        score=round(ctx.score, 4),
        excerpt=excerpt,
    )


class DocumentService:
    """Handles document upload/indexing, deletion, and grounded RAG question answering."""

    def __init__(
        self,
        provider: BaseAIProvider,
        vector_store: ChromaVectorStore | None = None,
        embedding_client: OllamaEmbeddingClient | None = None,
    ):
        self.provider = provider
        self.vector_store = vector_store or ChromaVectorStore()
        self.embedding_client = embedding_client or OllamaEmbeddingClient()

    async def get_config(self) -> DocumentConfigResponse:
        settings = get_settings()
        embed_model: str | None = None
        embed_error: str | None = None
        available = False
        try:
            embed_model = await resolve_embedding_model()
            available = True
        except ProviderError as exc:
            embed_error = exc.message

        return DocumentConfigResponse(
            supported_extensions=list(SUPPORTED_EXTENSIONS),
            max_file_size_mb=settings.MAX_UPLOAD_SIZE_MB,
            embedding_model=embed_model,
            embedding_available=available,
            embedding_error=embed_error,
            total_indexed_chunks=self.vector_store.count_chunks(),
        )

    def list_documents(self, db: Session) -> list[Document]:
        stmt = select(Document).order_by(Document.created_at.desc())
        return list(db.scalars(stmt).all())

    async def ingest_upload(self, db: Session, upload: UploadFile) -> Document:
        settings = get_settings()
        original_name = sanitize_filename(upload.filename or "document")
        ext = Path(original_name).suffix.lower()

        if ext not in SUPPORTED_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Unsupported file type '{ext or 'unknown'}'. "
                    f"Allowed formats: {', '.join(SUPPORTED_EXTENSIONS)}."
                ),
            )

        max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
        content = await upload.read()
        if not content:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is empty.",
            )
        if len(content) > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"File exceeds the {settings.MAX_UPLOAD_SIZE_MB} MB upload limit.",
            )

        DOCUMENTS_DIR.mkdir(parents=True, exist_ok=True)
        stored_name = f"{uuid.uuid4().hex}{ext}"
        stored_path = DOCUMENTS_DIR / stored_name
        stored_path.write_bytes(content)

        # Extract text & chunk first before inserting into SQLite.
        try:
            extraction = extract_document(stored_path)
            chunks = chunk_segments(
                extraction.segments,
                chunk_size=settings.RAG_CHUNK_SIZE,
                chunk_overlap=settings.RAG_CHUNK_OVERLAP,
            )
            if not chunks:
                raise DocumentExtractionError("Document did not produce any text chunks.")

            embed_model = await self.embedding_client.get_model()
            embeddings = await self.embedding_client.embed_texts([c.text for c in chunks])
        except DocumentExtractionError as exc:
            stored_path.unlink(missing_ok=True)
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        except ProviderError as exc:
            stored_path.unlink(missing_ok=True)
            raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

        doc = Document(
            filename=original_name,
            stored_filename=stored_name,
            file_type=extraction.file_type,
            file_size_bytes=len(content),
            page_count=extraction.unit_count,
            unit_label=extraction.unit_label,
            chunk_count=len(chunks),
            embedding_model=embed_model,
            status="indexed",
        )
        db.add(doc)
        db.flush()

        try:
            self.vector_store.add_document_chunks(
                document_id=doc.id,
                filename=doc.filename,
                file_type=doc.file_type,
                chunks=chunks,
                embeddings=embeddings,
            )
            db.commit()
            db.refresh(doc)
        except Exception as exc:
            db.rollback()
            stored_path.unlink(missing_ok=True)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to store document vectors in ChromaDB: {exc}",
            ) from exc

        return doc

    def delete_document(self, db: Session, document_id: int) -> bool:
        doc = db.get(Document, document_id)
        if doc is None:
            return False

        # Delete vectors first, then disk file, then DB record.
        self.vector_store.delete_document(document_id)
        file_path = DOCUMENTS_DIR / doc.stored_filename
        file_path.unlink(missing_ok=True)

        db.delete(doc)
        db.commit()
        return True

    async def retrieve_contexts(
        self,
        *,
        question: str,
        top_k: int,
        document_ids: list[int] | None,
        min_similarity: float | None = None,
    ) -> list[RetrievedContext]:
        settings = get_settings()
        threshold = settings.RAG_MIN_SIMILARITY if min_similarity is None else min_similarity
        query_vec = await self.embedding_client.embed_query(question)
        matches = self.vector_store.query(
            query_embedding=query_vec,
            top_k=top_k,
            document_ids=document_ids,
        )
        return [m for m in matches if m.score >= threshold]

    def _build_qa_messages(
        self,
        *,
        question: str,
        contexts: list[RetrievedContext],
        answer_mode: str,
    ) -> list[ChatMessageInput]:
        if answer_mode == "hybrid":
            if contexts:
                return [
                    ChatMessageInput(role="system", content=HYBRID_RAG_SYSTEM_PROMPT),
                    ChatMessageInput(
                        role="user", content=build_hybrid_rag_user_prompt(question, contexts)
                    ),
                ]
            return [
                ChatMessageInput(role="system", content=HYBRID_NO_CONTEXT_SYSTEM_PROMPT),
                ChatMessageInput(role="user", content=question.strip()),
            ]

        return [
            ChatMessageInput(role="system", content=RAG_SYSTEM_PROMPT),
            ChatMessageInput(role="user", content=build_rag_user_prompt(question, contexts)),
        ]

    async def answer_question(
        self,
        *,
        question: str,
        model: str,
        document_ids: list[int] | None,
        top_k: int,
        temperature: float,
        answer_mode: str = "hybrid",
    ) -> DocumentAskResponse:
        is_hybrid = answer_mode == "hybrid"

        if self.vector_store.count_chunks() == 0:
            if not is_hybrid:
                return DocumentAskResponse(
                    question=question,
                    answer="No documents are indexed yet. Upload a PDF, PPTX, DOCX, or text file first.",
                    model=model,
                    provider=self.provider.name,
                    execution_mode=self.provider.execution_mode,
                    answer_mode=answer_mode,
                    found_relevant_context=False,
                    used_general_knowledge=False,
                    sources=[],
                )
            contexts: list[RetrievedContext] = []
        else:
            min_sim = 0.12 if is_hybrid else None
            contexts = await self.retrieve_contexts(
                question=question,
                top_k=top_k,
                document_ids=document_ids,
                min_similarity=min_sim,
            )

        if not contexts and not is_hybrid:
            return DocumentAskResponse(
                question=question,
                answer=(
                    "I could not find relevant information for that question in the selected "
                    "uploaded documents. Try rephrasing your question, selecting additional files, "
                    "or switching to 'Doc + AI Knowledge' mode."
                ),
                model=model,
                provider=self.provider.name,
                execution_mode=self.provider.execution_mode,
                answer_mode=answer_mode,
                found_relevant_context=False,
                used_general_knowledge=False,
                sources=[],
            )

        messages = self._build_qa_messages(
            question=question, contexts=contexts, answer_mode=answer_mode
        )
        reply = await self.provider.chat(
            model=model,
            messages=messages,
            temperature=temperature,
        )
        return DocumentAskResponse(
            question=question,
            answer=reply,
            model=model,
            provider=self.provider.name,
            execution_mode=self.provider.execution_mode,
            answer_mode=answer_mode,
            found_relevant_context=len(contexts) > 0,
            used_general_knowledge=is_hybrid,
            sources=[_to_citation(ctx) for ctx in contexts],
        )

    async def stream_answer_sse(
        self,
        *,
        question: str,
        model: str,
        document_ids: list[int] | None,
        top_k: int,
        temperature: float,
        answer_mode: str = "hybrid",
    ) -> AsyncIterator[str]:
        is_hybrid = answer_mode == "hybrid"

        if self.vector_store.count_chunks() == 0:
            if not is_hybrid:
                msg = "No documents are indexed yet. Upload a PDF, PPTX, DOCX, or text file first."
                yield f"data: {json.dumps({'type': 'sources', 'sources': [], 'found_relevant_context': False, 'answer_mode': answer_mode, 'used_general_knowledge': False})}\n\n"
                yield f"data: {json.dumps({'type': 'token', 'content': msg})}\n\n"
                yield f"data: {json.dumps({'type': 'done', 'answer': msg, 'sources': [], 'found_relevant_context': False, 'answer_mode': answer_mode, 'used_general_knowledge': False})}\n\n"
                return
            contexts: list[RetrievedContext] = []
        else:
            try:
                min_sim = 0.12 if is_hybrid else None
                contexts = await self.retrieve_contexts(
                    question=question,
                    top_k=top_k,
                    document_ids=document_ids,
                    min_similarity=min_sim,
                )
            except ProviderError as exc:
                yield f"data: {json.dumps({'type': 'error', 'error': exc.message})}\n\n"
                return

        if not contexts and not is_hybrid:
            msg = (
                "I could not find relevant information for that question in the selected "
                "uploaded documents. Try rephrasing your question, selecting additional files, "
                "or switching to 'Doc + AI Knowledge' mode."
            )
            yield f"data: {json.dumps({'type': 'sources', 'sources': [], 'found_relevant_context': False, 'answer_mode': answer_mode, 'used_general_knowledge': False})}\n\n"
            yield f"data: {json.dumps({'type': 'token', 'content': msg})}\n\n"
            yield f"data: {json.dumps({'type': 'done', 'answer': msg, 'sources': [], 'found_relevant_context': False, 'answer_mode': answer_mode, 'used_general_knowledge': False})}\n\n"
            return

        citations = [_to_citation(ctx).model_dump() for ctx in contexts]
        yield (
            "data: "
            + json.dumps(
                {
                    "type": "sources",
                    "sources": citations,
                    "found_relevant_context": len(contexts) > 0,
                    "answer_mode": answer_mode,
                    "used_general_knowledge": is_hybrid,
                    "model": model,
                    "provider": self.provider.name,
                    "execution_mode": self.provider.execution_mode,
                }
            )
            + "\n\n"
        )

        messages = self._build_qa_messages(
            question=question, contexts=contexts, answer_mode=answer_mode
        )

        chunks: list[str] = []
        try:
            async for token in self.provider.stream_chat(
                model=model,
                messages=messages,
                temperature=temperature,
            ):
                chunks.append(token)
                yield f"data: {json.dumps({'type': 'token', 'content': token})}\n\n"
        except ProviderError as exc:
            yield f"data: {json.dumps({'type': 'error', 'error': exc.message})}\n\n"
            return
        except Exception as exc:
            yield f"data: {json.dumps({'type': 'error', 'error': f'Unexpected error: {exc}'})}\n\n"
            return

        full_text = "".join(chunks).strip()
        yield (
            "data: "
            + json.dumps(
                {
                    "type": "done",
                    "answer": full_text,
                    "sources": citations,
                    "found_relevant_context": len(contexts) > 0,
                    "answer_mode": answer_mode,
                    "used_general_knowledge": is_hybrid,
                }
            )
            + "\n\n"
        )
