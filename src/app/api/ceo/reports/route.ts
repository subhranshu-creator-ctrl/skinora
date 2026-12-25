import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import {
  listCeoReports,
  recordCeoAuditEvent,
  requireCeoSession,
  verifyCeoReportOwnership,
} from "@/lib/ceo/service";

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
  const result = await listCeoReports(q);
  return NextResponse.json(result, { status: 200 });
}

export async function POST(request: Request) {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.code },
      { status: guard.status }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<{
    reportId?: unknown;
    note?: unknown;
  }>(request, MAX_TEXT_JSON_BYTES);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error },
      { status: bodyResult.status }
    );
  }

  const reportId =
    typeof bodyResult.data.reportId === "string"
      ? bodyResult.data.reportId.trim()
      : "";
  const note =
    typeof bodyResult.data.note === "string"
      ? bodyResult.data.note.trim()
      : "Verified report metadata & digital ownership";

  if (!reportId) {
    return NextResponse.json(
      { error: "reportId or analysisId is required." },
      { status: 400 }
    );
  }

  const record = await verifyCeoReportOwnership(reportId);
  if (!record) {
    return NextResponse.json(
      { error: "Matching analysis report record not found." },
      { status: 404 }
    );
  }

  await recordCeoAuditEvent({
    actor: guard.user,
    actionType: "report_audited",
    targetType: "analysis_report",
    targetId: record.reportVerification?.reportId ?? record.id,
    reason: note,
    details: {
      analysisId: record.id,
      ownerUserId: record.userId,
      reportStatus: record.reportVerification?.reportStatus ?? "System Generated",
    },
  });

  return NextResponse.json(
    {
      verified: true,
      reportVerification: record.reportVerification ?? null,
      analysisId: record.id,
      ownerUserId: record.userId,
      createdAt: record.createdAt,
    },
    { status: 200 }
  );
}
