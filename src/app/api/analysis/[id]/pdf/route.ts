import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getFastApiBaseUrl, getForwardedAuthHeaders } from "@/lib/backendProxy";
import { listSupabaseAnalysesForUser } from "@/lib/credits/service";
import { generateOfficialStoredAnalysisPdf } from "@/lib/officialPdf";
import {
  findAnalysisForUser,
  loadOwnedAnalysisImageBytes,
  type StoredAnalysis,
} from "@/lib/serverStore";

function hasPdfAuthorization(
  tier: "basic" | "advanced",
  sessionUser: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>
): boolean {
  return (
    tier === "advanced" ||
    sessionUser.unlimitedAccess ||
    sessionUser.plan === "founder" ||
    sessionUser.plan === "premium"
  );
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  const authHeaders = await getForwardedAuthHeaders();

  try {
    const res = await fetch(
      `${getFastApiBaseUrl()}/api/analysis/${encodeURIComponent(id)}/pdf`,
      {
        method: "GET",
        headers: authHeaders,
        cache: "no-store",
        signal: AbortSignal.timeout(25000),
      }
    );

    if (res.ok) {
      const arrayBuffer = await res.arrayBuffer();
      return new NextResponse(arrayBuffer, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition":
            res.headers.get("content-disposition") ||
            `attachment; filename="Skinbeauty4u_Skin_Analysis_Report.pdf"`,
          "Cache-Control": "no-store",
          "X-Skinbeauty-Photo-Embedded": "1",
        },
      });
    }

    if (res.status === 403) {
      const text = await res.text();
      return new NextResponse(
        text || JSON.stringify({ error: "PDF export requires Advanced AI Analysis." }),
        {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }
      );
    }
  } catch {
    // FastAPI unreachable: fall back cleanly to owned Next.js StoredAnalysis PDF
  }

  let stored = await findAnalysisForUser(sessionUser.id, id);
  if (!stored) {
    const supa = await listSupabaseAnalysesForUser(sessionUser.id);
    stored = supa.find((a) => a.id === id) ?? null;
  }
  if (!stored) {
    return NextResponse.json(
      { error: "Analysis record not found or access denied." },
      { status: 404 }
    );
  }

  if (!hasPdfAuthorization(stored.tier, sessionUser)) {
    return NextResponse.json(
      { error: "Downloadable PDF reports are included with Advanced AI Analysis." },
      { status: 403 }
    );
  }

  const downloadFilename =
    stored.focus === "hair-and-scalp"
      ? "Skinbeauty4u_Hair_Analysis_Report.pdf"
      : "Skinbeauty4u_Skin_Analysis_Report.pdf";
  const userImageBytes = await loadOwnedAnalysisImageBytes(sessionUser.id, stored);
  const pdfBuffer = generateOfficialStoredAnalysisPdf(
    stored,
    sessionUser.name || sessionUser.email,
    { userImageBytes }
  );
  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${downloadFilename}"`,
      "Cache-Control": "no-store",
      "X-Skinbeauty-Photo-Embedded":
        userImageBytes && userImageBytes.length > 0 ? "1" : "0",
    },
  });
}

/**
 * Authenticated fallback PDF renderer for stateless serverless environments (e.g. Vercel `/tmp` cold-start swaps):
 * strictly enforces session authentication, ownership, and tier authorization before embedding user image bytes.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  const stored = await findAnalysisForUser(sessionUser.id, id);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Invalid PDF generation payload." },
      { status: 400 }
    );
  }

  const snapshotRaw = formData.get("analysis_snapshot");
  let snapshot: StoredAnalysis | null = null;
  if (typeof snapshotRaw === "string" && snapshotRaw.trim()) {
    try {
      const parsed = JSON.parse(snapshotRaw) as StoredAnalysis;
      if (parsed && parsed.id === id && parsed.userId === sessionUser.id) {
        snapshot = parsed;
      }
    } catch {
      snapshot = null;
    }
  }

  const effectiveAnalysis = stored ?? snapshot;
  if (!effectiveAnalysis || effectiveAnalysis.userId !== sessionUser.id) {
    return NextResponse.json(
      { error: "Analysis record not found or access denied." },
      { status: 404 }
    );
  }

  if (!hasPdfAuthorization(effectiveAnalysis.tier, sessionUser)) {
    return NextResponse.json(
      { error: "Downloadable PDF reports are included with Advanced AI Analysis." },
      { status: 403 }
    );
  }

  let userImageBytes = stored
    ? await loadOwnedAnalysisImageBytes(sessionUser.id, stored)
    : null;

  if (!userImageBytes && effectiveAnalysis.imageRetained !== false) {
    const fileField = formData.get("user_image");
    if (fileField instanceof File && fileField.size > 0 && fileField.size <= 8 * 1024 * 1024) {
      if (fileField.type.startsWith("image/")) {
        userImageBytes = Buffer.from(await fileField.arrayBuffer());
      }
    }
  }

  const downloadFilename =
    effectiveAnalysis.focus === "hair-and-scalp"
      ? "Skinbeauty4u_Hair_Analysis_Report.pdf"
      : "Skinbeauty4u_Skin_Analysis_Report.pdf";
  const pdfBuffer = generateOfficialStoredAnalysisPdf(
    effectiveAnalysis,
    sessionUser.name || sessionUser.email,
    { userImageBytes }
  );
  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${downloadFilename}"`,
      "Cache-Control": "no-store",
      "X-Skinbeauty-Photo-Embedded":
        userImageBytes && userImageBytes.length > 0 ? "1" : "0",
    },
  });
}
