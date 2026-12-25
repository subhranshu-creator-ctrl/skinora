import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import {
  listCeoUsers,
  requireCeoSession,
  updateCeoUserAccountStatus,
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
  const q = url.searchParams.get("q") ?? undefined;
  const plan = url.searchParams.get("plan") ?? undefined;
  const status = url.searchParams.get("status") ?? undefined;
  const regDate = url.searchParams.get("regDate") ?? undefined;
  const page = Number(url.searchParams.get("page") ?? "1") || 1;
  const pageSize = Number(url.searchParams.get("pageSize") ?? "25") || 25;

  const result = await listCeoUsers({ q, plan, status, regDate, page, pageSize });
  return NextResponse.json(result, { status: 200 });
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
    userId?: unknown;
    accountStatus?: unknown;
    reason?: unknown;
  }>(request, MAX_TEXT_JSON_BYTES);

  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      { status: bodyResult.status }
    );
  }

  const targetUserId =
    typeof bodyResult.data.userId === "string"
      ? bodyResult.data.userId.trim()
      : "";
  const accountStatus = bodyResult.data.accountStatus;
  const reason =
    typeof bodyResult.data.reason === "string" ? bodyResult.data.reason.trim() : "";

  if (!targetUserId) {
    return NextResponse.json(
      { error: "Target userId is required." },
      { status: 400 }
    );
  }
  if (accountStatus !== "active" && accountStatus !== "suspended") {
    return NextResponse.json(
      { error: "accountStatus must be 'active' or 'suspended'." },
      { status: 400 }
    );
  }
  if (!reason) {
    return NextResponse.json(
      { error: "Please provide a reason for updating account status." },
      { status: 400 }
    );
  }

  try {
    const updated = await updateCeoUserAccountStatus({
      actor: guard.user,
      targetUserId,
      accountStatus,
      reason,
    });
    return NextResponse.json(updated, { status: 200 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to update user status.";
    const status = msg.includes("NOT_FOUND")
      ? 404
      : msg.includes("CANNOT_SUSPEND_CEO")
        ? 400
        : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
