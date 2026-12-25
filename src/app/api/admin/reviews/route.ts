import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  fetchAllReviewsForAdmin,
  ReviewServiceError,
  type ReviewStatus,
} from "@/lib/reviews/service";

const VALID_FILTERS = new Set<ReviewStatus | "all">([
  "all",
  "published",
  "pending",
  "approved",
  "rejected",
  "deleted",
]);

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  if (!user.isFounder && !user.isCeo) {
    return NextResponse.json(
      { error: "Authorized administrator privileges required." },
      { status: 403 }
    );
  }

  const url = new URL(request.url);
  const rawStatus = url.searchParams.get("status") ?? "all";
  const statusFilter: ReviewStatus | "all" = VALID_FILTERS.has(
    rawStatus as ReviewStatus | "all"
  )
    ? (rawStatus as ReviewStatus | "all")
    : "all";

  try {
    const data = await fetchAllReviewsForAdmin(statusFilter);
    return NextResponse.json(data, {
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
