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
  ensureSupabaseUserRecord,
  findUserByEmail,
  findUserByMemberId,
  recordLocalUserLogin,
  toPublicUser,
} from "@/lib/serverStore";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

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

    if (getSupabaseConfig().configured) {
      const supabase = await createClient();
      if (!supabase) {
        return NextResponse.json(
          { error: "Supabase authentication client is unavailable." },
          { status: 503 }
        );
      }

      const memberUser = isMemberId
        ? await findUserByMemberId(rawIdentifier)
        : null;
      const emailToSignIn = isMemberId
        ? memberUser?.email?.toLowerCase() ?? ""
        : rawIdentifier.toLowerCase();

      if (!emailToSignIn) {
        return NextResponse.json(
          { error: "Invalid credentials." },
          { status: 401 }
        );
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailToSignIn,
        password,
      });

      if (error || !data.user) {
        return NextResponse.json(
          { error: error?.message || "Invalid credentials." },
          { status: 401 }
        );
      }

      const metaName =
        typeof data.user.user_metadata?.full_name === "string"
          ? data.user.user_metadata.full_name
          : typeof data.user.user_metadata?.name === "string"
            ? data.user.user_metadata.name
            : emailToSignIn.split("@")[0] ?? "Member";

      const user = await ensureSupabaseUserRecord({
        id: data.user.id,
        email: data.user.email ?? emailToSignIn,
        name: metaName,
        gender:
          data.user.user_metadata?.gender === "male" ||
          data.user.user_metadata?.gender === "female"
            ? data.user.user_metadata.gender
            : undefined,
        emailVerified: Boolean(
          data.user.email_confirmed_at || data.user.confirmed_at
        ),
      });
      return NextResponse.json({ user }, { status: 200 });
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
