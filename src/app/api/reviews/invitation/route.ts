import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import { getSessionUser } from "@/lib/auth";
import {
  dismissReviewInvitationForUser,
  encodeInvitationCookie,
  getInvitationCookieOptions,
  REVIEW_INVITATION_COOKIE,
} from "@/lib/reviews/invitations";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<{ action?: unknown }>(
    request,
    MAX_TEXT_JSON_BYTES
  );
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error },
      { status: bodyResult.status }
    );
  }

  if (bodyResult.data.action !== "dismiss") {
    return NextResponse.json(
      { error: "Unsupported invitation action." },
      { status: 400 }
    );
  }

  await dismissReviewInvitationForUser(user.id);

  const response = NextResponse.json({ status: "dismissed" }, { status: 200 });
  response.cookies.set(
    REVIEW_INVITATION_COOKIE,
    encodeInvitationCookie(user.id, "dismissed", null),
    getInvitationCookieOptions()
  );
  return response;
}
