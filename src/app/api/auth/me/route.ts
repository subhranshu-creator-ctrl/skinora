import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { listSupabaseAnalysesForUser } from "@/lib/credits/service";
import { listAnalysesForUser } from "@/lib/serverStore";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { authenticated: false, user: null, analyses: [] },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const [localAnalyses, supabaseAnalyses] = await Promise.all([
    listAnalysesForUser(user.id),
    listSupabaseAnalysesForUser(user.id),
  ]);
  const byId = new Map(supabaseAnalyses.map((a) => [a.id, a]));
  for (const a of localAnalyses) {
    if (!byId.has(a.id)) byId.set(a.id, a);
  }
  const analyses = Array.from(byId.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );

  return NextResponse.json(
    { authenticated: true, user, analyses },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
