import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import { getSessionUser } from "@/lib/auth";
import {
  deleteOwnReviewForUser,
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
        message:
          "Your updated review has been saved and resubmitted for approval.",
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

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Please sign in to delete your review.", code: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  try {
    await deleteOwnReviewForUser(id);
    return NextResponse.json(
      { deleted: true, message: "Your review has been removed." },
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
      { error: "Unable to delete your review right now." },
      { status: 500 }
    );
  }
}
