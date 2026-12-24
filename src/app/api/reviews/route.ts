import { NextResponse } from "next/server";
import { getClientIp, MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import { checkRateLimit } from "@/lib/ai/security";
import { getSessionUser } from "@/lib/auth";
import {
  encodeInvitationCookie,
  getInvitationCookieOptions,
  markReviewInvitationSubmittedForUser,
  REVIEW_INVITATION_COOKIE,
} from "@/lib/reviews/invitations";
import {
  createPublishedReviewForUser,
  fetchPublicReviewsPayload,
  ReviewServiceError,
} from "@/lib/reviews/service";

export async function GET() {
  try {
    const sessionUser = await getSessionUser();
    const payload = await fetchPublicReviewsPayload(sessionUser?.id ?? null);
    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof ReviewServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "Unable to load customer reviews right now." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Please sign in to submit a review.", code: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`reviews:submit:${sessionUser.id}:${ip}`, 8, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many review requests right now. Please wait a minute and try again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<{
    rating?: unknown;
    reviewText?: unknown;
  }>(request, MAX_TEXT_JSON_BYTES);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      { status: bodyResult.status }
    );
  }

  try {
    const review = await createPublishedReviewForUser({
      rating: bodyResult.data.rating,
      reviewText: bodyResult.data.reviewText,
    });
    await markReviewInvitationSubmittedForUser(sessionUser.id);
    const response = NextResponse.json(
      {
        review,
        message:
          review.status === "approved"
            ? "Thank you for sharing your experience! Your review is now live."
            : "Thank you for sharing your experience! Your review has been saved.",
      },
      { status: 201 }
    );
    response.cookies.set(
      REVIEW_INVITATION_COOKIE,
      encodeInvitationCookie(sessionUser.id, "submitted", null),
      getInvitationCookieOptions()
    );
    return response;
  } catch (err) {
    if (err instanceof ReviewServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "Unable to submit your review right now." },
      { status: 500 }
    );
  }
}
