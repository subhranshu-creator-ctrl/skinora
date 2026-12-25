import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import { getSessionUser } from "@/lib/auth";
import { requireCeoSession } from "@/lib/ceo/service";
import {
  deleteReviewAsAdmin,
  ReviewServiceError,
  updateOwnReviewForUser,
} from "@/lib/reviews/service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Please sign in to edit your review.", code: "UNAUTHORIZED" },
      { status: 401 }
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

  const { id } = await context.params;
  try {
    const review = await updateOwnReviewForUser(id, {
      rating: bodyResult.data.rating,
      reviewText: bodyResult.data.reviewText,
    });
    return NextResponse.json(
      {
        review,
        message: "Your updated review has been published.",
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof ReviewServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "Unable to update your review right now." },
      { status: 500 }
    );
  }
}

/**
 * Deletion is restricted strictly to authorized CEO accounts.
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      {
        error:
          guard.status === 401
            ? "Authentication required."
            : "Only authorized CEO accounts can delete reviews.",
        code: guard.code,
      },
      { status: guard.status }
    );
  }

  const { id } = await context.params;
  try {
    await deleteReviewAsAdmin(id, "Deleted by authorized CEO");
    return NextResponse.json(
      { deleted: true, message: "Review deleted by CEO authorization." },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof ReviewServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "Unable to delete this review right now." },
      { status: 500 }
    );
  }
}
