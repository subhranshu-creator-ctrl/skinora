import { NextResponse } from "next/server";
import {
  createSessionToken,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import {
  isValidMemberId,
  looksLikeMemberIdInput,
} from "@/lib/memberId/generator";
import {
  findUserByEmail,
  findUserByMemberId,
  recordLocalUserLogin,
  toPublicUser,
} from "@/lib/serverStore";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      identifier?: unknown;
      email?: unknown;
      password?: unknown;
    };

    const rawIdentifier =
      typeof body.identifier === "string"
        ? body.identifier.trim()
        : typeof body.email === "string"
          ? body.email.trim()
          : "";
    const password = typeof body.password === "string" ? body.password : "";

    const isMemberId = looksLikeMemberIdInput(rawIdentifier);
    if (
      !password ||
      (!isMemberId && !EMAIL_PATTERN.test(rawIdentifier.toLowerCase())) ||
      (isMemberId && !isValidMemberId(rawIdentifier))
    ) {
      return NextResponse.json(
        { error: "Please enter a valid Email or Member ID and password." },
        { status: 400 }
      );
    }

    const stored = isMemberId
      ? await findUserByMemberId(rawIdentifier)
      : await findUserByEmail(rawIdentifier.toLowerCase());
    if (!stored || !verifyPassword(password, stored.passwordHash)) {
      return NextResponse.json(
        { error: "Invalid credentials." },
        { status: 401 }
      );
    }

    await recordLocalUserLogin(stored.id).catch(() => undefined);
    const user = toPublicUser(stored);
    const token = createSessionToken(user.id);
    const response = NextResponse.json({ user }, { status: 200 });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      getSessionCookieOptions(request.url)
    );
    return response;
  } catch {
    return NextResponse.json(
      { error: "Unable to sign in right now." },
      { status: 500 }
    );
  }
}
