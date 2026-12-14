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


class CareerAgentState(TypedDict, total=False):
    user_id: str
    requirements: JobRequirements | dict[str, Any]
    candidate_output: dict[str, Any]
    evidence: list[RetrievedEvidenceItem]
    skill_provenance: dict[str, list[str]]

    fit_result: JobFitAnalysisResult
    career_output: dict[str, Any]
    step_status: str
    errors: list[str]


def _default_matcher(
    reqs: JobRequirements, evidence: list[RetrievedEvidenceItem]
) -> JobFitAnalysisResult:
    from matcher_chain import analyze_job_fit

    return analyze_job_fit(requirements=reqs, evidence=evidence)


def build_career_intelligence_graph(
    matcher_fn: Callable[
        [JobRequirements, list[RetrievedEvidenceItem]], JobFitAnalysisResult
    ] = _default_matcher,
):
    def prepare_career_context(state: CareerAgentState) -> dict[str, Any]:
        errors = list(state.get("errors") or [])
        raw_reqs = state.get("requirements")
        cand_out = state.get("candidate_output") or {}

        reqs: JobRequirements | None = None
        if isinstance(raw_reqs, JobRequirements):
            reqs = raw_reqs
        elif isinstance(raw_reqs, dict):
            reqs = JobRequirements.model_validate(raw_reqs)
        elif hasattr(raw_reqs, "model_dump"):
            reqs = JobRequirements.model_validate(raw_reqs.model_dump())
        else:
            errors.append("Valid JobRequirements is required for Career Intelligence Agent.")

        raw_evidence = (
            state.get("evidence")
            if state.get("evidence") is not None
            else cand_out.get("evidence") or []
        )
        parsed_evidence: list[RetrievedEvidenceItem] = []
        for item in raw_evidence:
            if isinstance(item, RetrievedEvidenceItem):
                parsed_evidence.append(item)
            elif isinstance(item, dict):
                parsed_evidence.append(RetrievedEvidenceItem.model_validate(item))

        provenance = dict(
            state.get("skill_provenance")
            or cand_out.get("skill_provenance")
            or {
                "explicit_skills": [],
                "project_evidenced_skills": [],
                "experience_evidenced_skills": [],
                "unverified_in_chunks_skills": [],
            }
        )

        if errors or reqs is None:
            return {"errors": errors, "step_status": "error"}

        return {
            "user_id": str(state.get("user_id") or cand_out.get("user_id") or "").strip(),
            "requirements": reqs,
            "evidence": parsed_evidence,
            "skill_provenance": provenance,
            "errors": [],
            "step_status": "prepared",
        }

    def evaluate_fit_and_gaps(state: CareerAgentState) -> dict[str, Any]:
        try:
            reqs = state["requirements"]
            assert isinstance(reqs, JobRequirements)
            evidence = list(state.get("evidence") or [])
            fit_result = matcher_fn(reqs, evidence)
            return {
                "fit_result": fit_result,
                "step_status": "evaluated",
            }
        except Exception as exc:
            errs = list(state.get("errors") or [])
            errs.append(f"evaluate_fit_and_gaps failed: {exc}")
            return {"errors": errs, "step_status": "error"}

    def synthesize_career_guidance(state: CareerAgentState) -> dict[str, Any]:
        reqs = state["requirements"]
        assert isinstance(reqs, JobRequirements)
        fit: JobFitAnalysisResult = state["fit_result"]
        provenance = state.get("skill_provenance") or {}

        unverified = list(provenance.get("unverified_in_chunks_skills") or [])
        priority_upskilling = list(
            dict.fromkeys(
                [
                    *fit.missing_skills,
                    *[
                        s
                        for s in unverified
                        if s.lower() not in {m.lower() for m in fit.missing_skills}
                    ],
                ]
            )
        )

        recs = fit.resume_recommendations
        projects_to_highlight = list(recs.projects_to_highlight)
        skills_to_emphasize = list(
            dict.fromkeys(
                [
                    *recs.skills_to_emphasize,
                    *provenance.get("project_evidenced_skills", []),
                    *provenance.get("experience_evidenced_skills", []),
                ]
            )
        )

        role_positioning = (
            f"Target role '{reqs.job_title}' at '{reqs.company}' with fit score "
            f"{fit.overall_fit_score}/100 ({'eligible' if fit.eligible else 'check eligibility'}). "
            f"Emphasize verified project and experience evidence first."
        )

        return {
            "step_status": "done",
            "career_output": {
                "ok": True,
                "user_id": state.get("user_id") or "",
                "fit_result": fit,
                "analysis": fit.model_dump(),
                "skill_provenance": provenance,
                "priority_upskilling": priority_upskilling,
                "projects_to_highlight": projects_to_highlight,
                "skills_to_emphasize": skills_to_emphasize,
                "role_positioning": role_positioning,
            },
        }

    def report_career_error(state: CareerAgentState) -> dict[str, Any]:
        errs = state.get("errors") or ["Unknown Career Intelligence error"]
        return {
            "step_status": "failed",
            "career_output": {
                "ok": False,
                "error": " | ".join(errs),
                "errors": errs,
            },
        }

    def route_ok_or_error(state: CareerAgentState) -> str:
        return "error" if state.get("step_status") == "error" else "ok"

    builder = StateGraph(CareerAgentState)
    builder.add_node("prepare_career_context", prepare_career_context)
    builder.add_node("evaluate_fit_and_gaps", evaluate_fit_and_gaps)
    builder.add_node("synthesize_career_guidance", synthesize_career_guidance)
    builder.add_node("report_career_error", report_career_error)

    builder.add_edge(START, "prepare_career_context")
    builder.add_conditional_edges(
        "prepare_career_context",
        route_ok_or_error,
        {"ok": "evaluate_fit_and_gaps", "error": "report_career_error"},
    )
    builder.add_conditional_edges(
        "evaluate_fit_and_gaps",
        route_ok_or_error,
        {"ok": "synthesize_career_guidance", "error": "report_career_error"},
    )
    builder.add_edge("synthesize_career_guidance", END)
    builder.add_edge("report_career_error", END)

    return builder.compile()
