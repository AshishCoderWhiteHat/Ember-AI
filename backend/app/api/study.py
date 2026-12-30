"""API endpoints for Smart Notes, Summarizer, Quizzes, and Flashcards (Phase 5)."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.ai.base_provider import ProviderError
from app.ai.provider_manager import ProviderManager
from app.database.session import get_db
from app.models.study import Flashcard, FlashcardDeck, Quiz, StudyNote, StudySummary
from app.schemas.study import (
    FlashcardDeckDetailResponse,
    FlashcardDeckSummaryResponse,
    FlashcardResponse,
    GenerateFlashcardsRequest,
    GenerateNoteRequest,
    GenerateQuizRequest,
    GenerateSummaryRequest,
    QuizAttemptResponse,
    QuizDetailResponse,
    QuizSubmitRequest,
    QuizSummaryResponse,
    StudyNoteResponse,
    StudySummaryResponse,
    UpdateFlashcardStatusRequest,
)
from app.services.json_parser import StructuredOutputError
from app.services.study_service import (
    StudyService,
    evaluate_and_record_attempt,
    serialize_deck_detail,
    serialize_deck_summary,
    serialize_quiz_detail,
    serialize_quiz_summary,
)

router = APIRouter(prefix="/study", tags=["study"])


def get_study_service() -> StudyService | None:
    """Return None in production so ProviderManager resolves dynamically.
    Tests override this dependency with a deterministic stub StudyService.
    """
    return None


async def _resolve_study_service(
    injected: StudyService | None,
    *,
    requested_provider: str | None,
    requested_model: str | None,
    uses_documents: bool,
) -> tuple[StudyService, str]:
    if injected is not None:
        return injected, (requested_model or "stub-model")

    resolved = await ProviderManager().resolve(
        purpose="document" if uses_documents else "chat",
        requested_provider=requested_provider,
        requested_model=requested_model,
    )
    return StudyService(provider=resolved.provider), resolved.model


# ---------- Notes ----------


@router.get("/notes", response_model=list[StudyNoteResponse])
def list_notes(db: Session = Depends(get_db)) -> list[StudyNoteResponse]:
    rows = db.scalars(select(StudyNote).order_by(StudyNote.created_at.desc())).all()
    return [StudyNoteResponse.model_validate(r) for r in rows]


@router.post("/notes", response_model=StudyNoteResponse, status_code=status.HTTP_201_CREATED)
async def create_note(
    payload: GenerateNoteRequest,
    db: Session = Depends(get_db),
    injected: StudyService | None = Depends(get_study_service),
) -> StudyNoteResponse:
    try:
        service, model = await _resolve_study_service(
            injected,
            requested_provider=payload.provider,
            requested_model=payload.model,
            uses_documents=bool(payload.document_ids),
        )
        note = await service.generate_note(
            db,
            topic=payload.topic,
            length=payload.length,
            difficulty=payload.difficulty,
            model=model,
            document_ids=payload.document_ids,
        )
        return StudyNoteResponse.model_validate(note)
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.delete("/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_note(note_id: int, db: Session = Depends(get_db)) -> None:
    note = db.get(StudyNote, note_id)
    if not note:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found.")
    db.delete(note)
    db.commit()


# ---------- Summarizer ----------


@router.get("/summaries", response_model=list[StudySummaryResponse])
def list_summaries(db: Session = Depends(get_db)) -> list[StudySummaryResponse]:
    rows = db.scalars(select(StudySummary).order_by(StudySummary.created_at.desc())).all()
    return [StudySummaryResponse.model_validate(r) for r in rows]


@router.post("/summaries", response_model=StudySummaryResponse, status_code=status.HTTP_201_CREATED)
async def create_summary(
    payload: GenerateSummaryRequest,
    db: Session = Depends(get_db),
    injected: StudyService | None = Depends(get_study_service),
) -> StudySummaryResponse:
    try:
        service, model = await _resolve_study_service(
            injected,
            requested_provider=payload.provider,
            requested_model=payload.model,
            uses_documents=bool(payload.document_ids),
        )
        summary = await service.generate_summary(
            db,
            style=payload.style,
            model=model,
            source_text=payload.source_text,
            topic=payload.topic,
            document_ids=payload.document_ids,
        )
        return StudySummaryResponse.model_validate(summary)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.delete("/summaries/{summary_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_summary(summary_id: int, db: Session = Depends(get_db)) -> None:
    item = db.get(StudySummary, summary_id)
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Summary not found.")
    db.delete(item)
    db.commit()


# ---------- Quizzes ----------


@router.get("/quizzes", response_model=list[QuizSummaryResponse])
def list_quizzes(db: Session = Depends(get_db)) -> list[QuizSummaryResponse]:
    rows = db.scalars(
        select(Quiz).options(selectinload(Quiz.attempts)).order_by(Quiz.created_at.desc())
    ).all()
    return [serialize_quiz_summary(q) for q in rows]


@router.get("/quizzes/{quiz_id}", response_model=QuizDetailResponse)
def get_quiz(quiz_id: int, db: Session = Depends(get_db)) -> QuizDetailResponse:
    quiz = db.get(Quiz, quiz_id)
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")
    return serialize_quiz_detail(quiz)


@router.post("/quizzes", response_model=QuizDetailResponse, status_code=status.HTTP_201_CREATED)
async def create_quiz(
    payload: GenerateQuizRequest,
    db: Session = Depends(get_db),
    injected: StudyService | None = Depends(get_study_service),
) -> QuizDetailResponse:
    try:
        service, model = await _resolve_study_service(
            injected,
            requested_provider=payload.provider,
            requested_model=payload.model,
            uses_documents=bool(payload.document_ids),
        )
        quiz = await service.generate_quiz(
            db,
            topic=payload.topic,
            difficulty=payload.difficulty,
            question_type=payload.question_type,
            question_count=payload.question_count,
            model=model,
            document_ids=payload.document_ids,
        )
        return serialize_quiz_detail(quiz)
    except StructuredOutputError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/quizzes/{quiz_id}/submit", response_model=QuizAttemptResponse)
def submit_quiz(
    quiz_id: int,
    payload: QuizSubmitRequest,
    db: Session = Depends(get_db),
) -> QuizAttemptResponse:
    quiz = db.get(Quiz, quiz_id)
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")
    return evaluate_and_record_attempt(db, quiz, payload.answers)


@router.delete("/quizzes/{quiz_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_quiz(quiz_id: int, db: Session = Depends(get_db)) -> None:
    quiz = db.get(Quiz, quiz_id)
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")
    db.delete(quiz)
    db.commit()


# ---------- Flashcards ----------


@router.get("/flashcards/decks", response_model=list[FlashcardDeckSummaryResponse])
def list_decks(db: Session = Depends(get_db)) -> list[FlashcardDeckSummaryResponse]:
    rows = db.scalars(
        select(FlashcardDeck)
        .options(selectinload(FlashcardDeck.cards))
        .order_by(FlashcardDeck.created_at.desc())
    ).all()
    return [serialize_deck_summary(d) for d in rows]


@router.get("/flashcards/decks/{deck_id}", response_model=FlashcardDeckDetailResponse)
def get_deck(deck_id: int, db: Session = Depends(get_db)) -> FlashcardDeckDetailResponse:
    deck = db.scalars(
        select(FlashcardDeck)
        .options(selectinload(FlashcardDeck.cards))
        .where(FlashcardDeck.id == deck_id)
    ).first()
    if not deck:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deck not found.")
    return serialize_deck_detail(deck)


@router.post(
    "/flashcards/decks",
    response_model=FlashcardDeckDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_deck(
    payload: GenerateFlashcardsRequest,
    db: Session = Depends(get_db),
    injected: StudyService | None = Depends(get_study_service),
) -> FlashcardDeckDetailResponse:
    try:
        service, model = await _resolve_study_service(
            injected,
            requested_provider=payload.provider,
            requested_model=payload.model,
            uses_documents=bool(payload.document_ids),
        )
        deck = await service.generate_flashcard_deck(
            db,
            topic=payload.topic,
            card_count=payload.card_count,
            model=model,
            document_ids=payload.document_ids,
        )
        return serialize_deck_detail(deck)
    except StructuredOutputError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.patch("/flashcards/{card_id}", response_model=FlashcardResponse)
def update_flashcard_status(
    card_id: int,
    payload: UpdateFlashcardStatusRequest,
    db: Session = Depends(get_db),
) -> FlashcardResponse:
    card = db.get(Flashcard, card_id)
    if not card:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Flashcard not found.")
    card.status = payload.status
    db.commit()
    db.refresh(card)
    return FlashcardResponse.model_validate(card)


@router.delete("/flashcards/decks/{deck_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_deck(deck_id: int, db: Session = Depends(get_db)) -> None:
    deck = db.get(FlashcardDeck, deck_id)
    if not deck:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deck not found.")
    db.delete(deck)
    db.commit()
