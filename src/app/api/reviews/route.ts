import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  listReviewsOverview,
  ReviewServiceError,
  upsertReviewForAuthenticatedUser,
} from "@/lib/reviews";
import { getSupabaseConfig } from "@/lib/supabase/config";

export async function GET() {
  try {
    const fallbackUser = getSupabaseConfig().configured
      ? null
      : await getSessionUser();
    const overview = await listReviewsOverview(fallbackUser);
    return NextResponse.json(overview, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof ReviewServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      { error: "Unable to load community reviews right now." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

async function handleUpsert(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      rating?: unknown;
      reviewText?: unknown;
      review_text?: unknown;
    } | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid review request payload.", code: "INVALID_BODY" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const fallbackUser = getSupabaseConfig().configured
      ? null
      : await getSessionUser();

    const result = await upsertReviewForAuthenticatedUser({
      rating: body.rating,
      reviewText: body.reviewText !== undefined ? body.reviewText : body.review_text,
      fallbackUser,
    });

    return NextResponse.json(result, {
      status: result.action === "created" ? 201 : 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof ReviewServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      { error: "Unable to save your review right now." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(request: Request) {
  return handleUpsert(request);
}

export async function PUT(request: Request) {
  return handleUpsert(request);
}

export async function PATCH(request: Request) {
  return handleUpsert(request);
}
