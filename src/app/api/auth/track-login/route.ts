import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { recordSuccessfulLoginForUser } from "@/lib/users/tracking";

/**
 * Authenticated server endpoint called after successful sign-in or signup session issue.
 * Strictly binds to the verified server session — never trusts client-provided user IDs.
 */
export async function POST() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  const tracking = await recordSuccessfulLoginForUser(user);
  return NextResponse.json(
    {
      ok: true,
      userId: user.id,
      tracking,
    },
    { status: 200 }
  );
}
