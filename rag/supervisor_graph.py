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

from rag.application_agent import build_application_interview_graph
from rag.candidate_agent import build_candidate_intelligence_graph
from rag.career_agent import build_career_intelligence_graph
from rag.schemas import (
    FocusedRetrievalQuery,
    JobFitAnalysisResult,
    JobRequirements,
    RetrievedEvidenceItem,
)


class SupervisorState(TypedDict, total=False):
    # Inputs
    user_id: str
    job_id: str | None
    jd_text: str
    top_k_per_query: int
    max_total_chunks: int
    include_application_pack: bool

    # Sub-agent outputs
    requirements: JobRequirements
    candidate_output: dict[str, Any]
    career_output: dict[str, Any]
    application_output: dict[str, Any]

    # Supervisor routing & observability
    next_agent: str
    execution_trace: list[str]
    errors: list[str]

    # Backward-compatible v2.0 + v3.0 outputs
    v2_payload: dict[str, Any]
    v3_payload: dict[str, Any]


def _default_extractor(jd_text: str) -> JobRequirements:
    from jd_extractor import extract_job_requirements

    return extract_job_requirements(jd_text)


def build_supervisor_graph(
    extractor_fn: Callable[[str], JobRequirements] = _default_extractor,
    retriever_fn: Callable[
        [str, JobRequirements, int, int],
        tuple[list[FocusedRetrievalQuery], list[RetrievedEvidenceItem]],
    ]
    | None = None,
    matcher_fn: Callable[
        [JobRequirements, list[RetrievedEvidenceItem]], JobFitAnalysisResult
    ]
    | None = None,
    generator_fn: Callable[
        [JobRequirements, list[RetrievedEvidenceItem], dict[str, list[str]], dict[str, Any]],
        dict[str, Any],
    ]
    | None = None,
):
    candidate_graph = (
        build_candidate_intelligence_graph(retriever_fn=retriever_fn)
        if retriever_fn is not None
        else build_candidate_intelligence_graph()
    )
    career_graph = (
        build_career_intelligence_graph(matcher_fn=matcher_fn)
        if matcher_fn is not None
        else build_career_intelligence_graph()
    )
    application_graph = (
        build_application_interview_graph(generator_fn=generator_fn)
        if generator_fn is not None
        else build_application_interview_graph()
    )

    def supervisor_node(state: SupervisorState) -> dict[str, Any]:
        trace = list(state.get("execution_trace") or [])
        errors = list(state.get("errors") or [])

        user_id = str(state.get("user_id") or "").strip()
        jd_text = str(state.get("jd_text") or "").strip()
        if not user_id:
            errors.append("user_id is required.")
        if len(jd_text) < 20 and state.get("requirements") is None:
            errors.append("jd_text must be at least 20 characters.")

        if errors:
            return {"errors": errors, "next_agent": "error", "execution_trace": trace}

        if state.get("requirements") is None:
            return {"next_agent": "job_agent", "execution_trace": trace}

        if state.get("candidate_output") is None:
            return {"next_agent": "candidate_agent", "execution_trace": trace}

        if state.get("career_output") is None:
            return {"next_agent": "career_agent", "execution_trace": trace}

        include_app = bool(
            True
            if state.get("include_application_pack") is None
            else state.get("include_application_pack")
        )
        if include_app and state.get("application_output") is None:
            return {"next_agent": "application_agent", "execution_trace": trace}

        return {"next_agent": "finalize", "execution_trace": trace}

    def job_agent_node(state: SupervisorState) -> dict[str, Any]:
        trace = [*list(state.get("execution_trace") or []), "job_agent"]
        try:
            reqs = extractor_fn(str(state.get("jd_text") or "").strip())
            return {"requirements": reqs, "execution_trace": trace}
        except Exception as exc:
            errs = [*list(state.get("errors") or []), f"job_agent failed: {exc}"]
            return {"errors": errs, "execution_trace": trace}

    def candidate_agent_node(state: SupervisorState) -> dict[str, Any]:
        trace = [*list(state.get("execution_trace") or []), "candidate_agent"]
        res = candidate_graph.invoke(
            {
                "user_id": state["user_id"],
                "requirements": state["requirements"],
                "top_k_per_query": int(state.get("top_k_per_query") or 3),
                "max_total_chunks": int(state.get("max_total_chunks") or 10),
            }
        )
        cand_out = res.get("candidate_output") or {"ok": False, "error": "Empty candidate output"}
        if not cand_out.get("ok"):
            errs = [*list(state.get("errors") or []), cand_out.get("error", "candidate_agent failed")]
            return {"errors": errs, "execution_trace": trace}
        return {"candidate_output": cand_out, "execution_trace": trace}

    def career_agent_node(state: SupervisorState) -> dict[str, Any]:
        trace = [*list(state.get("execution_trace") or []), "career_agent"]
        res = career_graph.invoke(
            {
                "user_id": state["user_id"],
                "requirements": state["requirements"],
                "candidate_output": state["candidate_output"],
            }
        )
        career_out = res.get("career_output") or {"ok": False, "error": "Empty career output"}
        if not career_out.get("ok"):
            errs = [*list(state.get("errors") or []), career_out.get("error", "career_agent failed")]
            return {"errors": errs, "execution_trace": trace}
        return {"career_output": career_out, "execution_trace": trace}

    def application_agent_node(state: SupervisorState) -> dict[str, Any]:
        trace = [*list(state.get("execution_trace") or []), "application_agent"]
        res = application_graph.invoke(
            {
                "user_id": state["user_id"],
                "requirements": state["requirements"],
                "candidate_output": state["candidate_output"],
                "career_output": state["career_output"],
            }
        )
        app_out = res.get("application_output") or {"ok": False, "error": "Empty application output"}
        if not app_out.get("ok"):
            errs = [*list(state.get("errors") or []), app_out.get("error", "application_agent failed")]
            return {"errors": errs, "execution_trace": trace}
        return {"application_output": app_out, "execution_trace": trace}

    def finalize_v3_response_node(state: SupervisorState) -> dict[str, Any]:
        trace = [*list(state.get("execution_trace") or []), "finalize"]
        reqs = state["requirements"]
        cand_out = state["candidate_output"]
        career_out = state["career_output"]
        app_out = state.get("application_output")

        fit: JobFitAnalysisResult = career_out["fit_result"]
        evidence_list = list(cand_out.get("evidence") or [])

        v2_payload: dict[str, Any] = {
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
                "retrieved_chunks": evidence_list,
                "analysis": fit.model_dump(),
            },
        }

        v3_payload: dict[str, Any] = {
            **v2_payload,
            "v3_agent_outputs": {
                "execution_trace": trace,
                "skill_provenance": cand_out.get("skill_provenance") or {},
                "career_guidance": {
                    "priority_upskilling": career_out.get("priority_upskilling") or [],
                    "projects_to_highlight": career_out.get("projects_to_highlight") or [],
                    "skills_to_emphasize": career_out.get("skills_to_emphasize") or [],
                    "role_positioning": career_out.get("role_positioning") or "",
                },
                "application_pack": app_out,
            },
        }
        return {
            "execution_trace": trace,
            "v2_payload": v2_payload,
            "v3_payload": v3_payload,
        }

    def handle_supervisor_error_node(state: SupervisorState) -> dict[str, Any]:
        errs = state.get("errors") or ["Unknown supervisor orchestration error"]
        err_payload = {
            "ok": False,
            "error": " | ".join(errs),
            "errors": errs,
            "execution_trace": list(state.get("execution_trace") or []),
        }
        return {"v2_payload": err_payload, "v3_payload": err_payload}

    def route_from_supervisor(state: SupervisorState) -> str:
        return str(state.get("next_agent") or "error")

    builder = StateGraph(SupervisorState)
    builder.add_node("supervisor", supervisor_node)
    builder.add_node("job_agent", job_agent_node)
    builder.add_node("candidate_agent", candidate_agent_node)
    builder.add_node("career_agent", career_agent_node)
    builder.add_node("application_agent", application_agent_node)
    builder.add_node("finalize", finalize_v3_response_node)
    builder.add_node("handle_supervisor_error", handle_supervisor_error_node)

    builder.add_edge(START, "supervisor")
    builder.add_conditional_edges(
        "supervisor",
        route_from_supervisor,
        {
            "job_agent": "job_agent",
            "candidate_agent": "candidate_agent",
            "career_agent": "career_agent",
            "application_agent": "application_agent",
            "finalize": "finalize",
            "error": "handle_supervisor_error",
        },
    )
    builder.add_edge("job_agent", "supervisor")
    builder.add_edge("candidate_agent", "supervisor")
    builder.add_edge("career_agent", "supervisor")
    builder.add_edge("application_agent", "supervisor")
    builder.add_edge("finalize", END)
    builder.add_edge("handle_supervisor_error", END)

    return builder.compile()
