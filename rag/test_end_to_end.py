from __future__ import annotations

import argparse
import json
from pathlib import Path

from pipeline import run_baseline_prompt_comparison, run_rag_job_analysis
from rag_store import get_supabase_client
from test_step2_extract import SAMPLE_JD


def _load_job_from_supabase(job_id: str) -> str:
    sb = get_supabase_client()
    for table_name in ("jobs", "manual_jobs"):
        res = sb.table(table_name).select("*").eq("id", job_id).maybe_single().execute()
        row = res.data if res else None
        if row:
            title = row.get("title") or ""
            company = row.get("company") or ""
            location = row.get("location") or ""
            desc = row.get("description") or row.get("jd_text") or ""
            header = f"{title} — {company} ({location})".strip(" —()")
            return f"{header}\n\n{desc}".strip()
    raise ValueError(f"No job found with id={job_id} in public.jobs or public.manual_jobs.")


def main() -> None:
    parser = argparse.ArgumentParser(description="End-to-end Phase 2 RAG + LangChain + Groq job analysis test.")
    parser.add_argument("--user-id", required=True, help="Supabase auth user_id UUID.")
    parser.add_argument("--jd", default="", help="Inline job description text.")
    parser.add_argument("--jd-file", default="", help="Path to a text file containing a job description.")
    parser.add_argument("--job-id", default="", help="Optional job UUID from public.jobs or public.manual_jobs.")
    parser.add_argument("--sync-first", action="store_true", help="Re-sync user resume chunks before retrieval.")
    parser.add_argument("--compare-baseline", action="store_true", help="Also run existing single-shot prompt for comparison.")
    parser.add_argument("--top-k-per-query", type=int, default=3)
    parser.add_argument("--max-chunks", type=int, default=8)
    parser.add_argument("--model", default=None, help="Optional Groq model override.")
    args = parser.parse_args()

    if args.job_id.strip():
        jd_text = _load_job_from_supabase(args.job_id.strip())
    elif args.jd_file.strip():
        jd_text = Path(args.jd_file).read_text(encoding="utf-8")
    elif args.jd.strip():
        jd_text = args.jd.strip()
    else:
        jd_text = SAMPLE_JD

    rag_result = run_rag_job_analysis(
        user_id=args.user_id,
        jd_text=jd_text,
        top_k_per_query=args.top_k_per_query,
        max_total_chunks=args.max_chunks,
        sync_first=args.sync_first,
        groq_model=args.model,
    )

    payload: dict[str, object] = {
        "phase2_rag_analysis": rag_result.model_dump(),
    }

    if args.compare_baseline:
        baseline = run_baseline_prompt_comparison(
            user_id=args.user_id,
            jd_text=jd_text,
            groq_model=args.model,
        )
        payload["baseline_single_shot"] = baseline.model_dump()
        payload["comparison_summary"] = {
            "baseline_fit_score": baseline.fit_score,
            "rag_overall_fit_score": rag_result.analysis.overall_fit_score,
            "rag_score_breakdown": rag_result.analysis.score_breakdown.model_dump(),
            "baseline_missing_skills": baseline.missing_skills,
            "rag_missing_skills": rag_result.analysis.missing_skills,
            "rag_gaps": rag_result.analysis.gaps,
            "evidence_chunks_used": len(rag_result.retrieved_evidence),
        }

    print(json.dumps(payload, indent=2))


if __name__ == "__main__":
    main()
