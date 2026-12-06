import { NextResponse } from "next/server";
import { getFastApiBaseUrl, getForwardedAuthHeaders } from "@/lib/backendProxy";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const authHeaders = await getForwardedAuthHeaders();
    const res = await fetch(`${getFastApiBaseUrl()}/api/hair/analyze`, {
      method: "POST",
      headers: authHeaders,
      body: formData,
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });
    const payload = await res.json();
    return NextResponse.json(payload, { status: res.status });
  } catch {
    return NextResponse.json(
      {
        error: "Python FastAPI Hair Analysis service is unreachable.",
        code: "FASTAPI_UNREACHABLE",
      },
      { status: 503 }
    );
  }
}
