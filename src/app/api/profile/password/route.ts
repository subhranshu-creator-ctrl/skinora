import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import { getSessionUser } from "@/lib/auth";
import {
  changeAuthenticatedUserPassword,
  ProfileValidationError,
} from "@/lib/profile/service";

export async function POST(request: Request) {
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

  const bodyResult = await readJsonBodyWithLimit<{
    currentPassword?: unknown;
    newPassword?: unknown;
    confirmPassword?: unknown;
  }>(request, MAX_TEXT_JSON_BYTES);

  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      { status: bodyResult.status }
    );
  }

  const currentPassword =
    typeof bodyResult.data.currentPassword === "string"
      ? bodyResult.data.currentPassword
      : "";
  const newPassword =
    typeof bodyResult.data.newPassword === "string"
      ? bodyResult.data.newPassword
      : "";
  const confirmPassword =
    typeof bodyResult.data.confirmPassword === "string"
      ? bodyResult.data.confirmPassword
      : "";

  try {
    await changeAuthenticatedUserPassword({
      user,
      currentPassword,
      newPassword,
      confirmPassword,
    });
    return NextResponse.json(
      {
        ok: true,
        message:
          "Your password has been updated securely. Your active session remains signed in.",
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
      { error: "Unable to change your password right now." },
      { status: 500 }
    );
  }
}
