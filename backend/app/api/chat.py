"""AI Study Tutor chat, streaming, conversation history, and dashboard stats endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.ai.base_provider import ProviderError
from app.ai.provider_manager import ProviderManager
from app.database.session import get_db
from app.prompts.tutor_prompts import list_study_modes
from app.schemas.chat import (
    ChatCompletionResponse,
    ChatRequest,
    ConversationDetailResponse,
    ConversationSummaryResponse,
    DashboardStatsResponse,
    MessageResponse,
    StudyModeSchema,
)
from app.services.chat_service import (
    ChatService,
    delete_conversation,
    get_conversation_detail,
    get_dashboard_stats,
    list_conversations,
)

router = APIRouter(tags=["chat"])


def get_chat_service() -> ChatService | None:
    """Return None in production so routes resolve dynamically via ProviderManager.
    Tests override this dependency to inject a deterministic stub ChatService.
    """
    return None


@router.get("/dashboard/stats", response_model=DashboardStatsResponse)
def read_dashboard_stats(db: Session = Depends(get_db)) -> DashboardStatsResponse:
    return get_dashboard_stats(db)


@router.get("/chat/modes", response_model=list[StudyModeSchema])
def read_study_modes() -> list[StudyModeSchema]:
    return [StudyModeSchema(**item) for item in list_study_modes()]


@router.get("/conversations", response_model=list[ConversationSummaryResponse])
def read_conversations(db: Session = Depends(get_db)) -> list[ConversationSummaryResponse]:
    return list_conversations(db)


@router.get("/conversations/{conversation_id}", response_model=ConversationDetailResponse)
def read_conversation(
    conversation_id: int, db: Session = Depends(get_db)
) -> ConversationDetailResponse:
    conversation = get_conversation_detail(db, conversation_id)
    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Conversation {conversation_id} not found.",
        )
    return ConversationDetailResponse.model_validate(conversation)


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_conversation(conversation_id: int, db: Session = Depends(get_db)) -> None:
    deleted = delete_conversation(db, conversation_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Conversation {conversation_id} not found.",
        )


@router.post("/chat", response_model=ChatCompletionResponse)
async def create_chat_completion(
    payload: ChatRequest,
    db: Session = Depends(get_db),
    service: ChatService | None = Depends(get_chat_service),
) -> ChatCompletionResponse:
    try:
        if service is not None:
            active_service = service
            model_name = payload.model or ""
        else:
            resolved = await ProviderManager().resolve(
                purpose="chat",
                requested_provider=payload.provider,
                requested_model=payload.model,
            )
            active_service = ChatService(provider=resolved.provider)
            model_name = resolved.model

        conversation, user_msg, assistant_msg = await active_service.complete_chat(
            db,
            message_text=payload.message,
            conversation_id=payload.conversation_id,
            model=model_name,
            study_mode=payload.study_mode,
            temperature=payload.temperature,
        )
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return ChatCompletionResponse(
        conversation_id=conversation.id,
        conversation_title=conversation.title,
        provider=active_service.provider.name,
        execution_mode=active_service.provider.execution_mode,
        model=model_name,
        study_mode=conversation.study_mode,
        user_message=MessageResponse.model_validate(user_msg),
        assistant_message=MessageResponse.model_validate(assistant_msg),
    )


@router.post("/chat/stream")
async def stream_chat_completion(
    payload: ChatRequest,
    db: Session = Depends(get_db),
    service: ChatService | None = Depends(get_chat_service),
) -> StreamingResponse:
    try:
        if service is not None:
            active_service = service
            model_name = payload.model or ""
        else:
            resolved = await ProviderManager().resolve(
                purpose="chat",
                requested_provider=payload.provider,
                requested_model=payload.model,
            )
            active_service = ChatService(provider=resolved.provider)
            model_name = resolved.model
    except ProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    event_generator = active_service.stream_chat_sse(
        db,
        message_text=payload.message,
        conversation_id=payload.conversation_id,
        model=model_name,
        study_mode=payload.study_mode,
        temperature=payload.temperature,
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
