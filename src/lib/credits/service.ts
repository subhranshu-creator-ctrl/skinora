import crypto from "node:crypto";
import type { AnalysisTierId } from "@/data/glowai4u";
import { GeminiAnalysisError } from "@/lib/ai/geminiVisionEngine";
import { getConfiguredAnalysisCreditCost } from "@/lib/credits/config";
import {
  ensureSupabaseUserRecord,
  finalizeLocalAnalysisCreditAndRecordAnalysis,
  listLocalCreditTransactionsForUser,
  releaseLocalAnalysisCredit,
  reserveLocalAnalysisCredit,
  type CreditTransactionRecord,
  type PublicUser,
  type StoredAnalysis,
  type SubscriptionPlanId,
} from "@/lib/serverStore";
import {
  consumeSupabaseCreditAndRecordAnalysis,
  deleteSupabaseAnalysisForUser as deleteSupabaseAnalysisInDb,
  ensureSupabaseProfileInDb,
  findSupabaseIdempotentAnalysisForUser,
  listSupabaseAnalysesForUser as listSupabaseAnalysesInDb,
  querySupabaseCreditLedgerRows,
} from "@/lib/supabase/creditsStore";
import { getSupabaseConfig } from "@/lib/supabase/config";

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

function sha256Hex(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

export async function ensureAuthoritativeCreditAccount(params: {
  userId: string;
  email: string;
  name: string;
  emailVerified: boolean;
}): Promise<{ user: PublicUser; account: AuthoritativeCreditAccount }> {
  const { configured } = getSupabaseConfig();
  if (configured) {
    // Strictly read/initialize via public.user_profiles (`ensure_user_profile` RPC);
    // never fall back to local JSON when Supabase is configured.
    const user = await ensureSupabaseProfileInDb({
      id: params.userId,
      email: params.email,
      name: params.name,
      emailVerified: params.emailVerified,
    });
    if (!user) {
      throw new Error("SUPABASE_PROFILE_UNAVAILABLE");
    }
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
  return (await findSupabaseIdempotentAnalysisForUser(userId, cleanKey)) ?? null;
}

export async function listSupabaseAnalysesForUser(
  userId: string
): Promise<StoredAnalysis[]> {
  if (!getSupabaseConfig().configured) return [];
  return (await listSupabaseAnalysesInDb(userId)) ?? [];
}

export async function deleteSupabaseAnalysisForUser(
  userId: string,
  analysisId: string
): Promise<void> {
  if (!getSupabaseConfig().configured) return;
  await deleteSupabaseAnalysisInDb(userId, analysisId);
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
    if (cleanIdem) {
      const existingAnalysis = await findSupabaseIdempotentAnalysisForUser(
        params.user.id,
        cleanIdem
      );
      if (existingAnalysis) {
        const freshProfile =
          (await ensureSupabaseProfileInDb({
            id: params.user.id,
            email: params.user.email,
            name: params.user.name,
            emailVerified: true,
          })) ?? params.user;
        const bal =
          params.tier === "advanced"
            ? freshProfile.advancedCredits
            : freshProfile.basicCredits;
        return {
          ok: true,
          backendSource: "supabase",
          outcome: "idempotent_completed",
          transactionId: existingAnalysis.transactionId ?? params.analysisId,
          reservationToken,
          cost: freshProfile.unlimitedAccess ? 0 : cost,
          previousBalance: bal,
          newBalance: bal,
          basicCredits: freshProfile.basicCredits,
          advancedCredits: freshProfile.advancedCredits,
          existingAnalysis,
          existingUser: freshProfile,
        };
      }
    }

    const profile = await ensureSupabaseProfileInDb({
      id: params.user.id,
      email: params.user.email,
      name: params.user.name,
      emailVerified: true,
    });
    if (!profile) {
      return {
        ok: false,
        backendSource: "supabase",
        outcome: "user_not_found",
        errorCode: "USER_NOT_FOUND",
        basicCredits: 0,
        advancedCredits: 0,
      };
    }

    const available = profile.unlimitedAccess
      ? 999999
      : params.tier === "advanced"
        ? profile.advancedCredits
        : profile.basicCredits;

    if (!profile.unlimitedAccess && available < cost) {
      return {
        ok: false,
        backendSource: "supabase",
        outcome: "insufficient_credits",
        errorCode: "QUOTA_EXHAUSTED",
        basicCredits: profile.basicCredits,
        advancedCredits: profile.advancedCredits,
      };
    }

    return {
      ok: true,
      backendSource: "supabase",
      outcome: profile.unlimitedAccess ? "reserved_unlimited" : "reserved",
      transactionId: crypto.randomUUID(),
      reservationToken,
      cost: profile.unlimitedAccess ? 0 : cost,
      previousBalance: available,
      newBalance: available,
      basicCredits: profile.basicCredits,
      advancedCredits: profile.advancedCredits,
      existingUser: profile,
    };
  }

  // Local transactional store (offline / unit tests when Supabase is not configured)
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
  idempotentReplay?: boolean;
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
    const cost = params.user.unlimitedAccess
      ? 0
      : getConfiguredAnalysisCreditCost(params.analysis.tier);
    const consumed = await consumeSupabaseCreditAndRecordAnalysis({
      idempotencyKey: params.analysis.idempotencyKey ?? params.analysis.id,
      analysisId: params.analysis.id,
      userId: params.user.id,
      emailVerified: true,
      isPrivileged: params.user.unlimitedAccess,
      tier: params.analysis.tier,
      focus: params.analysis.focus,
      categories: params.analysis.categories,
      summary: params.analysis.summary,
      detectedConcerns: params.analysis.detectedConcerns,
      markers: params.analysis.markers,
      recommendations: params.analysis.recommendations,
      suggestedRoutine: params.analysis.suggestedRoutine,
      recommendedProductsNote: params.analysis.recommendedProductsNote,
      advancedReport: params.analysis.advancedReport,
      imageStorageKey: params.analysis.imageStorageKey,
      imageMimeType: params.analysis.imageMimeType,
      imageRetained: params.analysis.imageRetained,
    });

    if (!consumed) {
      throw new Error("CREDIT_FINALIZE_FAILED: Missing RPC response");
    }

    if (!consumed.ok) {
      if (consumed.code === "QUOTA_EXHAUSTED") {
        throw new GeminiAnalysisError({
          code: "QUOTA_EXHAUSTED",
          message:
            "Your available analysis credits are exhausted. Please upgrade to continue.",
          httpStatus: 403,
          category: "quota_exhausted",
          retryable: false,
        });
      }
      throw new Error(`CREDIT_FINALIZE_FAILED: ${consumed.code}`);
    }

    const updatedUser: PublicUser = {
      ...consumed.user,
      gender: consumed.user.gender ?? params.user.gender ?? null,
      memberId: consumed.user.memberId ?? params.user.memberId ?? null,
      whatsappNumber:
        consumed.user.whatsappNumber ?? params.user.whatsappNumber ?? null,
      preferredReportDelivery:
        consumed.user.preferredReportDelivery ??
        params.user.preferredReportDelivery ??
        "email",
    };

    const newBal = updatedUser.unlimitedAccess
      ? 999999
      : params.analysis.tier === "advanced"
        ? updatedUser.advancedCredits
        : updatedUser.basicCredits;
    const prevBal = updatedUser.unlimitedAccess
      ? 999999
      : consumed.idempotentReplay
        ? newBal
        : newBal + cost;

    return {
      user: updatedUser,
      analysis: consumed.analysis,
      idempotentReplay: consumed.idempotentReplay,
      transaction: {
        id: consumed.analysis.transactionId ?? params.transactionId,
        analysisId: consumed.analysis.id,
        transactionType: "charge",
        creditTier: params.analysis.tier,
        creditAmount: updatedUser.unlimitedAccess ? 0 : -cost,
        previousBalance: prevBal,
        newBalance: newBal,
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
    idempotentReplay: Boolean(localFin.idempotentReplay),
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
    // Atomic deduction in Supabase only executes upon successful finalization;
    // re-fetch the live untouched balance from public.user_profiles.
    const fresh = await ensureSupabaseProfileInDb({
      id: params.user.id,
      email: params.user.email,
      name: params.user.name,
      emailVerified: true,
    }).catch(() => null);
    return {
      basicCredits: fresh?.basicCredits ?? params.user.basicCredits,
      advancedCredits: fresh?.advancedCredits ?? params.user.advancedCredits,
      released: true,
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
    const ledger = await querySupabaseCreditLedgerRows(user.id);
    const transactions: CreditTransactionRecord[] = [];

    if (ledger) {
      for (const tx of ledger.transactions) {
        const tier: AnalysisTierId =
          tx.tier === "advanced" ? "advanced" : "basic";
        const newBal = tx.is_privileged
          ? 999999
          : tier === "advanced"
            ? Number(tx.advanced_credits_after ?? 0)
            : Number(tx.basic_credits_after ?? 0);
        const delta = Number(tx.delta ?? 0);
        transactions.push({
          id: String(tx.id),
          userId: String(tx.user_id),
          analysisId: tx.analysis_id ? String(tx.analysis_id) : null,
          idempotencyKey: tx.idempotency_key ? String(tx.idempotency_key) : null,
          creditTier: tier,
          transactionType: "charge",
          creditAmount: delta,
          previousBalance: tx.is_privileged ? 999999 : Math.max(0, newBal - delta),
          newBalance: newBal,
          status: "completed",
          reason: tx.is_privileged
            ? "Complimentary privileged access"
            : `AI ${tier} analysis completed`,
          createdAt: String(tx.created_at),
          updatedAt: String(tx.created_at),
        });
      }

      for (const g of ledger.grants) {
        if (g.basic_credits_delta > 0) {
          const after = Number(g.basic_credits_after ?? g.basic_credits_delta);
          transactions.push({
            id: `${g.id}-basic`,
            userId: String(g.user_id),
            analysisId: null,
            idempotencyKey: `${g.idempotency_key}:basic`,
            creditTier: "basic",
            transactionType: "allocation",
            creditAmount: Number(g.basic_credits_delta),
            previousBalance: Math.max(0, after - Number(g.basic_credits_delta)),
            newBalance: after,
            status: "completed",
            reason: g.notes || "Initial Free Plan Basic AI Analysis credits",
            createdAt: String(g.created_at),
            updatedAt: String(g.created_at),
          });
        }
        if (g.advanced_credits_delta > 0) {
          const after = Number(
            g.advanced_credits_after ?? g.advanced_credits_delta
          );
          transactions.push({
            id: `${g.id}-advanced`,
            userId: String(g.user_id),
            analysisId: null,
            idempotencyKey: `${g.idempotency_key}:advanced`,
            creditTier: "advanced",
            transactionType: "allocation",
            creditAmount: Number(g.advanced_credits_delta),
            previousBalance: Math.max(
              0,
              after - Number(g.advanced_credits_delta)
            ),
            newBalance: after,
            status: "completed",
            reason: g.notes || "Initial Free Plan Advanced AI Analysis credits",
            createdAt: String(g.created_at),
            updatedAt: String(g.created_at),
          });
        }
      }

      transactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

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
      transactions,
      tableReady: Boolean(ledger),
    };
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
