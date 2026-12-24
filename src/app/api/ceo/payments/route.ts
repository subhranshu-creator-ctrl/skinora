import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import {
  listCeoPaymentsAndSubscriptions,
  requireCeoSession,
  updateCeoPaymentStatus,
  updateCeoUserSubscription,
} from "@/lib/ceo/service";
import type { SubscriptionPlanId } from "@/lib/serverStore";

export async function GET() {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.code },
      { status: guard.status }
    );
  }

  const data = await listCeoPaymentsAndSubscriptions();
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
    type?: unknown;
    paymentId?: unknown;
    verificationStatus?: unknown;
    notes?: unknown;
    targetUserId?: unknown;
    planId?: unknown;
    subscriptionStatus?: unknown;
    reason?: unknown;
  }>(request, MAX_TEXT_JSON_BYTES);

  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error },
      { status: bodyResult.status }
    );
  }

  const { type } = bodyResult.data;

  try {
    if (type === "payment") {
      const paymentId =
        typeof bodyResult.data.paymentId === "string"
          ? bodyResult.data.paymentId.trim()
          : "";
      const verificationStatus = bodyResult.data.verificationStatus;
      const notes =
        typeof bodyResult.data.notes === "string" ? bodyResult.data.notes : null;

      if (!paymentId) {
        return NextResponse.json({ error: "paymentId is required." }, { status: 400 });
      }
      if (
        verificationStatus !== "pending_manual_verification" &&
        verificationStatus !== "verified" &&
        verificationStatus !== "failed" &&
        verificationStatus !== "refunded"
      ) {
        return NextResponse.json(
          { error: "Invalid verificationStatus." },
          { status: 400 }
        );
      }

      const res = await updateCeoPaymentStatus({
        actor: guard.user,
        paymentId,
        verificationStatus,
        notes,
      });
      return NextResponse.json(res, { status: 200 });
    }

    if (type === "subscription") {
      const targetUserId =
        typeof bodyResult.data.targetUserId === "string"
          ? bodyResult.data.targetUserId.trim()
          : "";
      const planId = bodyResult.data.planId as SubscriptionPlanId;
      const status = bodyResult.data.subscriptionStatus;
      const reason =
        typeof bodyResult.data.reason === "string"
          ? bodyResult.data.reason
          : undefined;

      if (!targetUserId) {
        return NextResponse.json(
          { error: "targetUserId is required." },
          { status: 400 }
        );
      }
      if (
        planId !== "free" &&
        planId !== "starter" &&
        planId !== "progress" &&
        planId !== "premium" &&
        planId !== "founder"
      ) {
        return NextResponse.json({ error: "Invalid planId." }, { status: 400 });
      }
      if (
        status !== "active" &&
        status !== "trialing" &&
        status !== "past_due" &&
        status !== "cancelled" &&
        status !== "expired"
      ) {
        return NextResponse.json(
          { error: "Invalid subscriptionStatus." },
          { status: 400 }
        );
      }

      const res = await updateCeoUserSubscription({
        actor: guard.user,
        targetUserId,
        planId,
        status,
        reason,
      });
      return NextResponse.json(res, { status: 200 });
    }

    return NextResponse.json(
      { error: "type must be 'payment' or 'subscription'." },
      { status: 400 }
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Unable to process update.";
    const status = msg.includes("NOT_FOUND") ? 404 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
