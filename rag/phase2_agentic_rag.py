from __future__ import annotations

import re
import sys
from pathlib import Path
from typing import Any, Callable, TypedDict

from langgraph.graph import END, START, StateGraph

_RAG_DIR = Path(__file__).resolve().parent
if str(_RAG_DIR) not in sys.path:
    sys.path.insert(0, str(_RAG_DIR))

from schemas import (
    EvidenceClaim,
    FocusedRetrievalQuery,
    JobFitAnalysisResult,
    JobRequirements,
    RetrievedEvidenceItem,
)


class Phase2AgenticRagState(TypedDict, total=False):
    # Inputs & runtime controls
    user_id: str
    job_id: str | None
    jd_text: str
    top_k_per_query: int
    max_total_chunks: int
    max_retrieval_retries: int

    # Extraction & requirement validation
    requirements: JobRequirements
    requirements_complete: bool
    requirement_warnings: list[str]

    # Retrieval & sufficiency loop state
    retrieval_queries: list[FocusedRetrievalQuery]
    evidence: list[RetrievedEvidenceItem]
    retrieval_retries: int
    evidence_sufficient: bool
    sufficiency_notes: list[str]

    # Evaluation & claim validation
    fit_result: JobFitAnalysisResult
    validation_notes: list[str]
    pruned_claims_count: int

    # Control flow & output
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


def _normalize_text(text: str) -> str:
    norm = str(text or "").lower()
    norm = norm.replace("…", " ").replace("...", " ")
    norm = re.sub(r"[\u2010-\u2015\-]", "-", norm)
    norm = re.sub(r"[^\w\s\-/.+:]", " ", norm)
    return re.sub(r"\s+", " ", norm).strip()


def _quote_matches_any_chunk(quote: str, chunk_texts: list[str]) -> bool:
    norm_q = _normalize_text(quote)
    if not norm_q or not chunk_texts:
        return False
    for c_text in chunk_texts:
        if norm_q in c_text:
            return True
        q_tokens = [t for t in norm_q.split() if len(t) > 1]
        if len(q_tokens) >= 4:
            c_tokens = set(c_text.split())
            overlap = sum(1 for t in q_tokens if t in c_tokens) / len(q_tokens)
            if overlap >= 0.75:
                return True
    return False


def build_phase2_graph(
    extractor_fn: Callable[[str], JobRequirements] = _default_extractor,
    retriever_fn: Callable[
        [str, JobRequirements, int, int],
        tuple[list[FocusedRetrievalQuery], list[RetrievedEvidenceItem]],
    ] = _default_retriever,
    matcher_fn: Callable[
        [JobRequirements, list[RetrievedEvidenceItem]], JobFitAnalysisResult
    ] = _default_matcher,
):
    def validate_inputs(state: Phase2AgenticRagState) -> dict[str, Any]:
        errors = list(state.get("errors") or [])
        user_id = str(state.get("user_id") or "").strip()
        jd_text = str(state.get("jd_text") or "").strip()
        top_k = max(1, int(state.get("top_k_per_query") or 3))
        max_chunks = max(1, int(state.get("max_total_chunks") or 10))
        max_retries = max(0, int(state.get("max_retrieval_retries") or 1))

        if not user_id:
            errors.append("user_id is required.")
        if len(jd_text) < 20:
            errors.append("jd_text must be at least 20 characters.")

        if errors:
            return {"errors": errors, "step_status": "error"}

        return {
            "user_id": user_id,
            "jd_text": jd_text,
            "top_k_per_query": top_k,
            "max_total_chunks": max_chunks,
            "max_retrieval_retries": max_retries,
            "retrieval_retries": 0,
            "errors": [],
            "requirement_warnings": [],
            "sufficiency_notes": [],
            "validation_notes": [],
            "pruned_claims_count": 0,
            "step_status": "validated",
        }

    def extract_requirements_node(state: Phase2AgenticRagState) -> dict[str, Any]:
        try:
            reqs = extractor_fn(state["jd_text"])
            return {"requirements": reqs, "step_status": "extracted"}
        except Exception as exc:
            errs = list(state.get("errors") or [])
            errs.append(f"extract_requirements failed: {exc}")
            return {"errors": errs, "step_status": "error"}

    def validate_requirements_node(state: Phase2AgenticRagState) -> dict[str, Any]:
        reqs: JobRequirements = state["requirements"]
        warnings: list[str] = []

        has_skills = bool(
            reqs.required_technical_skills
            or reqs.programming_languages
            or reqs.frameworks_and_tools
            or reqs.preferred_technical_skills
        )
        has_role_or_resp = bool(
            (reqs.job_title and reqs.job_title != "Unknown")
            or reqs.responsibilities
        )

        if not has_skills:
            warnings.append("No explicit technical skills or tools extracted from JD.")
        if not has_role_or_resp:
            warnings.append("Job title and responsibilities are sparse or unspecified.")
        if not reqs.eligibility_criteria and reqs.educational_requirements == "Not specified":
            warnings.append("Eligibility and education criteria not explicitly specified.")

        return {
            "requirements_complete": len(warnings) == 0,
            "requirement_warnings": warnings,
            "step_status": "reqs_validated",
        }

    def retrieve_evidence_node(state: Phase2AgenticRagState) -> dict[str, Any]:
        retries = int(state.get("retrieval_retries") or 0)
        base_top_k = int(state.get("top_k_per_query") or 3)
        base_max_chunks = int(state.get("max_total_chunks") or 10)

        # On retry, broaden retrieval depth slightly to gather additional evidence
        effective_top_k = base_top_k + (2 * retries)
        effective_max_chunks = base_max_chunks + (4 * retries)

        try:
            new_queries, new_items = retriever_fn(
                state["user_id"],
                state["requirements"],
                effective_top_k,
                effective_max_chunks,
            )

            existing_queries = list(state.get("retrieval_queries") or [])
            existing_items = list(state.get("evidence") or [])

            merged_items: dict[str, RetrievedEvidenceItem] = {}
            for item in [*existing_items, *new_items]:
                key = f"id:{item.chunk_id}" if item.chunk_id else f"{item.section}::{item.title}::{item.content[:120]}"
                if key not in merged_items or item.similarity > merged_items[key].similarity:
                    merged_items[key] = item

            ranked = sorted(merged_items.values(), key=lambda x: x.similarity, reverse=True)[
                :effective_max_chunks
            ]
            return {
                "retrieval_queries": [*existing_queries, *new_queries],
                "evidence": ranked,
                "step_status": "retrieved",
            }
        except Exception as exc:
            errs = list(state.get("errors") or [])
            errs.append(f"retrieve_evidence failed: {exc}")
            return {"errors": errs, "step_status": "error"}

    def check_evidence_sufficiency_node(state: Phase2AgenticRagState) -> dict[str, Any]:
        evidence = list(state.get("evidence") or [])
        retries = int(state.get("retrieval_retries") or 0)
        max_retries = int(state.get("max_retrieval_retries") or 1)
        notes = list(state.get("sufficiency_notes") or [])

        sufficient = len(evidence) >= 2
        if sufficient:
            notes.append(f"Sufficient evidence retrieved ({len(evidence)} chunks).")
            return {
                "evidence_sufficient": True,
                "sufficiency_notes": notes,
                "step_status": "sufficient",
            }

        notes.append(
            f"Insufficient evidence ({len(evidence)} chunks) on attempt {retries + 1}."
        )
        if retries < max_retries:
            return {
                "evidence_sufficient": False,
                "retrieval_retries": retries + 1,
                "sufficiency_notes": notes,
                "step_status": "retry_retrieval",
            }

        notes.append("Max retrieval retries reached; proceeding with available evidence.")
        return {
            "evidence_sufficient": False,
            "sufficiency_notes": notes,
            "step_status": "proceed_limited",
        }

    def evaluate_fit_node(state: Phase2AgenticRagState) -> dict[str, Any]:
        try:
            result = matcher_fn(state["requirements"], list(state.get("evidence") or []))
            return {"fit_result": result, "step_status": "evaluated"}
        except Exception as exc:
            errs = list(state.get("errors") or [])
            errs.append(f"evaluate_fit failed: {exc}")
            return {"errors": errs, "step_status": "error"}

    def validate_claims_node(state: Phase2AgenticRagState) -> dict[str, Any]:
        fit: JobFitAnalysisResult = state["fit_result"]
        evidence = list(state.get("evidence") or [])
        notes: list[str] = []
        pruned = 0

        if not evidence:
            notes.append("No retrieved chunks available; claims unverified against stored chunks.")
            return {
                "fit_result": fit,
                "validation_notes": notes,
                "pruned_claims_count": 0,
                "step_status": "claims_validated",
            }

        chunk_texts = [_normalize_text(item.content) for item in evidence]

        def _filter_claims(claims: list[EvidenceClaim], label: str) -> list[EvidenceClaim]:
            nonlocal pruned
            valid: list[EvidenceClaim] = []
            for claim in claims:
                if _quote_matches_any_chunk(claim.evidence_quote, chunk_texts):
                    valid.append(claim)
                else:
                    pruned += 1
                    notes.append(f"Pruned unsupported {label} claim: {claim.claim}")
            return valid

        updated_fit = fit.model_copy(
            update={
                "relevant_projects": _filter_claims(list(fit.relevant_projects), "project"),
                "relevant_experience": _filter_claims(list(fit.relevant_experience), "experience"),
                "strengths": _filter_claims(list(fit.strengths), "strength"),
            }
        )
        if pruned == 0:
            notes.append("All evidence claims verified against retrieved chunks.")

        return {
            "fit_result": updated_fit,
            "validation_notes": notes,
            "pruned_claims_count": pruned,
            "step_status": "claims_validated",
        }

    def build_v2_response_node(state: Phase2AgenticRagState) -> dict[str, Any]:
        reqs: JobRequirements = state["requirements"]
        fit: JobFitAnalysisResult = state["fit_result"]
        evidence_list: list[RetrievedEvidenceItem] = list(state.get("evidence") or [])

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

    def handle_error_node(state: Phase2AgenticRagState) -> dict[str, Any]:
        errs = state.get("errors") or ["Unknown workflow error"]
        return {
            "step_status": "failed",
            "v2_payload": {
                "ok": False,
                "error": " | ".join(errs),
                "errors": errs,
            },
        }

    def route_after_validation(state: Phase2AgenticRagState) -> str:
        return "error" if state.get("step_status") == "error" else "extract"

    def route_after_extract(state: Phase2AgenticRagState) -> str:
        return "error" if state.get("step_status") == "error" else "validate_reqs"

    def route_after_sufficiency(state: Phase2AgenticRagState) -> str:
        if state.get("step_status") == "error":
            return "error"
        if state.get("step_status") == "retry_retrieval":
            return "retry"
        return "evaluate"

    def route_after_evaluate(state: Phase2AgenticRagState) -> str:
        return "error" if state.get("step_status") == "error" else "validate_claims"

    builder = StateGraph(Phase2AgenticRagState)
    builder.add_node("validate_inputs", validate_inputs)
    builder.add_node("extract_requirements", extract_requirements_node)
    builder.add_node("validate_requirements", validate_requirements_node)
    builder.add_node("retrieve_evidence", retrieve_evidence_node)
    builder.add_node("check_evidence_sufficiency", check_evidence_sufficiency_node)
    builder.add_node("evaluate_fit", evaluate_fit_node)
    builder.add_node("validate_claims", validate_claims_node)
    builder.add_node("build_v2_response", build_v2_response_node)
    builder.add_node("handle_error", handle_error_node)

    builder.add_edge(START, "validate_inputs")
    builder.add_conditional_edges(
        "validate_inputs",
        route_after_validation,
        {"extract": "extract_requirements", "error": "handle_error"},
    )
    builder.add_conditional_edges(
        "extract_requirements",
        route_after_extract,
        {"validate_reqs": "validate_requirements", "error": "handle_error"},
    )
    builder.add_edge("validate_requirements", "retrieve_evidence")
    builder.add_edge("retrieve_evidence", "check_evidence_sufficiency")
    builder.add_conditional_edges(
        "check_evidence_sufficiency",
        route_after_sufficiency,
        {
            "retry": "retrieve_evidence",
            "evaluate": "evaluate_fit",
            "error": "handle_error",
        },
    )
    builder.add_conditional_edges(
        "evaluate_fit",
        route_after_evaluate,
        {"validate_claims": "validate_claims", "error": "handle_error"},
    )
    builder.add_edge("validate_claims", "build_v2_response")
    builder.add_edge("build_v2_response", END)
    builder.add_edge("handle_error", END)

    return builder.compile()
