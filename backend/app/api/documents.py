"""Document Intelligence (RAG) API endpoints: upload, list, delete, and grounded Q&A."""

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.ai.base_provider import ProviderError
from app.ai.ollama_provider import OllamaProvider
from app.ai.provider_manager import ProviderManager
from app.database.session import get_db
from app.schemas.document import (
    DocumentAskRequest,
    DocumentAskResponse,
    DocumentConfigResponse,
    DocumentResponse,
)
from app.services.document_service import DocumentService

router = APIRouter(prefix="/documents", tags=["documents"])


def get_document_service() -> DocumentService:
    return DocumentService(provider=OllamaProvider())


@router.get("/config", response_model=DocumentConfigResponse)
async def read_document_config(
    service: DocumentService = Depends(get_document_service),
) -> DocumentConfigResponse:
    return await service.get_config()


@router.get("", response_model=list[DocumentResponse])
def list_documents(
    db: Session = Depends(get_db),
    service: DocumentService = Depends(get_document_service),
) -> list[DocumentResponse]:
    docs = service.list_documents(db)
    return [DocumentResponse.model_validate(d) for d in docs]


@router.post("/upload", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    service: DocumentService = Depends(get_document_service),
) -> DocumentResponse:
    doc = await service.ingest_upload(db, file)
    return DocumentResponse.model_validate(doc)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_document(
    document_id: int,
    db: Session = Depends(get_db),
    service: DocumentService = Depends(get_document_service),
) -> None:
    deleted = service.delete_document(db, document_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document {document_id} not found.",
        )


def _is_default_service(service: DocumentService) -> bool:
    return type(service.provider) is OllamaProvider


@router.post("/ask", response_model=DocumentAskResponse)
async def ask_documents(
    payload: DocumentAskRequest,
    service: DocumentService = Depends(get_document_service),
) -> DocumentAskResponse:
    try:
        if _is_default_service(service):
            resolved = await ProviderManager().resolve(
                purpose="document",
                requested_provider=payload.provider,
                requested_model=payload.model,
            )
            active_service = DocumentService(
                provider=resolved.provider,
                vector_store=service.vector_store,
                embedding_client=service.embedding_client,
            )
            model_name = resolved.model
        else:
            active_service = service
            model_name = payload.model or ""

        return await active_service.answer_question(
            question=payload.question,
            model=model_name,
            document_ids=payload.document_ids,
            top_k=payload.top_k,
            temperature=payload.temperature,
            answer_mode=payload.answer_mode,
        )
    except ProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/ask/stream")
async def stream_ask_documents(
    payload: DocumentAskRequest,
    service: DocumentService = Depends(get_document_service),
) -> StreamingResponse:
    try:
        if _is_default_service(service):
            resolved = await ProviderManager().resolve(
                purpose="document",
                requested_provider=payload.provider,
                requested_model=payload.model,
            )
            active_service = DocumentService(
                provider=resolved.provider,
                vector_store=service.vector_store,
                embedding_client=service.embedding_client,
            )
            model_name = resolved.model
        else:
            active_service = service
            model_name = payload.model or ""
    except ProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    event_generator = active_service.stream_answer_sse(
        question=payload.question,
        model=model_name,
        document_ids=payload.document_ids,
        top_k=payload.top_k,
        temperature=payload.temperature,
        answer_mode=payload.answer_mode,
    )
    return StreamingResponse(
        event_generator,
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
