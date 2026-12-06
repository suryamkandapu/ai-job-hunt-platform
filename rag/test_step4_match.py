from __future__ import annotations

import argparse
import json

from jd_extractor import extract_job_requirements
from matcher_chain import analyze_job_fit
from retriever_pipeline import retrieve_focused_evidence
from test_step2_extract import SAMPLE_JD


def main() -> None:
    parser = argparse.ArgumentParser(description="Test Step 4: Evidence-based job matching & resume recommendations.")
    parser.add_argument("--user-id", required=True, help="Supabase auth user_id UUID.")
    parser.add_argument("--jd", default="", help="Optional inline job description text.")
    parser.add_argument("--top-k-per-query", type=int, default=3, help="Chunks to retrieve per focused query.")
    parser.add_argument("--max-chunks", type=int, default=8, help="Max deduplicated evidence chunks passed to matcher.")
    parser.add_argument("--model", default=None, help="Optional Groq model override (defaults to GROQ_MODEL or openai/gpt-oss-120b).")
    args = parser.parse_args()

    jd_text = args.jd.strip() or SAMPLE_JD
    requirements = extract_job_requirements(jd_text=jd_text, model_name=args.model)
    queries, evidence = retrieve_focused_evidence(
        user_id=args.user_id,
        requirements=requirements,
        top_k_per_query=args.top_k_per_query,
        max_total_chunks=args.max_chunks,
    )
    analysis = analyze_job_fit(
        requirements=requirements,
        evidence=evidence,
        model_name=args.model,
    )

    output = {
        "job_title": requirements.job_title,
        "company": requirements.company,
        "focused_query_count": len(queries),
        "evidence_chunks_used": len(evidence),
        "analysis": analysis.model_dump(),
    }
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()