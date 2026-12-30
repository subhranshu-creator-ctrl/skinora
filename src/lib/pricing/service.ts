import type { SubscriptionPlan } from "@/data/glowai4u";
import {
  createLocalValidatedCheckout,
  findUserSubscriptionLocal,
  listLocalSubscriptionPlanHistory,
  listLocalSubscriptionPlans,
  saveLocalSubscriptionPlan,
  type PlanMigrationPolicy,
  type PublicUser,
  type StoredPaymentRecord,
  type StoredSubscriptionPlanRecord,
  type StoredSubscriptionRecord,
  type SubscriptionPlanHistoryRecord,
} from "@/lib/serverStore";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

function isMissingPricingSchemaError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  const code = error.code || "";
  const msg = (error.message || "").toLowerCase();
  return (
    code === "PGRST202" ||
    code === "PGRST205" ||
    code === "42883" ||
    code === "42P01" ||
    code === "42703" ||
    msg.includes("could not find the function") ||
    msg.includes("could not find the table") ||
    msg.includes("does not exist")
  );
}

function normalizePlanBrandCopy(value: string): string {
  return value
    .replace(/skinbeauty4u/gi, "GlowAi4U")
    .replace(/skinbeauty/gi, "GlowAi4U");
}

function mapSupabasePlanRow(
  row: Record<string, unknown>
): StoredSubscriptionPlanRecord {
  const featuresRaw = Array.isArray(row.features) ? row.features : [];
  return {
    id: String(row.id),
    name: normalizePlanBrandCopy(String(row.name ?? "")),
    description: normalizePlanBrandCopy(String(row.description ?? "")),
    monthlyPriceInr: Number(row.monthly_price_inr ?? 0),
    yearlyPriceInr:
      row.yearly_price_inr !== null && row.yearly_price_inr !== undefined
        ? Number(row.yearly_price_inr)
        : null,
    currency: "INR",
    badge: row.badge ? String(row.badge) : null,
    highlighted: Boolean(row.highlighted),
    ctaLabel: normalizePlanBrandCopy(
      String(row.cta_label ?? `Choose ${String(row.name ?? "Plan")}`)
    ),
    isActive: row.is_active !== undefined ? Boolean(row.is_active) : true,
    sortOrder: Number(row.sort_order ?? 10),
    basicAnalysesLimit: Number(row.basic_analyses_limit ?? 2),
    advancedAnalysesLimit: Number(row.advanced_analyses_limit ?? 2),
    features: featuresRaw
      .map((item) => normalizePlanBrandCopy(String(item)))
      .filter(Boolean),
    version: Number(row.version ?? 1),
    updatedBy: row.updated_by ? String(row.updated_by) : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function toPublicSubscriptionPlan(
  record: StoredSubscriptionPlanRecord,
  billingCycle: "monthly" | "yearly" = "monthly"
): SubscriptionPlan {
  const useYearly =
    billingCycle === "yearly" &&
    record.yearlyPriceInr !== null &&
    record.yearlyPriceInr !== undefined;
  const priceAmount = useYearly
    ? Number(record.yearlyPriceInr)
    : record.monthlyPriceInr;
  const pricePeriod =
    priceAmount === 0 ? null : useYearly ? "/year" : "/month";

  return {
    id: record.id,
    name: normalizePlanBrandCopy(record.name),
    price: pricePeriod ? `₹${priceAmount}${pricePeriod}` : `₹${priceAmount}`,
    priceAmount,
    pricePeriod,
    monthlyPriceInr: record.monthlyPriceInr,
    yearlyPriceInr: record.yearlyPriceInr,
    currency: "INR",
    badge: record.badge ?? undefined,
    highlighted: record.highlighted,
    description: normalizePlanBrandCopy(record.description),
    features: record.features.map((item) => normalizePlanBrandCopy(item)),
    ctaLabel: normalizePlanBrandCopy(record.ctaLabel),
    isActive: record.isActive,
    sortOrder: record.sortOrder,
    basicAnalysesLimit: record.basicAnalysesLimit,
    advancedAnalysesLimit: record.advancedAnalysesLimit,
    version: record.version,
    updatedAt: record.updatedAt,
  };
}

export async function getPublishedPricingPlans(options?: {
  includeInactive?: boolean;
}): Promise<{
  source: "supabase" | "local_store";
  records: StoredSubscriptionPlanRecord[];
  plans: SubscriptionPlan[];
}> {
  const includeInactive = Boolean(options?.includeInactive);

  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        let query = supabase
          .from("subscription_plans")
          .select("*")
          .order("sort_order", { ascending: true });
        if (!includeInactive) {
          query = query.eq("is_active", true);
        }
        const { data, error } = await query;
        if (!error && Array.isArray(data) && data.length > 0) {
          const records = data.map((row) =>
            mapSupabasePlanRow(row as Record<string, unknown>)
          );
          return {
            source: "supabase",
            records,
            plans: records.map((r) => toPublicSubscriptionPlan(r, "monthly")),
          };
        }
      }
    } catch {
      // Clean fallback below
    }
  }

  const local = await listLocalSubscriptionPlans({ includeInactive });
  return {
    source: "local_store",
    records: local,
    plans: local.map((r) => toPublicSubscriptionPlan(r, "monthly")),
  };
}

export async function getSubscriptionPlanHistory(
  planId?: string
): Promise<{
  source: "supabase" | "local_store";
  history: SubscriptionPlanHistoryRecord[];
}> {
  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        let query = supabase
          .from("subscription_plan_history")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100);
        if (planId) {
          query = query.eq("plan_id", planId);
        }
        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          const history: SubscriptionPlanHistoryRecord[] = data.map((r) => ({
            id: String(r.id),
            planId: String(r.plan_id),
            version: Number(r.version ?? 1),
            snapshot: mapSupabasePlanRow(
              (r.snapshot && typeof r.snapshot === "object"
                ? r.snapshot
                : {}) as Record<string, unknown>
            ),
            migrationPolicy:
              r.migration_policy === "apply_on_renewal" ||
              r.migration_policy === "immediate_migration"
                ? r.migration_policy
                : "grandfather_existing",
            changeReason: String(r.change_reason ?? ""),
            changedBy: r.changed_by ? String(r.changed_by) : null,
            changedByEmail: r.changed_by_email ? String(r.changed_by_email) : null,
            createdAt: String(r.created_at ?? new Date().toISOString()),
          }));
          return { source: "supabase", history };
        }
      }
    } catch {
      // Clean fallback
    }
  }

  const local = await listLocalSubscriptionPlanHistory(planId);
  return { source: "local_store", history: local };
}

export async function saveCeoPricingPlan(params: {
  actor: PublicUser;
  id: string;
  name: string;
  description: string;
  monthlyPriceInr: number;
  yearlyPriceInr: number | null;
  badge: string | null;
  highlighted: boolean;
  ctaLabel: string;
  isActive: boolean;
  sortOrder: number;
  basicAnalysesLimit: number;
  advancedAnalysesLimit: number;
  features: string[];
  migrationPolicy: PlanMigrationPolicy;
  changeReason: string;
}) {
  const cleanId = params.id.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{1,40}$/.test(cleanId)) {
    throw new Error(
      "Plan ID slug must be 2–41 lowercase alphanumeric, '-' or '_' characters."
    );
  }
  const cleanName = params.name.trim();
  if (cleanName.length < 2 || cleanName.length > 60) {
    throw new Error("Plan name must be between 2 and 60 characters.");
  }
  if (!Number.isInteger(params.monthlyPriceInr) || params.monthlyPriceInr < 0) {
    throw new Error("Monthly price must be a non-negative whole INR amount.");
  }
  if (
    params.yearlyPriceInr !== null &&
    (!Number.isInteger(params.yearlyPriceInr) || params.yearlyPriceInr < 0)
  ) {
    throw new Error("Yearly price must be empty or a non-negative whole INR amount.");
  }
  if (
    !Number.isInteger(params.basicAnalysesLimit) ||
    params.basicAnalysesLimit < 0 ||
    !Number.isInteger(params.advancedAnalysesLimit) ||
    params.advancedAnalysesLimit < 0
  ) {
    throw new Error("AI analysis limits must be non-negative whole numbers.");
  }
  const cleanFeatures = params.features.map((f) => f.trim()).filter(Boolean);
  if (cleanFeatures.length === 0) {
    throw new Error("Include at least one service or feature for this plan.");
  }
  const cleanReason = params.changeReason.trim();
  if (!cleanReason) {
    throw new Error("A written change reason is required before publishing pricing updates.");
  }

  if (getSupabaseConfig().configured) {
    const supabase = await createClient();
    if (supabase) {
      const { data, error } = await supabase.rpc("ceo_save_subscription_plan", {
        p_id: cleanId,
        p_name: cleanName,
        p_description: params.description.trim(),
        p_monthly_price_inr: params.monthlyPriceInr,
        p_yearly_price_inr: params.yearlyPriceInr,
        p_badge: params.badge?.trim() || null,
        p_highlighted: params.highlighted,
        p_cta_label: params.ctaLabel.trim() || `Choose ${cleanName}`,
        p_is_active: params.isActive,
        p_sort_order: params.sortOrder,
        p_basic_analyses_limit: params.basicAnalysesLimit,
        p_advanced_analyses_limit: params.advancedAnalysesLimit,
        p_features: cleanFeatures,
        p_migration_policy: params.migrationPolicy,
        p_change_reason: cleanReason,
      });
      if (!error && data) {
        const mapped = mapSupabasePlanRow(data as Record<string, unknown>);
        await saveLocalSubscriptionPlan({
          ...params,
          id: cleanId,
          name: cleanName,
          features: cleanFeatures,
          changeReason: cleanReason,
          actorUserId: params.actor.id,
          actorEmail: params.actor.email,
        }).catch(() => undefined);
        return { source: "supabase" as const, plan: mapped };
      }
      if (error && !isMissingPricingSchemaError(error)) {
        throw new Error(error.message || "Unable to publish plan changes.");
      }
    }
  }

  const localRes = await saveLocalSubscriptionPlan({
    ...params,
    id: cleanId,
    name: cleanName,
    features: cleanFeatures,
    changeReason: cleanReason,
    actorUserId: params.actor.id,
    actorEmail: params.actor.email,
  });
  return { source: "local_store" as const, plan: localRes.plan };
}

export async function createServerValidatedCheckout(params: {
  user: PublicUser;
  planId: string;
  billingCycle: "monthly" | "yearly";
  paymentMethod?: string;
  notes?: string | null;
}): Promise<{
  source: "supabase" | "local_store";
  payment: StoredPaymentRecord;
  planName: string;
  serverCalculatedAmountInr: number;
  billingCycle: "monthly" | "yearly";
  planVersion: number;
  grandfatheredApplied: boolean;
}> {
  if (params.user.accountStatus === "suspended") {
    throw new Error("ACCOUNT_SUSPENDED");
  }

  const cleanPlanId = params.planId.trim().toLowerCase();
  if (!cleanPlanId) {
    throw new Error("PLAN_ID_REQUIRED");
  }
  if (cleanPlanId === "consultancy" || cleanPlanId === "consultancy_report") {
    throw new Error("CONSULTANCY_DISCONTINUED");
  }

  if (getSupabaseConfig().configured) {
    const supabase = await createClient();
    if (supabase) {
      const { data, error } = await supabase.rpc(
        "create_server_validated_checkout",
        {
          p_plan_id: cleanPlanId,
          p_billing_cycle: params.billingCycle,
          p_payment_method: params.paymentMethod || "upi_manual",
          p_notes: params.notes ?? null,
        }
      );

      if (!error && data && typeof data === "object") {
        const res = data as Record<string, unknown>;
        const p = (res.payment ?? {}) as Record<string, unknown>;
        const payment: StoredPaymentRecord = {
          id: String(p.id),
          userId: String(p.user_id ?? params.user.id),
          userEmail: params.user.email,
          userName: params.user.name,
          referenceCode: String(p.reference_code),
          planId: String(p.plan_id ?? cleanPlanId),
          paymentType: "subscription",
          amountInr: Number(res.serverCalculatedAmountInr ?? p.amount_inr ?? 0),
          currency: "INR",
          paymentMethod: String(p.payment_method ?? "upi_manual"),
          verificationStatus:
            (p.verification_status as StoredPaymentRecord["verificationStatus"]) ||
            "pending_manual_verification",
          gatewayStatus: String(
            p.gateway_status ?? "awaiting_payment_verification"
          ),
          billingCycle: params.billingCycle,
          planVersion: Number(res.planVersion ?? 1),
          notes: p.notes ? String(p.notes) : null,
          verifiedBy: p.verified_by ? String(p.verified_by) : null,
          verifiedAt: p.verified_at ? String(p.verified_at) : null,
          createdAt: String(p.created_at ?? new Date().toISOString()),
          updatedAt: String(p.updated_at ?? new Date().toISOString()),
        };

        return {
          source: "supabase",
          payment,
          planName: String(res.planName ?? cleanPlanId),
          serverCalculatedAmountInr: Number(res.serverCalculatedAmountInr ?? 0),
          billingCycle: params.billingCycle,
          planVersion: Number(res.planVersion ?? 1),
          grandfatheredApplied: Boolean(res.grandfatheredApplied),
        };
      }

      if (error && !isMissingPricingSchemaError(error)) {
        throw new Error(error.message || "Checkout validation failed.");
      }
    }
  }

  const localRes = await createLocalValidatedCheckout({
    userId: params.user.id,
    userEmail: params.user.email,
    userName: params.user.name,
    planId: cleanPlanId,
    billingCycle: params.billingCycle,
    paymentMethod: params.paymentMethod,
    notes: params.notes,
  });

  return {
    source: "local_store",
    ...localRes,
  };
}

export async function getUserAgreedSubscription(
  userId: string
): Promise<StoredSubscriptionRecord | null> {
  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data, error } = await supabase
          .from("user_subscriptions")
          .select("*")
          .eq("user_id", userId)
          .maybeSingle();
        if (!error && data) {
          return {
            id: String(data.id),
            userId: String(data.user_id),
            planId: String(data.plan_id),
            status: data.status as StoredSubscriptionRecord["status"],
            billingCycle:
              data.billing_cycle as StoredSubscriptionRecord["billingCycle"],
            startedAt: String(data.started_at ?? data.created_at),
            currentPeriodEnd: data.current_period_end
              ? String(data.current_period_end)
              : null,
            cancelAtPeriodEnd: Boolean(data.cancel_at_period_end),
            agreedMonthlyPriceInr:
              data.agreed_monthly_price_inr !== null &&
              data.agreed_monthly_price_inr !== undefined
                ? Number(data.agreed_monthly_price_inr)
                : null,
            agreedYearlyPriceInr:
              data.agreed_yearly_price_inr !== null &&
              data.agreed_yearly_price_inr !== undefined
                ? Number(data.agreed_yearly_price_inr)
                : null,
            agreedBillingCycle:
              (data.agreed_billing_cycle as StoredSubscriptionRecord["agreedBillingCycle"]) ??
              "monthly",
            agreedPlanVersion: Number(data.agreed_plan_version ?? 1),
            agreedFeatures: Array.isArray(data.agreed_features)
              ? data.agreed_features.map((x: unknown) => String(x))
              : undefined,
            agreedBasicLimit:
              data.agreed_basic_limit !== null &&
              data.agreed_basic_limit !== undefined
                ? Number(data.agreed_basic_limit)
                : null,
            agreedAdvancedLimit:
              data.agreed_advanced_limit !== null &&
              data.agreed_advanced_limit !== undefined
                ? Number(data.agreed_advanced_limit)
                : null,
            grandfathered:
              data.grandfathered !== undefined
                ? Boolean(data.grandfathered)
                : true,
            updatedBy: data.updated_by ? String(data.updated_by) : null,
            createdAt: String(data.created_at),
            updatedAt: String(data.updated_at),
          };
        }
      }
    } catch {
      // Fallback
    }
  }

  return findUserSubscriptionLocal(userId);
}
