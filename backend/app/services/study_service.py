"""Business logic for Smart Notes, Summarizer, Quizzes, and Flashcards (Phase 5)."""

import json
import re

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.ai.base_provider import BaseAIProvider, ChatMessageInput
from app.models.document import Document
from app.models.study import (
    Flashcard,
    FlashcardDeck,
    Quiz,
    QuizAttempt,
    StudyNote,
    StudySummary,
)
from app.prompts.study_prompts import (
    build_flashcards_prompts,
    build_notes_prompts,
    build_quiz_prompts,
    build_summary_prompts,
)
from app.rag.embeddings import OllamaEmbeddingClient
from app.rag.vector_store import ChromaVectorStore
from app.schemas.study import (
    FlashcardDeckDetailResponse,
    FlashcardDeckSummaryResponse,
    FlashcardResponse,
    GeneratedFlashcardDeckPayload,
    GeneratedQuizPayload,
    QuizAttemptResponse,
    QuizDetailResponse,
    QuizQuestionPublic,
    QuizQuestionResult,
    QuizSummaryResponse,
)
from app.services.json_parser import StructuredOutputError, parse_and_validate


def _normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip().lower())


def _grade_short_answer(user_answer: str, expected_answer: str) -> bool:
    """Transparent token-overlap + substring check for short-answer auto-evaluation."""
    user_norm = _normalize_text(user_answer)
    exp_norm = _normalize_text(expected_answer)
    if not user_norm:
        return False
    if user_norm == exp_norm or exp_norm in user_norm:
        return True

    stopwords = {"the", "a", "an", "is", "are", "of", "to", "in", "and", "or", "for", "by", "with"}
    exp_tokens = {w for w in re.findall(r"[a-z0-9]+", exp_norm) if w not in stopwords and len(w) > 1}
    user_tokens = {w for w in re.findall(r"[a-z0-9]+", user_norm) if w not in stopwords and len(w) > 1}
    if not exp_tokens:
        return user_norm == exp_norm
    overlap = len(exp_tokens & user_tokens) / len(exp_tokens)
    return overlap >= 0.6


def _normalize_quiz_questions(payload: GeneratedQuizPayload, requested_type: str) -> list[dict]:
    cleaned: list[dict] = []
    for idx, q in enumerate(payload.questions, start=1):
        qtype = q.type
        options = [o.strip() for o in q.options if o.strip()]
        correct = q.correct_answer.strip()

        if qtype == "true_false" or (requested_type == "true_false"):
            qtype = "true_false"
            options = ["True", "False"]
            correct = "True" if correct.lower().startswith("t") else "False"
        elif qtype == "mcq":
            if len(options) < 2:
                qtype = "short_answer"
                options = []
            elif correct not in options:
                # Try case-insensitive match or letter prefix match
                lower_map = {o.lower(): o for o in options}
                if correct.lower() in lower_map:
                    correct = lower_map[correct.lower()]
                else:
                    matched = next((o for o in options if o.lower().startswith(correct.lower())), None)
                    correct = matched or options[0]
        else:
            qtype = "short_answer"
            options = []

        cleaned.append(
            {
                "id": idx,
                "type": qtype,
                "question": q.question.strip(),
                "options": options,
                "correct_answer": correct,
                "explanation": q.explanation.strip(),
                "topic": (q.topic or "General").strip()[:120],
            }
        )
    return cleaned


async def load_document_context(
    db: Session,
    *,
    query: str,
    document_ids: list[int] | None,
    top_k: int = 6,
    vector_store: ChromaVectorStore | None = None,
    embedding_client: OllamaEmbeddingClient | None = None,
) -> tuple[str | None, str]:
    """Retrieve grounded excerpts from selected documents when document_ids are specified."""
    if not document_ids:
        return None, ""

    docs = list(db.scalars(select(Document).where(Document.id.in_(document_ids))).all())
    if not docs:
        raise LookupError("None of the selected documents were found.")

    label = ", ".join(d.filename for d in docs[:3])
    if len(docs) > 3:
        label += f" (+{len(docs) - 3} more)"

    store = vector_store or ChromaVectorStore()
    embedder = embedding_client or OllamaEmbeddingClient()
    query_vec = await embedder.embed_query(query)
    hits = store.query(query_embedding=query_vec, top_k=top_k, document_ids=document_ids)
    if not hits:
        raise LookupError("No indexed text excerpts were found for the selected documents.")

    blocks = [
        f"[{h.filename}, {h.unit_label} {h.unit_number}]\n{h.text}"
        for h in hits
    ]
    return "\n\n---\n\n".join(blocks), label


class StudyService:
    """Generates and persists Notes, Summaries, Quizzes, and Flashcards."""

    def __init__(self, provider: BaseAIProvider):
        self.provider = provider

    async def _generate_validated_json(
        self,
        *,
        model: str,
        system_prompt: str,
        user_prompt: str,
        schema,
        temperature: float = 0.4,
    ):
        messages = [
            ChatMessageInput(role="system", content=system_prompt),
            ChatMessageInput(role="user", content=user_prompt),
        ]
        raw = await self.provider.chat(model=model, messages=messages, temperature=temperature)
        try:
            return parse_and_validate(raw, schema)
        except StructuredOutputError as first_err:
            # One concise repair retry for smaller local quantized models.
            repair_messages = [
                ChatMessageInput(role="system", content=system_prompt),
                ChatMessageInput(role="user", content=user_prompt),
                ChatMessageInput(role="assistant", content=raw),
                ChatMessageInput(
                    role="user",
                    content=(
                        f"Your output could not be validated ({first_err}). "
                        "Reply ONLY with the corrected valid JSON object and no extra text."
                    ),
                ),
            ]
            repaired = await self.provider.chat(
                model=model, messages=repair_messages, temperature=0.1
            )
            return parse_and_validate(repaired, schema)

    # ---------- Notes ----------

    async def generate_note(
        self,
        db: Session,
        *,
        topic: str,
        length: str,
        difficulty: str,
        model: str,
        document_ids: list[int] | None = None,
    ) -> StudyNote:
        context_text, _ = await load_document_context(
            db, query=topic, document_ids=document_ids, top_k=6
        )
        system, user = build_notes_prompts(
            topic=topic, length=length, difficulty=difficulty, context_text=context_text
        )
        content = await self.provider.chat(
            model=model,
            messages=[
                ChatMessageInput(role="system", content=system),
                ChatMessageInput(role="user", content=user),
            ],
            temperature=0.5,
        )
        note = StudyNote(
            title=topic.strip()[:200],
            topic=topic.strip()[:255],
            length=length,
            difficulty=difficulty,
            content_markdown=content.strip(),
            source_document_ids_json=json.dumps(document_ids) if document_ids else None,
            provider=self.provider.name,
            model=model,
        )
        db.add(note)
        db.commit()
        db.refresh(note)
        return note

    # ---------- Summaries ----------

    async def generate_summary(
        self,
        db: Session,
        *,
        style: str,
        model: str,
        source_text: str | None = None,
        topic: str | None = None,
        document_ids: list[int] | None = None,
    ) -> StudySummary:
        if document_ids:
            query = (topic or "").strip() or "main concepts definitions takeaways overview"
            context_text, label = await load_document_context(
                db, query=query, document_ids=document_ids, top_k=8
            )
            if not context_text:
                raise LookupError("Could not extract excerpts from selected documents.")
            material = context_text
            source_label = label
            title = (topic or f"Summary: {label}").strip()[:200]
        elif source_text and source_text.strip():
            material = source_text.strip()
            source_label = (topic or "Pasted Study Material").strip()
            title = source_label[:200]
        elif topic and topic.strip():
            material = f"Topic to summarize thoroughly: {topic.strip()}"
            source_label = topic.strip()
            title = f"Summary: {topic.strip()}"[:200]
        else:
            raise ValueError("Provide pasted text, a topic, or select at least one document.")

        system, user = build_summary_prompts(
            style=style, source_label=source_label, source_text=material
        )
        content = await self.provider.chat(
            model=model,
            messages=[
                ChatMessageInput(role="system", content=system),
                ChatMessageInput(role="user", content=user),
            ],
            temperature=0.4,
        )
        summary = StudySummary(
            title=title,
            style=style,
            source_label=source_label[:255],
            content_markdown=content.strip(),
            source_document_ids_json=json.dumps(document_ids) if document_ids else None,
            provider=self.provider.name,
            model=model,
        )
        db.add(summary)
        db.commit()
        db.refresh(summary)
        return summary

    # ---------- Quizzes ----------

    async def generate_quiz(
        self,
        db: Session,
        *,
        topic: str,
        difficulty: str,
        question_type: str,
        question_count: int,
        model: str,
        document_ids: list[int] | None = None,
    ) -> Quiz:
        context_text, _ = await load_document_context(
            db, query=topic, document_ids=document_ids, top_k=6
        )
        system, user = build_quiz_prompts(
            topic=topic,
            difficulty=difficulty,
            question_type=question_type,
            question_count=question_count,
            context_text=context_text,
        )
        validated: GeneratedQuizPayload = await self._generate_validated_json(
            model=model,
            system_prompt=system,
            user_prompt=user,
            schema=GeneratedQuizPayload,
            temperature=0.4,
        )
        questions = _normalize_quiz_questions(validated, question_type)
        quiz = Quiz(
            title=(validated.title or f"{topic.strip()} Quiz").strip()[:200],
            topic=topic.strip()[:255],
            difficulty=difficulty,
            question_type=question_type,
            questions_json=json.dumps(questions),
            question_count=len(questions),
            provider=self.provider.name,
            model=model,
        )
        db.add(quiz)
        db.commit()
        db.refresh(quiz)
        return quiz

    # ---------- Flashcards ----------

    async def generate_flashcard_deck(
        self,
        db: Session,
        *,
        topic: str,
        card_count: int,
        model: str,
        document_ids: list[int] | None = None,
    ) -> FlashcardDeck:
        context_text, _ = await load_document_context(
            db, query=topic, document_ids=document_ids, top_k=6
        )
        system, user = build_flashcards_prompts(
            topic=topic, card_count=card_count, context_text=context_text
        )
        validated: GeneratedFlashcardDeckPayload = await self._generate_validated_json(
            model=model,
            system_prompt=system,
            user_prompt=user,
            schema=GeneratedFlashcardDeckPayload,
            temperature=0.45,
        )
        deck = FlashcardDeck(
            title=(validated.title or f"{topic.strip()} Flashcards").strip()[:200],
            topic=topic.strip()[:255],
            card_count=len(validated.cards),
            provider=self.provider.name,
            model=model,
        )
        db.add(deck)
        db.flush()

        for item in validated.cards:
            db.add(
                Flashcard(
                    deck_id=deck.id,
                    question=item.question.strip(),
                    answer=item.answer.strip(),
                    hint=item.hint.strip()[:300] if item.hint else None,
                    status="needs_revision",
                )
            )
        db.commit()
        return db.scalars(
            select(FlashcardDeck)
            .options(selectinload(FlashcardDeck.cards))
            .where(FlashcardDeck.id == deck.id)
        ).first()


def evaluate_and_record_attempt(
    db: Session, quiz: Quiz, answers: dict[str, str]
) -> QuizAttemptResponse:
    raw_questions = json.loads(quiz.questions_json)
    results: list[QuizQuestionResult] = []
    correct_count = 0

    for q in raw_questions:
        qid = int(q["id"])
        user_ans = str(answers.get(str(qid), "")).strip()
        expected = str(q["correct_answer"]).strip()
        qtype = q["type"]

        if qtype in ("mcq", "true_false"):
            is_correct = _normalize_text(user_ans) == _normalize_text(expected)
        else:
            is_correct = _grade_short_answer(user_ans, expected)

        if is_correct:
            correct_count += 1

        results.append(
            QuizQuestionResult(
                id=qid,
                type=qtype,
                question=q["question"],
                user_answer=user_ans,
                correct_answer=expected,
                is_correct=is_correct,
                explanation=q["explanation"],
                topic=q.get("topic", "General"),
            )
        )

    total = max(len(raw_questions), 1)
    score = round((correct_count / total) * 100, 1)

    attempt = QuizAttempt(
        quiz_id=quiz.id,
        score=score,
        correct_count=correct_count,
        total_questions=len(raw_questions),
        results_json=json.dumps([r.model_dump() for r in results]),
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)

    return QuizAttemptResponse(
        id=attempt.id,
        quiz_id=quiz.id,
        score=score,
        correct_count=correct_count,
        total_questions=len(raw_questions),
        completed_at=attempt.completed_at,
        results=results,
    )


def serialize_quiz_summary(quiz: Quiz) -> QuizSummaryResponse:
    best = max((a.score for a in quiz.attempts), default=None)
    return QuizSummaryResponse(
        id=quiz.id,
        title=quiz.title,
        topic=quiz.topic,
        difficulty=quiz.difficulty,
        question_type=quiz.question_type,
        question_count=quiz.question_count,
        provider=quiz.provider,
        model=quiz.model,
        attempts_count=len(quiz.attempts),
        best_score=best,
        created_at=quiz.created_at,
    )


def serialize_quiz_detail(quiz: Quiz) -> QuizDetailResponse:
    raw_questions = json.loads(quiz.questions_json)
    return QuizDetailResponse(
        id=quiz.id,
        title=quiz.title,
        topic=quiz.topic,
        difficulty=quiz.difficulty,
        question_type=quiz.question_type,
        question_count=quiz.question_count,
        provider=quiz.provider,
        model=quiz.model,
        created_at=quiz.created_at,
        questions=[
            QuizQuestionPublic(
                id=int(q["id"]),
                type=q["type"],
                question=q["question"],
                options=q.get("options", []),
                topic=q.get("topic", "General"),
            )
            for q in raw_questions
        ],
    )


def serialize_deck_summary(deck: FlashcardDeck) -> FlashcardDeckSummaryResponse:
    known = sum(1 for c in deck.cards if c.status == "known")
    return FlashcardDeckSummaryResponse(
        id=deck.id,
        title=deck.title,
        topic=deck.topic,
        card_count=len(deck.cards),
        known_count=known,
        needs_revision_count=len(deck.cards) - known,
        provider=deck.provider,
        model=deck.model,
        created_at=deck.created_at,
    )


def serialize_deck_detail(deck: FlashcardDeck) -> FlashcardDeckDetailResponse:
    known = sum(1 for c in deck.cards if c.status == "known")
    return FlashcardDeckDetailResponse(
        id=deck.id,
        title=deck.title,
        topic=deck.topic,
        card_count=len(deck.cards),
        known_count=known,
        needs_revision_count=len(deck.cards) - known,
        provider=deck.provider,
        model=deck.model,
        created_at=deck.created_at,
        cards=[FlashcardResponse.model_validate(c) for c in deck.cards],
    )
