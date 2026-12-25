import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { sanitizeNextPath } from "@/lib/safeRedirect";
import { createClient } from "@/lib/supabase/server";
import { syncAuthUserToSupabaseTables } from "@/lib/users/supabaseSync";

async function syncCallbackLogin(supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>) {
  await Promise.resolve(supabase.rpc("record_successful_login")).catch(
    () => undefined
  );
  const { data: userRes } = await supabase.auth
    .getUser()
    .catch(() => ({ data: { user: null } }));
  if (userRes?.user) {
    await syncAuthUserToSupabaseTables(userRes.user, {
      recordLoginNow: true,
    }).catch(() => undefined);
  }
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const fallbackNext =
    type === "recovery" ? "/reset-password" : "/dashboard";
  const nextPath = sanitizeNextPath(searchParams.get("next"), fallbackNext);

  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.redirect(
      `${origin}/signin?error=${encodeURIComponent("Supabase is not configured.")}`
    );
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      await syncCallbackLogin(supabase);
      return NextResponse.redirect(`${origin}${nextPath}`);
    }
  }

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) {
      await syncCallbackLogin(supabase);
      return NextResponse.redirect(`${origin}${nextPath}`);
    }
  }

  if (type === "recovery") {
    return NextResponse.redirect(
      `${origin}/reset-password?error=${encodeURIComponent("expired_link")}`
    );
  }

  return NextResponse.redirect(
    `${origin}/signin?error=${encodeURIComponent(
      "Email verification link is invalid or has expired. Please sign in or request a new link."
    )}`
  );
}
