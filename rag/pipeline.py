from __future__ import annotations

import json
import re
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field
from supabase import Client

from jd_extractor import extract_job_requirements, get_groq_llm
from matcher_chain import analyze_job_fit
from rag_store import DEFAULT_EMBEDDING_MODEL, get_supabase_client, sync_user_resume_chunks
from retriever_pipeline import retrieve_focused_evidence
from schemas import (
    FocusedRetrievalQuery,
    JobFitAnalysisResult,
    JobRequirements,
    RetrievedEvidenceItem,
)


class FullRagJobAnalysisOutput(BaseModel):
    user_id: str
    synced_chunks: int | None = None
    extracted_requirements: JobRequirements
    focused_queries: list[FocusedRetrievalQuery]
    retrieved_evidence: list[RetrievedEvidenceItem]
    analysis: JobFitAnalysisResult


class BaselineSingleShotResult(BaseModel):
    title: str = "Unknown"
    company: str = "Unknown"
    fit_score: int = Field(ge=0, le=100)
    reasoning: str
    pitch: str
    eligible: bool
    missing_skills: list[str] = Field(default_factory=list)


def run_rag_job_analysis(
    user_id: str,
    jd_text: str,
    top_k_per_query: int = 3,
    max_total_chunks: int = 8,
    sync_first: bool = False,
    supabase: Client | None = None,
    embedding_model: str = DEFAULT_EMBEDDING_MODEL,
    groq_model: str | None = None,
) -> FullRagJobAnalysisOutput:
    """
    End-to-end Phase 2 orchestrator:
      JD -> Structured Requirements -> Focused Phase 1 RAG Retrieval -> Evidence-Grounded Analysis
    """
    clean_user_id = str(user_id or "").strip()
    if not clean_user_id:
        raise ValueError("user_id is required.")

    sb = supabase or get_supabase_client()
    synced_count: int | None = None
    if sync_first:
        synced_count = sync_user_resume_chunks(
            user_id=clean_user_id,
            supabase=sb,
            model_name=embedding_model,
        )

    requirements = extract_job_requirements(jd_text=jd_text, model_name=groq_model)
    queries, evidence = retrieve_focused_evidence(
        user_id=clean_user_id,
        requirements=requirements,
        top_k_per_query=top_k_per_query,
        max_total_chunks=max_total_chunks,
        supabase=sb,
        model_name=embedding_model,
    )
    analysis = analyze_job_fit(
        requirements=requirements,
        evidence=evidence,
        model_name=groq_model,
    )

    return FullRagJobAnalysisOutput(
        user_id=clean_user_id,
        synced_chunks=synced_count,
        extracted_requirements=requirements,
        focused_queries=queries,
        retrieved_evidence=evidence,
        analysis=analysis,
    )


def run_baseline_prompt_comparison(
    user_id: str,
    jd_text: str,
    supabase: Client | None = None,
    groq_model: str | None = None,
) -> BaselineSingleShotResult:
    """
    Python mirror of the existing single-shot prompt in src/app/api/analyze-job/route.js
    for side-by-side comparison without modifying Next.js routes.
    """
    sb = supabase or get_supabase_client()
    profile_res = (
        sb.table("user_profiles")
        .select("*")
        .eq("user_id", str(user_id).strip())
        .maybe_single()
        .execute()
    )
    profile: dict[str, Any] = (profile_res.data if profile_res else None) or {}

    education_line = (
        f"{profile.get('degree') or 'N/A'} in {profile.get('specialization') or 'N/A'}, "
        f"{profile.get('college_name') or 'N/A'}, graduating {profile.get('graduation_year') or 'N/A'}, "
        f"CGPA: {profile.get('cgpa') or 'N/A'}"
    )
    skills_str = ", ".join(profile.get("skills") or [])
    roles_str = ", ".join(profile.get("target_roles") or [])
    resume_text = str(profile.get("resume_text") or "Not provided")

    system_prompt = (
        "You are a strict, honest technical recruiter evaluating candidate-job fit.\n"
        "Given a candidate's resume, education details, and a job description, return ONLY valid JSON (no markdown, no preamble) in this exact format:\n"
        '{\n'
        '  "title": "<extracted job title from the JD>",\n'
        '  "company": "<extracted company name from the JD, or \'Unknown\' if not stated>",\n'
        '  "fit_score": <integer 0-100>,\n'
        '  "reasoning": "<one short sentence explaining the score>",\n'
        '  "pitch": "<2-3 sentence tailored pitch the candidate could use when applying, written in first person>",\n'
        '  "eligible": <true or false>,\n'
        '  "missing_skills": ["<skill1>", "<skill2>"]\n'
        '}\n'
        "CRITICAL — CHECK FOR HARD DISQUALIFIERS FIRST:\n"
        'Scan the ENTIRE job description for explicit eligibility restrictions (graduation status, minimum years of experience like "6+ years", degree/college tier requirements, work authorization). '
        'If a hard disqualifier applies, set "eligible": false and cap "fit_score" at 15. '
        'A general "1-2 years preferred" is NOT a hard disqualifier for a strong fresher — treat that as a normal scoring factor, not disqualifying.\n'
        "MISSING SKILLS: up to 5 specific skills named in the JD the candidate's resume doesn't show evidence of.\n"
        "Scoring guidelines (only when eligible): 85-100 excellent, 60-84 good, 30-59 weak, 0-29 poor. Be honest and critical."
    )
    user_context = (
        f"CANDIDATE RESUME:\n{resume_text}\n\n"
        f"CANDIDATE EDUCATION: {education_line}\n"
        f"CANDIDATE SKILLS: {skills_str}\n"
        f"CANDIDATE TARGET ROLES: {roles_str}\n\n"
        f"JOB DESCRIPTION (pasted by user):\n{str(jd_text).strip()[:4000]}"
    )

    llm = get_groq_llm(model_name=groq_model, temperature=0.3)
    response = llm.invoke([SystemMessage(content=system_prompt), HumanMessage(content=user_context)])
    raw = str(response.content or "").strip()
    raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.IGNORECASE).strip()
    parsed = json.loads(raw)
    return BaselineSingleShotResult.model_validate(parsed)
