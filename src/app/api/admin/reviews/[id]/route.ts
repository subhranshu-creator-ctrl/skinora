import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import { getSessionUser } from "@/lib/auth";
import {
  deleteReviewAsAdmin,
  moderateReviewAsAdmin,
  ReviewServiceError,
} from "@/lib/reviews/service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  if (!user.isFounder && !user.isCeo) {
    return NextResponse.json(
      { error: "Only authorized administrators may approve or reject reviews." },
      { status: 403 }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<{ status?: unknown }>(
    request,
    MAX_TEXT_JSON_BYTES
  );
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      { status: bodyResult.status }
    );
  }

  const nextStatus = bodyResult.data.status;
  if (nextStatus !== "approved" && nextStatus !== "rejected") {
    return NextResponse.json(
      { error: "Status must be either 'approved' or 'rejected'." },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  try {
    const review = await moderateReviewAsAdmin(id, nextStatus);
    return NextResponse.json({ review }, { status: 200 });
  } catch (err) {
    if (err instanceof ReviewServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "Unable to moderate review right now." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  if (!user.isFounder && !user.isCeo) {
    return NextResponse.json(
      { error: "Only authorized administrators may delete reviews." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  try {
    await deleteReviewAsAdmin(id);
    return NextResponse.json({ deleted: true }, { status: 200 });
  } catch (err) {
    if (err instanceof ReviewServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "Unable to delete review right now." },
      { status: 500 }
    );
  }
}
