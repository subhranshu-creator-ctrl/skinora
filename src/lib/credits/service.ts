import crypto from "node:crypto";
import type { AnalysisTierId } from "@/data/alba";
import { getConfiguredAnalysisCreditCost } from "@/lib/credits/config";
import {
  ensureSupabaseUserRecord,
  finalizeLocalAnalysisCreditAndRecordAnalysis,
  listLocalCreditTransactionsForUser,
  releaseLocalAnalysisCredit,
  reserveLocalAnalysisCredit,
  saveLocalAnalysisRecordMirror,
  sanitizeAnalysisForClient,
  type CreditTransactionRecord,
  type PublicUser,
  type StoredAnalysis,
  type SubscriptionPlanId,
} from "@/lib/serverStore";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export type CreditBackendSource = "supabase" | "local_store";

export interface AuthoritativeCreditAccount {
  source: CreditBackendSource;
  plan: SubscriptionPlanId;
  basicCredits: number;
  advancedCredits: number;
  isFounder: boolean;
  isCeo: boolean;
  unlimitedAccess: boolean;
  tableReady: boolean;
}

export type ReserveCreditOutcome =
  | {
      ok: true;
      backendSource: CreditBackendSource;
      outcome: "reserved" | "reserved_unlimited" | "idempotent_completed";
      transactionId: string;
      reservationToken: string;
      cost: number;
      previousBalance: number;
      newBalance: number;
      basicCredits: number;
      advancedCredits: number;
      existingAnalysis?: StoredAnalysis | null;
      existingUser?: PublicUser | null;
    }
  | {
      ok: false;
      backendSource: CreditBackendSource;
      outcome: "insufficient_credits" | "in_progress_duplicate" | "user_not_found";
      errorCode: "QUOTA_EXHAUSTED" | "REQUEST_IN_PROGRESS" | "USER_NOT_FOUND";
      basicCredits: number;
      advancedCredits: number;
    };

function isMissingCreditSchemaError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code || "";
  const msg = (error.message || "").toLowerCase();
  return (
    code === "PGRST202" ||
    code === "PGRST205" ||
    code === "42883" ||
    code === "42P01" ||
    msg.includes("could not find the function") ||
    msg.includes("could not find the table") ||
    msg.includes("does not exist")
  );
}

function sha256Hex(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

function mapSupabaseTxRow(row: Record<string, unknown>): CreditTransactionRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    analysisId: row.analysis_id ? String(row.analysis_id) : null,
    idempotencyKey: row.idempotency_key ? String(row.idempotency_key) : null,
    creditTier: row.credit_tier === "advanced" ? "advanced" : "basic",
    transactionType: (row.transaction_type as CreditTransactionRecord["transactionType"]) || "charge",
    creditAmount: Number(row.credit_amount ?? 0),
    previousBalance: Number(row.previous_balance ?? 0),
    newBalance: Number(row.new_balance ?? 0),
    status: (row.status as CreditTransactionRecord["status"]) || "completed",
    reason: String(row.reason ?? ""),
    metadata:
      row.metadata && typeof row.metadata === "object"
        ? (row.metadata as Record<string, unknown>)
        : undefined,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
  };
}

export async function ensureAuthoritativeCreditAccount(params: {
  userId: string;
  email: string;
  name: string;
  emailVerified: boolean;
}): Promise<{ user: PublicUser; account: AuthoritativeCreditAccount }> {
  const { configured } = getSupabaseConfig();
  if (configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data, error } = await supabase.rpc("ensure_user_credit_account");
        if (!error && data && typeof data === "object") {
          const row = data as Record<string, unknown>;
          const plan = (row.plan as SubscriptionPlanId) || "free";
          const basicCredits = Number(row.basic_credits ?? 0);
          const advancedCredits = Number(row.advanced_credits ?? 0);
          const role =
            row.role === "ceo" || row.role === "founder" || row.role === "customer"
              ? row.role
              : undefined;
          const accountStatus =
            row.account_status === "suspended" || row.account_status === "active"
              ? row.account_status
              : undefined;
          const user = await ensureSupabaseUserRecord({
            id: params.userId,
            email: params.email,
            name: params.name,
            emailVerified: params.emailVerified,
            authoritativeAccount: {
              plan,
              basicCredits,
              advancedCredits,
              role,
              accountStatus,
            },
          });
          return {
            user,
            account: {
              source: "supabase",
              plan: user.plan,
              basicCredits: user.basicCredits,
              advancedCredits: user.advancedCredits,
              isFounder: user.isFounder,
              isCeo: user.isCeo,
              unlimitedAccess: user.unlimitedAccess,
              tableReady: true,
            },
          };
        }
        if (error && !isMissingCreditSchemaError(error)) {
          console.warn(
            "[credits] ensure_user_credit_account RPC warning:",
            error.message
          );
        }
      }
    } catch (err) {
      console.warn(
        "[credits] Supabase RPC lookup failed, falling back cleanly:",
        err instanceof Error ? err.message : "unknown"
      );
    }
  }

  const user = await ensureSupabaseUserRecord({
    id: params.userId,
    email: params.email,
    name: params.name,
    emailVerified: params.emailVerified,
  });
  return {
    user,
    account: {
      source: "local_store",
      plan: user.plan,
      basicCredits: user.basicCredits,
      advancedCredits: user.advancedCredits,
      isFounder: user.isFounder,
      isCeo: user.isCeo,
      unlimitedAccess: user.unlimitedAccess,
      tableReady: false,
    },
  };
}

export async function findSupabaseAnalysisByIdempotencyKey(
  userId: string,
  idempotencyKey: string
): Promise<StoredAnalysis | null> {
  const cleanKey = idempotencyKey.trim();
  if (!cleanKey || !getSupabaseConfig().configured) return null;
  try {
    const supabase = await createClient();
    if (!supabase) return null;
    const { data, error } = await supabase
      .from("analysis_records")
      .select("payload")
      .eq("user_id", userId)
      .eq("idempotency_key", cleanKey)
      .maybeSingle();
    if (error || !data || !data.payload) return null;
    return sanitizeAnalysisForClient(data.payload as StoredAnalysis);
  } catch {
    return null;
  }
}

export async function listSupabaseAnalysesForUser(
  userId: string
): Promise<StoredAnalysis[]> {
  if (!getSupabaseConfig().configured) return [];
  try {
    const supabase = await createClient();
    if (!supabase) return [];
    const { data, error } = await supabase
      .from("analysis_records")
      .select("payload")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error || !Array.isArray(data)) return [];
    return data
      .map((row) => row.payload as StoredAnalysis)
      .filter((item) => item && typeof item.id === "string")
      .map(sanitizeAnalysisForClient);
  } catch {
    return [];
  }
}

export async function deleteSupabaseAnalysisForUser(
  userId: string,
  analysisId: string
): Promise<void> {
  if (!getSupabaseConfig().configured) return;
  try {
    const supabase = await createClient();
    if (!supabase) return;
    await supabase
      .from("analysis_records")
      .delete()
      .eq("user_id", userId)
      .eq("id", analysisId);
  } catch {
    // Table optional before SQL migration is run
  }
}

export async function reserveAuthoritativeAnalysisCredit(params: {
  user: PublicUser;
  tier: AnalysisTierId;
  analysisId: string;
  idempotencyKey?: string | null;
  reason?: string;
}): Promise<ReserveCreditOutcome> {
  const cost = getConfiguredAnalysisCreditCost(params.tier);
  const reservationToken = crypto.randomBytes(24).toString("hex");
  const tokenHash = sha256Hex(reservationToken);
  const cleanIdem =
    typeof params.idempotencyKey === "string" && params.idempotencyKey.trim()
      ? params.idempotencyKey.trim().slice(0, 128)
      : null;

  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data, error } = await supabase.rpc("reserve_analysis_credit", {
          p_tier: params.tier,
          p_analysis_id: params.analysisId,
          p_idempotency_key: cleanIdem,
          p_cost: cost,
          p_token_hash: tokenHash,
          p_reason:
            params.reason ||
            `Reserved ${cost} ${params.tier} credit for AI analysis`,
        });

        if (!error && data && typeof data === "object") {
          const res = data as Record<string, unknown>;
          const outcome = String(res.outcome || "");
          const basicCredits = Number(res.basic_credits ?? params.user.basicCredits);
          const advancedCredits = Number(
            res.advanced_credits ?? params.user.advancedCredits
          );

          if (res.ok === true) {
            let existingAnalysis: StoredAnalysis | null = null;
            if (outcome === "idempotent_completed" && cleanIdem) {
              existingAnalysis = await findSupabaseAnalysisByIdempotencyKey(
                params.user.id,
                cleanIdem
              );
            }
            return {
              ok: true,
              backendSource: "supabase",
              outcome:
                outcome === "idempotent_completed"
                  ? "idempotent_completed"
                  : outcome === "reserved_unlimited"
                    ? "reserved_unlimited"
                    : "reserved",
              transactionId: String(res.transaction_id),
              reservationToken,
              cost: params.user.unlimitedAccess ? 0 : cost,
              previousBalance: Number(res.previous_balance ?? basicCredits),
              newBalance: Number(res.new_balance ?? basicCredits),
              basicCredits,
              advancedCredits,
              existingAnalysis,
              existingUser: {
                ...params.user,
                basicCredits,
                advancedCredits,
              },
            };
          }

          return {
            ok: false,
            backendSource: "supabase",
            outcome:
              outcome === "in_progress_duplicate"
                ? "in_progress_duplicate"
                : "insufficient_credits",
            errorCode:
              outcome === "in_progress_duplicate"
                ? "REQUEST_IN_PROGRESS"
                : "QUOTA_EXHAUSTED",
            basicCredits,
            advancedCredits,
          };
        }

        if (error && !isMissingCreditSchemaError(error)) {
          throw new Error(`CREDIT_RESERVE_FAILED: ${error.message}`);
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("CREDIT_RESERVE_FAILED:")) {
        throw err;
      }
      // Fall back cleanly if RPC is unavailable
    }
  }

  // Local transactional store fallback (offline / unit tests / un-migrated Supabase)
  const localRes = await reserveLocalAnalysisCredit({
    userId: params.user.id,
    tier: params.tier,
    analysisId: params.analysisId,
    idempotencyKey: cleanIdem,
    cost,
    reservationTokenHash: tokenHash,
    reason: params.reason,
  });

  if (!localRes.ok) {
    return {
      ok: false,
      backendSource: "local_store",
      outcome: localRes.outcome,
      errorCode:
        localRes.outcome === "in_progress_duplicate"
          ? "REQUEST_IN_PROGRESS"
          : localRes.outcome === "user_not_found"
            ? "USER_NOT_FOUND"
            : "QUOTA_EXHAUSTED",
      basicCredits: localRes.user?.basicCredits ?? params.user.basicCredits,
      advancedCredits: localRes.user?.advancedCredits ?? params.user.advancedCredits,
    };
  }

  return {
    ok: true,
    backendSource: "local_store",
    outcome: localRes.outcome,
    transactionId: localRes.transaction.id,
    reservationToken,
    cost: params.user.unlimitedAccess ? 0 : cost,
    previousBalance: localRes.transaction.previousBalance,
    newBalance: localRes.transaction.newBalance,
    basicCredits: localRes.user.basicCredits,
    advancedCredits: localRes.user.advancedCredits,
    existingAnalysis: localRes.existingAnalysis ?? null,
    existingUser: localRes.user,
  };
}

export async function finalizeAuthoritativeAnalysisCreditAndRecord(params: {
  backendSource: CreditBackendSource;
  transactionId: string;
  reservationToken: string;
  user: PublicUser;
  analysis: StoredAnalysis;
  reason?: string;
}): Promise<{
  user: PublicUser;
  analysis: StoredAnalysis;
  transaction: {
    id: string;
    analysisId: string | null;
    transactionType: string;
    creditTier: AnalysisTierId;
    creditAmount: number;
    previousBalance: number;
    newBalance: number;
    status: string;
  };
}> {
  if (params.backendSource === "supabase") {
    const supabase = await createClient();
    if (!supabase) {
      throw new Error("SUPABASE_CLIENT_UNAVAILABLE");
    }

    const cleanForDb = sanitizeAnalysisForClient(params.analysis);
    const { error: insertErr } = await supabase.from("analysis_records").upsert(
      {
        id: cleanForDb.id,
        user_id: cleanForDb.userId,
        idempotency_key: cleanForDb.idempotencyKey ?? null,
        tier: cleanForDb.tier,
        focus: cleanForDb.focus,
        payload: cleanForDb,
        created_at: cleanForDb.createdAt,
      },
      { onConflict: "id" }
    );
    if (insertErr && !isMissingCreditSchemaError(insertErr)) {
      throw new Error(`ANALYSIS_PERSIST_FAILED: ${insertErr.message}`);
    }

    const { data, error: finErr } = await supabase.rpc(
      "finalize_analysis_credit",
      {
        p_transaction_id: params.transactionId,
        p_analysis_id: params.analysis.id,
        p_token: params.reservationToken,
        p_reason:
          params.reason ||
          `AI ${params.analysis.tier} analysis completed successfully`,
      }
    );
    if (finErr || !data || typeof data !== "object") {
      throw new Error(
        `CREDIT_FINALIZE_FAILED: ${finErr?.message || "Missing RPC response"}`
      );
    }

    const res = data as Record<string, unknown>;
    const basicCredits = Number(res.basic_credits ?? params.user.basicCredits);
    const advancedCredits = Number(
      res.advanced_credits ?? params.user.advancedCredits
    );
    const cost = params.user.unlimitedAccess
      ? 0
      : getConfiguredAnalysisCreditCost(params.analysis.tier);

    const updatedUser =
      (await saveLocalAnalysisRecordMirror(params.analysis, {
        plan: params.user.plan,
        basicCredits,
        advancedCredits,
      })) ?? {
        ...params.user,
        basicCredits,
        advancedCredits,
      };

    return {
      user: updatedUser,
      analysis: cleanForDb,
      transaction: {
        id: String(res.transaction_id ?? params.transactionId),
        analysisId: params.analysis.id,
        transactionType: "charge",
        creditTier: params.analysis.tier,
        creditAmount: -cost,
        previousBalance: Number(res.previous_balance ?? basicCredits),
        newBalance: Number(res.new_balance ?? basicCredits),
        status: "completed",
      },
    };
  }

  const localFin = await finalizeLocalAnalysisCreditAndRecordAnalysis({
    transactionId: params.transactionId,
    reservationToken: params.reservationToken,
    analysis: params.analysis,
    reason: params.reason,
  });

  return {
    user: localFin.user,
    analysis: localFin.analysis,
    transaction: {
      id: localFin.transaction.id,
      analysisId: localFin.transaction.analysisId,
      transactionType: localFin.transaction.transactionType,
      creditTier: localFin.transaction.creditTier,
      creditAmount: localFin.transaction.creditAmount,
      previousBalance: localFin.transaction.previousBalance,
      newBalance: localFin.transaction.newBalance,
      status: localFin.transaction.status,
    },
  };
}

export async function releaseAuthoritativeAnalysisCredit(params: {
  backendSource: CreditBackendSource;
  user: PublicUser;
  transactionId: string;
  analysisId: string;
  reservationToken: string;
  reason?: string;
}): Promise<{
  basicCredits: number;
  advancedCredits: number;
  released: boolean;
}> {
  if (params.backendSource === "supabase") {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data, error } = await supabase.rpc("release_analysis_credit", {
          p_transaction_id: params.transactionId,
          p_analysis_id: params.analysisId,
          p_token: params.reservationToken,
          p_reason:
            params.reason ||
            "AI analysis could not complete — reserved credit released",
        });
        if (!error && data && typeof data === "object") {
          const res = data as Record<string, unknown>;
          const basicCredits = Number(res.basic_credits ?? params.user.basicCredits);
          const advancedCredits = Number(
            res.advanced_credits ?? params.user.advancedCredits
          );
          await ensureSupabaseUserRecord({
            id: params.user.id,
            email: params.user.email,
            name: params.user.name,
            emailVerified: true,
            authoritativeAccount: {
              plan: params.user.plan,
              basicCredits,
              advancedCredits,
            },
          });
          return { basicCredits, advancedCredits, released: true };
        }
      }
    } catch (err) {
      console.error(
        "[credits] Failed to release Supabase reservation:",
        err instanceof Error ? err.message : "unknown"
      );
    }
    return {
      basicCredits: params.user.basicCredits,
      advancedCredits: params.user.advancedCredits,
      released: false,
    };
  }

  const released = await releaseLocalAnalysisCredit({
    userId: params.user.id,
    transactionId: params.transactionId,
    analysisId: params.analysisId,
    reservationToken: params.reservationToken,
    reason: params.reason,
  });
  return {
    basicCredits: released.user.basicCredits,
    advancedCredits: released.user.advancedCredits,
    released: true,
  };
}

export async function fetchCreditLedgerForUser(
  user: PublicUser
): Promise<{
  account: {
    plan: SubscriptionPlanId;
    basicCredits: number;
    advancedCredits: number;
    unlimitedAccess: boolean;
  };
  creditCosts: Record<AnalysisTierId, number>;
  transactions: CreditTransactionRecord[];
  tableReady: boolean;
}> {
  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data: txData, error: txErr } = await supabase
          .from("credit_transactions")
          .select(
            "id, user_id, analysis_id, idempotency_key, credit_tier, transaction_type, credit_amount, previous_balance, new_balance, status, reason, metadata, created_at, updated_at"
          )
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(100);

        if (!txErr && Array.isArray(txData)) {
          return {
            account: {
              plan: user.plan,
              basicCredits: user.basicCredits,
              advancedCredits: user.advancedCredits,
              unlimitedAccess: user.unlimitedAccess,
            },
            creditCosts: {
              basic: getConfiguredAnalysisCreditCost("basic"),
              advanced: getConfiguredAnalysisCreditCost("advanced"),
            },
            transactions: txData.map((r) =>
              mapSupabaseTxRow(r as Record<string, unknown>)
            ),
            tableReady: true,
          };
        }
      }
    } catch {
      // Fall back cleanly to local ledger
    }
  }

  const localTxs = await listLocalCreditTransactionsForUser(user.id);
  return {
    account: {
      plan: user.plan,
      basicCredits: user.basicCredits,
      advancedCredits: user.advancedCredits,
      unlimitedAccess: user.unlimitedAccess,
    },
    creditCosts: {
      basic: getConfiguredAnalysisCreditCost("basic"),
      advanced: getConfiguredAnalysisCreditCost("advanced"),
    },
    transactions: localTxs,
    tableReady: false,
  };
}
