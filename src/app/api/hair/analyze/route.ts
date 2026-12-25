import { NextResponse } from "next/server";
import { getSessionUser, signVerifiedAnalysisHeader } from "@/lib/auth";
import { getFastApiBaseUrl, getForwardedAuthHeaders } from "@/lib/backendProxy";
import { listSupabaseAnalysesForUser } from "@/lib/credits/service";
import { findAnalysisForUser } from "@/lib/serverStore";

export async function POST(request: Request) {
  try {
    const sessionUser = await getSessionUser();
    if (!sessionUser) {
      return NextResponse.json(
        { error: "Authentication required.", code: "UNAUTHORIZED" },
        { status: 401 }
      );
    }

    const formData = await request.formData();
    const tier = formData.get("tier") === "advanced" ? "advanced" : "basic";
    const remaining =
      tier === "advanced"
        ? sessionUser.advancedCredits
        : sessionUser.basicCredits;

    if (!sessionUser.unlimitedAccess && remaining <= 0) {
      return NextResponse.json(
        {
          error: `Your ${tier} analysis credits are exhausted.`,
          code: "QUOTA_EXHAUSTED",
          quota: {
            basicCredits: sessionUser.basicCredits,
            advancedCredits: sessionUser.advancedCredits,
          },
        },
        { status: 403 }
      );
    }

    const authHeaders = await getForwardedAuthHeaders({
      creditAuthority: "nextjs-supabase",
    });
    const claimedAnalysisId = request.headers.get("x-verified-analysis-id")?.trim();
    if (claimedAnalysisId) {
      let owned = await findAnalysisForUser(sessionUser.id, claimedAnalysisId);
      if (!owned) {
        const supa = await listSupabaseAnalysesForUser(sessionUser.id);
        owned = supa.find((a) => a.id === claimedAnalysisId) ?? null;
      }
      if (owned) {
        authHeaders["x-nextjs-verified-analysis"] = signVerifiedAnalysisHeader(
          sessionUser.id,
          owned.id
        );
      }
    }
    const res = await fetch(`${getFastApiBaseUrl()}/api/hair/analyze`, {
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
        error: "Python FastAPI Hair Analysis service is unreachable.",
        code: "FASTAPI_UNREACHABLE",
      },
      { status: 503 }
    );
  }
}
