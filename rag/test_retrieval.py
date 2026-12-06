from __future__ import annotations

import argparse
from dotenv import load_dotenv

from rag_store import retrieve_relevant_chunks, sync_user_resume_chunks

load_dotenv()

SAMPLE_JD = """
AI / ML & Backend Software Engineer Intern
Requirements:
- Strong Python programming and building REST APIs (FastAPI / Flask / Node.js)
- Experience with machine learning, LLM workflows, embeddings, or vector search
- Ability to build clean full-stack or backend services and explain technical trade-offs
"""


def main() -> None:
    parser = argparse.ArgumentParser(description="Sync and test semantic resume retrieval.")
    parser.add_argument("--user-id", required=True, help="Supabase auth user UUID")
    parser.add_argument("--query", default=SAMPLE_JD, help="Job description or requirement query")
    parser.add_argument("--top-k", type=int, default=5, help="Number of chunks to retrieve")
    parser.add_argument("--section", default=None, help="Optional section filter (e.g. projects, skills)")
    args = parser.parse_args()

    count = sync_user_resume_chunks(user_id=args.user_id)
    print(f"Synced {count} chunks into public.resume_chunks for user {args.user_id}\n")

    matches = retrieve_relevant_chunks(
        user_id=args.user_id,
        query_text=args.query,
        top_k=args.top_k,
        filter_section=args.section,
    )

    print(f"Top {len(matches)} retrieved chunks:")
    for i, m in enumerate(matches, start=1):
        sim = m.get("similarity", 0.0)
        print(f"\n[{i}] section={m.get('section')} | title={m.get('title')} | similarity={sim:.4f}")
        print(m.get("content", ""))


if __name__ == "__main__":
    main()