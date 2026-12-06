from __future__ import annotations

from typing import Any

from supabase import Client

from rag_store import DEFAULT_EMBEDDING_MODEL, retrieve_relevant_chunks
from schemas import FocusedRetrievalQuery, JobRequirements, RetrievedEvidenceItem


def build_focused_queries(requirements: JobRequirements) -> list[FocusedRetrievalQuery]:
    """
    Build separate, targeted retrieval queries for technical skills, relevant projects,
    experience, and education/eligibility rather than relying on one broad query.
    """
    queries: list[FocusedRetrievalQuery] = []

    skill_terms = [
        *requirements.required_technical_skills[:6],
        *requirements.programming_languages[:5],
        *requirements.frameworks_and_tools[:6],
        *requirements.preferred_technical_skills[:4],
    ]
    dedup_skills = list(dict.fromkeys(t.strip() for t in skill_terms if t and t.strip()))
    if dedup_skills:
        role_hint = f"{requirements.job_title}: " if requirements.job_title != "Unknown" else ""
        queries.append(
            FocusedRetrievalQuery(
                category="technical_skills",
                query_text=f"{role_hint}Technical skills, languages, frameworks, and tools: {', '.join(dedup_skills)}",
                section_filter=None,
            )
        )

    project_terms = [
        *requirements.required_technical_skills[:4],
        *requirements.frameworks_and_tools[:4],
        *requirements.responsibilities[:3],
    ]
    dedup_projects = list(dict.fromkeys(t.strip() for t in project_terms if t and t.strip()))
    if dedup_projects:
        queries.append(
            FocusedRetrievalQuery(
                category="projects",
                query_text=f"Relevant software and AI projects demonstrating: {'; '.join(dedup_projects)}",
                section_filter=None,
            )
        )

    exp_parts: list[str] = []
    if requirements.required_experience and requirements.required_experience != "Not specified":
        exp_parts.append(f"Experience requirement: {requirements.required_experience}")
    if requirements.responsibilities:
        exp_parts.append(f"Responsibilities: {'; '.join(requirements.responsibilities[:4])}")
    if requirements.job_title and requirements.job_title != "Unknown":
        exp_parts.append(f"Target role: {requirements.job_title}")
    if exp_parts:
        queries.append(
            FocusedRetrievalQuery(
                category="experience",
                query_text=" | ".join(exp_parts),
                section_filter=None,
            )
        )

    edu_elig_parts: list[str] = []
    if requirements.educational_requirements and requirements.educational_requirements != "Not specified":
        edu_elig_parts.append(f"Education: {requirements.educational_requirements}")
    if requirements.eligibility_criteria:
        edu_elig_parts.append(f"Eligibility: {'; '.join(requirements.eligibility_criteria)}")
    if edu_elig_parts:
        queries.append(
            FocusedRetrievalQuery(
                category="education_eligibility",
                query_text=" | ".join(edu_elig_parts),
                section_filter=None,
            )
        )

    return queries


def _chunk_key(row: dict[str, Any]) -> str:
    chunk_id = row.get("id")
    if chunk_id is not None:
        return f"id:{chunk_id}"
    section = str(row.get("section") or "").strip()
    title = str(row.get("title") or "").strip()
    content = str(row.get("content") or "").strip()
    return f"{section}::{title}::{content[:160]}"


def retrieve_focused_evidence(
    user_id: str,
    requirements: JobRequirements,
    top_k_per_query: int = 3,
    max_total_chunks: int = 10,
    supabase: Client | None = None,
    model_name: str = DEFAULT_EMBEDDING_MODEL,
) -> tuple[list[FocusedRetrievalQuery], list[RetrievedEvidenceItem]]:
    """
    Run focused queries through existing retrieve_relevant_chunks() and return
    deduplicated evidence items ranked by highest similarity score.
    """
    clean_user_id = str(user_id or "").strip()
    if not clean_user_id:
        raise ValueError("user_id is required to retrieve candidate evidence.")

    queries = build_focused_queries(requirements)
    seen: dict[str, RetrievedEvidenceItem] = {}

    for fq in queries:
        rows = retrieve_relevant_chunks(
            user_id=clean_user_id,
            query_text=fq.query_text,
            top_k=max(1, int(top_k_per_query)),
            filter_section=fq.section_filter,
            supabase=supabase,
            model_name=model_name,
        )
        for row in rows:
            key = _chunk_key(row)
            sim = float(row.get("similarity") or 0.0)
            section = str(row.get("section") or "unknown")
            title = str(row.get("title") or "Untitled Chunk")
            content = str(row.get("content") or "")
            raw_id = row.get("id")
            chunk_id = str(raw_id) if raw_id is not None else None

            if key not in seen:
                seen[key] = RetrievedEvidenceItem(
                    chunk_id=chunk_id,
                    section=section,
                    title=title,
                    content=content,
                    similarity=round(sim, 4),
                    matched_categories=[fq.category],
                )
            else:
                existing = seen[key]
                if fq.category not in existing.matched_categories:
                    existing.matched_categories.append(fq.category)
                if round(sim, 4) > existing.similarity:
                    existing.similarity = round(sim, 4)

    ranked = sorted(seen.values(), key=lambda item: item.similarity, reverse=True)
    return queries, ranked[: max(1, int(max_total_chunks))]