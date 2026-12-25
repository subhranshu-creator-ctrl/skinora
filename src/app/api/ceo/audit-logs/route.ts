import { NextResponse } from "next/server";
import { listCeoAuditLogs, requireCeoSession } from "@/lib/ceo/service";

export async function GET(request: Request) {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.code },
      { status: guard.status }
    );
  }

  const url = new URL(request.url);
  const limit = Math.min(250, Math.max(1, Number(url.searchParams.get("limit") ?? "100") || 100));
  const data = await listCeoAuditLogs(limit);
  return NextResponse.json(data, { status: 200 });
}
