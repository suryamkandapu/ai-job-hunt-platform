from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv
from langchain_core.prompts import ChatPromptTemplate
from langchain_groq import ChatGroq

from schemas import JobRequirements

_RAG_DIR = Path(__file__).resolve().parent
load_dotenv(_RAG_DIR / ".env")
load_dotenv(_RAG_DIR.parent / ".env")
load_dotenv(_RAG_DIR.parent / ".env.local")
load_dotenv()

DEFAULT_GROQ_MODEL = os.environ.get("GROQ_MODEL", "openai/gpt-oss-120b")

_EXTRACTION_PROMPT = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You are a precise technical job-description parser. "
            "Extract structured job requirements strictly from the provided job description text.\n"
            "Rules:\n"
            "- Only extract skills, languages, tools, experience, education, responsibilities, and eligibility criteria explicitly stated or clearly implied by the JD.\n"
            "- Distinguish mandatory/required technical skills from preferred/nice-to-have skills.\n"
            "- Do NOT invent company names, graduation years, or requirements not present in the JD.\n"
            "- Keep list items concise, deduplicated, and specific.",
        ),
        (
            "human",
            "Extract structured requirements from this job description:\n\n{jd_text}",
        ),
    ]
)


def get_groq_llm(
    model_name: str | None = None,
    temperature: float = 0.0,
    max_tokens: int | None = None,
) -> ChatGroq:
    api_key = (os.environ.get("GROQ_API_KEY") or "").strip()

    if not api_key:
        raise RuntimeError(
            "Missing GROQ_API_KEY. Add GROQ_API_KEY to job-hunt-agent/.env or job-hunt-agent/.env.local before running LangChain + Groq."
        )

    chosen_model = (model_name or DEFAULT_GROQ_MODEL).strip()

    model_kwargs = {
        "api_key": api_key,
        "model": chosen_model,
        "temperature": temperature,
    }

    if max_tokens is not None:
        model_kwargs["max_tokens"] = max_tokens

    return ChatGroq(**model_kwargs)


def extract_job_requirements(
    jd_text: str,
    model_name: str | None = None,
) -> JobRequirements:
    cleaned_jd = str(jd_text or "").strip()
    if len(cleaned_jd) < 20:
        raise ValueError("Job description text is too short to extract requirements.")

    llm = get_groq_llm(model_name=model_name, temperature=0.0)
    structured_llm = llm.with_structured_output(JobRequirements)
    chain = _EXTRACTION_PROMPT | structured_llm
    result = chain.invoke({"jd_text": cleaned_jd[:8000]})
    if isinstance(result, JobRequirements):
        return result
    return JobRequirements.model_validate(result)