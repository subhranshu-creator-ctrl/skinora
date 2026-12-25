import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  MAX_TEXT_JSON_BYTES,
  readJsonBodyWithLimit,
} from "@/lib/ai/security";
import { getSessionUser } from "@/lib/auth";
import { sendMemberRegistrationEmail } from "@/lib/memberId/email";
import {
  createServiceRoleSupabaseClient,
  ensureMemberIdForAuthenticatedUser,
} from "@/lib/memberId/service";
import { getSupabaseConfig } from "@/lib/supabase/config";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Post-signup server confirmation endpoint:
 * - Confirms the account exists in backend Auth & retrieves its unique `SB4U-XXXXXX` Member ID
 * - Sends the welcome email cleanly if email transport is configured (honest status otherwise)
 */
export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rate = checkRateLimit(`auth:complete-reg:${ip}`, 12, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many registration completion requests." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<{ userId?: unknown }>(
    request,
    MAX_TEXT_JSON_BYTES
  );
  const requestedUserId =
    bodyResult.ok && typeof bodyResult.data.userId === "string"
      ? bodyResult.data.userId.trim()
      : "";

  // Path 1: Authenticated session already established (email confirmation disabled or local mode)
  const sessionUser = await getSessionUser();
  if (sessionUser) {
    const ensured = await ensureMemberIdForAuthenticatedUser({
      userId: sessionUser.id,
      email: sessionUser.email,
      fullName: sessionUser.name,
    });
    const memberId = sessionUser.memberId ?? ensured.memberId;

    const emailDelivery = memberId
      ? await sendMemberRegistrationEmail({
          toEmail: sessionUser.email,
          fullName: sessionUser.name,
          memberId,
        })
      : {
          sent: false,
          configured: false,
          provider: null,
          message:
            "Registration email delivery requires a provisioned Member ID and mail server configuration.",
        };

    return NextResponse.json(
      {
        confirmed: true,
        hasSession: true,
        memberId,
        name: sessionUser.name,
        email: sessionUser.email,
        emailDelivery,
      },
      { status: 200 }
    );
  }

  // Path 2: Supabase email confirmation enabled (no browser session yet, verify recent creation via service role)
  if (getSupabaseConfig().configured && UUID_PATTERN.test(requestedUserId)) {
    const serviceClient = createServiceRoleSupabaseClient();
    if (serviceClient) {
      try {
        const { data: adminUserRes, error: adminErr } =
          await serviceClient.auth.admin.getUserById(requestedUserId);
        const createdUser = adminUserRes?.user;
        if (!adminErr && createdUser && createdUser.email) {
          const createdMs = new Date(createdUser.created_at).getTime();
          const isFreshSignup =
            Number.isFinite(createdMs) && Date.now() - createdMs <= 10 * 60_000;

          if (isFreshSignup) {
            const fullName =
              typeof createdUser.user_metadata?.full_name === "string" &&
              createdUser.user_metadata.full_name.trim()
                ? createdUser.user_metadata.full_name.trim()
                : createdUser.email.split("@")[0] || "Member";

            const ensured = await ensureMemberIdForAuthenticatedUser({
              userId: createdUser.id,
              email: createdUser.email,
              fullName,
            });

            const emailDelivery = ensured.memberId
              ? await sendMemberRegistrationEmail({
                  toEmail: createdUser.email,
                  fullName,
                  memberId: ensured.memberId,
                })
              : {
                  sent: false,
                  configured: false,
                  provider: null,
                  message:
                    "Member ID generation requires applying the latest Supabase Member ID migration.",
                };

            return NextResponse.json(
              {
                confirmed: true,
                hasSession: false,
                memberId: ensured.memberId,
                name: fullName,
                email: createdUser.email,
                emailDelivery,
              },
              { status: 200 }
            );
          }
        }
      } catch {
        // Fall through cleanly
      }
    }
  }

  return NextResponse.json(
    {
      error: "Authentication required or registration verification unavailable.",
      code: "UNAUTHORIZED",
    },
    { status: 401 }
  );
}
