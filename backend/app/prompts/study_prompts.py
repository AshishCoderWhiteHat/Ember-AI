"""Prompt engineering templates for Smart Notes, Summarizer, Quiz, and Flashcards."""


def build_notes_prompts(
    *,
    topic: str,
    length: str,
    difficulty: str,
    context_text: str | None = None,
) -> tuple[str, str]:
    depth_instruction = (
        "Keep each section concise and scannable for quick revision (2-4 crisp bullet points per section)."
        if length == "short"
        else "Provide thorough, comprehensive academic depth with well-developed explanations and clear examples."
    )
    system = (
        "You are EMBER, an academic note-taking assistant. Produce clean, well-structured Markdown "
        "study notes tailored to the requested difficulty and length. Use exact section headings."
    )
    source_block = (
        f"\n\nREFERENCE DOCUMENT EXCERPTS (prioritize these facts):\n{context_text}\n"
        if context_text
        else ""
    )
    user = (
        f"Create **{length}** **{difficulty}-level** academic study notes on: **{topic}**.\n"
        f"{depth_instruction}\n\n"
        "Include ALL of these Markdown headings:\n"
        "## Definitions\n"
        "## Important Concepts\n"
        "## Key Points\n"
        "## Examples\n"
        "## Advantages and Disadvantages\n"
        "## Topic-Wise Explanations\n"
        "## Important Exam Questions\n"
        "## Quick Revision Summary\n"
        f"{source_block}"
    )
    return system, user


SUMMARY_STYLE_INSTRUCTIONS = {
    "chapter": "Write a cohesive chapter-style summary organized into logical subsections with a short overview.",
    "detailed": "Write a thorough detailed summary preserving major arguments, mechanisms, formulas, and supporting examples.",
    "short_revision": "Write a tight quick-revision summary using compact bullet points ideal right before an exam.",
    "takeaways": "Extract the most important takeaways as a prioritized numbered list, explaining why each matters.",
    "definitions": "Extract and clearly define all key terms, concepts, and symbols with short contextual notes.",
    "topic_breakdown": "Break the material down topic by topic with headings, sub-points, and relationships between topics.",
}


def build_summary_prompts(
    *,
    style: str,
    source_label: str,
    source_text: str,
) -> tuple[str, str]:
    style_desc = SUMMARY_STYLE_INSTRUCTIONS.get(style, SUMMARY_STYLE_INSTRUCTIONS["chapter"])
    system = (
        "You are EMBER, a precise academic summarizer. Summarize accurately without inventing "
        "unsupported facts. Format clearly in Markdown."
    )
    user = (
        f"Summarize the following study material (**{source_label}**).\n"
        f"Style instruction: {style_desc}\n\n"
        f"SOURCE MATERIAL:\n{source_text}"
    )
    return system, user


def build_quiz_prompts(
    *,
    topic: str,
    difficulty: str,
    question_type: str,
    question_count: int,
    context_text: str | None = None,
) -> tuple[str, str]:
    type_rules = {
        "mcq": 'Every question must have "type": "mcq" and exactly 4 distinct strings in "options". "correct_answer" must exactly match one option string.',
        "true_false": 'Every question must have "type": "true_false", "options": ["True", "False"], and "correct_answer" equal to "True" or "False".',
        "short_answer": 'Every question must have "type": "short_answer", "options": [], and a concise phrase/sentence in "correct_answer".',
        "mixed": 'Mix "mcq" (4 options, correct_answer matches one option), "true_false" (options ["True", "False"]), and "short_answer" (options []).',
    }[question_type]

    system = (
        "You are EMBER, an academic assessment generator. Return ONLY valid JSON matching the exact "
        "schema requested—no markdown fences, no commentary before or after the JSON."
    )
    source_block = (
        f"\nBase questions strictly on these document excerpts:\n{context_text}\n"
        if context_text
        else ""
    )
    user = (
        f"Generate exactly {question_count} **{difficulty}**-difficulty study quiz questions on: **{topic}**.\n"
        f"Question type rule: {type_rules}\n"
        f"{source_block}\n"
        "Return ONLY this JSON structure:\n"
        "{\n"
        '  "title": "Short Quiz Title",\n'
        '  "questions": [\n'
        "    {\n"
        '      "type": "mcq",\n'
        '      "question": "Clear academic question?",\n'
        '      "options": ["Option A", "Option B", "Option C", "Option D"],\n'
        '      "correct_answer": "Option A",\n'
        '      "explanation": "Why Option A is correct.",\n'
        '      "topic": "Specific Subtopic"\n'
        "    }\n"
        "  ]\n"
        "}"
    )
    return system, user


def build_flashcards_prompts(
    *,
    topic: str,
    card_count: int,
    context_text: str | None = None,
) -> tuple[str, str]:
    system = (
        "You are EMBER, an academic flashcard creator. Return ONLY valid JSON matching the exact "
        "schema requested—no markdown fences, no extra prose."
    )
    source_block = (
        f"\nBase flashcards strictly on these document excerpts:\n{context_text}\n"
        if context_text
        else ""
    )
    user = (
        f"Create exactly {card_count} concise, high-yield study flashcards on: **{topic}**.\n"
        f"{source_block}\n"
        "Return ONLY this JSON structure:\n"
        "{\n"
        '  "title": "Short Deck Title",\n'
        '  "cards": [\n'
        "    {\n"
        '      "question": "Focused front-of-card prompt?",\n'
        '      "answer": "Clear, memorable back-of-card answer.",\n'
        '      "hint": "Optional short hint"\n'
        "    }\n"
        "  ]\n"
        "}"
    )
    return system, user
