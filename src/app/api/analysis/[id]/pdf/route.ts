import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getFastApiBaseUrl, getForwardedAuthHeaders } from "@/lib/backendProxy";
import { generateOfficialStoredAnalysisPdf } from "@/lib/officialPdf";
import {
  findAnalysisForUser,
  loadOwnedAnalysisImageBytes,
} from "@/lib/serverStore";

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
            `attachment; filename="skinbeauty-assessment-report-${id.slice(0, 8)}.pdf"`,
          "Cache-Control": "no-store",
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

  const stored = await findAnalysisForUser(sessionUser.id, id);
  if (!stored) {
    return NextResponse.json(
      { error: "Analysis record not found or access denied." },
      { status: 404 }
    );
  }

  const authorizedForPdf =
    stored.tier === "advanced" ||
    sessionUser.unlimitedAccess ||
    sessionUser.plan === "founder" ||
    sessionUser.plan === "premium";

  if (!authorizedForPdf) {
    return NextResponse.json(
      { error: "Downloadable PDF reports are included with Advanced AI Analysis." },
      { status: 403 }
    );
  }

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
      "Content-Disposition": `attachment; filename="skinbeauty-assessment-report-${id.slice(0, 8)}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
