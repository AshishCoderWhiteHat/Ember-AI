"""Document text extraction supporting PDF, PPTX, DOCX, TXT, and MD with citations."""

from dataclasses import dataclass
from pathlib import Path


SUPPORTED_EXTENSIONS = (".pdf", ".pptx", ".docx", ".txt", ".md")


@dataclass(frozen=True)
class ExtractedSegment:
    text: str
    unit_label: str  # "Page" | "Slide" | "Section"
    unit_number: int


@dataclass(frozen=True)
class ExtractionResult:
    file_type: str
    unit_label: str
    unit_count: int
    segments: list[ExtractedSegment]


class DocumentExtractionError(Exception):
    """Raised when a document cannot be parsed or contains no readable text."""


def _clean_text(raw: str) -> str:
    lines = [line.strip() for line in raw.replace("\r\n", "\n").splitlines()]
    # Collapse excessive blank lines while preserving paragraph separation.
    cleaned: list[str] = []
    blank_count = 0
    for line in lines:
        if not line:
            blank_count += 1
            if blank_count <= 1:
                cleaned.append("")
        else:
            blank_count = 0
            cleaned.append(line)
    return "\n".join(cleaned).strip()


def _extract_pdf(path: Path) -> ExtractionResult:
    import pymupdf

    segments: list[ExtractedSegment] = []
    try:
        with pymupdf.open(str(path)) as doc:
            page_count = len(doc)
            for idx, page in enumerate(doc, start=1):
                text = _clean_text(page.get_text("text"))
                if text:
                    segments.append(
                        ExtractedSegment(text=text, unit_label="Page", unit_number=idx)
                    )
    except Exception as exc:
        raise DocumentExtractionError(f"Failed to read PDF '{path.name}': {exc}") from exc

    if not segments:
        raise DocumentExtractionError(
            "No extractable text was found in this PDF. It may be scanned images or empty."
        )
    return ExtractionResult(
        file_type="pdf",
        unit_label="Page",
        unit_count=page_count,
        segments=segments,
    )


def _extract_pptx(path: Path) -> ExtractionResult:
    from pptx import Presentation

    segments: list[ExtractedSegment] = []
    try:
        prs = Presentation(str(path))
        slide_count = len(prs.slides)
        for idx, slide in enumerate(prs.slides, start=1):
            parts: list[str] = []
            for shape in slide.shapes:
                if getattr(shape, "has_text_frame", False):
                    text = shape.text_frame.text.strip()
                    if text:
                        parts.append(text)
                if getattr(shape, "has_table", False):
                    for row in shape.table.rows:
                        cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                        if cells:
                            parts.append(" | ".join(cells))

            # Include speaker notes if present.
            if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
                notes = slide.notes_slide.notes_text_frame.text.strip()
                if notes:
                    parts.append(f"Speaker Notes: {notes}")

            combined = _clean_text("\n".join(parts))
            if combined:
                segments.append(
                    ExtractedSegment(text=combined, unit_label="Slide", unit_number=idx)
                )
    except Exception as exc:
        raise DocumentExtractionError(f"Failed to read PowerPoint '{path.name}': {exc}") from exc

    if not segments:
        raise DocumentExtractionError(
            "No extractable text was found in this PowerPoint presentation."
        )
    return ExtractionResult(
        file_type="pptx",
        unit_label="Slide",
        unit_count=slide_count,
        segments=segments,
    )


def _extract_docx(path: Path) -> ExtractionResult:
    import docx

    try:
        document = docx.Document(str(path))
        blocks: list[str] = []
        for para in document.paragraphs:
            text = para.text.strip()
            if text:
                blocks.append(text)
        for table in document.tables:
            for row in table.rows:
                cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                if cells:
                    blocks.append(" | ".join(cells))
    except Exception as exc:
        raise DocumentExtractionError(f"Failed to read Word document '{path.name}': {exc}") from exc

    combined = _clean_text("\n\n".join(blocks))
    if not combined:
        raise DocumentExtractionError("No extractable text was found in this Word document.")

    # Split large DOCX files into logical ~2500-char sections for readable citation numbers.
    segments = _paginate_plain_text(combined, unit_label="Section", chars_per_section=2500)
    return ExtractionResult(
        file_type="docx",
        unit_label="Section",
        unit_count=len(segments),
        segments=segments,
    )


def _extract_text_file(path: Path, ext: str) -> ExtractionResult:
    try:
        raw = path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        raw = path.read_text(encoding="latin-1", errors="replace")
    except Exception as exc:
        raise DocumentExtractionError(f"Failed to read text file '{path.name}': {exc}") from exc

    combined = _clean_text(raw)
    if not combined:
        raise DocumentExtractionError("The uploaded text file is empty.")

    segments = _paginate_plain_text(combined, unit_label="Section", chars_per_section=2500)
    return ExtractionResult(
        file_type=ext.lstrip("."),
        unit_label="Section",
        unit_count=len(segments),
        segments=segments,
    )


def _paginate_plain_text(
    text: str, *, unit_label: str, chars_per_section: int = 2500
) -> list[ExtractedSegment]:
    paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
    segments: list[ExtractedSegment] = []
    buffer: list[str] = []
    current_len = 0
    section_num = 1

    for para in paragraphs:
        if buffer and current_len + len(para) > chars_per_section:
            segments.append(
                ExtractedSegment(
                    text="\n\n".join(buffer),
                    unit_label=unit_label,
                    unit_number=section_num,
                )
            )
            section_num += 1
            buffer = []
            current_len = 0
        buffer.append(para)
        current_len += len(para) + 2

    if buffer:
        segments.append(
            ExtractedSegment(
                text="\n\n".join(buffer),
                unit_label=unit_label,
                unit_number=section_num,
            )
        )
    return segments


def extract_document(path: Path) -> ExtractionResult:
    """Dispatch document extraction by file extension."""
    ext = path.suffix.lower()
    if ext == ".pdf":
        return _extract_pdf(path)
    if ext == ".pptx":
        return _extract_pptx(path)
    if ext == ".docx":
        return _extract_docx(path)
    if ext in (".txt", ".md"):
        return _extract_text_file(path, ext)
    raise DocumentExtractionError(
        f"Unsupported file type '{ext}'. Allowed: {', '.join(SUPPORTED_EXTENSIONS)}."
    )
