from __future__ import annotations

import sys
from pathlib import Path
from typing import Any, Callable, TypedDict

from langgraph.graph import END, START, StateGraph

_RAG_DIR = Path(__file__).resolve().parent
_ROOT_DIR = _RAG_DIR.parent
for p in (str(_ROOT_DIR), str(_RAG_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from rag.schemas import (
    JobFitAnalysisResult,
    JobRequirements,
    RetrievedEvidenceItem,
)


class ApplicationAgentState(TypedDict, total=False):
    user_id: str
    requirements: JobRequirements | dict[str, Any]
    candidate_output: dict[str, Any]
    career_output: dict[str, Any]

    evidence: list[RetrievedEvidenceItem]
    skill_provenance: dict[str, list[str]]
    fit_result: JobFitAnalysisResult | None

    application_output: dict[str, Any]
    step_status: str
    errors: list[str]


def _default_asset_generator(
    reqs: JobRequirements,
    evidence: list[RetrievedEvidenceItem],
    provenance: dict[str, list[str]],
    career_out: dict[str, Any],
) -> dict[str, Any]:
    verified_skills = list(
        dict.fromkeys(
            [
                *provenance.get("project_evidenced_skills", []),
                *provenance.get("experience_evidenced_skills", []),
                *provenance.get("explicit_skills", []),
            ]
        )
    )
    top_skills_str = ", ".join(verified_skills[:5]) if verified_skills else "software engineering"

    project_chunks = [e for e in evidence if "project" in (e.section or "").lower()]
    exp_chunks = [
        e
        for e in evidence
        if any(k in (e.section or "").lower() for k in ("experience", "intern", "work"))
    ]

    anchor_titles = [c.title for c in [*project_chunks, *exp_chunks] if c.title][:2]
    anchor_phrase = (
        f" Demonstrated through hands-on work such as {' and '.join(anchor_titles)}."
        if anchor_titles
        else ""
    )

    cover_letter = (
        f"Dear Hiring Team at {reqs.company},\n\n"
        f"I am excited to apply for the {reqs.job_title} role. My background includes practical "
        f"experience with {top_skills_str}.{anchor_phrase}\n\n"
        f"I look forward to contributing to {reqs.company}'s engineering goals.\n\n"
        f"Sincerely,\nCandidate"
    )

    tailored_bullets: list[str] = []
    for item in [*project_chunks, *exp_chunks][:4]:
        snippet = item.content.strip().rstrip(".")
        tailored_bullets.append(f"[{item.title}] {snippet}.")

    if not tailored_bullets and evidence:
        for item in evidence[:3]:
            tailored_bullets.append(f"[{item.title}] {item.content.strip().rstrip('.')}.")

    interview_questions: list[dict[str, str]] = []
    for item in project_chunks[:2]:
        interview_questions.append(
            {
                "topic": item.title,
                "question": f"Walk through the architecture, trade-offs, and measurable impact of '{item.title}'.",
                "grounded_source": item.section,
            }
        )

    upskilling = list(career_out.get("priority_upskilling") or [])
    gap_mitigation_notes = [
        f"Prepare a concise ramp-up plan for '{skill}' highlighting transferable fundamentals from {top_skills_str}."
        for skill in upskilling[:3]
    ]

    return {
        "cover_letter": cover_letter,
        "tailored_resume_bullets": tailored_bullets,
        "interview_questions": interview_questions,
        "gap_mitigation_notes": gap_mitigation_notes,
    }


def build_application_interview_graph(
    generator_fn: Callable[
        [JobRequirements, list[RetrievedEvidenceItem], dict[str, list[str]], dict[str, Any]],
        dict[str, Any],
    ] = _default_asset_generator,
):
    def prepare_application_context(state: ApplicationAgentState) -> dict[str, Any]:
        errors = list(state.get("errors") or [])
        raw_reqs = state.get("requirements")
        cand_out = state.get("candidate_output") or {}
        career_out = state.get("career_output") or {}

        reqs: JobRequirements | None = None
        if isinstance(raw_reqs, JobRequirements):
            reqs = raw_reqs
        elif isinstance(raw_reqs, dict):
            reqs = JobRequirements.model_validate(raw_reqs)
        elif hasattr(raw_reqs, "model_dump"):
            reqs = JobRequirements.model_validate(raw_reqs.model_dump())
        else:
            errors.append("Valid JobRequirements is required for Application & Interview Agent.")

        raw_evidence = state.get("evidence") or cand_out.get("evidence") or []
        parsed_evidence: list[RetrievedEvidenceItem] = []
        for item in raw_evidence:
            if isinstance(item, RetrievedEvidenceItem):
                parsed_evidence.append(item)
            elif isinstance(item, dict):
                parsed_evidence.append(RetrievedEvidenceItem.model_validate(item))

        provenance = dict(
            state.get("skill_provenance")
            or career_out.get("skill_provenance")
            or cand_out.get("skill_provenance")
            or {}
        )

        if errors or reqs is None:
            return {"errors": errors, "step_status": "error"}

        return {
            "user_id": str(state.get("user_id") or cand_out.get("user_id") or "").strip(),
            "requirements": reqs,
            "evidence": parsed_evidence,
            "skill_provenance": provenance,
            "career_output": career_out,
            "errors": [],
            "step_status": "prepared",
        }

    def generate_application_assets(state: ApplicationAgentState) -> dict[str, Any]:
        try:
            reqs = state["requirements"]
            assert isinstance(reqs, JobRequirements)
            assets = generator_fn(
                reqs,
                list(state.get("evidence") or []),
                dict(state.get("skill_provenance") or {}),
                dict(state.get("career_output") or {}),
            )
            return {
                "application_output": {
                    "ok": True,
                    "user_id": state.get("user_id") or "",
                    "job_title": reqs.job_title,
                    "company": reqs.company,
                    **assets,
                },
                "step_status": "generated",
            }
        except Exception as exc:
            errs = list(state.get("errors") or [])
            errs.append(f"generate_application_assets failed: {exc}")
            return {"errors": errs, "step_status": "error"}

    def finalize_application_pack(state: ApplicationAgentState) -> dict[str, Any]:
        return {"step_status": "done"}

    def report_application_error(state: ApplicationAgentState) -> dict[str, Any]:
        errs = state.get("errors") or ["Unknown Application & Interview error"]
        return {
            "step_status": "failed",
            "application_output": {
                "ok": False,
                "error": " | ".join(errs),
                "errors": errs,
            },
        }

    def route_ok_or_error(state: ApplicationAgentState) -> str:
        return "error" if state.get("step_status") == "error" else "ok"

    builder = StateGraph(ApplicationAgentState)
    builder.add_node("prepare_application_context", prepare_application_context)
    builder.add_node("generate_application_assets", generate_application_assets)
    builder.add_node("finalize_application_pack", finalize_application_pack)
    builder.add_node("report_application_error", report_application_error)

    builder.add_edge(START, "prepare_application_context")
    builder.add_conditional_edges(
        "prepare_application_context",
        route_ok_or_error,
        {"ok": "generate_application_assets", "error": "report_application_error"},
    )
    builder.add_conditional_edges(
        "generate_application_assets",
        route_ok_or_error,
        {"ok": "finalize_application_pack", "error": "report_application_error"},
    )
    builder.add_edge("finalize_application_pack", END)
    builder.add_edge("report_application_error", END)

    return builder.compile()
