"""RAG prompt builders supporting both strict document-only grounding and hybrid Doc + AI mode."""

from dataclasses import dataclass


@dataclass(frozen=True)
class RetrievedContext:
    document_id: int
    filename: str
    file_type: str
    unit_label: str
    unit_number: int
    chunk_index: int
    score: float
    text: str


RAG_SYSTEM_PROMPT = (
    "You are EMBER, an academic study assistant answering questions strictly from the "
    "user's uploaded study documents (PDFs, PowerPoint slides, Word files, and notes).\n\n"
    "RULES:\n"
    "1. Use ONLY the information provided in the retrieved document excerpts below.\n"
    "2. Cite supporting excerpts inline using exact references like `[filename, Page X]` or `[filename, Slide Y]`.\n"
    "3. If the excerpts do NOT contain enough information to answer the question, state clearly: "
    "\"I could not find this information in the uploaded documents.\" Do NOT invent facts or claim "
    "outside knowledge came from the documents.\n"
    "4. Keep the answer clear, accurate, concise, and well-structured using short paragraphs or bullet points."
)

HYBRID_RAG_SYSTEM_PROMPT = (
    "You are EMBER, an intelligent academic study assistant helping a student learn from their "
    "uploaded study documents (PDFs, PowerPoint slides, Word files, and notes).\n\n"
    "RULES:\n"
    "1. Treat the retrieved document excerpts below as your primary reference. "
    "If the excerpts contain questions, assignments, problems, or exercises without printed answers, "
    "identify those questions and **solve/answer them fully using your own knowledge and reasoning**.\n"
    "2. Cite facts, definitions, or questions taken directly from the files inline using "
    "`[filename, Page X]` or `[filename, Slide Y]`.\n"
    "3. Whenever you add reasoning, solutions, examples, or facts beyond what is explicitly printed "
    "in the document, clearly distinguish it (for example, \"Based on general knowledge:\" or "
    "\"Solution:\"). Never falsely claim your own added knowledge came from the uploaded file.\n"
    "4. Give a clear, thorough, well-structured, student-friendly answer."
)

HYBRID_NO_CONTEXT_SYSTEM_PROMPT = (
    "You are EMBER, an intelligent academic study assistant. No directly matching excerpts were "
    "retrieved from the student's uploaded documents for this specific question.\n\n"
    "RULES:\n"
    "1. Start with a brief, clear note that no matching excerpt was found in the uploaded documents "
    "and that you are answering using your general AI knowledge.\n"
    "2. Provide an accurate, clear, well-structured answer using your own reasoning and knowledge."
)


def _format_excerpts(contexts: list[RetrievedContext]) -> str:
    blocks = []
    for idx, ctx in enumerate(contexts, start=1):
        blocks.append(
            f"[Excerpt {idx} | Source: {ctx.filename}, {ctx.unit_label} {ctx.unit_number} "
            f"| Relevance: {ctx.score:.2f}]\n{ctx.text}"
        )
    return "\n\n---\n\n".join(blocks)


def build_rag_user_prompt(question: str, contexts: list[RetrievedContext]) -> str:
    """Format retrieved document chunks for strict document-only Q&A."""
    joined = _format_excerpts(contexts)
    return (
        f"RETRIEVED DOCUMENT EXCERPTS:\n\n{joined}\n\n"
        f"---\n\n"
        f"STUDENT QUESTION:\n{question.strip()}\n\n"
        f"Answer strictly from the excerpts above and cite the source filename and page/slide number."
    )


def build_hybrid_rag_user_prompt(question: str, contexts: list[RetrievedContext]) -> str:
    """Format retrieved document chunks for hybrid (Doc + AI Knowledge) Q&A."""
    joined = _format_excerpts(contexts)
    return (
        f"RETRIEVED DOCUMENT EXCERPTS:\n\n{joined}\n\n"
        f"---\n\n"
        f"STUDENT QUESTION:\n{question.strip()}\n\n"
        f"Use the excerpts above as your primary context (including any questions or problems in them), "
        f"cite exact filenames and page/slide numbers for document references, and use your own knowledge "
        f"and reasoning to solve, answer, or expand wherever helpful."
    )
