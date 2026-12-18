import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getFastApiBaseUrl, getForwardedAuthHeaders } from "@/lib/backendProxy";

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

    if (!res.ok) {
      const text = await res.text();
      return new NextResponse(text || JSON.stringify({ error: "PDF generation failed." }), {
        status: res.status,
        headers: { "Content-Type": "application/json" },
      });
    }

    const arrayBuffer = await res.arrayBuffer();
    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition":
          res.headers.get("content-disposition") ||
          `attachment; filename="skinbeauty-skin-report-${id.slice(0, 8)}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "PDF export service unavailable." },
      { status: 503 }
    );
  }
}
