"""Chat service coordinating SQLite persistence, prompt modes, and AI providers."""

import json
from collections.abc import AsyncIterator
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.ai.base_provider import BaseAIProvider, ChatMessageInput, ProviderError
from app.models.conversation import Conversation, Message
from app.models.document import Document
from app.models.study import QuizAttempt
from app.prompts.tutor_prompts import STUDY_MODES, get_system_prompt
from app.schemas.chat import (
    ConversationSummaryResponse,
    DashboardStatsResponse,
)
from app.schemas.document import DocumentResponse

MAX_HISTORY_MESSAGES = 24


def generate_conversation_title(first_message: str) -> str:
    """Create a clean concise title from the user's opening prompt."""
    cleaned = " ".join(first_message.strip().split())
    if len(cleaned) <= 60:
        return cleaned
    return cleaned[:57].rstrip() + "..."


def normalize_study_mode(study_mode: str) -> str:
    return study_mode if study_mode in STUDY_MODES else "standard"


class ChatService:
    """Handles conversation CRUD, history assembly, and provider chat calls."""

    def __init__(self, provider: BaseAIProvider):
        self.provider = provider

    def get_or_create_conversation(
        self,
        db: Session,
        *,
        conversation_id: int | None,
        first_message: str,
        model: str,
        study_mode: str,
    ) -> Conversation:
        mode = normalize_study_mode(study_mode)
        if conversation_id is not None:
            conversation = db.get(Conversation, conversation_id)
            if conversation is None:
                raise LookupError(f"Conversation {conversation_id} was not found.")
            conversation.model = model
            conversation.study_mode = mode
            conversation.updated_at = datetime.now(timezone.utc)
            db.flush()
            return conversation

        conversation = Conversation(
            title=generate_conversation_title(first_message),
            provider=self.provider.name,
            model=model,
            study_mode=mode,
        )
        db.add(conversation)
        db.flush()
        return conversation

    def build_provider_messages(
        self, db: Session, conversation_id: int, study_mode: str
    ) -> list[ChatMessageInput]:
        system_prompt = get_system_prompt(study_mode)
        stmt = (
            select(Message)
            .where(Message.conversation_id == conversation_id)
            .order_by(Message.id.desc())
            .limit(MAX_HISTORY_MESSAGES)
        )
        recent = list(reversed(db.scalars(stmt).all()))

        messages = [ChatMessageInput(role="system", content=system_prompt)]
        for msg in recent:
            if msg.role in ("user", "assistant"):
                messages.append(ChatMessageInput(role=msg.role, content=msg.content))
        return messages

    def add_message(
        self,
        db: Session,
        *,
        conversation: Conversation,
        role: str,
        content: str,
        model: str,
        study_mode: str,
    ) -> Message:
        message = Message(
            conversation_id=conversation.id,
            role=role,
            content=content,
            model=model,
            provider=self.provider.name,
            study_mode=study_mode,
        )
        db.add(message)
        conversation.updated_at = datetime.now(timezone.utc)
        db.flush()
        return message

    async def complete_chat(
        self,
        db: Session,
        *,
        message_text: str,
        conversation_id: int | None,
        model: str,
        study_mode: str,
        temperature: float,
    ) -> tuple[Conversation, Message, Message]:
        mode = normalize_study_mode(study_mode)
        conversation = self.get_or_create_conversation(
            db,
            conversation_id=conversation_id,
            first_message=message_text,
            model=model,
            study_mode=mode,
        )
        user_msg = self.add_message(
            db,
            conversation=conversation,
            role="user",
            content=message_text.strip(),
            model=model,
            study_mode=mode,
        )
        prompt_messages = self.build_provider_messages(db, conversation.id, mode)
        db.commit()
        db.refresh(conversation)
        db.refresh(user_msg)

        # Call AI provider outside the write transaction.
        reply_text = await self.provider.chat(
            model=model,
            messages=prompt_messages,
            temperature=temperature,
        )

        assistant_msg = self.add_message(
            db,
            conversation=conversation,
            role="assistant",
            content=reply_text,
            model=model,
            study_mode=mode,
        )
        db.commit()
        db.refresh(assistant_msg)
        return conversation, user_msg, assistant_msg

    async def stream_chat_sse(
        self,
        db: Session,
        *,
        message_text: str,
        conversation_id: int | None,
        model: str,
        study_mode: str,
        temperature: float,
    ) -> AsyncIterator[str]:
        """Yield Server-Sent Events (SSE) JSON frames while persisting both turns."""
        mode = normalize_study_mode(study_mode)

        try:
            conversation = self.get_or_create_conversation(
                db,
                conversation_id=conversation_id,
                first_message=message_text,
                model=model,
                study_mode=mode,
            )
        except LookupError as exc:
            yield f"data: {json.dumps({'type': 'error', 'error': str(exc)})}\n\n"
            return

        user_msg = self.add_message(
            db,
            conversation=conversation,
            role="user",
            content=message_text.strip(),
            model=model,
            study_mode=mode,
        )
        prompt_messages = self.build_provider_messages(db, conversation.id, mode)
        db.commit()
        db.refresh(conversation)
        db.refresh(user_msg)

        meta_event = {
            "type": "meta",
            "conversation_id": conversation.id,
            "conversation_title": conversation.title,
            "provider": self.provider.name,
            "execution_mode": self.provider.execution_mode,
            "model": model,
            "study_mode": mode,
            "user_message": {
                "id": user_msg.id,
                "conversation_id": user_msg.conversation_id,
                "role": user_msg.role,
                "content": user_msg.content,
                "model": user_msg.model,
                "provider": user_msg.provider,
                "study_mode": user_msg.study_mode,
                "created_at": user_msg.created_at.isoformat(),
            },
        }
        yield f"data: {json.dumps(meta_event)}\n\n"

        chunks: list[str] = []
        try:
            async for token in self.provider.stream_chat(
                model=model,
                messages=prompt_messages,
                temperature=temperature,
            ):
                chunks.append(token)
                yield f"data: {json.dumps({'type': 'token', 'content': token})}\n\n"
        except ProviderError as exc:
            yield f"data: {json.dumps({'type': 'error', 'error': exc.message, 'code': exc.code})}\n\n"
            return
        except Exception as exc:
            yield f"data: {json.dumps({'type': 'error', 'error': f'Unexpected streaming error: {exc}'})}\n\n"
            return

        full_text = "".join(chunks).strip()
        if not full_text:
            yield f"data: {json.dumps({'type': 'error', 'error': 'The model returned an empty response.'})}\n\n"
            return

        assistant_msg = self.add_message(
            db,
            conversation=conversation,
            role="assistant",
            content=full_text,
            model=model,
            study_mode=mode,
        )
        db.commit()
        db.refresh(assistant_msg)

        done_event = {
            "type": "done",
            "assistant_message": {
                "id": assistant_msg.id,
                "conversation_id": assistant_msg.conversation_id,
                "role": assistant_msg.role,
                "content": assistant_msg.content,
                "model": assistant_msg.model,
                "provider": assistant_msg.provider,
                "study_mode": assistant_msg.study_mode,
                "created_at": assistant_msg.created_at.isoformat(),
            },
        }
        yield f"data: {json.dumps(done_event)}\n\n"


def list_conversations(db: Session, limit: int = 50) -> list[ConversationSummaryResponse]:
    stmt = (
        select(Conversation)
        .options(selectinload(Conversation.messages))
        .order_by(Conversation.updated_at.desc())
        .limit(limit)
    )
    rows = db.scalars(stmt).all()
    summaries: list[ConversationSummaryResponse] = []
    for conv in rows:
        preview = None
        if conv.messages:
            last = conv.messages[-1].content.strip().replace("\n", " ")
            preview = last[:100] + ("..." if len(last) > 100 else "")
        summaries.append(
            ConversationSummaryResponse(
                id=conv.id,
                title=conv.title,
                provider=conv.provider,
                model=conv.model,
                study_mode=conv.study_mode,
                message_count=len(conv.messages),
                last_message_preview=preview,
                created_at=conv.created_at,
                updated_at=conv.updated_at,
            )
        )
    return summaries


def get_conversation_detail(db: Session, conversation_id: int) -> Conversation | None:
    stmt = (
        select(Conversation)
        .options(selectinload(Conversation.messages))
        .where(Conversation.id == conversation_id)
    )
    return db.scalars(stmt).first()


def delete_conversation(db: Session, conversation_id: int) -> bool:
    conversation = db.get(Conversation, conversation_id)
    if conversation is None:
        return False
    db.delete(conversation)
    db.commit()
    return True


def get_dashboard_stats(db: Session) -> DashboardStatsResponse:
    total_conversations = db.scalar(select(func.count(Conversation.id))) or 0
    total_messages = db.scalar(select(func.count(Message.id))) or 0
    total_documents = db.scalar(select(func.count(Document.id))) or 0
    completed_quizzes = db.scalar(select(func.count(QuizAttempt.id))) or 0
    recent = list_conversations(db, limit=5)
    recent_docs = db.scalars(
        select(Document).order_by(Document.created_at.desc()).limit(5)
    ).all()
    return DashboardStatsResponse(
        total_conversations=total_conversations,
        total_messages=total_messages,
        total_documents=total_documents,
        completed_quizzes=completed_quizzes,
        recent_conversations=recent,
        recent_documents=[DocumentResponse.model_validate(d) for d in recent_docs],
    )
