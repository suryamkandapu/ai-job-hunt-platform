
from __future__ import annotations

import re
from typing import Any


RESUME_CHUNK_SIZE = 700
RESUME_OVERLAP = 100

EXPERIENCE_CHUNK_SIZE = 650
EXPERIENCE_OVERLAP = 80

EXCLUDED_FIELDS = {
    "id",
    "user_id",
    "created_at",
    "updated_at",
    "deleted_at",
}


def _clean_text(value: Any) -> str:
    """Convert supported values into clean readable text."""
    if value is None:
        return ""

    if isinstance(value, bool):
        return str(value)

    if isinstance(value, (list, tuple, set)):
        return ", ".join(
            text for item in value
            if (text := _clean_text(item))
        )

    if isinstance(value, dict):
        parts = []
        for key, item in value.items():
            if item is None:
                continue
            cleaned = _clean_text(item)
            if cleaned:
                parts.append(f"{key.replace('_', ' ').title()}: {cleaned}")
        return "\n".join(parts)

    return re.sub(r"\s+", " ", str(value)).strip()


def _split_long_block(
    text: str,
    max_chars: int,
    overlap: int,
) -> list[str]:
    """
    Split long text near whitespace boundaries.
    Keeps words intact and carries a small overlap between chunks.
    """
    text = text.strip()
    if not text:
        return []

    if len(text) <= max_chars:
        return [text]

    chunks: list[str] = []
    start = 0
    text_length = len(text)

    while start < text_length:
        hard_end = min(start + max_chars, text_length)

        if hard_end == text_length:
            end = text_length
        else:
            # Prefer a whitespace boundary near the chunk limit.
            boundary = text.rfind(" ", start, hard_end)

            # If no useful boundary exists, look forward so a long word
            # is not split in the middle.
            if boundary <= start:
                next_boundary = text.find(" ", hard_end)
                end = next_boundary if next_boundary != -1 else text_length
            else:
                end = boundary

        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)

        if end >= text_length:
            break

        # Move forward while retaining approximately the requested overlap.
        next_start = max(start + 1, end - max(0, overlap))

        while next_start < end and text[next_start].isspace():
            next_start += 1

        # Ensure the next chunk starts at a word boundary.
        previous_space = text.rfind(" ", start, next_start)
        if previous_space > start:
            next_start = previous_space + 1

        if next_start <= start:
            next_start = end

        start = next_start

    return chunks


def _split_resume_text(
    text: str,
    max_chars: int = RESUME_CHUNK_SIZE,
    overlap: int = RESUME_OVERLAP,
) -> list[str]:
    """Split resume text while preserving paragraph and word boundaries."""
    text = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not text:
        return []

    paragraphs = [
        re.sub(r"[ \t]+", " ", paragraph).strip()
        for paragraph in re.split(r"\n\s*\n", text)
        if paragraph.strip()
    ]

    chunks: list[str] = []
    current = ""

    for paragraph in paragraphs:
        if len(paragraph) > max_chars:
            if current:
                chunks.append(current)
                current = ""

            chunks.extend(
                _split_long_block(paragraph, max_chars, overlap)
            )
            continue

        candidate = f"{current}\n{paragraph}".strip() if current else paragraph

        if len(candidate) <= max_chars:
            current = candidate
        else:
            if current:
                chunks.append(current)

            current = paragraph

    if current:
        chunks.append(current)

    return chunks


def _record_to_text(record: dict[str, Any]) -> str:
    """Turn a database record into readable labelled text."""
    parts: list[str] = []

    for key, value in record.items():
        if key.lower() in EXCLUDED_FIELDS or value is None:
            continue

        cleaned = _clean_text(value)
        if not cleaned:
            continue

        label = key.replace("_", " ").strip().title()
        parts.append(f"{label}: {cleaned}")

    return "\n".join(parts)


def _get_title(
    record: dict[str, Any],
    candidates: tuple[str, ...],
    fallback: str,
) -> str:
    for field in candidates:
        value = _clean_text(record.get(field))
        if value:
            return value
    return fallback


def _make_chunk(
    user_id: str,
    section: str,
    title: str,
    content: str,
    metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return {
        "user_id": user_id,
        "section": section,
        "title": title,
        "content": content,
        "metadata": metadata or {},
    }


def build_resume_chunks(
    user_id: str,
    profile: dict[str, Any] | None,
    projects: list[dict[str, Any]] | None,
    certifications: list[dict[str, Any]] | None,
) -> list[dict[str, Any]]:
    """
    Build searchable chunks from a user's profile, resume text,
    projects, and certifications.
    """
    chunks: list[dict[str, Any]] = []

    profile = profile or {}
    projects = projects or []
    certifications = certifications or []

    # 1. General profile information, excluding resume_text because
    # it is chunked separately below.
    profile_data = {
        key: value
        for key, value in profile.items()
        if key.lower() != "resume_text"
        and key.lower() not in EXCLUDED_FIELDS
        and value is not None
    }

    profile_content = _record_to_text(profile_data)

    if profile_content:
        chunks.append(
            _make_chunk(
                user_id=user_id,
                section="profile",
                title="Candidate Profile",
                content=profile_content,
                metadata={"source": "user_profiles"},
            )
        )

    # 2. Resume text: split into smaller overlapping chunks.
    resume_text = str(profile.get("resume_text") or "").strip()

    if resume_text:
        resume_parts = _split_resume_text(
            resume_text,
            max_chars=RESUME_CHUNK_SIZE,
            overlap=RESUME_OVERLAP,
        )

        for index, content in enumerate(resume_parts, start=1):
            chunks.append(
                _make_chunk(
                    user_id=user_id,
                    section="resume",
                    title=f"Resume Excerpt {index}",
                    content=content,
                    metadata={
                        "source": "user_profiles.resume_text",
                        "chunk_index": index,
                        "total_chunks": len(resume_parts),
                    },
                )
            )

    # 3. Projects: keep each project as one structured chunk.
    for index, project in enumerate(projects, start=1):
        content = _record_to_text(project)
        if not content:
            continue

        title = _get_title(
            project,
            ("title", "name", "project_name"),
            f"Project {index}",
        )

        chunks.append(
            _make_chunk(
                user_id=user_id,
                section="experience",
                title=title,
                content=content,
                metadata={
                    "source": "user_projects",
                    "record_index": index,
                },
            )
        )

    # 4. Certifications: keep each certification as one chunk.
    for index, certification in enumerate(certifications, start=1):
        content = _record_to_text(certification)
        if not content:
            continue

        title = _get_title(
            certification,
            ("title", "name", "certification_name", "certificate_name"),
            f"Certification {index}",
        )

        chunks.append(
            _make_chunk(
                user_id=user_id,
                section="certification",
                title=title,
                content=content,
                metadata={
                    "source": "user_certifications",
                    "record_index": index,
                },
            )
        )

    return chunks
