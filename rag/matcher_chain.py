from __future__ import annotations

import re
from typing import Sequence

from langchain_core.prompts import ChatPromptTemplate

from jd_extractor import get_groq_llm
from schemas import EvidenceClaim, JobFitAnalysisResult, JobRequirements, RetrievedEvidenceItem


_MATCHING_PROMPT = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You are a strict, objective technical hiring analyst and career advisor.\n"
            "Evaluate a candidate's fit for a job strictly from the RETRIEVED CANDIDATE EVIDENCE provided.\n\n"
            "CRITICAL GROUNDING & ANTI-HALLUCINATION RULES:\n"
            "1. Every matching skill, project claim, experience claim, strength, or resume recommendation MUST be supported by the retrieved evidence chunks.\n"
            "2. NEVER invent skills, projects, degrees, dates, metrics, or work/internship experience not present in the retrieved evidence.\n"
            "3. STRICT PROJECT VS. EXPERIENCE SEPARATION: Personal, academic, or hackathon projects (e.g., AI Digital Twin, AI Gym Trainer, Explorer) belong ONLY in `relevant_projects` and `projects_to_highlight`. NEVER place personal projects inside `relevant_experience` or `experience_to_highlight`—reserve those strictly for internships, freelance client engagements, or formal employment.\n"
            "4. EXACT SECTION & QUOTE GROUNDING: For every `EvidenceClaim`, copy `source_section` verbatim from the supporting chunk's `section=...` field, and copy `evidence_quote` verbatim (without adding `...`) from that chunk's text.\n"
            "5. ELIGIBILITY RULE: Set `eligible = false` ONLY if retrieved candidate evidence explicitly contradicts a mandatory eligibility requirement (such as graduation batch, degree, or explicit location/work constraint). Missing information in the retrieved chunks is NOT proof of ineligibility—note any unverified criteria honestly in `eligibility_notes` and `gaps`.\n"
            "6. SCORING RULE: Every score in `score_breakdown` (`required_skills_score`, `preferred_skills_score`, `project_relevance_score`, `experience_relevance_score`, `eligibility_score`) and `overall_fit_score` (0-100) must be explainable and consistent with the cited evidence and gaps.",
        ),
        (
            "human",
            "EXTRACTED JOB REQUIREMENTS:\n{job_requirements_json}\n\n"
            "RETRIEVED CANDIDATE EVIDENCE CHUNKS:\n{evidence_block}\n\n"
            "Produce a complete, truthful, evidence-grounded JobFitAnalysisResult.",
        ),
    ]
)


def _normalize_for_match(text: str) -> str:
    normalized = str(text or "").lower()
    normalized = normalized.replace("…", " ").replace("...", " ")
    normalized = re.sub(r"[\u2010-\u2015\-]", "-", normalized)
    normalized = re.sub(r"[^\w\s\-/.+:]", " ", normalized)
    normalized = re.sub(r"\s+", " ", normalized).strip()
    return normalized


def _is_quote_supported_by_chunk(quote_norm: str, chunk_norm: str) -> bool:
    if not quote_norm or not chunk_norm:
        return False
    if quote_norm in chunk_norm:
        return True

    quote_tokens = [tok for tok in quote_norm.split() if len(tok) > 1]
    if len(quote_tokens) < 4:
        return False

    chunk_tokens = set(chunk_norm.split())
    matched_tokens = [tok for tok in quote_tokens if tok in chunk_tokens]
    overlap_ratio = len(matched_tokens) / len(quote_tokens)
    return overlap_ratio >= 0.75


def _format_evidence_block(evidence: Sequence[RetrievedEvidenceItem]) -> str:
    if not evidence:
        return "No candidate evidence chunks were retrieved."

    formatted: list[str] = []
    for idx, item in enumerate(evidence, start=1):
        cats = ", ".join(item.matched_categories) if item.matched_categories else "general"
        chunk_meta = f"id={item.chunk_id}" if item.chunk_id else "id=none"
        formatted.append(
            f"[Chunk {idx}] ({chunk_meta} | section={item.section} | title={item.title} "
            f"| similarity={item.similarity:.4f} | categories={cats})\n{item.content.strip()}"
        )
    return "\n\n---\n\n".join(formatted)


def _validate_evidence_quotes(
    result: JobFitAnalysisResult,
    evidence: Sequence[RetrievedEvidenceItem],
) -> None:
    if not evidence:
        return

    normalized_chunks = [
        (item.section.strip(), _normalize_for_match(item.content))
        for item in evidence
    ]

    all_claims: list[EvidenceClaim] = [
        *result.relevant_projects,
        *result.relevant_experience,
        *result.strengths,
    ]

    for claim in all_claims:
        norm_quote = _normalize_for_match(claim.evidence_quote)
        if not norm_quote:
            raise ValueError(f"Missing evidence_quote for claim: {claim.claim}")

        matched_sections = [
            sec
            for sec, norm_content in normalized_chunks
            if _is_quote_supported_by_chunk(norm_quote, norm_content)
        ]
        if not matched_sections:
            raise ValueError(
                f"Evidence quote could not be verified in retrieved chunks. Claim: {claim.claim}"
            )

        claim_sec = (claim.source_section or "").strip()
        if claim_sec in matched_sections:
            continue

        lower_map = {sec.lower(): sec for sec in matched_sections}
        if claim_sec.lower() in lower_map:
            claim.source_section = lower_map[claim_sec.lower()]
        else:
            claim.source_section = matched_sections[0]


def analyze_job_fit(
    requirements: JobRequirements,
    evidence: Sequence[RetrievedEvidenceItem],
    model_name: str | None = None,
) -> JobFitAnalysisResult:
    """
    Run LangChain + Groq structured analysis comparing extracted JD requirements
    against deduplicated Phase 1 RAG evidence chunks.
    """
    llm = get_groq_llm(model_name=model_name, temperature=0.0)
    structured_llm = llm.with_structured_output(JobFitAnalysisResult)
    chain = _MATCHING_PROMPT | structured_llm

    result = chain.invoke(
        {
            "job_requirements_json": requirements.model_dump_json(indent=2),
            "evidence_block": _format_evidence_block(evidence),
        }
    )
    parsed = (
        result
        if isinstance(result, JobFitAnalysisResult)
        else JobFitAnalysisResult.model_validate(result)
    )
    _validate_evidence_quotes(parsed, evidence)
    return parsed
