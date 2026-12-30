import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import { getSessionUser } from "@/lib/auth";
import { createServerValidatedCheckout } from "@/lib/pricing/service";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      {
        error: "Please sign in to proceed with subscription checkout.",
        code: "UNAUTHORIZED",
      },
      { status: 401 }
    );
  }

  if (user.accountStatus === "suspended") {
    return NextResponse.json(
      {
        error: "Your account is currently suspended.",
        code: "ACCOUNT_SUSPENDED",
      },
      { status: 403 }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<{
    planId?: unknown;
    billingCycle?: unknown;
    paymentMethod?: unknown;
    notes?: unknown;
  }>(request, MAX_TEXT_JSON_BYTES);

  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      { status: bodyResult.status }
    );
  }

  const planId =
    typeof bodyResult.data.planId === "string"
      ? bodyResult.data.planId.trim().toLowerCase()
      : "";
  const billingCycle =
    bodyResult.data.billingCycle === "yearly" ? "yearly" : "monthly";
  const paymentMethod =
    typeof bodyResult.data.paymentMethod === "string"
      ? bodyResult.data.paymentMethod.trim()
      : "upi_manual";
  const notes =
    typeof bodyResult.data.notes === "string"
      ? bodyResult.data.notes.trim().slice(0, 280)
      : null;

  if (!planId) {
    return NextResponse.json(
      { error: "planId is required for checkout." },
      { status: 400 }
    );
  }

  if (planId === "consultancy" || planId === "consultancy_report") {
    return NextResponse.json(
      { error: "Consultancy bookings are no longer available. Please choose an AI membership plan." },
      { status: 400 }
    );
  }

  try {
    // Price is calculated 100% server-side from published DB catalog / grandfathered terms.
    // Any client-sent price field is intentionally ignored.
    const checkout = await createServerValidatedCheckout({
      user,
      planId,
      billingCycle,
      paymentMethod,
      notes,
    });
    return NextResponse.json(checkout, { status: 200 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Checkout failed.";
    const status = msg.includes("PLAN_NOT_FOUND")
      ? 404
      : msg.includes("YEARLY_BILLING")
        ? 400
        : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
