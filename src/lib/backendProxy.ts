import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth";

export function getFastApiBaseUrl(): string {
  return (process.env.FASTAPI_BACKEND_URL || "http://127.0.0.1:8000").replace(
    /\/+$/,
    ""
  );
}

export async function getForwardedAuthHeaders(): Promise<Record<string, string>> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return {};
  return {
    "x-skinbeauty-session": token,
    cookie: `${SESSION_COOKIE_NAME}=${token}`,
  };
}

export async function proxyJsonToFastApi(
  path: string,
  init: RequestInit = {}
): Promise<NextResponse> {
  const url = `${getFastApiBaseUrl()}${path}`;
  const authHeaders = await getForwardedAuthHeaders();
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        ...authHeaders,
        ...(init.headers as Record<string, string> | undefined),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });
    const text = await res.text();
    let parsed: unknown = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text };
    }
    return NextResponse.json(parsed, { status: res.status });
  } catch {
    return NextResponse.json(
      {
        error:
          "Python FastAPI AI backend is not running or unreachable at " +
          getFastApiBaseUrl(),
        code: "FASTAPI_UNREACHABLE",
      },
      { status: 503 }
    );
  }
}
