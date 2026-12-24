import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getFastApiBaseUrl } from "@/lib/backendProxy";
import { listSupabaseAnalysesForUser } from "@/lib/credits/service";
import {
  buildVerificationStatement,
  computeNextReportVerificationCode,
  resolveCeoSignaturePath,
  resolveStoredReportVerification,
} from "@/lib/officialPdf";
import { findAnalysisById, listAnalysesForUser } from "@/lib/serverStore";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const query = code ? `?code=${encodeURIComponent(code)}` : "";
  const sessionUser = await getSessionUser();

  try {
    const found = sessionUser
      ? (await listAnalysesForUser(sessionUser.id)).find(
          (a) => a.id === id || a.reportVerification?.reportId === id
        ) ??
        (await listSupabaseAnalysesForUser(sessionUser.id)).find(
          (a) => a.id === id || a.reportVerification?.reportId === id
        ) ??
        null
      : await findAnalysisById(id);

    if (!found && sessionUser) {
      // Explicitly verify ownership — reject if report ID belongs to a different account
      const anyRecord = await findAnalysisById(id);
      if (anyRecord && anyRecord.userId !== sessionUser.id) {
        return NextResponse.json(
          { error: "Access denied: report does not belong to your account." },
          { status: 403 }
        );
      }
    }

    if (!found) {
      try {
        const res = await fetch(
          `${getFastApiBaseUrl()}/api/reports/verify/${encodeURIComponent(id)}${query}`,
          {
            method: "GET",
            cache: "no-store",
            signal: AbortSignal.timeout(10000),
          }
        );
        if (res.ok) {
          const payload = await res.json();
          return NextResponse.json(payload, { status: 200 });
        }
      } catch {
        // FastAPI optional
      }
      return NextResponse.json(
        { error: "Report ID not found in verified issuance registry." },
        { status: 404 }
      );
    }

    const isOwner = Boolean(sessionUser && found.userId === sessionUser.id);
    const resolved = resolveStoredReportVerification(
      found,
      isOwner && sessionUser ? sessionUser.name || sessionUser.email : "Verified Member"
    );
    const expected = resolved.digitalVerificationRef || computeNextReportVerificationCode(found.id, found.createdAt);
    const trimmedCode = code?.trim().toUpperCase() || "";
    const codeValid = trimmedCode
      ? trimmedCode.length === expected.length &&
        crypto.timingSafeEqual(Buffer.from(trimmedCode), Buffer.from(expected))
      : null;

    return NextResponse.json({
      verified: codeValid === null ? true : codeValid,
      issued: true,
      code_valid: codeValid,
      report_title: "Official AI Report Verification",
      report_id: resolved.reportId,
      analysis_id: resolved.analysisId,
      ...(isOwner ? { customer_name: resolved.customerName } : {}),
      generated_at: resolved.generatedAt,
      engine_name: resolved.engineName,
      report_status: "System Generated",
      digital_verification_ref: expected,
      verification_code_prefix: `${expected.slice(0, 11)}...`,
      verification_statement: buildVerificationStatement(),
      domain: found.focus === "hair-and-scalp" ? "hair" : "skin",
      tier: found.tier,
      signature_asset_available: resolveCeoSignaturePath() !== null,
    });
  } catch {
    return NextResponse.json(
      { error: "Report verification service unavailable." },
      { status: 503 }
    );
  }
}
