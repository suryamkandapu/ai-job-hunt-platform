from __future__ import annotations

import sys
from pathlib import Path
from typing import Any, Callable, TypedDict

from langgraph.graph import END, START, StateGraph

_RAG_DIR = Path(__file__).resolve().parent
if str(_RAG_DIR) not in sys.path:
    sys.path.insert(0, str(_RAG_DIR))

from schemas import (
    FocusedRetrievalQuery,
    JobFitAnalysisResult,
    JobRequirements,
    RetrievedEvidenceItem,
)


class Phase1GraphState(TypedDict, total=False):
    user_id: str
    job_id: str | None
    jd_text: str
    top_k_per_query: int
    max_total_chunks: int
    requirements: JobRequirements
    retrieval_queries: list[FocusedRetrievalQuery]
    evidence: list[RetrievedEvidenceItem]
    fit_result: JobFitAnalysisResult
    step_status: str
    errors: list[str]
    v2_payload: dict[str, Any]


def _default_extractor(jd_text: str) -> JobRequirements:
    from jd_extractor import extract_job_requirements
    return extract_job_requirements(jd_text)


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


def _default_matcher(
    reqs: JobRequirements, ev: list[RetrievedEvidenceItem]
) -> JobFitAnalysisResult:
    from matcher_chain import analyze_job_fit
    return analyze_job_fit(requirements=reqs, evidence=ev)


def build_phase1_graph(
    extractor_fn: Callable[[str], JobRequirements] = _default_extractor,
    retriever_fn: Callable[
        [str, JobRequirements, int, int],
        tuple[list[FocusedRetrievalQuery], list[RetrievedEvidenceItem]],
    ] = _default_retriever,
    matcher_fn: Callable[
        [JobRequirements, list[RetrievedEvidenceItem]], JobFitAnalysisResult
    ] = _default_matcher,
):
    def validate_inputs(state: Phase1GraphState) -> dict[str, Any]:
        errors = list(state.get("errors") or [])
        user_id = str(state.get("user_id") or "").strip()
        jd_text = str(state.get("jd_text") or "").strip()
        top_k = int(state.get("top_k_per_query") or 3)
        max_chunks = int(state.get("max_total_chunks") or 10)

        if not user_id:
            errors.append("user_id is required.")
        if len(jd_text) < 20:
            errors.append("jd_text must be at least 20 characters.")

        if errors:
            return {"errors": errors, "step_status": "error"}

        return {
            "user_id": user_id,
            "jd_text": jd_text,
            "top_k_per_query": max(1, top_k),
            "max_total_chunks": max(1, max_chunks),
            "errors": [],
            "step_status": "validated",
        }

    def extract_requirements_node(state: Phase1GraphState) -> dict[str, Any]:
        try:
            reqs = extractor_fn(state["jd_text"])
            return {"requirements": reqs, "step_status": "extracted"}
        except Exception as exc:
            errs = list(state.get("errors") or [])
            errs.append(f"extract_requirements failed: {exc}")
            return {"errors": errs, "step_status": "error"}

    def retrieve_evidence_node(state: Phase1GraphState) -> dict[str, Any]:
        try:
            queries, items = retriever_fn(
                state["user_id"],
                state["requirements"],
                state["top_k_per_query"],
                state["max_total_chunks"],
            )
            return {
                "retrieval_queries": queries,
                "evidence": items,
                "step_status": "retrieved",
            }
        except Exception as exc:
            errs = list(state.get("errors") or [])
            errs.append(f"retrieve_evidence failed: {exc}")
            return {"errors": errs, "step_status": "error"}

    def evaluate_fit_node(state: Phase1GraphState) -> dict[str, Any]:
        try:
            result = matcher_fn(state["requirements"], state.get("evidence") or [])
            return {"fit_result": result, "step_status": "evaluated"}
        except Exception as exc:
            errs = list(state.get("errors") or [])
            errs.append(f"evaluate_fit failed: {exc}")
            return {"errors": errs, "step_status": "error"}

    def build_v2_response_node(state: Phase1GraphState) -> dict[str, Any]:
        reqs: JobRequirements = state["requirements"]
        fit: JobFitAnalysisResult = state["fit_result"]
        evidence_list: list[RetrievedEvidenceItem] = state.get("evidence") or []

        payload: dict[str, Any] = {
            "ok": True,
            "title": reqs.job_title,
            "company": reqs.company,
            "fit_score": fit.overall_fit_score,
            "eligible": fit.eligible,
            "reasoning": fit.reasoning,
            "missing_skills": fit.missing_skills,
            "rag_result": {
                "user_id": state["user_id"],
                "synced_chunks": None,
                "extracted_requirements": reqs.model_dump(),
                "retrieved_chunks": [item.model_dump() for item in evidence_list],
                "analysis": fit.model_dump(),
            },
        }
        return {"v2_payload": payload, "step_status": "done"}

    def handle_error_node(state: Phase1GraphState) -> dict[str, Any]:
        errs = state.get("errors") or ["Unknown graph error"]
        return {
            "step_status": "failed",
            "v2_payload": {
                "ok": False,
                "error": " | ".join(errs),
                "errors": errs,
            },
        }

    def route_status(state: Phase1GraphState) -> str:
        return "error" if state.get("step_status") == "error" else "ok"

    builder = StateGraph(Phase1GraphState)
    builder.add_node("validate_inputs", validate_inputs)
    builder.add_node("extract_requirements", extract_requirements_node)
    builder.add_node("retrieve_evidence", retrieve_evidence_node)
    builder.add_node("evaluate_fit", evaluate_fit_node)
    builder.add_node("build_v2_response", build_v2_response_node)
    builder.add_node("handle_error", handle_error_node)

    builder.add_edge(START, "validate_inputs")
    builder.add_conditional_edges(
        "validate_inputs",
        route_status,
        {"ok": "extract_requirements", "error": "handle_error"},
    )
    builder.add_conditional_edges(
        "extract_requirements",
        route_status,
        {"ok": "retrieve_evidence", "error": "handle_error"},
    )
    builder.add_conditional_edges(
        "retrieve_evidence",
        route_status,
        {"ok": "evaluate_fit", "error": "handle_error"},
    )
    builder.add_conditional_edges(
        "evaluate_fit",
        route_status,
        {"ok": "build_v2_response", "error": "handle_error"},
    )
    builder.add_edge("build_v2_response", END)
    builder.add_edge("handle_error", END)

    return builder.compile()
