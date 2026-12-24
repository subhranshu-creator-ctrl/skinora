import { NextResponse } from "next/server";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import { recordCeoAuditEvent } from "@/lib/ceo/service";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
  const currentUser = await getSessionUser().catch(() => null);
  if (currentUser?.isCeo && currentUser.role === "ceo") {
    await recordCeoAuditEvent({
      actor: currentUser,
      actionType: "ceo_logout",
      targetType: "session",
      targetId: currentUser.id,
      reason: "CEO signed out cleanly",
    }).catch(() => undefined);
  }

  const supabase = await createClient();
  if (supabase) {
    await supabase.auth.signOut();
  }

  const response = NextResponse.json({ ok: true }, { status: 200 });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
