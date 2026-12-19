import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getFastApiBaseUrl } from "@/lib/backendProxy";
import {
  buildVerificationStatement,
  computeNextReportVerificationCode,
} from "@/lib/officialPdf";
import type { StoredAnalysis } from "@/lib/serverStore";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const query = code ? `?code=${encodeURIComponent(code)}` : "";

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
    // Fall through to StoredAnalysis verification if FastAPI is unreachable
  }

  try {
    const storePath = path.join(process.cwd(), ".data", "skinbeauty-store.json");
    const raw = await fs.readFile(storePath, "utf8");
    const parsed = JSON.parse(raw) as { analyses?: StoredAnalysis[] };
    const found = (parsed.analyses ?? []).find((a) => a.id === id);
    if (!found) {
      return NextResponse.json(
        { error: "Report ID not found in verified issuance registry." },
        { status: 404 }
      );
    }
    const expected = computeNextReportVerificationCode(found.id, found.createdAt);
    const trimmedCode = code?.trim().toUpperCase() || "";
    const codeValid = trimmedCode
      ? trimmedCode.length === expected.length &&
        crypto.timingSafeEqual(Buffer.from(trimmedCode), Buffer.from(expected))
      : null;

    return NextResponse.json({
      verified: codeValid === null ? true : codeValid,
      issued: true,
      code_valid: codeValid,
      report_title: "AI-Generated & Digitally Verified Skin Consultancy Report",
      report_id: found.id,
      domain: found.focus === "hair-and-scalp" ? "hair" : "skin",
      tier: found.tier,
      issued_at: found.createdAt,
      issued_by: "Skinbeauty4u AI Assessment System",
      authorized_by: "Subhranshu Sekhar",
      verified_by: "Subhranshu Sekhar",
      designation: "Chief Executive Officer",
      organization: "Skinbeauty4u",
      verification_code_prefix: `${expected.slice(0, 11)}...`,
      verification_statement: buildVerificationStatement(),
    });
  } catch {
    return NextResponse.json(
      { error: "Report verification service unavailable." },
      { status: 503 }
    );
  }
}
