import type { AnalysisTierId } from "@/data/glowai4u";
import { getPublishedPricingPlans } from "@/lib/pricing/service";
import { getRecentDiagnosticEvents } from "@/lib/ai/diagnostics";
import {
  resolveConfiguredGeminiKey,
  resolveVisionCandidateModels,
} from "@/lib/ai/geminiVisionEngine";
import { getSessionUser } from "@/lib/auth";
import { CEO_EMAIL, hasVerifiedCeoRole } from "@/lib/founder";
import {
  deleteReviewAsAdmin,
  fetchAllReviewsForAdmin,
  moderateReviewAsAdmin,
} from "@/lib/reviews/service";
import {
  adjustLocalCreditsByCeo,
  appendLocalCeoAuditLog,
  DEFAULT_WEBSITE_SETTINGS,
  findLocalAnalysisRecordById,
  getLocalWebsiteSettings,
  listAllLocalAnalysesMetadata,
  listAllLocalCreditTransactions,
  listLocalCeoAuditLogs,
  listLocalPayments,
  listLocalSubscriptions,
  listLocalSupportEnquiries,
  listLocalUsersWithStats,
  normalizeWebsiteSettingsBrand,
  sanitizeAnalysisForClient,
  updateLocalPaymentStatus,
  updateLocalSubscriptionRecord,
  updateLocalSupportEnquiry,
  updateLocalUserStatus,
  updateLocalWebsiteSettings,
  type CeoAuditLogRecord,
  type CreditTransactionRecord,
  type PublicUser,
  type StoredAnalysis,
  type StoredContactEnquiry,
  type StoredPaymentRecord,
  type StoredSubscriptionRecord,
  type SubscriptionPlanId,
  type WebsiteSettingsConfig,
} from "@/lib/serverStore";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { normalizeUserGender, type UserGender } from "@/lib/memberId/gender";
import { createClient } from "@/lib/supabase/server";
import { fetchAndRecoverAllSupabaseUsers } from "@/lib/users/supabaseSync";

export type CeoGuardResult =
  | { ok: true; user: PublicUser }
  | { ok: false; status: 401 | 403; error: string; code: "UNAUTHORIZED" | "FORBIDDEN" };

function isMissingCeoSchemaError(error: { code?: string; message?: string } | null): boolean {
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

/**
 * Authoritative server-side CEO guard.
 * Requires:
 *  1) Verified authenticated session
 *  2) Active account status (not suspended)
 *  3) Confirmed CEO email + verified `ceo` role (verified by Supabase RPC when schema exists)
 */
export async function requireCeoSession(
  overrideUser?: PublicUser | null
): Promise<CeoGuardResult> {
  const user = overrideUser !== undefined ? overrideUser : await getSessionUser();
  if (!user) {
    return {
      ok: false,
      status: 401,
      error: "Authentication required to access CEO Control Centre.",
      code: "UNAUTHORIZED",
    };
  }

  const verifiedRoleOk =
    user.isCeo === true &&
    user.role === "ceo" &&
    user.accountStatus === "active" &&
    hasVerifiedCeoRole({
      email: user.email,
      emailVerified: true,
      role: user.role,
      accountStatus: user.accountStatus,
    });

  if (!verifiedRoleOk) {
    return {
      ok: false,
      status: 403,
      error: "Access denied. Verified CEO authorization is required.",
      code: "FORBIDDEN",
    };
  }

  if (overrideUser === undefined && getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data, error } = await supabase.rpc("is_skinbeauty_ceo");
        if (!error && data === false) {
          return {
            ok: false,
            status: 403,
            error: "Access denied. Database CEO role verification failed.",
            code: "FORBIDDEN",
          };
        }
      }
    } catch {
      // Fallback to verified server identity already established by Supabase auth.getUser()
    }
  }

  return { ok: true, user };
}

export interface CeoManagedUserRow {
  id: string;
  memberId: string | null;
  name: string;
  email: string;
  gender: UserGender | null;
  emailVerified: boolean;
  plan: SubscriptionPlanId;
  role: "customer" | "founder" | "ceo";
  accountStatus: "active" | "suspended";
  activityStatus: "active_recent" | "idle" | "suspended";
  basicCredits: number;
  advancedCredits: number;
  totalAnalyses: number;
  lastAnalysisAt: string | null;
  lastSignInAt: string | null;
  lastLoginAt: string | null;
  lastActivityAt: string | null;
  loginCount: number;
  registeredAt: string;
  createdAt: string;
  whatsappNumber: string | null;
  preferredReportDelivery: "email" | "whatsapp";
}

export interface CeoUserManagementStats {
  totalRegisteredUsers: number;
  newRegistrationsToday: number;
  newRegistrationsThisMonth: number;
  currentlyActiveUsers: number;
  activityWindowDays: number;
}

const ACTIVE_USER_WINDOW_DAYS = 30;

function computeActivityStatus(params: {
  accountStatus: "active" | "suspended";
  lastActivityAt: string | null;
  lastLoginAt: string | null;
  lastSignInAt: string | null;
  nowMs: number;
}): "active_recent" | "idle" | "suspended" {
  if (params.accountStatus === "suspended") return "suspended";
  const latest = params.lastActivityAt ?? params.lastLoginAt ?? params.lastSignInAt;
  if (!latest) return "idle";
  const ms = new Date(latest).getTime();
  if (Number.isNaN(ms)) return "idle";
  return params.nowMs - ms <= ACTIVE_USER_WINDOW_DAYS * 86400000
    ? "active_recent"
    : "idle";
}

function computeUserManagementStats(rows: CeoManagedUserRow[]): CeoUserManagementStats {
  const now = new Date();
  const todayUtcPrefix = now.toISOString().slice(0, 10);
  const monthUtcPrefix = now.toISOString().slice(0, 7);

  let newRegistrationsToday = 0;
  let newRegistrationsThisMonth = 0;
  let currentlyActiveUsers = 0;

  for (const row of rows) {
    const regIso = row.registeredAt || row.createdAt;
    if (regIso) {
      if (regIso.slice(0, 10) === todayUtcPrefix) {
        newRegistrationsToday += 1;
      }
      if (regIso.slice(0, 7) === monthUtcPrefix) {
        newRegistrationsThisMonth += 1;
      }
    }
    if (row.activityStatus === "active_recent") {
      currentlyActiveUsers += 1;
    }
  }

  return {
    totalRegisteredUsers: rows.length,
    newRegistrationsToday,
    newRegistrationsThisMonth,
    currentlyActiveUsers,
    activityWindowDays: ACTIVE_USER_WINDOW_DAYS,
  };
}

export async function listCeoUsers(filters?: {
  q?: string;
  plan?: string;
  status?: string;
  regDate?: string;
  page?: number;
  pageSize?: number;
}) {
  let rows: CeoManagedUserRow[] = [];
  let source: "supabase" | "local_store" = "local_store";
  let recoveredCount = 0;
  let syncWarning: string | null = null;
  const now = new Date();
  const nowMs = now.getTime();
  const supabaseConfigured = getSupabaseConfig().configured;

  if (supabaseConfigured) {
    // 1) Authoritative Supabase Auth + Database merge (recovers any unsynced registrations permanently)
    try {
      const adminSync = await fetchAndRecoverAllSupabaseUsers();
      if (adminSync.ok) {
        source = "supabase";
        recoveredCount = adminSync.recoveredCount;
        rows = adminSync.users.map((u) => ({
          id: u.id,
          memberId: u.memberId,
          name: u.name,
          email: u.email,
          gender: u.gender,
          emailVerified: u.emailVerified,
          plan: u.plan,
          role: u.role,
          accountStatus: u.accountStatus,
          activityStatus: computeActivityStatus({
            accountStatus: u.accountStatus,
            lastActivityAt: u.lastActivityAt,
            lastLoginAt: u.lastLoginAt,
            lastSignInAt: u.lastSignInAt,
            nowMs,
          }),
          basicCredits: u.basicCredits,
          advancedCredits: u.advancedCredits,
          totalAnalyses: u.totalAnalyses,
          lastAnalysisAt: u.lastAnalysisAt,
          lastSignInAt: u.lastSignInAt,
          lastLoginAt: u.lastLoginAt,
          lastActivityAt: u.lastActivityAt,
          loginCount: u.loginCount,
          registeredAt: u.registeredAt,
          createdAt: u.createdAt,
          whatsappNumber: u.whatsappNumber,
          preferredReportDelivery: u.preferredReportDelivery,
        }));
      }
    } catch (err) {
      console.warn(
        "[ceo] Service-role auth user sync unavailable:",
        err instanceof Error ? err.message : "unknown"
      );
    }

    // 2) Self-healing SECURITY DEFINER RPC (`ceo_list_users`) + resilient RLS table fallbacks
    if (source !== "supabase") {
      try {
        const supabase = await createClient();
        if (supabase) {
          const { data, error } = await supabase.rpc("ceo_list_users");
          if (!error && Array.isArray(data)) {
            source = "supabase";
            rows = (data as Record<string, unknown>[]).map((r) => {
              const accountStatus: "active" | "suspended" =
                r.account_status === "suspended" ? "suspended" : "active";
              const registeredAt = String(
                r.registered_at ?? r.created_at ?? now.toISOString()
              );
              const lastSignInAt = r.last_sign_in_at
                ? String(r.last_sign_in_at)
                : null;
              const lastLoginAt = r.last_login_at
                ? String(r.last_login_at)
                : lastSignInAt;
              const lastActivityAt = r.last_activity_at
                ? String(r.last_activity_at)
                : lastLoginAt;
              return {
                id: String(r.id),
                memberId: r.member_id ? String(r.member_id).toUpperCase() : null,
                name: String(r.name ?? "Member"),
                email: String(r.email ?? ""),
                gender: normalizeUserGender(r.gender),
                emailVerified: Boolean(r.email_verified),
                plan: (r.plan as SubscriptionPlanId) || "free",
                role:
                  r.role === "ceo" || r.role === "founder"
                    ? r.role
                    : "customer",
                accountStatus,
                activityStatus: computeActivityStatus({
                  accountStatus,
                  lastActivityAt,
                  lastLoginAt,
                  lastSignInAt,
                  nowMs,
                }),
                basicCredits: Number(r.basic_credits ?? 0),
                advancedCredits: Number(r.advanced_credits ?? 0),
                totalAnalyses: Number(r.total_analyses ?? 0),
                lastAnalysisAt: r.last_analysis_at ? String(r.last_analysis_at) : null,
                lastSignInAt,
                lastLoginAt,
                lastActivityAt,
                loginCount: Number(r.login_count ?? (lastLoginAt ? 1 : 0)),
                registeredAt,
                createdAt: String(r.created_at ?? registeredAt),
                whatsappNumber: r.whatsapp_number ? String(r.whatsapp_number) : null,
                preferredReportDelivery:
                  r.preferred_report_delivery === "whatsapp" ? "whatsapp" : "email",
              };
            });
          } else {
            if (error && !isMissingCeoSchemaError(error)) {
              console.warn("[ceo] ceo_list_users RPC error:", error.message);
            }

            // Progressive column fallback on RLS-protected tables so partial migrations never drop users to /tmp
            const queryProfiles = async () => {
              const rich = await supabase
                .from("user_profiles")
                .select(
                  "user_id, member_id, full_name, email, gender, whatsapp_number, preferred_report_delivery, account_status, subscription_plan, registered_at, last_login_at, last_activity_at, login_count, email_verified, created_at"
                )
                .order("created_at", { ascending: false });
              if (!rich.error) return rich;
              const base = await supabase
                .from("user_profiles")
                .select("user_id, full_name, email, whatsapp_number, preferred_report_delivery, created_at")
                .order("created_at", { ascending: false });
              return base;
            };

            const queryCredits = async () => {
              const rich = await supabase
                .from("user_credit_accounts")
                .select("user_id, plan, role, account_status, basic_credits, advanced_credits, created_at");
              if (!rich.error) return rich;
              return await supabase
                .from("user_credit_accounts")
                .select("user_id, plan, basic_credits, advanced_credits, created_at");
            };

            const [profilesRes, creditsRes] = await Promise.all([
              queryProfiles(),
              queryCredits(),
            ]);

            const hasProfiles = !profilesRes.error && Array.isArray(profilesRes.data);
            const hasCredits = !creditsRes.error && Array.isArray(creditsRes.data);

            if (hasProfiles || hasCredits) {
              source = "supabase";
              const profileMap = new Map<string, Record<string, unknown>>();
              const creditMap = new Map<string, Record<string, unknown>>();
              const orderedIds: string[] = [];
              const seenIds = new Set<string>();

              if (hasProfiles) {
                for (const p of profilesRes.data as unknown as Record<string, unknown>[]) {
                  const uid = String(p.user_id);
                  profileMap.set(uid, p);
                  if (!seenIds.has(uid)) {
                    seenIds.add(uid);
                    orderedIds.push(uid);
                  }
                }
              }
              if (hasCredits) {
                for (const c of creditsRes.data as unknown as Record<string, unknown>[]) {
                  const uid = String(c.user_id);
                  creditMap.set(uid, c);
                  if (!seenIds.has(uid)) {
                    seenIds.add(uid);
                    orderedIds.push(uid);
                  }
                }
              }

              rows = orderedIds.map((uid) => {
                const p = profileMap.get(uid);
                const credit = creditMap.get(uid);
                const email = String(p?.email ?? "");
                const isCeoAccount = email.toLowerCase() === CEO_EMAIL;
                const accountStatus: "active" | "suspended" =
                  p?.account_status === "suspended" ||
                  credit?.account_status === "suspended"
                    ? "suspended"
                    : "active";
                const registeredAt = String(
                  p?.registered_at ?? p?.created_at ?? credit?.created_at ?? now.toISOString()
                );
                const lastLoginAt = p?.last_login_at ? String(p.last_login_at) : null;
                const lastActivityAt = p?.last_activity_at
                  ? String(p.last_activity_at)
                  : lastLoginAt;
                const rawRole = String(credit?.role ?? (isCeoAccount ? "ceo" : "customer"));
                return {
                  id: uid,
                  memberId: p?.member_id ? String(p.member_id).toUpperCase() : null,
                  name: String(p?.full_name ?? (email ? email.split("@")[0] : "Member")),
                  email,
                  gender: normalizeUserGender(p?.gender),
                  emailVerified: Boolean(p?.email_verified),
                  plan:
                    ((credit?.plan ?? p?.subscription_plan) as SubscriptionPlanId) ||
                    "free",
                  role:
                    rawRole === "ceo" || rawRole === "founder"
                      ? rawRole
                      : isCeoAccount
                        ? "ceo"
                        : "customer",
                  accountStatus,
                  activityStatus: computeActivityStatus({
                    accountStatus,
                    lastActivityAt,
                    lastLoginAt,
                    lastSignInAt: lastLoginAt,
                    nowMs,
                  }),
                  basicCredits: Number(credit?.basic_credits ?? 2),
                  advancedCredits: Number(credit?.advanced_credits ?? 2),
                  totalAnalyses: 0,
                  lastAnalysisAt: null,
                  lastSignInAt: lastLoginAt,
                  lastLoginAt,
                  lastActivityAt,
                  loginCount: Number(p?.login_count ?? (lastLoginAt ? 1 : 0)),
                  registeredAt,
                  createdAt: String(p?.created_at ?? registeredAt),
                  whatsappNumber: p?.whatsapp_number ? String(p.whatsapp_number) : null,
                  preferredReportDelivery:
                    p?.preferred_report_delivery === "whatsapp" ? "whatsapp" : "email",
                };
              });
            }
          }
        }
      } catch (err) {
        console.warn(
          "[ceo] Supabase ceo_list_users fallback:",
          err instanceof Error ? err.message : "unknown"
        );
      }
    }
  }

  if (source === "local_store") {
    if (supabaseConfigured) {
      syncWarning =
        "Supabase permanent user sync requires either applying the latest SQL migration (20261225_permanent_supabase_user_sync.sql) or configuring SUPABASE_SERVICE_ROLE_KEY in Vercel.";
    }
    const local = await listLocalUsersWithStats();
    rows = local.map((u) => ({
      id: u.id,
      memberId: u.memberId ?? null,
      name: u.name,
      email: u.email,
      gender: normalizeUserGender(u.gender),
      emailVerified: u.emailVerified,
      plan: u.plan,
      role: u.role,
      accountStatus: u.accountStatus,
      activityStatus: computeActivityStatus({
        accountStatus: u.accountStatus,
        lastActivityAt: u.lastActivityAt,
        lastLoginAt: u.lastSignInAt,
        lastSignInAt: u.lastSignInAt,
        nowMs,
      }),
      basicCredits: u.basicCredits,
      advancedCredits: u.advancedCredits,
      totalAnalyses: u.totalAnalyses,
      lastAnalysisAt: u.lastAnalysisAt,
      lastSignInAt: u.lastSignInAt,
      lastLoginAt: u.lastSignInAt,
      lastActivityAt: u.lastActivityAt ?? u.lastSignInAt,
      loginCount: u.loginCount,
      registeredAt: u.createdAt,
      createdAt: u.createdAt,
      whatsappNumber: u.whatsappNumber ?? null,
      preferredReportDelivery:
        u.preferredReportDelivery === "whatsapp" ? "whatsapp" : "email",
    }));
  }

  // Always sort registered users strictly by registration date & time (newest first)
  rows.sort((a, b) => {
    const timeA = new Date(a.registeredAt || a.createdAt).getTime();
    const timeB = new Date(b.registeredAt || b.createdAt).getTime();
    if (!Number.isNaN(timeB) && !Number.isNaN(timeA) && timeB !== timeA) {
      return timeB - timeA;
    }
    return (b.registeredAt || b.createdAt).localeCompare(a.registeredAt || a.createdAt);
  });

  const stats = computeUserManagementStats(rows);

  const q = filters?.q?.trim().toLowerCase() ?? "";
  const plan = filters?.plan?.trim().toLowerCase() ?? "";
  const status = filters?.status?.trim().toLowerCase() ?? "";
  const regDate = filters?.regDate?.trim().toLowerCase() ?? "";
  const todayUtcPrefix = now.toISOString().slice(0, 10);
  const monthUtcPrefix = now.toISOString().slice(0, 7);
  const sevenDaysAgoMs = nowMs - 7 * 86400000;

  const filtered = rows.filter((u) => {
    if (q) {
      const hay = `${u.name} ${u.email} ${u.memberId ?? ""} ${u.id}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (plan && plan !== "all" && u.plan.toLowerCase() !== plan) return false;
    if (status && status !== "all" && u.accountStatus !== status) return false;
    if (regDate && regDate !== "all") {
      const regIso = u.registeredAt || u.createdAt;
      if (!regIso) return false;
      if (regDate === "today" && regIso.slice(0, 10) !== todayUtcPrefix) {
        return false;
      }
      if (regDate === "this_month" && regIso.slice(0, 7) !== monthUtcPrefix) {
        return false;
      }
      if (regDate === "last_7_days") {
        const regMs = new Date(regIso).getTime();
        if (Number.isNaN(regMs) || regMs < sevenDaysAgoMs) return false;
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(regDate) && regIso.slice(0, 10) !== regDate) {
        return false;
      }
    }
    return true;
  });

  const page = Math.max(1, filters?.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters?.pageSize ?? 25));
  const total = filtered.length;
  const start = (page - 1) * pageSize;
  return {
    source,
    recoveredCount,
    syncWarning,
    total,
    page,
    pageSize,
    users: filtered.slice(start, start + pageSize),
    allUsersCount: rows.length,
    stats,
  };
}

export async function updateCeoUserAccountStatus(params: {
  actor: PublicUser;
  targetUserId: string;
  accountStatus: "active" | "suspended";
  reason: string;
}) {
  const cleanReason = params.reason.trim();
  if (!cleanReason) {
    throw new Error("A reason is required when changing a user account status.");
  }

  if (getSupabaseConfig().configured) {
    const supabase = await createClient();
    if (supabase) {
      const { data, error } = await supabase.rpc("ceo_update_user_status", {
        p_target_user_id: params.targetUserId,
        p_account_status: params.accountStatus,
        p_reason: cleanReason,
      });
      if (!error && data) {
        await updateLocalUserStatus({
          targetUserId: params.targetUserId,
          accountStatus: params.accountStatus,
          reason: cleanReason,
          actorUserId: params.actor.id,
          actorEmail: params.actor.email,
        }).catch(() => undefined);
        return { source: "supabase" as const, result: data };
      }
      if (error && !isMissingCeoSchemaError(error)) {
        throw new Error(error.message || "Unable to update user status.");
      }
    }
  }

  const local = await updateLocalUserStatus({
    targetUserId: params.targetUserId,
    accountStatus: params.accountStatus,
    reason: cleanReason,
    actorUserId: params.actor.id,
    actorEmail: params.actor.email,
  });
  return { source: "local_store" as const, result: local };
}

export interface CeoAnalysisItem {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  tier: AnalysisTierId;
  focus: string;
  captureMode: string | null;
  summary: string;
  detectedConcernsCount: number;
  imageRetained: boolean;
  reportId: string | null;
  verificationRef: string | null;
  engineName: string | null;
  createdAt: string;
}

export async function listCeoAnalyses(filters?: {
  q?: string;
  tier?: string;
  focus?: string;
  limit?: number;
}) {
  let records: StoredAnalysis[] = [];
  let source: "supabase" | "local_store" = "local_store";

  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data, error } = await supabase
          .from("analysis_records")
          .select("id, user_id, tier, focus, payload, created_at")
          .order("created_at", { ascending: false })
          .limit(300);
        if (!error && Array.isArray(data)) {
          source = "supabase";
          records = data.map((row) => {
            const payload =
              row.payload && typeof row.payload === "object"
                ? (row.payload as StoredAnalysis)
                : ({} as StoredAnalysis);
            return sanitizeAnalysisForClient({
              ...payload,
              id: String(row.id),
              userId: String(row.user_id),
              tier: row.tier === "advanced" ? "advanced" : "basic",
              focus: (payload.focus || row.focus || "facial-skin") as StoredAnalysis["focus"],
              createdAt: String(row.created_at ?? payload.createdAt ?? new Date().toISOString()),
            });
          });
        } else if (error && !isMissingCeoSchemaError(error)) {
          console.warn("[ceo] analysis_records read warning:", error.message);
        }
      }
    } catch {
      // Fallback cleanly to local store
    }
  }

  if (source === "local_store") {
    records = await listAllLocalAnalysesMetadata();
  }

  const userList = await listCeoUsers({ page: 1, pageSize: 500 });
  const userMap = new Map(userList.users.map((u) => [u.id, u]));

  const q = filters?.q?.trim().toLowerCase() ?? "";
  const tier = filters?.tier?.trim().toLowerCase() ?? "";
  const focus = filters?.focus?.trim().toLowerCase() ?? "";

  const mapped: CeoAnalysisItem[] = records
    .map((a) => {
      const owner = userMap.get(a.userId);
      return {
        id: a.id,
        userId: a.userId,
        userEmail: owner?.email ?? "",
        userName: owner?.name ?? a.reportVerification?.customerName ?? "Member",
        tier: a.tier,
        focus: a.focus,
        captureMode: a.captureMode ?? null,
        summary: a.summary || "",
        detectedConcernsCount: Array.isArray(a.detectedConcerns)
          ? a.detectedConcerns.length
          : 0,
        imageRetained: Boolean(a.imageRetained || a.imageStorageKey),
        reportId: a.reportVerification?.reportId ?? null,
        verificationRef: a.reportVerification?.digitalVerificationRef ?? null,
        engineName: a.reportVerification?.engineName ?? null,
        createdAt: a.createdAt,
      };
    })
    .filter((item) => {
      if (q) {
        const hay =
          `${item.id} ${item.reportId ?? ""} ${item.userEmail} ${item.userName} ${item.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (tier && tier !== "all" && item.tier !== tier) return false;
      if (focus && focus !== "all" && item.focus.toLowerCase() !== focus) return false;
      return true;
    });

  const diagnostics = getRecentDiagnosticEvents(50);
  const limit = Math.min(200, Math.max(1, filters?.limit ?? 100));

  return {
    source,
    total: mapped.length,
    analyses: mapped.slice(0, limit),
    diagnostics,
  };
}

export async function listCeoCreditLedger(limit = 150) {
  let transactions: CreditTransactionRecord[] = [];
  let source: "supabase" | "local_store" = "local_store";

  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data, error } = await supabase
          .from("credit_transactions")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(limit);
        if (!error && Array.isArray(data)) {
          source = "supabase";
          transactions = data.map((row) => ({
            id: String(row.id),
            userId: String(row.user_id),
            analysisId: row.analysis_id ? String(row.analysis_id) : null,
            idempotencyKey: row.idempotency_key ? String(row.idempotency_key) : null,
            creditTier: row.credit_tier === "advanced" ? "advanced" : "basic",
            transactionType: row.transaction_type as CreditTransactionRecord["transactionType"],
            creditAmount: Number(row.credit_amount ?? 0),
            previousBalance: Number(row.previous_balance ?? 0),
            newBalance: Number(row.new_balance ?? 0),
            status: row.status as CreditTransactionRecord["status"],
            reason: String(row.reason ?? ""),
            metadata:
              row.metadata && typeof row.metadata === "object"
                ? (row.metadata as Record<string, unknown>)
                : undefined,
            createdAt: String(row.created_at ?? new Date().toISOString()),
            updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
          }));
        }
      }
    } catch {
      // Fallback to local store
    }
  }

  if (source === "local_store") {
    transactions = (await listAllLocalCreditTransactions()).slice(0, limit);
  }

  return { source, transactions };
}

export async function adjustCeoUserCredits(params: {
  actor: PublicUser;
  targetUserId: string;
  creditTier: AnalysisTierId;
  action: "add" | "deduct" | "refund";
  amount: number;
  reason: string;
  idempotencyKey?: string | null;
}) {
  const cleanReason = params.reason.trim();
  if (!cleanReason) {
    throw new Error("A reason is mandatory for any CEO credit adjustment.");
  }
  if (!Number.isInteger(params.amount) || params.amount <= 0 || params.amount > 500) {
    throw new Error("Credit amount must be a whole number between 1 and 500.");
  }

  if (getSupabaseConfig().configured) {
    const supabase = await createClient();
    if (supabase) {
      const { data, error } = await supabase.rpc("ceo_adjust_user_credits", {
        p_target_user_id: params.targetUserId,
        p_credit_tier: params.creditTier,
        p_action: params.action,
        p_amount: params.amount,
        p_reason: cleanReason,
        p_idempotency_key: params.idempotencyKey ?? null,
      });
      if (!error && data) {
        await adjustLocalCreditsByCeo({
          targetUserId: params.targetUserId,
          creditTier: params.creditTier,
          action: params.action,
          amount: params.amount,
          reason: cleanReason,
          idempotencyKey: params.idempotencyKey ?? null,
          actorUserId: params.actor.id,
          actorEmail: params.actor.email,
        }).catch(() => undefined);
        return { source: "supabase" as const, data };
      }
      if (error && !isMissingCeoSchemaError(error)) {
        throw new Error(error.message || "Credit adjustment failed.");
      }
    }
  }

  const local = await adjustLocalCreditsByCeo({
    targetUserId: params.targetUserId,
    creditTier: params.creditTier,
    action: params.action,
    amount: params.amount,
    reason: cleanReason,
    idempotencyKey: params.idempotencyKey ?? null,
    actorUserId: params.actor.id,
    actorEmail: params.actor.email,
  });
  return { source: "local_store" as const, data: local };
}

export async function listCeoMessages(filters?: { status?: string; q?: string }) {
  let messages: StoredContactEnquiry[] = [];
  let source: "supabase" | "local_store" = "local_store";

  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data, error } = await supabase
          .from("contact_enquiries")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200);
        if (!error && Array.isArray(data)) {
          source = "supabase";
          messages = data.map((row) => ({
            id: String(row.id),
            userId: row.user_id ? String(row.user_id) : null,
            name: String(row.name ?? ""),
            email: String(row.email ?? ""),
            category: String(row.category ?? "General"),
            message: String(row.message ?? ""),
            status: (row.status as StoredContactEnquiry["status"]) || "received",
            isRead: Boolean(row.is_read),
            responseStatus:
              (row.response_status as StoredContactEnquiry["responseStatus"]) || "new",
            adminResponseNote: row.admin_response_note
              ? String(row.admin_response_note)
              : null,
            respondedBy: row.responded_by ? String(row.responded_by) : null,
            respondedAt: row.responded_at ? String(row.responded_at) : null,
            createdAt: String(row.created_at ?? new Date().toISOString()),
            updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
          }));
        }
      }
    } catch {
      // Fallback to local store
    }
  }

  if (source === "local_store") {
    messages = await listLocalSupportEnquiries();
  }

  const q = filters?.q?.trim().toLowerCase() ?? "";
  const status = filters?.status?.trim().toLowerCase() ?? "";

  const filtered = messages.filter((m) => {
    if (q) {
      const hay = `${m.name} ${m.email} ${m.category} ${m.message}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (status === "unread") return !m.isRead;
    if (status && status !== "all" && m.responseStatus !== status) return false;
    return true;
  });

  return {
    source,
    unreadCount: messages.filter((m) => !m.isRead).length,
    total: filtered.length,
    messages: filtered,
  };
}

export async function updateCeoMessage(params: {
  actor: PublicUser;
  id: string;
  isRead?: boolean;
  responseStatus: "new" | "in_progress" | "resolved" | "archived";
  adminResponseNote?: string | null;
}) {
  if (getSupabaseConfig().configured) {
    const supabase = await createClient();
    if (supabase) {
      const { data, error } = await supabase.rpc("ceo_update_enquiry", {
        p_enquiry_id: params.id,
        p_is_read: params.isRead ?? true,
        p_response_status: params.responseStatus,
        p_admin_response_note: params.adminResponseNote ?? null,
      });
      if (!error && data) {
        await updateLocalSupportEnquiry({
          id: params.id,
          isRead: params.isRead,
          responseStatus: params.responseStatus,
          adminResponseNote: params.adminResponseNote,
          actorUserId: params.actor.id,
          actorEmail: params.actor.email,
        }).catch(() => undefined);
        return { source: "supabase" as const, message: data };
      }
      if (error && !isMissingCeoSchemaError(error)) {
        throw new Error(error.message || "Unable to update customer enquiry.");
      }
    }
  }

  const updated = await updateLocalSupportEnquiry({
    id: params.id,
    isRead: params.isRead,
    responseStatus: params.responseStatus,
    adminResponseNote: params.adminResponseNote,
    actorUserId: params.actor.id,
    actorEmail: params.actor.email,
  });
  return { source: "local_store" as const, message: updated };
}

export async function listCeoPaymentsAndSubscriptions() {
  let payments: StoredPaymentRecord[] = [];
  let subscriptions: StoredSubscriptionRecord[] = [];
  let source: "supabase" | "local_store" = "local_store";

  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const [payRes, subRes] = await Promise.all([
          supabase
            .from("payment_records")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(200),
          supabase
            .from("user_subscriptions")
            .select("*")
            .order("updated_at", { ascending: false })
            .limit(200),
        ]);
        if (!payRes.error && !subRes.error) {
          source = "supabase";
          payments = (payRes.data ?? []).map((r) => ({
            id: String(r.id),
            userId: String(r.user_id),
            referenceCode: String(r.reference_code),
            planId: r.plan_id as StoredPaymentRecord["planId"],
            paymentType: r.payment_type as StoredPaymentRecord["paymentType"],
            amountInr: Number(r.amount_inr ?? 0),
            currency: String(r.currency ?? "INR"),
            paymentMethod: String(r.payment_method ?? "upi_manual"),
            verificationStatus:
              r.verification_status as StoredPaymentRecord["verificationStatus"],
            gatewayStatus: String(r.gateway_status ?? "manual_review_required"),
            notes: r.notes ? String(r.notes) : null,
            verifiedBy: r.verified_by ? String(r.verified_by) : null,
            verifiedAt: r.verified_at ? String(r.verified_at) : null,
            createdAt: String(r.created_at ?? new Date().toISOString()),
            updatedAt: String(r.updated_at ?? r.created_at ?? new Date().toISOString()),
          }));
          subscriptions = (subRes.data ?? []).map((s) => ({
            id: String(s.id),
            userId: String(s.user_id),
            planId: s.plan_id as SubscriptionPlanId,
            status: s.status as StoredSubscriptionRecord["status"],
            billingCycle: s.billing_cycle as StoredSubscriptionRecord["billingCycle"],
            startedAt: String(s.started_at ?? s.created_at ?? new Date().toISOString()),
            currentPeriodEnd: s.current_period_end ? String(s.current_period_end) : null,
            cancelAtPeriodEnd: Boolean(s.cancel_at_period_end),
            updatedBy: s.updated_by ? String(s.updated_by) : null,
            createdAt: String(s.created_at ?? new Date().toISOString()),
            updatedAt: String(s.updated_at ?? s.created_at ?? new Date().toISOString()),
          }));
        }
      }
    } catch {
      // Fallback
    }
  }

  if (source === "local_store") {
    payments = await listLocalPayments();
    subscriptions = await listLocalSubscriptions();
  }

  const usersRes = await listCeoUsers({ page: 1, pageSize: 500 });
  const userMap = new Map(usersRes.users.map((u) => [u.id, u]));

  const enrichedPayments = payments.map((p) => ({
    ...p,
    userEmail: p.userEmail ?? userMap.get(p.userId)?.email ?? "",
    userName: p.userName ?? userMap.get(p.userId)?.name ?? "Member",
  }));

  const enrichedSubscriptions = subscriptions.map((s) => ({
    ...s,
    userEmail: s.userEmail ?? userMap.get(s.userId)?.email ?? "",
    userName: s.userName ?? userMap.get(s.userId)?.name ?? "Member",
  }));

  const pricingRes = await getPublishedPricingPlans({ includeInactive: true });

  return {
    source,
    configuredPlans: pricingRes.plans,
    payments: enrichedPayments,
    subscriptions: enrichedSubscriptions,
    totals: {
      verifiedRevenueInr: enrichedPayments
        .filter((p) => p.verificationStatus === "verified")
        .reduce((acc, p) => acc + p.amountInr, 0),
      pendingManualVerificationCount: enrichedPayments.filter(
        (p) => p.verificationStatus === "pending_manual_verification"
      ).length,
      failedOrRefundedCount: enrichedPayments.filter(
        (p) =>
          p.verificationStatus === "failed" || p.verificationStatus === "refunded"
      ).length,
      activePaidSubscriptionsCount: enrichedSubscriptions.filter(
        (s) => s.status === "active" && s.planId !== "free"
      ).length,
    },
  };
}

export async function updateCeoPaymentStatus(params: {
  actor: PublicUser;
  paymentId: string;
  verificationStatus:
    | "pending_manual_verification"
    | "verified"
    | "failed"
    | "refunded";
  notes?: string | null;
}) {
  if (getSupabaseConfig().configured) {
    const supabase = await createClient();
    if (supabase) {
      const { data, error } = await supabase.rpc("ceo_update_payment_record", {
        p_payment_id: params.paymentId,
        p_verification_status: params.verificationStatus,
        p_notes: params.notes ?? null,
      });
      if (!error && data) {
        return { source: "supabase" as const, payment: data };
      }
      if (error && !isMissingCeoSchemaError(error)) {
        throw new Error(error.message || "Unable to update payment record.");
      }
    }
  }

  const payment = await updateLocalPaymentStatus({
    paymentId: params.paymentId,
    verificationStatus: params.verificationStatus,
    notes: params.notes,
    actorUserId: params.actor.id,
    actorEmail: params.actor.email,
  });
  return { source: "local_store" as const, payment };
}

export async function updateCeoUserSubscription(params: {
  actor: PublicUser;
  targetUserId: string;
  planId: SubscriptionPlanId;
  status: "active" | "trialing" | "past_due" | "cancelled" | "expired";
  reason?: string;
}) {
  if (getSupabaseConfig().configured) {
    const supabase = await createClient();
    if (supabase) {
      const { data, error } = await supabase.rpc("ceo_update_subscription", {
        p_target_user_id: params.targetUserId,
        p_plan_id: params.planId,
        p_status: params.status,
        p_reason: params.reason || "CEO subscription update",
      });
      if (!error && data) {
        return { source: "supabase" as const, subscription: data };
      }
      if (error && !isMissingCeoSchemaError(error)) {
        throw new Error(error.message || "Unable to update subscription.");
      }
    }
  }

  const subscription = await updateLocalSubscriptionRecord({
    targetUserId: params.targetUserId,
    planId: params.planId,
    status: params.status,
    reason: params.reason,
    actorUserId: params.actor.id,
    actorEmail: params.actor.email,
  });
  return { source: "local_store" as const, subscription };
}

export async function getPublicWebsiteSettings(): Promise<WebsiteSettingsConfig> {
  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data, error } = await supabase
          .from("website_settings")
          .select("*")
          .eq("id", "default")
          .maybeSingle();
        if (!error && data) {
          return normalizeWebsiteSettingsBrand({
            announcementEnabled: Boolean(data.announcement_enabled),
            announcementText: String(data.announcement_text ?? ""),
            maintenanceNoticeEnabled: Boolean(data.maintenance_notice_enabled),
            maintenanceNoticeText: String(data.maintenance_notice_text ?? ""),
            homepageNoticeText: String(data.homepage_notice_text ?? ""),
            aboutTagline: String(
              data.about_tagline ?? DEFAULT_WEBSITE_SETTINGS.aboutTagline
            ),
            aboutIntroNote: String(data.about_intro_note ?? ""),
            contactEmail: String(
              data.contact_email ?? DEFAULT_WEBSITE_SETTINGS.contactEmail
            ),
            supportHours: String(
              data.support_hours ?? DEFAULT_WEBSITE_SETTINGS.supportHours
            ),
            publicReviewsVisible:
              data.public_reviews_visible !== undefined
                ? Boolean(data.public_reviews_visible)
                : true,
            updatedBy: data.updated_by ? String(data.updated_by) : null,
            updatedAt: String(data.updated_at ?? DEFAULT_WEBSITE_SETTINGS.updatedAt),
          });
        }
      }
    } catch {
      // Fallback to local store
    }
  }
  return getLocalWebsiteSettings();
}

export async function updateCeoWebsiteSettings(params: {
  actor: PublicUser;
  settings: Partial<WebsiteSettingsConfig>;
}) {
  const current = await getPublicWebsiteSettings();
  const next: WebsiteSettingsConfig = {
    ...current,
    ...params.settings,
    updatedBy: params.actor.id,
    updatedAt: new Date().toISOString(),
  };

  if (getSupabaseConfig().configured) {
    const supabase = await createClient();
    if (supabase) {
      const { data, error } = await supabase.rpc("ceo_update_website_settings", {
        p_announcement_enabled: next.announcementEnabled,
        p_announcement_text: next.announcementText,
        p_maintenance_notice_enabled: next.maintenanceNoticeEnabled,
        p_maintenance_notice_text: next.maintenanceNoticeText,
        p_homepage_notice_text: next.homepageNoticeText,
        p_about_tagline: next.aboutTagline,
        p_about_intro_note: next.aboutIntroNote,
        p_contact_email: next.contactEmail,
        p_support_hours: next.supportHours,
        p_public_reviews_visible: next.publicReviewsVisible,
      });
      if (!error && data) {
        await updateLocalWebsiteSettings({
          settings: next,
          actorUserId: params.actor.id,
          actorEmail: params.actor.email,
        }).catch(() => undefined);
        return { source: "supabase" as const, settings: next };
      }
      if (error && !isMissingCeoSchemaError(error)) {
        throw new Error(error.message || "Unable to save website settings.");
      }
    }
  }

  const saved = await updateLocalWebsiteSettings({
    settings: next,
    actorUserId: params.actor.id,
    actorEmail: params.actor.email,
  });
  return { source: "local_store" as const, settings: saved };
}

export async function recordCeoAuditEvent(params: {
  actor: PublicUser;
  actionType: string;
  targetType: string;
  targetId?: string | null;
  reason?: string | null;
  details?: Record<string, unknown>;
}) {
  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { error } = await supabase.rpc("ceo_log_audit_event", {
          p_action_type: params.actionType,
          p_target_type: params.targetType,
          p_target_id: params.targetId ?? null,
          p_reason: params.reason ?? null,
          p_details: params.details ?? {},
        });
        if (!error) return;
      }
    } catch {
      // Fall through to local mirror
    }
  }

  await appendLocalCeoAuditLog({
    actorUserId: params.actor.id,
    actorEmail: params.actor.email,
    actionType: params.actionType,
    targetType: params.targetType,
    targetId: params.targetId ?? null,
    reason: params.reason ?? null,
    details: params.details ?? {},
  }).catch(() => undefined);
}

export async function listCeoAuditLogs(limit = 100) {
  let logs: CeoAuditLogRecord[] = [];
  let source: "supabase" | "local_store" = "local_store";

  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data, error } = await supabase
          .from("ceo_audit_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(limit);
        if (!error && Array.isArray(data)) {
          source = "supabase";
          logs = data.map((r) => ({
            id: String(r.id),
            actorUserId: String(r.actor_user_id),
            actorEmail: String(r.actor_email ?? CEO_EMAIL),
            actionType: String(r.action_type),
            targetType: String(r.target_type),
            targetId: r.target_id ? String(r.target_id) : null,
            reason: r.reason ? String(r.reason) : null,
            details:
              r.details && typeof r.details === "object"
                ? (r.details as Record<string, unknown>)
                : {},
            createdAt: String(r.created_at ?? new Date().toISOString()),
          }));
        }
      }
    } catch {
      // Fallback
    }
  }

  if (source === "local_store") {
    logs = await listLocalCeoAuditLogs(limit);
  }

  return { source, logs };
}

export async function moderateCeoReview(params: {
  actor: PublicUser;
  reviewId: string;
  action: "approve" | "reject" | "hide" | "restore" | "delete";
  reason?: string;
}) {
  if (params.action === "delete") {
    const reason = params.reason || "Deleted inappropriate customer review";
    await deleteReviewAsAdmin(params.reviewId, reason);
    await recordCeoAuditEvent({
      actor: params.actor,
      actionType: "review_deleted",
      targetType: "user_review",
      targetId: params.reviewId,
      reason,
    });
    return { deleted: true, review: null };
  }

  const nextStatus =
    params.action === "approve" || params.action === "restore"
      ? "approved"
      : "rejected";
  const review = await moderateReviewAsAdmin(params.reviewId, nextStatus);
  await recordCeoAuditEvent({
    actor: params.actor,
    actionType: `review_${params.action}`,
    targetType: "user_review",
    targetId: params.reviewId,
    reason:
      params.reason ||
      (nextStatus === "approved"
        ? "Approved/restored review for public display"
        : "Hidden/rejected review from public display"),
    details: { status: nextStatus },
  });
  return { deleted: false, review };
}

export async function listCeoReports(q?: string) {
  const analysesRes = await listCeoAnalyses({ q, limit: 200 });
  const reports = analysesRes.analyses.map((a) => ({
    analysisId: a.id,
    reportId: a.reportId ?? `RPT-${a.id.slice(0, 8).toUpperCase()}`,
    customerName: a.userName,
    customerEmail: a.userEmail,
    userId: a.userId,
    tier: a.tier,
    focus: a.focus,
    engineName: a.engineName ?? "GlowAi4U Vision Analysis Engine",
    reportStatus: "System Generated" as const,
    digitalVerificationRef: a.verificationRef,
    imageRetained: a.imageRetained,
    createdAt: a.createdAt,
  }));
  return {
    source: analysesRes.source,
    reports,
  };
}

export async function getCeoModelsAndSystemStatus() {
  const candidateModels = resolveVisionCandidateModels();
  const geminiConfigured = Boolean(resolveConfiguredGeminiKey());
  const diagnostics = getRecentDiagnosticEvents(100);
  const completedCount = diagnostics.filter((d) => d.ok).length;
  const failedCount = diagnostics.filter((d) => !d.ok).length;

  const fastApiUrl =
    process.env.FASTAPI_BACKEND_URL?.trim().replace(/\/+$/, "") || "";

  let fastApiHealth: {
    configured: boolean;
    reachable: boolean;
    models: unknown[];
    error: string | null;
  } = {
    configured: Boolean(fastApiUrl),
    reachable: false,
    models: [],
    error: fastApiUrl ? null : "FASTAPI_BACKEND_URL not configured in environment.",
  };

  if (fastApiUrl) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(`${fastApiUrl}/api/models/status`, {
        signal: controller.signal,
        cache: "no-store",
      }).finally(() => clearTimeout(timeout));

      if (res.ok) {
        const json = (await res.json()) as { models?: unknown[] };
        fastApiHealth = {
          configured: true,
          reachable: true,
          models: Array.isArray(json.models) ? json.models : [],
          error: null,
        };
      } else {
        fastApiHealth.error = `FastAPI returned HTTP ${res.status}`;
      }
    } catch (err) {
      fastApiHealth.error =
        err instanceof Error ? err.message : "FastAPI unreachable";
    }
  }

  return {
    gemini: {
      configured: geminiConfigured,
      primaryModel: candidateModels[0] ?? "gemini-3.5-flash-lite",
      fallbackModels: candidateModels.slice(1),
    },
    fastApi: fastApiHealth,
    recentInferenceStats: {
      sampledEvents: diagnostics.length,
      completedCount,
      failedCount,
    },
    recentDiagnostics: diagnostics.slice(0, 30),
  };
}

export async function getCeoOverviewSnapshot() {
  const [usersRes, analysesRes, creditRes, reviewsRes, messagesRes, paymentsRes, auditRes] =
    await Promise.all([
      listCeoUsers({ page: 1, pageSize: 500 }),
      listCeoAnalyses({ limit: 300 }),
      listCeoCreditLedger(300),
      fetchAllReviewsForAdmin("all").catch(() => ({
        tableReady: false,
        reviews: [],
      })),
      listCeoMessages(),
      listCeoPaymentsAndSubscriptions(),
      listCeoAuditLogs(25),
    ]);

  const nowMs = Date.now();
  const thirtyDaysAgoMs = nowMs - 30 * 24 * 60 * 60 * 1000;

  // Strictly distinguish Registered Users from genuinely Active Users (real activity in last 30d)
  const activeUserIds = new Set<string>();
  for (const a of analysesRes.analyses) {
    if (Date.parse(a.createdAt) >= thirtyDaysAgoMs) {
      activeUserIds.add(a.userId);
    }
  }
  for (const tx of creditRes.transactions) {
    if (
      Date.parse(tx.createdAt) >= thirtyDaysAgoMs &&
      (tx.transactionType === "charge" ||
        tx.transactionType === "reservation" ||
        tx.transactionType === "purchase")
    ) {
      activeUserIds.add(tx.userId);
    }
  }
  for (const u of usersRes.users) {
    if (u.lastSignInAt && Date.parse(u.lastSignInAt) >= thirtyDaysAgoMs) {
      activeUserIds.add(u.id);
    }
  }

  const basicCount = analysesRes.analyses.filter((a) => a.tier === "basic").length;
  const advancedCount = analysesRes.analyses.filter((a) => a.tier === "advanced").length;
  const failedEvents = analysesRes.diagnostics.filter((d) => !d.ok).length;
  const completedEvents = analysesRes.diagnostics.filter((d) => d.ok).length;

  // 14-day honest time-series derived strictly from persisted database/store timestamps
  const dailyMap = new Map<
    string,
    {
      date: string;
      label: string;
      registrations: number;
      analyses: number;
      basicAnalyses: number;
      advancedAnalyses: number;
      failedAnalyses: number;
      revenueInr: number;
    }
  >();

  for (let offset = 13; offset >= 0; offset--) {
    const d = new Date(nowMs - offset * 24 * 60 * 60 * 1000);
    const isoDate = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-IN", { month: "short", day: "numeric" });
    dailyMap.set(isoDate, {
      date: isoDate,
      label,
      registrations: 0,
      analyses: 0,
      basicAnalyses: 0,
      advancedAnalyses: 0,
      failedAnalyses: 0,
      revenueInr: 0,
    });
  }

  for (const u of usersRes.users) {
    const key = u.createdAt.slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) bucket.registrations += 1;
  }

  for (const a of analysesRes.analyses) {
    const key = a.createdAt.slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) {
      bucket.analyses += 1;
      if (a.tier === "advanced") bucket.advancedAnalyses += 1;
      else bucket.basicAnalyses += 1;
    }
  }

  for (const ev of analysesRes.diagnostics) {
    if (!ev.ok) {
      const key = ev.timestamp.slice(0, 10);
      const bucket = dailyMap.get(key);
      if (bucket) bucket.failedAnalyses += 1;
    }
  }

  for (const p of paymentsRes.payments) {
    if (p.verificationStatus === "verified") {
      const key = p.createdAt.slice(0, 10);
      const bucket = dailyMap.get(key);
      if (bucket) bucket.revenueInr += p.amountInr;
    }
  }

  const paidPlansBreakdown = {
    free: usersRes.users.filter((u) => u.plan === "free").length,
    starter: usersRes.users.filter((u) => u.plan === "starter").length,
    progress: usersRes.users.filter((u) => u.plan === "progress").length,
    premium: usersRes.users.filter((u) => u.plan === "premium").length,
  };

  return {
    metrics: {
      totalRegisteredUsers: usersRes.allUsersCount,
      activeUsersLast30Days: activeUserIds.size,
      totalAnalysesCompleted: analysesRes.total,
      basicAnalysesCount: basicCount,
      advancedAnalysesCount: advancedCount,
      aiCompletedRunsObserved: completedEvents,
      aiFailedRunsObserved: failedEvents,
      totalCreditTransactions: creditRes.transactions.length,
      totalReviews: reviewsRes.reviews.length,
      approvedReviews: reviewsRes.reviews.filter((r) => r.status === "approved").length,
      pendingReviews: reviewsRes.reviews.filter((r) => r.status === "pending").length,
      unreadMessages: messagesRes.unreadCount,
      totalMessages: messagesRes.total,
      verifiedRevenueInr: paymentsRes.totals.verifiedRevenueInr,
      pendingManualPaymentsCount: paymentsRes.totals.pendingManualVerificationCount,
      activePaidSubscriptionsCount: paymentsRes.totals.activePaidSubscriptionsCount,
    },
    paidPlansBreakdown,
    dailyTrends: Array.from(dailyMap.values()),
    recentActivity: {
      latestUsers: usersRes.users.slice(0, 5),
      latestAnalyses: analysesRes.analyses.slice(0, 5),
      latestAuditLogs: auditRes.logs.slice(0, 8),
    },
  };
}

export async function verifyCeoReportOwnership(reportOrAnalysisId: string) {
  const local = await findLocalAnalysisRecordById(reportOrAnalysisId);
  if (local) return local;

  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data } = await supabase
          .from("analysis_records")
          .select("payload")
          .eq("id", reportOrAnalysisId)
          .maybeSingle();
        if (data?.payload) {
          return sanitizeAnalysisForClient(data.payload as StoredAnalysis);
        }
      }
    } catch {
      return null;
    }
  }
  return null;
}
