from __future__ import annotations

import argparse
import json

from jd_extractor import extract_job_requirements
from retriever_pipeline import retrieve_focused_evidence
from test_step2_extract import SAMPLE_JD


def main() -> None:
    parser = argparse.ArgumentParser(description="Test Step 3: Focused RAG retrieval from extracted JD requirements.")
    parser.add_argument("--user-id", required=True, help="Supabase auth user_id UUID.")
    parser.add_argument("--jd", default="", help="Optional inline job description text.")
    parser.add_argument("--top-k-per-query", type=int, default=3, help="Chunks to retrieve per focused query.")
    parser.add_argument("--max-chunks", type=int, default=10, help="Max deduplicated chunks returned.")
    args = parser.parse_args()

    jd_text = args.jd.strip() or SAMPLE_JD
    requirements = extract_job_requirements(jd_text=jd_text)
    queries, evidence = retrieve_focused_evidence(
        user_id=args.user_id,
        requirements=requirements,
        top_k_per_query=args.top_k_per_query,
        max_total_chunks=args.max_chunks,
    )

    output = {
        "job_title": requirements.job_title,
        "focused_queries": [q.model_dump() for q in queries],
        "deduplicated_evidence_count": len(evidence),
        "evidence": [item.model_dump() for item in evidence],
    }
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()