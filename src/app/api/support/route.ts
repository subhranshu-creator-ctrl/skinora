import { NextResponse } from "next/server";
import {
  getClientIp,
  MAX_TEXT_JSON_BYTES,
  readJsonBodyWithLimit,
} from "@/lib/ai/security";
import { getSessionUser } from "@/lib/auth";
import {
  processSupportEnquiry,
  type SupportRequestPayload,
} from "@/lib/support/service";

function noStoreJson(
  body: unknown,
  status: number,
  extraHeaders?: Record<string, string>
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export async function POST(request: Request) {
  const bodyResult = await readJsonBodyWithLimit<SupportRequestPayload>(
    request,
    MAX_TEXT_JSON_BYTES
  );
  if (!bodyResult.ok) {
    return noStoreJson(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      bodyResult.status
    );
  }

  let userId: string | null = null;
  try {
    const sessionUser = await getSessionUser();
    userId = sessionUser?.id ?? null;
  } catch {
    // Support guest enquiries cleanly even if auth lookup is unavailable
    userId = null;
  }

  const ip = getClientIp(request);
  const result = await processSupportEnquiry(bodyResult.data, {
    ip,
    userId,
  });

  return noStoreJson(result.body, result.status, result.headers);
}
