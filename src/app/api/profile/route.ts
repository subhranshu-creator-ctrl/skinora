import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import { getSessionUser } from "@/lib/auth";
import {
  ProfileValidationError,
  updateAuthenticatedUserProfile,
} from "@/lib/profile/service";
import { getWhatsAppDeliveryStatus } from "@/lib/whatsapp/service";

const FORBIDDEN_PRIVILEGE_KEYS = [
  "userId",
  "targetUserId",
  "id",
  "memberId",
  "member_id",
  "role",
  "isCeo",
  "isFounder",
  "unlimitedAccess",
  "plan",
  "basicCredits",
  "advancedCredits",
  "accountStatus",
  "whatsappVerified",
] as const;

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  return NextResponse.json(
    {
      user,
      whatsappIntegration: getWhatsAppDeliveryStatus(),
    },
    { status: 200 }
  );
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  if (user.accountStatus === "suspended") {
    return NextResponse.json(
      { error: "Your account is currently suspended.", code: "ACCOUNT_SUSPENDED" },
      { status: 403 }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<Record<string, unknown>>(
    request,
    MAX_TEXT_JSON_BYTES
  );
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      { status: bodyResult.status }
    );
  }

  const body = bodyResult.data;
  for (const key of FORBIDDEN_PRIVILEGE_KEYS) {
    if (key in body && body[key] !== undefined) {
      return NextResponse.json(
        {
          error:
            "Account role, verification status, credits, and subscription privileges cannot be modified through profile editing.",
          code: "FORBIDDEN_PRIVILEGE_MODIFICATION",
        },
        { status: 403 }
      );
    }
  }

  const fullName =
    typeof body.fullName === "string" ? body.fullName : user.name;
  const email = typeof body.email === "string" ? body.email : user.email;
  const gender = "gender" in body ? body.gender : undefined;
  const whatsappNumber =
    typeof body.whatsappNumber === "string" ? body.whatsappNumber : null;
  const countryCodeHint =
    typeof body.countryCodeHint === "string" ? body.countryCodeHint : null;
  const preferredReportDelivery =
    typeof body.preferredReportDelivery === "string"
      ? body.preferredReportDelivery
      : user.preferredReportDelivery ?? "email";

  try {
    const result = await updateAuthenticatedUserProfile({
      user,
      fullName,
      email,
      gender,
      whatsappNumber,
      countryCodeHint,
      preferredReportDelivery,
    });
    return NextResponse.json(
      {
        user: result.user,
        emailChanged: result.emailChanged,
        whatsappIntegration: getWhatsAppDeliveryStatus(),
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof ProfileValidationError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "Unable to update your profile right now." },
      { status: 500 }
    );
  }
}
