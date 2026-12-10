"""Text extraction from uploaded resumes (PDF, DOCX, TXT), fully in memory."""

from __future__ import annotations

import io

import docx
import pdfplumber

ALLOWED_EXTENSIONS = {"pdf", "docx", "txt"}
MAX_CHARS = 12_000


class ResumeParseError(ValueError):
    """Raised when a file cannot be read as a resume."""


def extension_of(filename: str) -> str:
    return filename.rsplit(".", 1)[-1].lower() if "." in filename else ""


def extract_text(data: bytes, filename: str) -> str:
    """Return the resume's plain text. Nothing is written to disk."""
    ext = extension_of(filename)
    if ext not in ALLOWED_EXTENSIONS:
        raise ResumeParseError("Please upload a PDF, DOCX or TXT file.")
    try:
        if ext == "pdf":
            if not data.startswith(b"%PDF"):
                raise ResumeParseError("This file is not a valid PDF.")
            with pdfplumber.open(io.BytesIO(data)) as pdf:
                text = "\n".join((page.extract_text() or "") for page in pdf.pages[:10])
        elif ext == "docx":
            document = docx.Document(io.BytesIO(data))
            parts = [p.text for p in document.paragraphs]
            for table in document.tables:  # many templates put skills in tables
                for row in table.rows:
                    parts.append(" | ".join(cell.text for cell in row.cells))
            text = "\n".join(parts)
        else:
            text = data.decode("utf-8", errors="ignore")
    except ResumeParseError:
        raise
    except Exception as exc:  # corrupt or password-protected files
        raise ResumeParseError("The file could not be read. Is it corrupted or password-protected?") from exc

    text = "\n".join(line.strip() for line in text.splitlines() if line.strip())
    if len(text) < 100:
        raise ResumeParseError(
            "Very little text was found. Scanned (image-only) PDFs are not supported; export a text PDF instead."
        )
    return text[:MAX_CHARS]
