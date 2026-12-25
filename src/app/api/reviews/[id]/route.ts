import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { deleteReviewAsCeo, ReviewServiceError } from "@/lib/reviews";
import { getSupabaseConfig } from "@/lib/supabase/config";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: "Invalid review identifier.", code: "INVALID_ID" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const fallbackUser = getSupabaseConfig().configured
      ? null
      : await getSessionUser();

    const result = await deleteReviewAsCeo({
      reviewId: id,
      fallbackUser,
    });

    return NextResponse.json(
      { deleted: true, id: result.deletedId },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof ReviewServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      { error: "Unable to delete this review right now." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
