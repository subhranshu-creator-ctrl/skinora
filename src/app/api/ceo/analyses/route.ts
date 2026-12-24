import { NextResponse } from "next/server";
import { listCeoAnalyses, requireCeoSession } from "@/lib/ceo/service";

export async function GET(request: Request) {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.code },
      { status: guard.status }
    );
  }

  const url = new URL(request.url);
  const q = url.searchParams.get("q") ?? undefined;
  const tier = url.searchParams.get("tier") ?? undefined;
  const focus = url.searchParams.get("focus") ?? undefined;
  const limit = Number(url.searchParams.get("limit") ?? "100") || 100;

  const data = await listCeoAnalyses({ q, tier, focus, limit });
  return NextResponse.json(data, { status: 200 });
}
