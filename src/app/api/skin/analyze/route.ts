import { NextResponse } from "next/server";
import { getSessionUser, signVerifiedAnalysisHeader } from "@/lib/auth";
import { getFastApiBaseUrl, getForwardedAuthHeaders } from "@/lib/backendProxy";
import { listSupabaseAnalysesForUser } from "@/lib/credits/service";
import { findAnalysisForUser } from "@/lib/serverStore";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const authHeaders = await getForwardedAuthHeaders();
    const claimedAnalysisId = request.headers.get("x-verified-analysis-id")?.trim();
    if (claimedAnalysisId) {
      const user = await getSessionUser();
      if (user) {
        let owned = await findAnalysisForUser(user.id, claimedAnalysisId);
        if (!owned) {
          const supa = await listSupabaseAnalysesForUser(user.id);
          owned = supa.find((a) => a.id === claimedAnalysisId) ?? null;
        }
        if (owned) {
          authHeaders["x-nextjs-verified-analysis"] = signVerifiedAnalysisHeader(
            user.id,
            owned.id
          );
        }
      }
    }
    const res = await fetch(`${getFastApiBaseUrl()}/api/skin/analyze`, {
      method: "POST",
      headers: authHeaders,
      body: formData,
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });
    const payload = await res.json();
    return NextResponse.json(payload, { status: res.status });
  } catch {
    return NextResponse.json(
      {
        error: "Python FastAPI Skin Analysis service is unreachable.",
        code: "FASTAPI_UNREACHABLE",
      },
      { status: 503 }
    );
  }
}
