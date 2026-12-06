from __future__ import annotations

import argparse
import json
from pathlib import Path

from jd_extractor import extract_job_requirements

SAMPLE_JD = """
AI/ML & Backend Engineering Intern — NovaStack AI (Hyderabad / Hybrid)

About the Role:
We are looking for a Software Engineering Intern with strong foundations in Python, FastAPI,
and Retrieval-Augmented Generation (RAG) to help build production LLM workflows and vector search APIs.

Required Qualifications:
- Pursuing B.Tech / B.E. in Computer Science, AI & ML, or related field (2026 or 2027 batch).
- Strong programming skills in Python and SQL; familiarity with TypeScript or JavaScript is a plus.
- Hands-on experience building REST APIs using FastAPI or Node.js/Express.
- Practical understanding of LLMs, embeddings, vector databases (pgvector or ChromaDB), and LangChain.
- 0-1 years of experience (prior software/AI internship or substantial full-stack/AI projects).

Preferred Skills:
- Experience with Docker, AWS, Redis, or CI/CD pipelines (GitHub Actions).
- Knowledge of React or Next.js for internal evaluation dashboards.

Responsibilities:
- Build and optimize semantic retrieval pipelines over PostgreSQL/pgvector.
- Develop FastAPI endpoints and integrate Groq/OpenAI LLM chains with structured JSON outputs.
- Write clean, testable code and evaluate retrieval accuracy across real candidate datasets.

Eligibility:
- Must be available for a 6-month internship in Hyderabad or hybrid mode.
- Minimum CGPA of 7.5/10 required.
"""


def main() -> None:
    parser = argparse.ArgumentParser(description="Test Step 2: Structured JD requirement extraction via LangChain + Groq.")
    parser.add_argument("--jd", default="", help="Inline job description text.")
    parser.add_argument("--jd-file", default="", help="Path to a text file containing a job description.")
    parser.add_argument("--model", default=None, help="Optional Groq model override (defaults to GROQ_MODEL or openai/gpt-oss-120b).")
    args = parser.parse_args()

    jd_text = SAMPLE_JD
    if args.jd_file:
        jd_text = Path(args.jd_file).read_text(encoding="utf-8")
    elif args.jd.strip():
        jd_text = args.jd.strip()

    requirements = extract_job_requirements(jd_text=jd_text, model_name=args.model)
    print(json.dumps(requirements.model_dump(), indent=2))


if __name__ == "__main__":
    main()