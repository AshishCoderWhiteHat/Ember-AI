"""Robust JSON extraction helper for structured LLM outputs (e.g., quizzes & flashcards)."""

import json
import re
from typing import TypeVar

from pydantic import BaseModel, ValidationError

T = TypeVar("T", bound=BaseModel)


class StructuredOutputError(Exception):
    """Raised when an LLM fails to produce valid schema-matching JSON."""


def extract_json_object(raw_text: str) -> dict:
    """Extract the first valid JSON object from raw model output."""
    text = (raw_text or "").strip()
    if not text:
        raise StructuredOutputError("Model returned an empty response instead of JSON.")

    # Strip ```json ... ``` fences if present.
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text, flags=re.IGNORECASE)
    if fence_match:
        text = fence_match.group(1).strip()

    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    # Fallback: locate outermost {...} block.
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        candidate = text[start : end + 1]
        try:
            parsed = json.loads(candidate)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError as exc:
            raise StructuredOutputError(f"Could not parse JSON from model output: {exc}") from exc

    raise StructuredOutputError("Model output did not contain a valid JSON object.")


def parse_and_validate(raw_text: str, schema: type[T]) -> T:
    """Extract JSON and validate strictly against a Pydantic model."""
    data = extract_json_object(raw_text)
    try:
        return schema.model_validate(data)
    except ValidationError as exc:
        raise StructuredOutputError(f"Generated JSON failed validation: {exc.errors()[:2]}") from exc
