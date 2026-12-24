import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import {
  adjustCeoUserCredits,
  listCeoCreditLedger,
  listCeoUsers,
  requireCeoSession,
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
  const limit = Number(url.searchParams.get("limit") ?? "150") || 150;

  const [usersRes, ledgerRes] = await Promise.all([
    listCeoUsers({ page: 1, pageSize: 200 }),
    listCeoCreditLedger(limit),
  ]);

  const failedTransactions = ledgerRes.transactions.filter(
    (tx) => tx.status === "failed" || tx.status === "released"
  );

  return NextResponse.json(
    {
      source: ledgerRes.source,
      accounts: usersRes.users,
      transactions: ledgerRes.transactions,
      failedOrReleased: failedTransactions,
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.code },
      { status: guard.status }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<{
    targetUserId?: unknown;
    creditTier?: unknown;
    action?: unknown;
    amount?: unknown;
    reason?: unknown;
    idempotencyKey?: unknown;
  }>(request, MAX_TEXT_JSON_BYTES);

  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      { status: bodyResult.status }
    );
  }

  const targetUserId =
    typeof bodyResult.data.targetUserId === "string"
      ? bodyResult.data.targetUserId.trim()
      : "";
  const creditTier = bodyResult.data.creditTier;
  const action = bodyResult.data.action;
  const amount = Number(bodyResult.data.amount);
  const reason =
    typeof bodyResult.data.reason === "string" ? bodyResult.data.reason.trim() : "";
  const idempotencyKey =
    typeof bodyResult.data.idempotencyKey === "string"
      ? bodyResult.data.idempotencyKey.trim()
      : null;

  if (!targetUserId) {
    return NextResponse.json(
      { error: "Target user ID is required." },
      { status: 400 }
    );
  }
  if (creditTier !== "basic" && creditTier !== "advanced") {
    return NextResponse.json(
      { error: "creditTier must be 'basic' or 'advanced'." },
      { status: 400 }
    );
  }
  if (action !== "add" && action !== "deduct" && action !== "refund") {
    return NextResponse.json(
      { error: "action must be 'add', 'deduct', or 'refund'." },
      { status: 400 }
    );
  }
  if (!Number.isInteger(amount) || amount <= 0 || amount > 500) {
    return NextResponse.json(
      { error: "amount must be an integer between 1 and 500." },
      { status: 400 }
    );
  }
  if (!reason) {
    return NextResponse.json(
      { error: "A written reason is required for every credit adjustment." },
      { status: 400 }
    );
  }

  try {
    const result = await adjustCeoUserCredits({
      actor: guard.user,
      targetUserId,
      creditTier,
      action,
      amount,
      reason,
      idempotencyKey,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unable to adjust credits.";
    const status = message.includes("INSUFFICIENT")
      ? 409
      : message.includes("NOT_FOUND")
        ? 404
        : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
