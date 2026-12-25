import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getFastApiBaseUrl, getForwardedAuthHeaders } from "@/lib/backendProxy";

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
