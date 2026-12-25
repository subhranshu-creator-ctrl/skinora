import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getFastApiBaseUrl, getForwardedAuthHeaders } from "@/lib/backendProxy";
import {
  deleteSupabaseAnalysisForUser,
  listSupabaseAnalysesForUser,
} from "@/lib/credits/service";
import { deleteAnalysisForUser, findAnalysisForUser } from "@/lib/serverStore";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  const authHeaders = await getForwardedAuthHeaders();

  try {
    const res = await fetch(
      `${getFastApiBaseUrl()}/api/analysis/${encodeURIComponent(id)}`,
      {
        method: "GET",
        headers: authHeaders,
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }
    );
    if (res.ok) {
      const payload = await res.json();
      return NextResponse.json(payload, { status: 200 });
    }
  } catch {
    // Fall back to Next.js StoredAnalysis when FastAPI is unavailable
  }

  let stored = await findAnalysisForUser(sessionUser.id, id);
  if (!stored) {
    const supa = await listSupabaseAnalysesForUser(sessionUser.id);
    stored = supa.find((a) => a.id === id) ?? null;
  }
  if (!stored) {
    return NextResponse.json(
      { error: "Analysis record not found or access denied." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const domain =
    stored.analysisType === "hair" || stored.focus === "hair-and-scalp"
      ? "hair"
      : "skin";

  return NextResponse.json(
    {
      ...(stored.advancedReport ?? {}),
      id: stored.id,
      analysis_id: stored.id,
      domain,
      tier: stored.tier,
      status: stored.status ?? "completed",
      transaction_id: stored.transactionId ?? null,
      created_at: stored.createdAt,
      completed_at: stored.completedAt ?? stored.createdAt,
      summary: stored.summary,
      detected_concerns: stored.detectedConcerns ?? [],
      result: {
        summary: stored.summary,
        detected_concerns: stored.detectedConcerns ?? [],
        markers: stored.markers,
        recommendations: stored.recommendations,
        suggested_routine: stored.suggestedRoutine ?? [],
        advancedReport: stored.advancedReport ?? null,
      },
      storedAnalysis: stored,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  const authHeaders = await getForwardedAuthHeaders();

  let fastApiDeleted = false;
  try {
    const res = await fetch(
      `${getFastApiBaseUrl()}/api/analysis/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers: authHeaders,
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }
    );
    if (res.ok) {
      fastApiDeleted = true;
    }
  } catch {
    // FastAPI unreachable: still attempt local owned cleanup
  }

  await deleteSupabaseAnalysisForUser(sessionUser.id, id);
  const nextDeleted = await deleteAnalysisForUser(sessionUser.id, id);
  if (!fastApiDeleted && !nextDeleted) {
    return NextResponse.json(
      { error: "Analysis record not found or access denied." },
      { status: 404 }
    );
  }

  return NextResponse.json(
    { deleted: true, id, backendDeleted: fastApiDeleted, storeDeleted: nextDeleted },
    { status: 200 }
  );
}
