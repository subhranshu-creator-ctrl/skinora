import crypto from "node:crypto";
import { createClient as createSupabaseAdminClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AnalysisFocusId, AnalysisTierId } from "@/data/glowai4u";
import {
  hasVerifiedCeoRole,
  isCeoEmail,
  isFounderEmail,
  type AccountRole,
  type AccountStatus,
} from "@/lib/founder";
import { normalizeUserGender } from "@/lib/memberId/gender";
import type {
  PublicUser,
  StoredAnalysis,
  SubscriptionPlanId,
  UserConcerns,
} from "@/lib/serverStore";
import { getSupabaseConfig, normalizeSupabaseUrl } from "@/lib/supabase/config";
import { createClient as createSupabaseServerClient } from "@/lib/supabase/server";

interface SupabaseProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  gender?: string | null;
  member_id?: string | null;
  role?: string | null;
  account_status?: string | null;
  plan: string | null;
  basic_credits: number;
  advanced_credits: number;
  concerns: UserConcerns | null;
  skin_type: string | null;
  hair_type: string | null;
  primary_goal: string | null;
  concern_notes: string | null;
  created_at: string;
}

interface SupabaseAnalysisRow {
  id: string;
  user_id: string;
  analysis_type?: string | null;
  tier: string;
  focus: string;
  status?: string | null;
  transaction_id?: string | null;
  categories: unknown;
  summary: string;
  detected_concerns: unknown;
  markers: unknown;
  recommendations: unknown;
  suggested_routine: unknown;
  recommended_products_note: string | null;
  advanced_report: Record<string, unknown> | null;
  image_storage_key: string | null;
  image_mime_type: string | null;
  image_retained: boolean | null;
  created_at: string;
  completed_at?: string | null;
}

let warnedMissingSchema = false;

export class SupabaseSchemaError extends Error {
  readonly code = "SUPABASE_SCHEMA_MISSING";

  constructor(message: string) {
    super(message);
    this.name = "SupabaseSchemaError";
  }
}

export class SupabaseCreditsError extends Error {
  readonly code = "SUPABASE_CREDITS_UNAVAILABLE";

  constructor(message: string) {
    super(message);
    this.name = "SupabaseCreditsError";
  }
}

function getServiceRoleClient(): SupabaseClient | null {
  const url = normalizeSupabaseUrl(
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || ""
  );
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceRoleKey) {
    return null;
  }

  return createSupabaseAdminClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

async function getCreditsClient(): Promise<{
  client: SupabaseClient;
  isServiceRole: boolean;
} | null> {
  if (!getSupabaseConfig().configured) {
    return null;
  }

  const admin = getServiceRoleClient();
  if (admin) {
    return { client: admin, isServiceRole: true };
  }

  try {
    const sessionClient = await createSupabaseServerClient();
    if (!sessionClient) {
      return null;
    }
    return { client: sessionClient, isServiceRole: false };
  } catch {
    return null;
  }
}

function isMissingSchemaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = String((error as { code?: unknown }).code || "");
  const message = String((error as { message?: unknown }).message || "").toLowerCase();
  return (
    code === "PGRST205" ||
    code === "PGRST202" ||
    code === "42P01" ||
    code === "42883" ||
    message.includes("could not find the table") ||
    message.includes("could not find the function") ||
    message.includes("does not exist")
  );
}

function handleSchemaMissing(context: string): never {
  if (!warnedMissingSchema) {
    warnedMissingSchema = true;
    console.error(
      `[supabase/creditsStore] Missing Supabase credit schema during ${context}. Apply supabase/migrations/20261219_credits_atomic_and_ai_persistence.sql in Supabase.`
    );
  }
  throw new SupabaseSchemaError(
    "Account credit database schema has not been migrated yet."
  );
}

async function requireCreditsClient(): Promise<{
  client: SupabaseClient;
  isServiceRole: boolean;
}> {
  const conn = await getCreditsClient();
  if (!conn) {
    throw new SupabaseCreditsError(
      "Unable to initialize authenticated Supabase credit client."
    );
  }
  return conn;
}

function mapConcerns(row: SupabaseProfileRow): UserConcerns | null {
  if (row.concerns && typeof row.concerns === "object") {
    return row.concerns;
  }
  if (row.primary_goal || row.skin_type || row.hair_type || row.concern_notes) {
    return {
      primaryGoal: row.primary_goal || "",
      skinType: row.skin_type || "",
      hairType: row.hair_type || "",
      notes: row.concern_notes || "",
    };
  }
  return null;
}

export function mapSupabaseProfileToPublicUser(
  row: SupabaseProfileRow,
  emailVerified: boolean
): PublicUser {
  const email = String(row.email || "").trim().toLowerCase();
  const accountStatus: AccountStatus =
    row.account_status === "suspended" ? "suspended" : "active";
  const isActive = accountStatus === "active";
  const founder = isActive && isFounderEmail(email, emailVerified);
  const ceo = hasVerifiedCeoRole({
    email,
    emailVerified,
    role: row.role,
    accountStatus,
  });
  const role: AccountRole =
    row.role === "ceo" || row.role === "founder" || row.role === "customer"
      ? row.role
      : ceo
        ? "ceo"
        : founder
          ? "founder"
          : "customer";
  const unlimitedAccess = isActive && (founder || ceo);

  const rawPlan = String(row.plan || "free") as SubscriptionPlanId;
  const safePlan: SubscriptionPlanId = founder
    ? "founder"
    : ceo
      ? "premium"
      : rawPlan === "founder"
        ? "free"
        : rawPlan;

  return {
    id: row.id,
    memberId: row.member_id ?? null,
    name: String(row.full_name || email.split("@")[0] || "Member"),
    email,
    gender: normalizeUserGender(row.gender),
    plan: safePlan,
    role,
    accountStatus,
    isFounder: founder,
    isCeo: ceo,
    unlimitedAccess,
    basicCredits: unlimitedAccess ? 999999 : Math.max(0, Number(row.basic_credits ?? 0)),
    advancedCredits: unlimitedAccess ? 999999 : Math.max(0, Number(row.advanced_credits ?? 0)),
    concerns: mapConcerns(row),
    createdAt: row.created_at || new Date().toISOString(),
  };
}

function mapSupabaseAnalysisRow(row: SupabaseAnalysisRow): StoredAnalysis {
  const tier: AnalysisTierId = row.tier === "advanced" ? "advanced" : "basic";
  const focus: AnalysisFocusId =
    row.focus === "hair-and-scalp" || row.focus === "skin-and-hair"
      ? row.focus
      : "facial-skin";

  const analysisType: "skin" | "hair" =
    row.analysis_type === "hair" || focus === "hair-and-scalp" ? "hair" : "skin";
  const status: "pending" | "completed" | "failed" =
    row.status === "pending" || row.status === "failed" ? row.status : "completed";

  return {
    id: row.id,
    userId: row.user_id,
    analysisType,
    status,
    transactionId: row.transaction_id ?? null,
    tier,
    focus,
    categories: Array.isArray(row.categories)
      ? row.categories.map(String)
      : undefined,
    summary: row.summary,
    detectedConcerns: Array.isArray(row.detected_concerns)
      ? row.detected_concerns.map(String)
      : undefined,
    markers: Array.isArray(row.markers)
      ? (row.markers as { index: string; label: string; value: string }[])
      : [],
    recommendations: Array.isArray(row.recommendations)
      ? row.recommendations.map(String)
      : [],
    suggestedRoutine: Array.isArray(row.suggested_routine)
      ? (row.suggested_routine as { phase: string; steps: string[] }[])
      : undefined,
    recommendedProductsNote: row.recommended_products_note || "",
    advancedReport: row.advanced_report ?? null,
    imageStorageKey: row.image_storage_key ?? null,
    imageMimeType: row.image_mime_type ?? null,
    imageRetained: row.image_retained ?? true,
    createdAt: row.created_at,
    completedAt: row.completed_at ?? row.created_at,
  };
}

export async function ensureSupabaseProfileInDb(input: {
  id: string;
  email: string;
  name: string;
  emailVerified?: boolean;
}): Promise<PublicUser | null> {
  if (!getSupabaseConfig().configured) return null;
  const conn = await requireCreditsClient();

  const verified = Boolean(input.emailVerified);
  const founder = isFounderEmail(input.email, verified);
  const ceo = isCeoEmail(input.email, verified);

  const { data, error } = await conn.client.rpc("ensure_user_profile", {
    p_user_id: input.id,
    p_full_name: input.name,
    p_is_founder: conn.isServiceRole ? founder : false,
    p_is_ceo: conn.isServiceRole ? ceo : false,
  });

  if (error) {
    if (isMissingSchemaError(error)) {
      handleSchemaMissing("ensure_user_profile");
    }
    console.error("[supabase/creditsStore] ensure_user_profile failed:", error.code || error.message);
    throw new SupabaseCreditsError(
      "Unable to load account credit balance from Supabase."
    );
  }

  if (!data || typeof data !== "object") {
    throw new SupabaseCreditsError(
      "Supabase returned an empty user profile response."
    );
  }

  return mapSupabaseProfileToPublicUser(data as SupabaseProfileRow, verified);
}

export async function listSupabaseAnalysesForUser(
  userId: string
): Promise<StoredAnalysis[] | null> {
  if (!getSupabaseConfig().configured) return null;
  const conn = await requireCreditsClient();

  const { data, error } = await conn.client
    .from("user_analyses")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingSchemaError(error)) {
      handleSchemaMissing("list_user_analyses");
    }
    console.error("[supabase/creditsStore] Failed to list analyses:", error.code || error.message);
    throw new SupabaseCreditsError(
      "Unable to load analysis history from Supabase."
    );
  }

  return Array.isArray(data)
    ? data.map((row) => mapSupabaseAnalysisRow(row as SupabaseAnalysisRow))
    : [];
}

export async function findSupabaseAnalysisForUser(
  userId: string,
  analysisId: string
): Promise<StoredAnalysis | null | undefined> {
  if (!getSupabaseConfig().configured) return undefined;
  const conn = await requireCreditsClient();

  const { data, error } = await conn.client
    .from("user_analyses")
    .select("*")
    .eq("user_id", userId)
    .eq("id", analysisId)
    .maybeSingle();

  if (error) {
    if (isMissingSchemaError(error)) {
      handleSchemaMissing("find_user_analysis");
    }
    console.error("[supabase/creditsStore] Failed to find analysis:", error.code || error.message);
    throw new SupabaseCreditsError(
      "Unable to load analysis record from Supabase."
    );
  }

  return data ? mapSupabaseAnalysisRow(data as SupabaseAnalysisRow) : null;
}

export async function deleteSupabaseAnalysisForUser(
  userId: string,
  analysisId: string
): Promise<{ found: boolean; imageStorageKey: string | null } | null> {
  if (!getSupabaseConfig().configured) return null;
  const conn = await requireCreditsClient();

  const { data, error } = await conn.client
    .from("user_analyses")
    .delete()
    .eq("user_id", userId)
    .eq("id", analysisId)
    .select("id, image_storage_key")
    .maybeSingle();

  if (error) {
    if (isMissingSchemaError(error)) {
      handleSchemaMissing("delete_user_analysis");
    }
    console.error("[supabase/creditsStore] Failed to delete analysis:", error.code || error.message);
    throw new SupabaseCreditsError(
      "Unable to delete analysis record from Supabase."
    );
  }

  if (!data) {
    return { found: false, imageStorageKey: null };
  }

  return {
    found: true,
    imageStorageKey: (data as { image_storage_key?: string | null }).image_storage_key ?? null,
  };
}

export async function saveSupabaseUserConcerns(
  userId: string,
  concerns: UserConcerns,
  emailVerified = false
): Promise<PublicUser | null | undefined> {
  if (!getSupabaseConfig().configured) return undefined;
  const conn = await requireCreditsClient();

  const { data, error } = await conn.client.rpc("save_user_concerns", {
    p_concerns: concerns,
    p_user_id: conn.isServiceRole ? userId : null,
  });

  if (error) {
    if (isMissingSchemaError(error)) {
      handleSchemaMissing("save_user_concerns");
    }
    console.error("[supabase/creditsStore] save_user_concerns failed:", error.code || error.message);
    throw new SupabaseCreditsError(
      "Unable to update profile concerns in Supabase."
    );
  }

  if (!data) return null;
  return mapSupabaseProfileToPublicUser(data as SupabaseProfileRow, emailVerified);
}

export async function consumeSupabaseCreditAndRecordAnalysis(input: {
  idempotencyKey?: string;
  analysisId: string;
  userId: string;
  emailVerified: boolean;
  isPrivileged: boolean;
  tier: AnalysisTierId;
  focus: AnalysisFocusId;
  categories?: string[];
  summary: string;
  detectedConcerns?: string[];
  markers: { index: string; label: string; value: string }[];
  recommendations: string[];
  suggestedRoutine?: { phase: string; steps: string[] }[];
  recommendedProductsNote: string;
  advancedReport?: Record<string, unknown> | null;
  imageStorageKey?: string | null;
  imageMimeType?: string | null;
  imageRetained?: boolean;
}): Promise<
  | {
      ok: true;
      idempotentReplay: boolean;
      user: PublicUser;
      analysis: StoredAnalysis;
    }
  | {
      ok: false;
      code: "USER_NOT_FOUND" | "QUOTA_EXHAUSTED";
      user: PublicUser | null;
    }
  | null
> {
  if (!getSupabaseConfig().configured) return null;
  const conn = await requireCreditsClient();

  const idem = (input.idempotencyKey || input.analysisId || crypto.randomUUID()).trim();
  const { data, error } = await conn.client.rpc("consume_credit_and_record_analysis", {
    p_idempotency_key: idem,
    p_analysis_id: input.analysisId,
    p_tier: input.tier,
    p_focus: input.focus,
    p_categories: input.categories ?? [],
    p_summary: input.summary,
    p_detected_concerns: input.detectedConcerns ?? [],
    p_markers: input.markers,
    p_recommendations: input.recommendations,
    p_suggested_routine: input.suggestedRoutine ?? [],
    p_recommended_products_note: input.recommendedProductsNote,
    p_advanced_report: input.advancedReport ?? null,
    p_image_storage_key: input.imageStorageKey ?? null,
    p_image_mime_type: input.imageMimeType ?? null,
    p_image_retained: input.imageRetained ?? true,
    p_user_id: conn.isServiceRole ? input.userId : null,
    p_is_privileged: conn.isServiceRole ? input.isPrivileged : false,
  });

  if (error) {
    if (isMissingSchemaError(error)) {
      handleSchemaMissing("consume_credit_and_record_analysis");
    }
    console.error(
      "[supabase/creditsStore] consume_credit_and_record_analysis failed:",
      error.code || error.message
    );
    throw new Error("CREDIT_TRANSACTION_FAILED");
  }

  const result = (data ?? {}) as {
    ok?: boolean;
    code?: string;
    idempotent_replay?: boolean;
    profile?: SupabaseProfileRow | null;
    analysis?: SupabaseAnalysisRow | null;
  };

  if (!result.ok) {
    const code = result.code === "QUOTA_EXHAUSTED" ? "QUOTA_EXHAUSTED" : "USER_NOT_FOUND";
    return {
      ok: false,
      code,
      user: result.profile
        ? mapSupabaseProfileToPublicUser(result.profile, input.emailVerified)
        : null,
    };
  }

  if (!result.profile || !result.analysis) {
    throw new Error("CREDIT_TRANSACTION_INCOMPLETE");
  }

  return {
    ok: true,
    idempotentReplay: Boolean(result.idempotent_replay),
    user: mapSupabaseProfileToPublicUser(result.profile, input.emailVerified),
    analysis: mapSupabaseAnalysisRow(result.analysis),
  };
}

export async function findSupabaseIdempotentAnalysisForUser(
  userId: string,
  idempotencyKey: string
): Promise<StoredAnalysis | null | undefined> {
  if (!getSupabaseConfig().configured) return undefined;
  const conn = await requireCreditsClient();

  const { data: txRow, error: txError } = await conn.client
    .from("credit_transactions")
    .select("analysis_id")
    .eq("user_id", userId)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (txError) {
    if (isMissingSchemaError(txError)) {
      handleSchemaMissing("find_idempotent_tx");
    }
    throw new SupabaseCreditsError(
      "Unable to verify analysis transaction idempotency."
    );
  }

  const analysisId = (txRow as { analysis_id?: string | null } | null)?.analysis_id;
  if (!analysisId) return null;
  return findSupabaseAnalysisForUser(userId, analysisId);
}

export async function findSupabaseAnalysisByIdAdmin(
  analysisId: string
): Promise<StoredAnalysis | null> {
  const admin = getServiceRoleClient();
  if (!admin) return null;

  const { data, error } = await admin
    .from("user_analyses")
    .select("*")
    .eq("id", analysisId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }
  return mapSupabaseAnalysisRow(data as SupabaseAnalysisRow);
}

export interface SupabaseCreditTxRow {
  id: string;
  user_id: string;
  analysis_id: string | null;
  idempotency_key: string;
  tier: string;
  delta: number;
  basic_credits_after: number;
  advanced_credits_after: number;
  is_privileged: boolean;
  created_at: string;
}

export interface SupabaseCreditGrantRow {
  id: string;
  user_id: string;
  idempotency_key: string;
  grant_type: string;
  basic_credits_delta: number;
  advanced_credits_delta: number;
  basic_credits_after: number;
  advanced_credits_after: number;
  notes: string;
  created_at: string;
}

export async function querySupabaseCreditLedgerRows(userId: string): Promise<{
  transactions: SupabaseCreditTxRow[];
  grants: SupabaseCreditGrantRow[];
} | null> {
  if (!getSupabaseConfig().configured) return null;
  const conn = await requireCreditsClient();

  const [txRes, grantRes] = await Promise.all([
    conn.client
      .from("credit_transactions")
      .select(
        "id, user_id, analysis_id, idempotency_key, tier, delta, basic_credits_after, advanced_credits_after, is_privileged, created_at"
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100),
    conn.client
      .from("credit_grants")
      .select(
        "id, user_id, idempotency_key, grant_type, basic_credits_delta, advanced_credits_delta, basic_credits_after, advanced_credits_after, notes, created_at"
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  if (txRes.error) {
    if (isMissingSchemaError(txRes.error)) {
      handleSchemaMissing("query_credit_transactions");
    }
    throw new SupabaseCreditsError(
      "Unable to load credit transaction ledger from Supabase."
    );
  }

  return {
    transactions: Array.isArray(txRes.data)
      ? (txRes.data as SupabaseCreditTxRow[])
      : [],
    grants:
      !grantRes.error && Array.isArray(grantRes.data)
        ? (grantRes.data as SupabaseCreditGrantRow[])
        : [],
  };
}
