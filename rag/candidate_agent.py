from __future__ import annotations

import re
import sys
from pathlib import Path
from typing import Any, Callable, TypedDict

from langgraph.graph import END, START, StateGraph

_RAG_DIR = Path(__file__).resolve().parent
_ROOT_DIR = _RAG_DIR.parent
for p in (str(_ROOT_DIR), str(_RAG_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from rag.schemas import FocusedRetrievalQuery, JobRequirements, RetrievedEvidenceItem


class CandidateAgentState(TypedDict, total=False):
    user_id: str
    requirements: JobRequirements | dict[str, Any]
    top_k_per_query: int
    max_total_chunks: int

    queries: list[FocusedRetrievalQuery]
    evidence: list[RetrievedEvidenceItem]
    skill_provenance: dict[str, list[str]]
    candidate_output: dict[str, Any]

    step_status: str
    errors: list[str]


def _default_retriever(
    user_id: str, reqs: JobRequirements, top_k: int, max_chunks: int
) -> tuple[list[FocusedRetrievalQuery], list[RetrievedEvidenceItem]]:
    from retriever_pipeline import retrieve_focused_evidence

    return retrieve_focused_evidence(
        user_id=user_id,
        requirements=reqs,
        top_k_per_query=top_k,
        max_total_chunks=max_chunks,
    )


def _skill_in_text(skill: str, text: str) -> bool:
    s = re.escape(skill.strip().lower())
    if not s:
        return False
    return re.search(rf"(?<![a-z0-9+#.]){s}(?![a-z0-9+#.])", text.lower()) is not None


def build_candidate_intelligence_graph(
    retriever_fn: Callable[
        [str, JobRequirements, int, int],
        tuple[list[FocusedRetrievalQuery], list[RetrievedEvidenceItem]],
    ] = _default_retriever,
):
    def prepare_candidate_context(state: CandidateAgentState) -> dict[str, Any]:
        errors = list(state.get("errors") or [])
        user_id = str(state.get("user_id") or "").strip()
        raw_reqs = state.get("requirements")

        if not user_id:
            errors.append("user_id is required for Candidate Intelligence Agent.")

        reqs: JobRequirements | None = None
        if isinstance(raw_reqs, JobRequirements):
            reqs = raw_reqs
        elif isinstance(raw_reqs, dict):
            reqs = JobRequirements.model_validate(raw_reqs)
        elif hasattr(raw_reqs, "model_dump"):
            reqs = JobRequirements.model_validate(raw_reqs.model_dump())
        else:
            errors.append("Valid JobRequirements instance or dict is required.")

        if errors or reqs is None:
            return {"errors": errors, "step_status": "error"}

        return {
            "user_id": user_id,
            "requirements": reqs,
            "top_k_per_query": max(1, int(state.get("top_k_per_query") or 3)),
            "max_total_chunks": max(1, int(state.get("max_total_chunks") or 10)),
            "errors": [],
            "step_status": "prepared",
        }

    def retrieve_candidate_evidence(state: CandidateAgentState) -> dict[str, Any]:
        try:
            reqs = state["requirements"]
            assert isinstance(reqs, JobRequirements)
            queries, items = retriever_fn(
                state["user_id"],
                reqs,
                state["top_k_per_query"],
                state["max_total_chunks"],
            )
            return {
                "queries": queries,
                "evidence": items,
                "step_status": "retrieved",
            }
        except Exception as exc:
            errs = list(state.get("errors") or [])
            errs.append(f"retrieve_candidate_evidence failed: {exc}")
            return {"errors": errs, "step_status": "error"}

    def classify_skill_evidence(state: CandidateAgentState) -> dict[str, Any]:
        reqs = state["requirements"]
        assert isinstance(reqs, JobRequirements)
        evidence: list[RetrievedEvidenceItem] = list(state.get("evidence") or [])

        candidate_skills = list(
            dict.fromkeys(
                s.strip()
                for s in [
                    *reqs.required_technical_skills,
                    *reqs.preferred_technical_skills,
                    *reqs.programming_languages,
                    *reqs.frameworks_and_tools,
                ]
                if s and s.strip()
            )
        )

        explicit_skills: list[str] = []
        project_skills: list[str] = []
        experience_skills: list[str] = []
        unverified_skills: list[str] = []

        for skill in candidate_skills:
            found_explicit = False
            found_project = False
            found_experience = False

            for item in evidence:
                sec = (item.section or "").lower()
                if not _skill_in_text(skill, item.content):
                    continue
                if any(k in sec for k in ("skill", "resume_text", "profile", "summary")):
                    found_explicit = True
                if "project" in sec:
                    found_project = True
                if any(k in sec for k in ("experience", "intern", "work", "freelance")):
                    found_experience = True

            if found_explicit:
                explicit_skills.append(skill)
            if found_project:
                project_skills.append(skill)
            if found_experience:
                experience_skills.append(skill)
            if not any(_skill_in_text(skill, item.content) for item in evidence):
                unverified_skills.append(skill)

        provenance = {
            "explicit_skills": explicit_skills,
            "project_evidenced_skills": project_skills,
            "experience_evidenced_skills": experience_skills,
            "unverified_in_chunks_skills": unverified_skills,
        }
        return {"skill_provenance": provenance, "step_status": "classified"}

    def finalize_candidate_brief(state: CandidateAgentState) -> dict[str, Any]:
        evidence = list(state.get("evidence") or [])
        queries = list(state.get("queries") or [])
        provenance = state.get("skill_provenance") or {}
        return {
            "step_status": "done",
            "candidate_output": {
                "ok": True,
                "user_id": state["user_id"],
                "queries": [q.model_dump() for q in queries],
                "evidence": [e.model_dump() for e in evidence],
                "evidence_count": len(evidence),
                "skill_provenance": provenance,
            },
        }

    def report_candidate_error(state: CandidateAgentState) -> dict[str, Any]:
        errs = state.get("errors") or ["Unknown Candidate Intelligence error"]
        return {
            "step_status": "failed",
            "candidate_output": {
                "ok": False,
                "error": " | ".join(errs),
                "errors": errs,
            },
        }

    def route_ok_or_error(state: CandidateAgentState) -> str:
        return "error" if state.get("step_status") == "error" else "ok"

    builder = StateGraph(CandidateAgentState)
    builder.add_node("prepare_candidate_context", prepare_candidate_context)
    builder.add_node("retrieve_candidate_evidence", retrieve_candidate_evidence)
    builder.add_node("classify_skill_evidence", classify_skill_evidence)
    builder.add_node("finalize_candidate_brief", finalize_candidate_brief)
    builder.add_node("report_candidate_error", report_candidate_error)

    builder.add_edge(START, "prepare_candidate_context")
    builder.add_conditional_edges(
        "prepare_candidate_context",
        route_ok_or_error,
        {"ok": "retrieve_candidate_evidence", "error": "report_candidate_error"},
    )
    builder.add_conditional_edges(
        "retrieve_candidate_evidence",
        route_ok_or_error,
        {"ok": "classify_skill_evidence", "error": "report_candidate_error"},
    )
    builder.add_edge("classify_skill_evidence", "finalize_candidate_brief")
    builder.add_edge("finalize_candidate_brief", END)
    builder.add_edge("report_candidate_error", END)

    return builder.compile()
