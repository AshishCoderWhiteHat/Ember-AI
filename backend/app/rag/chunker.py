"""Boundary-aware overlapping text chunker preserving page/slide citations."""

from dataclasses import dataclass

from app.rag.extractor import ExtractedSegment


@dataclass(frozen=True)
class DocumentChunk:
    text: str
    unit_label: str
    unit_number: int
    chunk_index: int


def _split_segment_text(text: str, chunk_size: int, chunk_overlap: int) -> list[str]:
    cleaned = text.strip()
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks: list[str] = []
    start = 0
    total = len(cleaned)

    while start < total:
        end = min(start + chunk_size, total)
        if end < total:
            # Prefer breaking on paragraph, newline, sentence, or space boundaries.
            search_window = cleaned[start:end]
            for sep in ("\n\n", "\n", ". ", "? ", "! ", " "):
                split_pos = search_window.rfind(sep)
                if split_pos >= int(chunk_size * 0.45):
                    end = start + split_pos + len(sep)
                    break

        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)

        if end >= total:
            break
        start = max(end - chunk_overlap, start + 1)

    return chunks


def chunk_segments(
    segments: list[ExtractedSegment],
    *,
    chunk_size: int = 900,
    chunk_overlap: int = 180,
) -> list[DocumentChunk]:
    """Split extracted document segments into overlapping chunks with citation metadata."""
    all_chunks: list[DocumentChunk] = []
    chunk_index = 0

    for segment in segments:
        pieces = _split_segment_text(
            segment.text,
            chunk_size=chunk_size,
            chunk_overlap=chunk_overlap,
        )
        for piece in pieces:
            all_chunks.append(
                DocumentChunk(
                    text=piece,
                    unit_label=segment.unit_label,
                    unit_number=segment.unit_number,
                    chunk_index=chunk_index,
                )
            )
            chunk_index += 1

    return all_chunks
