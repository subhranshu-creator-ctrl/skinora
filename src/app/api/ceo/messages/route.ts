import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import {
  listCeoMessages,
  requireCeoSession,
  updateCeoMessage,
} from "@/lib/ceo/service";

export async function GET(request: Request) {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.code },
      { status: guard.status }
    );
  }

  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? undefined;
  const q = url.searchParams.get("q") ?? undefined;

  const data = await listCeoMessages({ status, q });
  return NextResponse.json(data, { status: 200 });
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
    id?: unknown;
    isRead?: unknown;
    responseStatus?: unknown;
    adminResponseNote?: unknown;
  }>(request, MAX_TEXT_JSON_BYTES);

  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error },
      { status: bodyResult.status }
    );
  }

  const id =
    typeof bodyResult.data.id === "string" ? bodyResult.data.id.trim() : "";
  const responseStatus = bodyResult.data.responseStatus;
  const isRead =
    typeof bodyResult.data.isRead === "boolean"
      ? bodyResult.data.isRead
      : true;
  const adminResponseNote =
    typeof bodyResult.data.adminResponseNote === "string"
      ? bodyResult.data.adminResponseNote
      : null;

  if (!id) {
    return NextResponse.json({ error: "Message id is required." }, { status: 400 });
  }
  if (
    responseStatus !== "new" &&
    responseStatus !== "in_progress" &&
    responseStatus !== "resolved" &&
    responseStatus !== "archived"
  ) {
    return NextResponse.json(
      { error: "Invalid responseStatus." },
      { status: 400 }
    );
  }

  try {
    const result = await updateCeoMessage({
      actor: guard.user,
      id,
      isRead,
      responseStatus,
      adminResponseNote,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Unable to update customer enquiry.";
    const status = msg.includes("NOT_FOUND") ? 404 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
