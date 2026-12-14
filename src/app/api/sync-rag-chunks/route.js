import { NextResponse } from "next/server";

const RAG_SYNC_URL =
  process.env.RAG_SYNC_URL ||
  (process.env.RAG_SERVICE_URL
    ? process.env.RAG_SERVICE_URL.replace(/\/analyze-rag\/?$/, "/sync-chunks")
    : "http://127.0.0.1:8001/sync-chunks");
const RAG_SERVICE_SECRET = process.env.RAG_SERVICE_SECRET || "";

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const userId = String(body?.user_id || body?.userId || "").trim();
    if (!userId) {
      return NextResponse.json(
        { ok: false, error: "user_id is required" },
        { status: 400 }
      );
    }

    const headers = { "Content-Type": "application/json" };
    if (RAG_SERVICE_SECRET) {
      headers["X-RAG-Secret"] = RAG_SERVICE_SECRET;
    }

    const res = await fetch(RAG_SYNC_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ user_id: userId }),
      cache: "no-store",
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, skipped: true, error: data?.detail || data?.error || "RAG sync failed" },
        { status: 200 }
      );
    }

    return NextResponse.json({
      ok: true,
      user_id: userId,
      synced_chunks: data?.synced_chunks ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        skipped: true,
        error: err instanceof Error ? err.message : "RAG sync unavailable",
      },
      { status: 200 }
    );
  }
}
