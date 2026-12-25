import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  MAX_TEXT_JSON_BYTES,
  readJsonBodyWithLimit,
} from "@/lib/ai/security";
import {
  createSessionToken,
  getSessionCookieOptions,
  getSessionUser,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import {
  isValidMemberId,
  looksLikeMemberIdInput,
  normalizeMemberId,
} from "@/lib/memberId/generator";
import { resolveEmailByMemberIdForAuth } from "@/lib/memberId/service";
import {
  findUserByEmail,
  findUserByMemberId,
  recordLocalUserLogin,
  toPublicUser,
} from "@/lib/serverStore";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { recordSuccessfulLoginForUser } from "@/lib/users/tracking";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_LOGIN_ERROR =
  "Invalid credentials. Please check your Email / Member ID and password and try again.";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipRate = checkRateLimit(`auth:login:ip:${ip}`, 15, 60_000);
  if (!ipRate.allowed) {
    return NextResponse.json(
      {
        error: "Too many login attempts right now. Please wait a moment and try again.",
        code: "RATE_LIMITED",
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipRate.retryAfterSeconds) },
      }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<{
    identifier?: unknown;
    email?: unknown;
    password?: unknown;
  }>(request, MAX_TEXT_JSON_BYTES);

  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      { status: bodyResult.status }
    );
  }

  const rawIdentifier =
    typeof bodyResult.data.identifier === "string"
      ? bodyResult.data.identifier.trim()
      : typeof bodyResult.data.email === "string"
        ? bodyResult.data.email.trim()
        : "";
  const password =
    typeof bodyResult.data.password === "string" ? bodyResult.data.password : "";

  if (!rawIdentifier || !password) {
    return NextResponse.json(
      {
        error: "Please enter your Email Address or Skinbeauty4u Member ID and password.",
        code: "MISSING_CREDENTIALS",
      },
      { status: 400 }
    );
  }

  const idKey = rawIdentifier.toLowerCase().slice(0, 80);
  const idRate = checkRateLimit(`auth:login:acct:${ip}:${idKey}`, 8, 60_000);
  if (!idRate.allowed) {
    return NextResponse.json(
      {
        error: "Too many login attempts for this account. Please wait a minute and try again.",
        code: "RATE_LIMITED",
      },
      {
        status: 429,
        headers: { "Retry-After": String(idRate.retryAfterSeconds) },
      }
    );
  }

  const isMemberId = looksLikeMemberIdInput(rawIdentifier);
  if (isMemberId && !isValidMemberId(rawIdentifier)) {
    return NextResponse.json(
      { error: GENERIC_LOGIN_ERROR, code: "INVALID_CREDENTIALS" },
      { status: 401 }
    );
  }

  const emailCandidate = rawIdentifier.toLowerCase();
  if (!isMemberId && !EMAIL_PATTERN.test(emailCandidate)) {
    return NextResponse.json(
      {
        error: "Enter a valid email address or Skinbeauty4u Member ID (SB4U-XXXXXX).",
        code: "INVALID_IDENTIFIER_FORMAT",
      },
      { status: 400 }
    );
  }

  let resolvedEmail = emailCandidate;
  if (isMemberId) {
    const lookup = await resolveEmailByMemberIdForAuth(
      normalizeMemberId(rawIdentifier)
    );
    if (!lookup.ok) {
      if (lookup.reason === "service_unconfigured") {
        return NextResponse.json(
          {
            error:
              "Member ID login lookup requires server configuration (SUPABASE_SERVICE_ROLE_KEY). Please sign in with your email address or contact support.",
            code: "MEMBER_LOGIN_UNCONFIGURED",
          },
          { status: 503 }
        );
      }
      return NextResponse.json(
        { error: GENERIC_LOGIN_ERROR, code: "INVALID_CREDENTIALS" },
        { status: 401 }
      );
    }
    resolvedEmail = lookup.email;
  }

  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (!supabase) {
        return NextResponse.json(
          { error: "Authentication service unavailable.", code: "SUPABASE_UNAVAILABLE" },
          { status: 503 }
        );
      }

      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: resolvedEmail,
        password,
      });

      if (signInError || !data.session || !data.user) {
        const rawMsg = (signInError?.message || "").toLowerCase();
        if (rawMsg.includes("email not confirmed")) {
          return NextResponse.json(
            {
              error:
                "Please verify your email address using the confirmation link sent to your inbox before signing in.",
              code: "EMAIL_NOT_CONFIRMED",
              allowResendEmail: !isMemberId ? resolvedEmail : undefined,
            },
            { status: 401 }
          );
        }
        return NextResponse.json(
          { error: GENERIC_LOGIN_ERROR, code: "INVALID_CREDENTIALS" },
          { status: 401 }
        );
      }

      const sessionUser = await getSessionUser();
      if (sessionUser) {
        await recordSuccessfulLoginForUser(sessionUser, supabase).catch(
          () => undefined
        );
      }

      return NextResponse.json(
        { ok: true, user: sessionUser },
        { status: 200 }
      );
    } catch {
      return NextResponse.json(
        { error: "Unable to complete sign-in right now." },
        { status: 500 }
      );
    }
  }

  // Offline / automated test fallback
  const stored = isMemberId
    ? await findUserByMemberId(rawIdentifier)
    : await findUserByEmail(resolvedEmail);

  if (!stored || !verifyPassword(password, stored.passwordHash)) {
    return NextResponse.json(
      { error: GENERIC_LOGIN_ERROR, code: "INVALID_CREDENTIALS" },
      { status: 401 }
    );
  }

  await recordLocalUserLogin(stored.id).catch(() => undefined);
  const user = toPublicUser(stored);
  const token = createSessionToken(user.id);
  const response = NextResponse.json({ ok: true, user }, { status: 200 });
  response.cookies.set(
    SESSION_COOKIE_NAME,
    token,
    getSessionCookieOptions(request.url)
  );
  return response;
}
