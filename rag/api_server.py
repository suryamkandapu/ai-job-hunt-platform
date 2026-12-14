from __future__ import annotations

import os
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from pipeline import FullRagJobAnalysisOutput, run_rag_job_analysis
from rag_store import (
    DEFAULT_EMBEDDING_MODEL,
    get_embedding_model,
    get_supabase_client,
    sync_user_resume_chunks,
)


class SyncChunksRequest(BaseModel):
    user_id: str = Field(..., min_length=1)


class AnalyzeRagRequest(BaseModel):
    user_id: str = Field(..., min_length=1)
    jd_text: str | None = None
    job_id: str | None = None
    top_k_per_query: int = Field(default=3, ge=1, le=8)
    max_total_chunks: int = Field(default=8, ge=1, le=20)
    sync_first: bool = False
    groq_model: str | None = None


def _verify_secret(x_rag_secret: str | None) -> None:
    expected = (os.getenv("RAG_SERVICE_SECRET") or "").strip()
    if expected and (x_rag_secret or "").strip() != expected:
        raise HTTPException(status_code=401, detail="Invalid or missing X-RAG-Secret header.")


def _load_job_text(job_id: str) -> str:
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
    raise HTTPException(status_code=404, detail=f"Job id={job_id} not found in jobs or manual_jobs.")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    get_embedding_model(DEFAULT_EMBEDDING_MODEL)
    yield


app = FastAPI(
    title="Job Hunt Agent RAG Service",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "embedding_model": DEFAULT_EMBEDDING_MODEL,
        "groq_model": os.getenv("GROQ_MODEL", "openai/gpt-oss-120b"),
        "secret_enforced": bool((os.getenv("RAG_SERVICE_SECRET") or "").strip()),
    }


@app.post("/sync-chunks")
def sync_chunks(
    payload: SyncChunksRequest,
    x_rag_secret: str | None = Header(default=None),
) -> dict[str, Any]:
    _verify_secret(x_rag_secret)
    try:
        count = sync_user_resume_chunks(user_id=payload.user_id.strip())
        return {
            "ok": True,
            "user_id": payload.user_id.strip(),
            "synced_chunks": count,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/analyze-rag")
def analyze_rag(
    payload: AnalyzeRagRequest,
    x_rag_secret: str | None = Header(default=None),
) -> dict[str, Any]:
    _verify_secret(x_rag_secret)

    raw_jd = (payload.jd_text or "").strip()
    raw_job_id = (payload.job_id or "").strip()
    if not raw_jd and not raw_job_id:
        raise HTTPException(status_code=400, detail="Provide either jd_text or job_id.")

    jd_text = raw_jd if raw_jd else _load_job_text(raw_job_id)

    try:
        result: FullRagJobAnalysisOutput = run_rag_job_analysis(
            user_id=payload.user_id.strip(),
            jd_text=jd_text,
            top_k_per_query=payload.top_k_per_query,
            max_total_chunks=payload.max_total_chunks,
            sync_first=payload.sync_first,
            groq_model=payload.groq_model,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    return {
        "ok": True,
        "title": result.extracted_requirements.job_title,
        "company": result.extracted_requirements.company,
        "fit_score": result.analysis.overall_fit_score,
        "eligible": result.analysis.eligible,
        "reasoning": result.analysis.reasoning,
        "missing_skills": result.analysis.missing_skills,
        "rag_result": result.model_dump(),
    }
