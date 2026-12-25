import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { listSupabaseAnalysesForUser } from "@/lib/credits/service";
import { listAnalysesForUser } from "@/lib/serverStore";
import {
  SupabaseCreditsError,
  SupabaseSchemaError,
} from "@/lib/supabase/creditsStore";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        { authenticated: false, user: null, analyses: [] },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    const [primaryAnalyses, ledgerAnalyses] = await Promise.all([
      listAnalysesForUser(user.id),
      listSupabaseAnalysesForUser(user.id).catch(() => []),
    ]);
    const byId = new Map(ledgerAnalyses.map((a) => [a.id, a]));
    for (const a of primaryAnalyses) {
      if (!byId.has(a.id)) byId.set(a.id, a);
    }
    const analyses = Array.from(byId.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );

    return NextResponse.json(
      { authenticated: true, user, analyses },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (
      error instanceof SupabaseSchemaError ||
      error instanceof SupabaseCreditsError
    ) {
      return NextResponse.json(
        {
          authenticated: false,
          user: null,
          analyses: [],
          code: error.code,
          error: error.message,
        },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      {
        authenticated: false,
        user: null,
        analyses: [],
        error: "Unable to verify account session right now.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
