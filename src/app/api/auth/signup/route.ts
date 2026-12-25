import { NextResponse } from "next/server";
import {
  createSessionToken,
  getSessionCookieOptions,
  hashPassword,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { sendMemberRegistrationEmail } from "@/lib/memberId/email";
import { normalizeUserGender } from "@/lib/memberId/gender";
import { createFreePlanUser } from "@/lib/serverStore";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: unknown;
      email?: unknown;
      gender?: unknown;
      password?: unknown;
    };

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const gender = normalizeUserGender(body.gender);
    const password = typeof body.password === "string" ? body.password : "";

    if (name.length < 2) {
      return NextResponse.json(
        { error: "Please enter your full name (at least 2 characters)." },
        { status: 400 }
      );
    }

    if (!EMAIL_PATTERN.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    if (!gender) {
      return NextResponse.json(
        {
          error: "Please select your gender (Male or Female).",
          code: "INVALID_GENDER",
        },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    const passwordHash = hashPassword(password);
    const user = await createFreePlanUser({
      name,
      email,
      gender,
      passwordHash,
    });

    const emailDelivery = user.memberId
      ? await sendMemberRegistrationEmail({
          toEmail: user.email,
          fullName: user.name,
          memberId: user.memberId,
        })
      : {
          sent: false,
          configured: false,
          provider: null,
          message: "Member ID welcome email not configured.",
        };

    const token = createSessionToken(user.id);
    const response = NextResponse.json(
      { user, memberId: user.memberId ?? null, emailDelivery },
      { status: 201 }
    );
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      getSessionCookieOptions(request.url)
    );
    return response;
  } catch (error) {
    if (error instanceof Error && error.message === "EMAIL_EXISTS") {
      return NextResponse.json(
        { error: "An account with this email already exists. Please sign in." },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Unable to complete registration right now." },
      { status: 500 }
    );
  }
}
