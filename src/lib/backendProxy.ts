import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  getVerifiedAccessToken,
  SESSION_COOKIE_NAME,
  signInternalProxyValue,
} from "@/lib/auth";
import { getSupabaseConfig } from "@/lib/supabase/config";

export function getFastApiBaseUrl(): string {
  return (process.env.FASTAPI_BACKEND_URL || "http://127.0.0.1:8000").replace(
    /\/+$/,
    ""
  );
}

export async function getForwardedAuthHeaders(options?: {
  creditAuthority?: "nextjs-supabase";
}): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  const accessToken = await getVerifiedAccessToken();
  if (accessToken) {
    if (getSupabaseConfig().configured) {
      headers.authorization = `Bearer ${accessToken}`;
      headers["x-supabase-access-token"] = accessToken;
    } else {
      headers["x-skinbeauty-session"] = accessToken;
    }
  }

  const cookieStore = await cookies();
  const legacyToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (legacyToken) {
    headers["x-skinbeauty-session"] = legacyToken;
    headers.cookie = `${SESSION_COOKIE_NAME}=${legacyToken}`;
  }

  if (options?.creditAuthority === "nextjs-supabase") {
    const authority = "nextjs-supabase";
    headers["x-skinbeauty-credit-authority"] = authority;
    headers["x-skinbeauty-credit-sig"] = signInternalProxyValue(authority);
  }
  return headers;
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
