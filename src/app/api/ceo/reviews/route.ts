import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import { moderateCeoReview, requireCeoSession } from "@/lib/ceo/service";
import {
  fetchAllReviewsForAdmin,
  ReviewServiceError,
} from "@/lib/reviews/service";

export async function GET(request: Request) {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.code },
      { status: guard.status }
    );
  }

  const url = new URL(request.url);
  const statusParam = url.searchParams.get("status") ?? "all";
  const ratingParam = url.searchParams.get("rating") ?? "all";
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();

  try {
    const statusFilter =
      statusParam === "deleted" ? "deleted" : "all";
    const result = await fetchAllReviewsForAdmin(statusFilter);
    const ratingNum =
      ratingParam !== "all" ? Number.parseInt(ratingParam, 10) : NaN;
    const filtered = result.reviews.filter((r) => {
      if (Number.isInteger(ratingNum) && r.rating !== ratingNum) {
        return false;
      }
      if (q) {
        const hay = `${r.authorName} ${r.reviewText} ${r.id} ${r.userId} ${r.analysisId ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return NextResponse.json(
      { reviews: filtered, tableReady: result.tableReady, notice: result.notice },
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
      { error: "Unable to load customer reviews." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.code },
      { status: guard.status }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<{
    reviewId?: unknown;
    action?: unknown;
    reason?: unknown;
  }>(request, MAX_TEXT_JSON_BYTES);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error },
      { status: bodyResult.status }
    );
  }

  const reviewId =
    typeof bodyResult.data.reviewId === "string"
      ? bodyResult.data.reviewId.trim()
      : "";
  const action = bodyResult.data.action;
  const reason =
    typeof bodyResult.data.reason === "string" ? bodyResult.data.reason.trim() : undefined;

  if (!reviewId) {
    return NextResponse.json({ error: "reviewId is required." }, { status: 400 });
  }

  if (
    action !== "approve" &&
    action !== "reject" &&
    action !== "hide" &&
    action !== "restore" &&
    action !== "delete"
  ) {
    return NextResponse.json(
      { error: "action must be approve, reject, hide, restore, or delete." },
      { status: 400 }
    );
  }

  try {
    const result = await moderateCeoReview({
      actor: guard.user,
      reviewId,
      action,
      reason,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof ReviewServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "Unable to moderate review." },
      { status: 500 }
    );
  }
}
