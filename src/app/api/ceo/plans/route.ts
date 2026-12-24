import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import { listCeoUsers, requireCeoSession } from "@/lib/ceo/service";
import {
  getPublishedPricingPlans,
  getSubscriptionPlanHistory,
  saveCeoPricingPlan,
} from "@/lib/pricing/service";
import { listLocalSubscriptions, type PlanMigrationPolicy } from "@/lib/serverStore";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

async function countActiveSubscribersByPlan(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data, error } = await supabase
          .from("user_subscriptions")
          .select("plan_id, status");
        if (!error && Array.isArray(data)) {
          for (const row of data) {
            if (row.status === "active" || row.status === "trialing") {
              const id = String(row.plan_id);
              counts[id] = (counts[id] ?? 0) + 1;
            }
          }
          return counts;
        }
      }
    } catch {
      // Fallback cleanly
    }
  }

  const localSubs = await listLocalSubscriptions();
  for (const s of localSubs) {
    if (s.status === "active" || s.status === "trialing") {
      counts[s.planId] = (counts[s.planId] ?? 0) + 1;
    }
  }
  const usersRes = await listCeoUsers({ page: 1, pageSize: 500 });
  for (const u of usersRes.users) {
    if (!counts[u.plan] && u.plan !== "founder") {
      counts[u.plan] = (counts[u.plan] ?? 0) + 1;
    }
  }
  return counts;
}

export async function GET(request: Request) {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.code },
      { status: guard.status }
    );
  }

  const url = new URL(request.url);
  const historyPlanId = url.searchParams.get("planId") ?? undefined;

  const [plansRes, historyRes, subscriberCounts] = await Promise.all([
    getPublishedPricingPlans({ includeInactive: true }),
    getSubscriptionPlanHistory(historyPlanId),
    countActiveSubscribersByPlan(),
  ]);

  return NextResponse.json(
    {
      source: plansRes.source,
      plans: plansRes.records,
      history: historyRes.history,
      subscriberCounts,
    },
    { status: 200 }
  );
}

async function handleSavePlan(request: Request) {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.code },
      { status: guard.status }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<{
    id?: unknown;
    name?: unknown;
    description?: unknown;
    monthlyPriceInr?: unknown;
    yearlyPriceInr?: unknown;
    badge?: unknown;
    highlighted?: unknown;
    ctaLabel?: unknown;
    isActive?: unknown;
    sortOrder?: unknown;
    basicAnalysesLimit?: unknown;
    advancedAnalysesLimit?: unknown;
    features?: unknown;
    migrationPolicy?: unknown;
    changeReason?: unknown;
  }>(request, MAX_TEXT_JSON_BYTES);

  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error },
      { status: bodyResult.status }
    );
  }

  const d = bodyResult.data;
  const id = typeof d.id === "string" ? d.id.trim().toLowerCase() : "";
  const name = typeof d.name === "string" ? d.name.trim() : "";
  const description = typeof d.description === "string" ? d.description.trim() : "";
  const monthlyPriceInr = Number(d.monthlyPriceInr);
  const yearlyPriceInr =
    d.yearlyPriceInr === null ||
    d.yearlyPriceInr === undefined ||
    d.yearlyPriceInr === ""
      ? null
      : Number(d.yearlyPriceInr);
  const badge = typeof d.badge === "string" ? d.badge.trim() : null;
  const highlighted = Boolean(d.highlighted);
  const ctaLabel =
    typeof d.ctaLabel === "string" && d.ctaLabel.trim()
      ? d.ctaLabel.trim()
      : `Choose ${name || "Plan"}`;
  const isActive = d.isActive !== undefined ? Boolean(d.isActive) : true;
  const sortOrder =
    d.sortOrder !== undefined && d.sortOrder !== null
      ? Number(d.sortOrder)
      : 10;
  const basicAnalysesLimit = Number(d.basicAnalysesLimit ?? 2);
  const advancedAnalysesLimit = Number(d.advancedAnalysesLimit ?? 2);
  const features = Array.isArray(d.features)
    ? d.features.map((f) => String(f)).filter((s) => s.trim().length > 0)
    : [];
  const migrationPolicy: PlanMigrationPolicy =
    d.migrationPolicy === "apply_on_renewal" ||
    d.migrationPolicy === "immediate_migration"
      ? d.migrationPolicy
      : "grandfather_existing";
  const changeReason =
    typeof d.changeReason === "string" ? d.changeReason.trim() : "";

  try {
    const res = await saveCeoPricingPlan({
      actor: guard.user,
      id,
      name,
      description,
      monthlyPriceInr,
      yearlyPriceInr,
      badge,
      highlighted,
      ctaLabel,
      isActive,
      sortOrder,
      basicAnalysesLimit,
      advancedAnalysesLimit,
      features,
      migrationPolicy,
      changeReason,
    });
    return NextResponse.json(res, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save plan." },
      { status: 400 }
    );
  }
}

export async function POST(request: Request) {
  return handleSavePlan(request);
}

export async function PATCH(request: Request) {
  return handleSavePlan(request);
}
