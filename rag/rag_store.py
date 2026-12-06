
from __future__ import annotations

import os
from functools import lru_cache
from typing import Any

from dotenv import load_dotenv
from sentence_transformers import SentenceTransformer
from supabase import Client, create_client

from chunker import build_resume_chunks


load_dotenv()

DEFAULT_EMBEDDING_MODEL = "sentence-transformers/all-MiniLM-L6-v2"


@lru_cache(maxsize=1)
def get_embedding_model(
    model_name: str = DEFAULT_EMBEDDING_MODEL,
) -> SentenceTransformer:
    return SentenceTransformer(model_name, device="cpu")


def get_supabase_client() -> Client:
    url = (
        os.environ.get("SUPABASE_URL")
        or os.environ.get("NEXT_PUBLIC_SUPABASE_URL")
    )

    key = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or os.environ.get("NEXT_PUBLIC_SUPABASE_ANON_KEY")
    )

    if not url or not key:
        raise RuntimeError(
            "Missing Supabase credentials. Set SUPABASE_URL "
            "(or NEXT_PUBLIC_SUPABASE_URL) and "
            "SUPABASE_SERVICE_ROLE_KEY "
            "(or NEXT_PUBLIC_SUPABASE_ANON_KEY)."
        )

    return create_client(url, key)


def embed_texts(
    texts: list[str],
    model_name: str = DEFAULT_EMBEDDING_MODEL,
) -> list[list[float]]:
    if not texts:
        return []

    model = get_embedding_model(model_name)

    vectors = model.encode(
        texts,
        normalize_embeddings=True,
    )

    return [vector.tolist() for vector in vectors]


def sync_user_resume_chunks(
    user_id: str,
    supabase: Client | None = None,
    model_name: str = DEFAULT_EMBEDDING_MODEL,
) -> int:
    """
    Fetch the user's profile, projects, and certifications.
    Build chunks, generate embeddings, and replace the user's
    existing resume_chunks records.
    """
    clean_user_id = str(user_id or "").strip()

    if not clean_user_id:
        raise ValueError("user_id cannot be empty.")

    sb = supabase or get_supabase_client()

    profile_res = (
        sb.table("user_profiles")
        .select("*")
        .eq("user_id", clean_user_id)
        .maybe_single()
        .execute()
    )
    profile = profile_res.data or {}

    projects_res = (
        sb.table("user_projects")
        .select("*")
        .eq("user_id", clean_user_id)
        .execute()
    )
    projects = projects_res.data or []

    certs_res = (
        sb.table("user_certifications")
        .select("*")
        .eq("user_id", clean_user_id)
        .execute()
    )
    certifications = certs_res.data or []

    chunks = build_resume_chunks(
        user_id=clean_user_id,
        profile=profile,
        projects=projects,
        certifications=certifications,
    )

    # Generate embeddings before deleting existing records.
    # This prevents an embedding-generation failure from clearing
    # the user's previously stored chunks.
    embeddings = embed_texts(
        [chunk["content"] for chunk in chunks],
        model_name=model_name,
    )

    rows = [
        {
            **chunk,
            "embedding": embedding,
        }
        for chunk, embedding in zip(chunks, embeddings)
    ]

    # Replace only this user's existing chunks.
    sb.table("resume_chunks").delete().eq(
        "user_id", clean_user_id
    ).execute()

    if not rows:
        return 0

    sb.table("resume_chunks").insert(rows).execute()

    return len(rows)


def retrieve_relevant_chunks(
    user_id: str,
    query_text: str,
    top_k: int = 6,
    filter_section: str | None = None,
    supabase: Client | None = None,
    model_name: str = DEFAULT_EMBEDDING_MODEL,
) -> list[dict[str, Any]]:
    """
    Retrieve the most relevant resume chunks for a query
    using the existing match_resume_chunks Supabase RPC.
    """
    clean_user_id = str(user_id or "").strip()
    clean_query = str(query_text or "").strip()

    if not clean_user_id or not clean_query:
        return []

    try:
        match_count = max(1, int(top_k))
    except (TypeError, ValueError):
        match_count = 6

    sb = supabase or get_supabase_client()

    query_vectors = embed_texts(
        [clean_query],
        model_name=model_name,
    )

    if not query_vectors:
        return []

    params: dict[str, Any] = {
        "query_embedding": query_vectors[0],
        "match_user_id": clean_user_id,
        "match_count": match_count,
        "filter_section": filter_section,
    }

    response = sb.rpc(
        "match_resume_chunks",
        params,
    ).execute()

    return response.data or []
