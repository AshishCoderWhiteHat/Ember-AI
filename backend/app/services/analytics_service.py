"""Aggregates real SQLite study records into analytics, activity trends, and weak topics."""

from collections import defaultdict
from datetime import datetime, timedelta, timezone
import json

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models.conversation import Conversation, Message
from app.models.document import Document
from app.models.study import (
    Flashcard,
    FlashcardDeck,
    Quiz,
    QuizAttempt,
    StudyNote,
    StudySummary,
)
from app.schemas.analytics import (
    AnalyticsTotalsSchema,
    DailyActivityPointSchema,
    QuizTrendPointSchema,
    RecentActivityItemSchema,
    StudyAnalyticsResponse,
    TopicPerformanceSchema,
)

WEAK_TOPIC_THRESHOLD_PERCENT = 70.0


def _to_date_str(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%d")


def _to_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def build_study_analytics(db: Session, *, days: int = 14) -> StudyAnalyticsResponse:
    total_conversations = db.scalar(select(func.count(Conversation.id))) or 0
    total_messages = db.scalar(select(func.count(Message.id))) or 0
    total_documents = db.scalar(select(func.count(Document.id))) or 0
    total_notes = db.scalar(select(func.count(StudyNote.id))) or 0
    total_summaries = db.scalar(select(func.count(StudySummary.id))) or 0
    total_quizzes = db.scalar(select(func.count(Quiz.id))) or 0
    total_flashcards = db.scalar(select(func.count(Flashcard.id))) or 0
    known_flashcards = (
        db.scalar(select(func.count(Flashcard.id)).where(Flashcard.status == "known")) or 0
    )

    attempts = list(
        db.scalars(
            select(QuizAttempt)
            .options(selectinload(QuizAttempt.quiz))
            .order_by(QuizAttempt.completed_at.asc())
        ).all()
    )
    completed_quizzes = len(attempts)
    avg_score = (
        round(sum(a.score for a in attempts) / completed_quizzes, 1)
        if completed_quizzes > 0
        else None
    )
    mastery_pct = (
        round((known_flashcards / total_flashcards) * 100, 1)
        if total_flashcards > 0
        else None
    )

    # Quiz trend & topic accuracy aggregation
    quiz_trend: list[QuizTrendPointSchema] = []
    topic_stats: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "correct": 0})
    topic_labels: dict[str, str] = {}

    for attempt in attempts:
        quiz_title = attempt.quiz.title if attempt.quiz else f"Quiz #{attempt.quiz_id}"
        dt_utc = _to_utc(attempt.completed_at)
        quiz_trend.append(
            QuizTrendPointSchema(
                attempt_id=attempt.id,
                quiz_id=attempt.quiz_id,
                quiz_title=quiz_title,
                score=round(float(attempt.score), 1),
                correct_count=attempt.correct_count,
                total_questions=attempt.total_questions,
                label=dt_utc.strftime("%b %d"),
                completed_at=dt_utc,
            )
        )
        try:
            results = json.loads(attempt.results_json)
        except ValueError:
            results = []
        for item in results:
            if not isinstance(item, dict):
                continue
            raw_topic = str(item.get("topic") or quiz_title or "General").strip()
            key = raw_topic.lower()
            topic_labels.setdefault(key, raw_topic)
            topic_stats[key]["total"] += 1
            if item.get("is_correct"):
                topic_stats[key]["correct"] += 1

    topic_performance: list[TopicPerformanceSchema] = []
    for key, counts in topic_stats.items():
        tot = counts["total"]
        cor = counts["correct"]
        acc = round((cor / tot) * 100, 1) if tot > 0 else 0.0
        topic_performance.append(
            TopicPerformanceSchema(
                topic=topic_labels[key],
                total_questions=tot,
                correct_questions=cor,
                accuracy_percent=acc,
                is_weak=acc < WEAK_TOPIC_THRESHOLD_PERCENT,
            )
        )
    topic_performance.sort(key=lambda t: (t.accuracy_percent, -t.total_questions))
    weak_topics = [t for t in topic_performance if t.is_weak]

    # Daily activity buckets (last N days, ending today UTC)
    today = datetime.now(timezone.utc).date()
    day_keys = [(today - timedelta(days=offset)).strftime("%Y-%m-%d") for offset in range(days - 1, -1, -1)]
    buckets: dict[str, dict[str, int]] = {
        k: {"chats": 0, "study_items": 0, "quizzes": 0, "documents": 0} for k in day_keys
    }

    for dt in db.scalars(select(Message.created_at).where(Message.role == "user")).all():
        dkey = _to_date_str(dt)
        if dkey in buckets:
            buckets[dkey]["chats"] += 1

    for model_cls in (StudyNote, StudySummary, FlashcardDeck):
        for dt in db.scalars(select(model_cls.created_at)).all():
            dkey = _to_date_str(dt)
            if dkey in buckets:
                buckets[dkey]["study_items"] += 1

    for attempt in attempts:
        dkey = _to_date_str(attempt.completed_at)
        if dkey in buckets:
            buckets[dkey]["quizzes"] += 1

    for dt in db.scalars(select(Document.created_at)).all():
        dkey = _to_date_str(dt)
        if dkey in buckets:
            buckets[dkey]["documents"] += 1

    daily_activity: list[DailyActivityPointSchema] = []
    active_days = 0
    for dkey in day_keys:
        b = buckets[dkey]
        total = b["chats"] + b["study_items"] + b["quizzes"] + b["documents"]
        if total > 0:
            active_days += 1
        label = datetime.strptime(dkey, "%Y-%m-%d").strftime("%b %d")
        daily_activity.append(
            DailyActivityPointSchema(
                date=dkey,
                label=label,
                chats=b["chats"],
                study_items=b["study_items"],
                quizzes=b["quizzes"],
                documents=b["documents"],
                total=total,
            )
        )

    # Recent cross-module study history
    recent: list[RecentActivityItemSchema] = []
    for conv in db.scalars(
        select(Conversation).order_by(Conversation.updated_at.desc()).limit(3)
    ).all():
        recent.append(
            RecentActivityItemSchema(
                kind="chat",
                title=conv.title,
                detail=f"AI Tutor · {conv.model}",
                route=f"/tutor?c={conv.id}",
                timestamp=_to_utc(conv.updated_at),
            )
        )
    for doc in db.scalars(select(Document).order_by(Document.created_at.desc()).limit(3)).all():
        recent.append(
            RecentActivityItemSchema(
                kind="document",
                title=doc.filename,
                detail=f"Uploaded {doc.file_type.upper()} · {doc.chunk_count} chunks",
                route="/documents",
                timestamp=_to_utc(doc.created_at),
            )
        )
    for note in db.scalars(select(StudyNote).order_by(StudyNote.created_at.desc()).limit(3)).all():
        recent.append(
            RecentActivityItemSchema(
                kind="note",
                title=note.title,
                detail=f"Study Notes · {note.length}, {note.difficulty}",
                route="/notes",
                timestamp=_to_utc(note.created_at),
            )
        )
    for summ in db.scalars(
        select(StudySummary).order_by(StudySummary.created_at.desc()).limit(2)
    ).all():
        recent.append(
            RecentActivityItemSchema(
                kind="summary",
                title=summ.title,
                detail=f"Summary · {summ.style.replace('_', ' ')}",
                route="/summarizer",
                timestamp=_to_utc(summ.created_at),
            )
        )
    for attempt in reversed(attempts[-3:]):
        qtitle = attempt.quiz.title if attempt.quiz else f"Quiz #{attempt.quiz_id}"
        recent.append(
            RecentActivityItemSchema(
                kind="quiz",
                title=qtitle,
                detail=f"Quiz Attempt · {attempt.correct_count}/{attempt.total_questions} ({attempt.score}%)",
                route="/quizzes",
                timestamp=_to_utc(attempt.completed_at),
            )
        )
    for deck in db.scalars(
        select(FlashcardDeck).order_by(FlashcardDeck.created_at.desc()).limit(2)
    ).all():
        recent.append(
            RecentActivityItemSchema(
                kind="flashcards",
                title=deck.title,
                detail=f"Flashcards · {deck.card_count} cards",
                route="/flashcards",
                timestamp=_to_utc(deck.created_at),
            )
        )

    recent.sort(key=lambda item: item.timestamp, reverse=True)
    recent = recent[:8]

    totals = AnalyticsTotalsSchema(
        total_conversations=total_conversations,
        total_messages=total_messages,
        total_documents=total_documents,
        total_notes=total_notes,
        total_summaries=total_summaries,
        total_quizzes=total_quizzes,
        completed_quizzes=completed_quizzes,
        average_quiz_score=avg_score,
        total_flashcards=total_flashcards,
        known_flashcards=known_flashcards,
        needs_revision_flashcards=max(0, total_flashcards - known_flashcards),
        flashcard_mastery_percent=mastery_pct,
        active_days_last_14=active_days,
    )

    return StudyAnalyticsResponse(
        totals=totals,
        quiz_score_trend=quiz_trend[-20:],
        topic_performance=topic_performance,
        weak_topics=weak_topics,
        daily_activity=daily_activity,
        recent_activity=recent,
    )
