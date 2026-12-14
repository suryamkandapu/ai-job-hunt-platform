import { NextResponse } from "next/server";

const RAG_SERVICE_URL =
  process.env.RAG_SERVICE_URL || "http://127.0.0.1:8001/analyze-rag";
const RAG_SERVICE_SECRET = process.env.RAG_SERVICE_SECRET || "";

export async function POST(request) {
  try {
    const body = await request.json();
    const {
      user_id,
      userId,
      jd_text,
      jdText,
      job_id,
      jobId,
      top_k_per_query = 3,
      max_total_chunks = 8,
      sync_first = false,
      groq_model,
      fallbackToBaseline = true,
    } = body || {};

    const resolvedUserId = String(user_id || userId || "").trim();
    const resolvedJdText =
      typeof (jd_text ?? jdText) === "string" ? (jd_text ?? jdText).trim() : "";
    const resolvedJobId = String(job_id || jobId || "").trim();

    if (!resolvedUserId) {
      return NextResponse.json(
        { ok: false, error: "user_id is required" },
        { status: 400 }
      );
    }

    if (!resolvedJdText && !resolvedJobId) {
      return NextResponse.json(
        { ok: false, error: "Provide either jd_text or job_id" },
        { status: 400 }
      );
    }

    const headers = { "Content-Type": "application/json" };
    if (RAG_SERVICE_SECRET) {
      headers["X-RAG-Secret"] = RAG_SERVICE_SECRET;
    }

    const ragPayload = {
      user_id: resolvedUserId,
      ...(resolvedJdText ? { jd_text: resolvedJdText } : {}),
      ...(resolvedJobId ? { job_id: resolvedJobId } : {}),
      top_k_per_query,
      max_total_chunks,
      sync_first: Boolean(sync_first),
      ...(groq_model ? { groq_model } : {}),
    };

    try {
      const ragRes = await fetch(RAG_SERVICE_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(ragPayload),
        cache: "no-store",
      });

      const ragData = await ragRes.json().catch(() => null);
      if (ragRes.ok && ragData?.ok) {
        return NextResponse.json({
          ...ragData,
          mode: "rag",
        });
      }

      if (!fallbackToBaseline) {
        return NextResponse.json(
          {
            ok: false,
            mode: "rag",
            error: ragData?.detail || ragData?.error || "RAG service failed",
          },
          { status: ragRes.status || 502 }
        );
      }
    } catch (ragErr) {
      if (!fallbackToBaseline) {
        return NextResponse.json(
          {
            ok: false,
            mode: "rag",
            error:
              ragErr instanceof Error ? ragErr.message : "Failed to reach RAG service",
          },
          { status: 502 }
        );
      }
    }

    const origin = new URL(request.url).origin;
    const baselineRes = await fetch(`${origin}/api/analyze-job`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: resolvedUserId,
        jdText: resolvedJdText,
        jobId: resolvedJobId || undefined,
      }),
      cache: "no-store",
    });

    const baselineData = await baselineRes.json().catch(() => ({}));
    return NextResponse.json(
      {
        ...baselineData,
        ok: baselineRes.ok,
        mode: "baseline_fallback",
      },
      { status: baselineRes.status }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Invalid request payload",
      },
      { status: 400 }
    );
  }
}
