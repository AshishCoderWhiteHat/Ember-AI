"""Pydantic schemas for Smart Notes, Summarizer, Quizzes, and Flashcards."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


# ---------- Smart Notes ----------

NoteLength = Literal["short", "detailed"]
NoteDifficulty = Literal["beginner", "intermediate", "advanced"]


class GenerateNoteRequest(BaseModel):
    topic: str = Field(..., min_length=1, max_length=300)
    length: NoteLength = "detailed"
    difficulty: NoteDifficulty = "intermediate"
    document_ids: list[int] | None = None
    model: str | None = Field(default=None, max_length=120)
    provider: Literal["auto", "ollama", "gemini", "groq", "openrouter"] | None = None


class StudyNoteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    topic: str
    length: str
    difficulty: str
    content_markdown: str
    provider: str
    model: str
    created_at: datetime


# ---------- Summarizer ----------

SummaryStyle = Literal[
    "chapter",
    "detailed",
    "short_revision",
    "takeaways",
    "definitions",
    "topic_breakdown",
]


class GenerateSummaryRequest(BaseModel):
    source_text: str | None = Field(default=None, max_length=25000)
    topic: str | None = Field(default=None, max_length=300)
    style: SummaryStyle = "chapter"
    document_ids: list[int] | None = None
    model: str | None = Field(default=None, max_length=120)
    provider: Literal["auto", "ollama", "gemini", "groq", "openrouter"] | None = None


class StudySummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    style: str
    source_label: str
    content_markdown: str
    provider: str
    model: str
    created_at: datetime


# ---------- Quiz Generator ----------

QuizDifficulty = Literal["easy", "medium", "hard"]
QuizQuestionType = Literal["mcq", "true_false", "short_answer", "mixed"]


class GeneratedQuizQuestion(BaseModel):
    """Strict schema validating each LLM-generated quiz question."""

    id: int | None = None
    type: Literal["mcq", "true_false", "short_answer"]
    question: str = Field(..., min_length=5)
    options: list[str] = Field(default_factory=list)
    correct_answer: str = Field(..., min_length=1)
    explanation: str = Field(..., min_length=3)
    topic: str = Field(default="General", max_length=120)


class GeneratedQuizPayload(BaseModel):
    title: str | None = None
    questions: list[GeneratedQuizQuestion] = Field(..., min_length=1)


class GenerateQuizRequest(BaseModel):
    topic: str = Field(..., min_length=1, max_length=300)
    difficulty: QuizDifficulty = "medium"
    question_type: QuizQuestionType = "mixed"
    question_count: int = Field(default=5, ge=2, le=12)
    document_ids: list[int] | None = None
    model: str | None = Field(default=None, max_length=120)
    provider: Literal["auto", "ollama", "gemini", "groq", "openrouter"] | None = None


class QuizQuestionPublic(BaseModel):
    id: int
    type: Literal["mcq", "true_false", "short_answer"]
    question: str
    options: list[str] = Field(default_factory=list)
    topic: str = "General"


class QuizSummaryResponse(BaseModel):
    id: int
    title: str
    topic: str
    difficulty: str
    question_type: str
    question_count: int
    provider: str
    model: str
    attempts_count: int = 0
    best_score: float | None = None
    created_at: datetime


class QuizDetailResponse(BaseModel):
    id: int
    title: str
    topic: str
    difficulty: str
    question_type: str
    question_count: int
    provider: str
    model: str
    created_at: datetime
    questions: list[QuizQuestionPublic]


class QuizSubmitRequest(BaseModel):
    answers: dict[str, str] = Field(default_factory=dict)  # {question_id_str: user_answer}


class QuizQuestionResult(BaseModel):
    id: int
    type: str
    question: str
    user_answer: str
    correct_answer: str
    is_correct: bool
    explanation: str
    topic: str


class QuizAttemptResponse(BaseModel):
    id: int
    quiz_id: int
    score: float
    correct_count: int
    total_questions: int
    completed_at: datetime
    results: list[QuizQuestionResult]


# ---------- Flashcards ----------

FlashcardStatus = Literal["known", "needs_revision"]


class GeneratedFlashcardItem(BaseModel):
    question: str = Field(..., min_length=3)
    answer: str = Field(..., min_length=1)
    hint: str | None = None


class GeneratedFlashcardDeckPayload(BaseModel):
    title: str | None = None
    cards: list[GeneratedFlashcardItem] = Field(..., min_length=1)


class GenerateFlashcardsRequest(BaseModel):
    topic: str = Field(..., min_length=1, max_length=300)
    card_count: int = Field(default=6, ge=2, le=15)
    document_ids: list[int] | None = None
    model: str | None = Field(default=None, max_length=120)
    provider: Literal["auto", "ollama", "gemini", "groq", "openrouter"] | None = None


class FlashcardResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    deck_id: int
    question: str
    answer: str
    hint: str | None = None
    status: FlashcardStatus
    updated_at: datetime


class UpdateFlashcardStatusRequest(BaseModel):
    status: FlashcardStatus


class FlashcardDeckSummaryResponse(BaseModel):
    id: int
    title: str
    topic: str
    card_count: int
    known_count: int
    needs_revision_count: int
    provider: str
    model: str
    created_at: datetime


class FlashcardDeckDetailResponse(BaseModel):
    id: int
    title: str
    topic: str
    card_count: int
    known_count: int
    needs_revision_count: int
    provider: str
    model: str
    created_at: datetime
    cards: list[FlashcardResponse]
