import "server-only";

import type { SupabaseClient, User as SupabaseAuthUser } from "@supabase/supabase-js";
import { CEO_EMAIL, isFounderEmail } from "@/lib/founder";
import { normalizeUserGender, type UserGender } from "@/lib/memberId/gender";
import {
  allocateUniqueMemberId,
  isValidMemberId,
  normalizeMemberId,
} from "@/lib/memberId/generator";
import { createServiceRoleSupabaseClient } from "@/lib/memberId/service";
import type { SubscriptionPlanId } from "@/lib/serverStore";

export interface SyncedSupabaseUserSnapshot {
  id: string;
  memberId: string | null;
  name: string;
  email: string;
  gender: UserGender | null;
  emailVerified: boolean;
  plan: SubscriptionPlanId;
  role: "customer" | "founder" | "ceo";
  accountStatus: "active" | "suspended";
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

function isMissingColumnOrTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = err.code || "";
  const msg = (err.message || "").toLowerCase();
  return (
    code === "42703" ||
    code === "42P01" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    msg.includes("column") ||
    msg.includes("does not exist") ||
    msg.includes("could not find")
  );
}

function extractAuthUserDisplayName(user: Pick<SupabaseAuthUser, "email" | "user_metadata">): string {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const full = typeof meta.full_name === "string" ? meta.full_name.trim() : "";
  if (full) return full;
  const alt = typeof meta.name === "string" ? meta.name.trim() : "";
  if (alt) return alt;
  const localPart = (user.email ?? "").split("@")[0]?.trim();
  return localPart || "Member";
}

function extractAuthUserGender(user: Pick<SupabaseAuthUser, "user_metadata">): UserGender | null {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  return normalizeUserGender(meta.gender);
}

function derivePrivilegesForEmail(email: string): {
  plan: SubscriptionPlanId;
  role: "customer" | "founder" | "ceo";
  credits: number;
} {
  const clean = email.trim().toLowerCase();
  if (clean === CEO_EMAIL) {
    return { plan: "premium", role: "ceo", credits: 999999 };
  }
  if (isFounderEmail(clean, true)) {
    return { plan: "founder", role: "founder", credits: 999999 };
  }
  return { plan: "free", role: "customer", credits: 2 };
}

/**
 * Ensures a Supabase Auth user has permanent rows in both `public.user_profiles` and
 * `public.user_credit_accounts` without ever overwriting existing registration dates,
 * Member IDs, gender choices, paid credits, or creating duplicates.
 */
export async function syncAuthUserToSupabaseTables(
  authUser: Pick<
    SupabaseAuthUser,
    "id" | "email" | "created_at" | "last_sign_in_at" | "email_confirmed_at" | "user_metadata"
  >,
  options?: {
    serviceClient?: SupabaseClient | null;
    recordLoginNow?: boolean;
  }
): Promise<{
  memberId: string | null;
  registeredAt: string;
  gender: UserGender | null;
}> {
  const email = (authUser.email ?? "").trim().toLowerCase();
  const registeredAt = authUser.created_at || new Date().toISOString();
  const fullName = extractAuthUserDisplayName(authUser);
  const metaGender = extractAuthUserGender(authUser);

  if (!email) {
    return { memberId: null, registeredAt, gender: metaGender };
  }

  const serviceClient = options?.serviceClient ?? createServiceRoleSupabaseClient();
  if (!serviceClient) {
    return { memberId: null, registeredAt, gender: metaGender };
  }

  const priv = derivePrivilegesForEmail(email);

  // 1. Ensure credit account exists idempotently (preserve existing credits & paid plans)
  try {
    await serviceClient
      .from("user_credit_accounts")
      .upsert(
        {
          user_id: authUser.id,
          plan: priv.plan,
          basic_credits: priv.credits,
          advanced_credits: priv.credits,
          free_allowance_version: 2,
          role: priv.role,
          account_status: "active",
        },
        { onConflict: "user_id", ignoreDuplicates: true }
      );
  } catch {
    // Fallback without role/account_status columns if earlier schema migration is running
    await Promise.resolve(
      serviceClient.from("user_credit_accounts").upsert(
        {
          user_id: authUser.id,
          plan: priv.plan,
          basic_credits: priv.credits,
          advanced_credits: priv.credits,
          free_allowance_version: 2,
        },
        { onConflict: "user_id", ignoreDuplicates: true }
      )
    ).catch(() => undefined);
  }

  // 2. Read existing profile first to preserve permanent Member ID, registered_at & login_count
  let existingProfile: Record<string, unknown> | null = null;
  try {
    const { data, error } = await serviceClient
      .from("user_profiles")
      .select("user_id, member_id, full_name, email, gender, registered_at, last_login_at, login_count, created_at")
      .eq("user_id", authUser.id)
      .maybeSingle();
    if (!error && data) {
      existingProfile = data as Record<string, unknown>;
    } else if (error && isMissingColumnOrTableError(error)) {
      const minRes = await serviceClient
        .from("user_profiles")
        .select("user_id, full_name, email, created_at")
        .eq("user_id", authUser.id)
        .maybeSingle();
      if (!minRes.error && minRes.data) {
        existingProfile = minRes.data as Record<string, unknown>;
      }
    }
  } catch {
    existingProfile = null;
  }

  const existingMemberId =
    existingProfile &&
    typeof existingProfile.member_id === "string" &&
    isValidMemberId(existingProfile.member_id)
      ? normalizeMemberId(existingProfile.member_id)
      : null;

  let resolvedMemberId = existingMemberId;
  if (!resolvedMemberId) {
    try {
      resolvedMemberId = await allocateUniqueMemberId(async (candidate) => {
        const { data } = await serviceClient
          .from("user_profiles")
          .select("user_id")
          .eq("member_id", candidate)
          .maybeSingle();
        return Boolean(data);
      });
    } catch {
      resolvedMemberId = null;
    }
  }

  const preservedRegisteredAt =
    existingProfile && typeof existingProfile.registered_at === "string"
      ? existingProfile.registered_at
      : existingProfile && typeof existingProfile.created_at === "string"
        ? existingProfile.created_at
        : registeredAt;

  const existingGender = existingProfile
    ? normalizeUserGender(existingProfile.gender)
    : null;
  const resolvedGender = existingGender ?? metaGender;

  const nowIso = new Date().toISOString();
  const prevLoginCount =
    existingProfile && typeof existingProfile.login_count === "number"
      ? existingProfile.login_count
      : 0;
  const lastLogin =
    options?.recordLoginNow
      ? nowIso
      : (existingProfile && typeof existingProfile.last_login_at === "string"
          ? existingProfile.last_login_at
          : null) ??
        authUser.last_sign_in_at ??
        null;

  let nextLoginCount = prevLoginCount;
  if (options?.recordLoginNow) {
    const prevMs =
      existingProfile && typeof existingProfile.last_login_at === "string"
        ? Date.parse(existingProfile.last_login_at)
        : 0;
    if (!prevMs || Date.now() - prevMs > 2000) {
      nextLoginCount = prevLoginCount + 1;
    }
  } else if (nextLoginCount === 0 && lastLogin) {
    nextLoginCount = 1;
  }

  const richPayload: Record<string, unknown> = {
    user_id: authUser.id,
    full_name:
      (existingProfile &&
      typeof existingProfile.full_name === "string" &&
      existingProfile.full_name.trim()
        ? existingProfile.full_name.trim()
        : fullName) || "Member",
    email,
    ...(resolvedMemberId ? { member_id: resolvedMemberId } : {}),
    ...(resolvedGender ? { gender: resolvedGender } : {}),
    account_status: "active",
    subscription_plan: priv.plan,
    registered_at: preservedRegisteredAt,
    last_login_at: lastLogin,
    last_activity_at: lastLogin ?? preservedRegisteredAt,
    login_count: nextLoginCount,
    email_verified: Boolean(authUser.email_confirmed_at),
    created_at:
      existingProfile && typeof existingProfile.created_at === "string"
        ? existingProfile.created_at
        : registeredAt,
    updated_at: nowIso,
  };

  try {
    const { error: upsertErr } = await serviceClient
      .from("user_profiles")
      .upsert(richPayload, { onConflict: "user_id" });

    if (upsertErr && isMissingColumnOrTableError(upsertErr)) {
      // Fall back to base columns if some optional migration columns do not exist yet
      await serviceClient.from("user_profiles").upsert(
        {
          user_id: authUser.id,
          full_name: richPayload.full_name,
          email,
          updated_at: nowIso,
        },
        { onConflict: "user_id" }
      );
    }
  } catch {
    // Non-fatal mirror safeguard
  }

  return {
    memberId: resolvedMemberId,
    registeredAt: preservedRegisteredAt,
    gender: resolvedGender,
  };
}

/**
 * Fetches ALL Supabase users directly from Supabase Auth (`auth.admin.listUsers()`) merged
 * with `public.user_profiles`, `public.user_credit_accounts`, and `public.analysis_records`,
 * automatically recovering/backfilling any Auth user whose profile row was missing.
 */
export async function fetchAndRecoverAllSupabaseUsers(): Promise<{
  ok: true;
  users: SyncedSupabaseUserSnapshot[];
  recoveredCount: number;
} | {
  ok: false;
  reason: string;
}> {
  const serviceClient = createServiceRoleSupabaseClient();
  if (!serviceClient) {
    return { ok: false, reason: "SUPABASE_SERVICE_ROLE_KEY not configured" };
  }

  const allAuthUsers: SupabaseAuthUser[] = [];
  try {
    let page = 1;
    const perPage = 1000;
    while (page <= 50) {
      const { data, error } = await serviceClient.auth.admin.listUsers({
        page,
        perPage,
      });
      if (error) {
        return { ok: false, reason: error.message };
      }
      const batch = data?.users ?? [];
      allAuthUsers.push(...batch);
      if (batch.length < perPage) break;
      page += 1;
    }
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "auth.admin.listUsers failed",
    };
  }

  const profileMap = new Map<string, Record<string, unknown>>();
  const creditMap = new Map<string, Record<string, unknown>>();
  const analysisStatsMap = new Map<string, { count: number; latestAt: string | null }>();

  // Progressive select on user_profiles so older column schemas never abort CEO visibility
  try {
    let profRes = await serviceClient
      .from("user_profiles")
      .select(
        "user_id, member_id, full_name, email, gender, whatsapp_number, preferred_report_delivery, account_status, subscription_plan, registered_at, last_login_at, last_activity_at, login_count, email_verified, created_at"
      );
    if (profRes.error && isMissingColumnOrTableError(profRes.error)) {
      profRes = await serviceClient
        .from("user_profiles")
        .select("user_id, full_name, email, whatsapp_number, preferred_report_delivery, created_at") as typeof profRes;
    }
    if (!profRes.error && Array.isArray(profRes.data)) {
      for (const p of profRes.data as Record<string, unknown>[]) {
        profileMap.set(String(p.user_id), p);
      }
    }
  } catch {
    // Continue using auth.users permanently even if profile table select fails
  }

  try {
    let credRes = await serviceClient
      .from("user_credit_accounts")
      .select("user_id, plan, role, account_status, basic_credits, advanced_credits, created_at");
    if (credRes.error && isMissingColumnOrTableError(credRes.error)) {
      credRes = await serviceClient
        .from("user_credit_accounts")
        .select("user_id, plan, basic_credits, advanced_credits, created_at") as typeof credRes;
    }
    if (!credRes.error && Array.isArray(credRes.data)) {
      for (const c of credRes.data as Record<string, unknown>[]) {
        creditMap.set(String(c.user_id), c);
      }
    }
  } catch {
    // Non-fatal
  }

  try {
    const { data: analysesData, error: analysesErr } = await serviceClient
      .from("analysis_records")
      .select("user_id, created_at");
    if (!analysesErr && Array.isArray(analysesData)) {
      for (const row of analysesData as Record<string, unknown>[]) {
        const uid = String(row.user_id);
        const createdAt = typeof row.created_at === "string" ? row.created_at : null;
        const current = analysisStatsMap.get(uid) ?? { count: 0, latestAt: null };
        current.count += 1;
        if (
          createdAt &&
          (!current.latestAt || createdAt.localeCompare(current.latestAt) > 0)
        ) {
          current.latestAt = createdAt;
        }
        analysisStatsMap.set(uid, current);
      }
    }
  } catch {
    // Non-fatal
  }

  // Recover any auth.users missing from public.user_profiles or user_credit_accounts
  let recoveredCount = 0;
  for (const authUser of allAuthUsers) {
    if (!authUser.email) continue;
    const missingProfile = !profileMap.has(authUser.id);
    const missingCredits = !creditMap.has(authUser.id);
    if (missingProfile || missingCredits) {
      const synced = await syncAuthUserToSupabaseTables(authUser, {
        serviceClient,
      }).catch(() => null);
      if (missingProfile && synced) {
        recoveredCount += 1;
        profileMap.set(authUser.id, {
          user_id: authUser.id,
          member_id: synced.memberId,
          full_name: extractAuthUserDisplayName(authUser),
          email: authUser.email.trim().toLowerCase(),
          gender: synced.gender,
          registered_at: synced.registeredAt,
          created_at: authUser.created_at,
          last_login_at: authUser.last_sign_in_at ?? null,
          login_count: authUser.last_sign_in_at ? 1 : 0,
          email_verified: Boolean(authUser.email_confirmed_at),
          account_status: "active",
          subscription_plan: derivePrivilegesForEmail(authUser.email).plan,
        });
      }
    }
  }

  const snapshots: SyncedSupabaseUserSnapshot[] = [];
  const seenUserIds = new Set<string>();

  for (const authUser of allAuthUsers) {
    if (!authUser.email) continue;
    seenUserIds.add(authUser.id);
    const p = profileMap.get(authUser.id);
    const c = creditMap.get(authUser.id);
    const stats = analysisStatsMap.get(authUser.id);
    const email = (
      (p && typeof p.email === "string" && p.email.trim()) ||
      authUser.email
    )
      .trim()
      .toLowerCase();
    const priv = derivePrivilegesForEmail(email);

    const registeredAt = String(
      p?.registered_at ?? p?.created_at ?? authUser.created_at ?? new Date().toISOString()
    );
    const lastSignInAt = authUser.last_sign_in_at ?? null;
    const profileLastLogin =
      p && typeof p.last_login_at === "string" ? p.last_login_at : null;
    const lastLoginAt =
      profileLastLogin && lastSignInAt
        ? profileLastLogin.localeCompare(lastSignInAt) >= 0
          ? profileLastLogin
          : lastSignInAt
        : profileLastLogin ?? lastSignInAt;
    const profileLastActivity =
      p && typeof p.last_activity_at === "string" ? p.last_activity_at : null;
    const lastActivityAt = profileLastActivity ?? lastLoginAt ?? stats?.latestAt ?? null;

    const rawStatus = String(c?.account_status ?? p?.account_status ?? "active");
    const accountStatus: "active" | "suspended" =
      rawStatus === "suspended" ? "suspended" : "active";

    const rawRole = String(c?.role ?? priv.role);
    const role: "customer" | "founder" | "ceo" =
      rawRole === "ceo" || rawRole === "founder" ? rawRole : "customer";

    const rawMemberId = p && typeof p.member_id === "string" ? p.member_id : null;
    const memberId =
      rawMemberId && isValidMemberId(rawMemberId) ? normalizeMemberId(rawMemberId) : null;

    snapshots.push({
      id: authUser.id,
      memberId,
      name:
        (p && typeof p.full_name === "string" && p.full_name.trim()) ||
        extractAuthUserDisplayName(authUser),
      email,
      gender:
        normalizeUserGender(p?.gender) ?? extractAuthUserGender(authUser) ?? null,
      emailVerified: Boolean(authUser.email_confirmed_at || p?.email_verified),
      plan:
        ((c?.plan ?? p?.subscription_plan ?? priv.plan) as SubscriptionPlanId) ||
        "free",
      role,
      accountStatus,
      basicCredits: Number(c?.basic_credits ?? priv.credits),
      advancedCredits: Number(c?.advanced_credits ?? priv.credits),
      totalAnalyses: stats?.count ?? 0,
      lastAnalysisAt: stats?.latestAt ?? null,
      lastSignInAt,
      lastLoginAt,
      lastActivityAt,
      loginCount: Number(p?.login_count ?? (lastLoginAt ? 1 : 0)),
      registeredAt,
      createdAt: String(authUser.created_at ?? registeredAt),
      whatsappNumber:
        p && typeof p.whatsapp_number === "string" ? p.whatsapp_number : null,
      preferredReportDelivery:
        p?.preferred_report_delivery === "whatsapp" ? "whatsapp" : "email",
    });
  }

  // Also include any orphaned user_profiles rows just in case
  for (const [uid, p] of profileMap.entries()) {
    if (seenUserIds.has(uid)) continue;
    const c = creditMap.get(uid);
    const stats = analysisStatsMap.get(uid);
    const email = String(p.email ?? "").trim().toLowerCase();
    const priv = derivePrivilegesForEmail(email);
    const registeredAt = String(p.registered_at ?? p.created_at ?? new Date().toISOString());
    const lastLoginAt = typeof p.last_login_at === "string" ? p.last_login_at : null;
    const rawMemberId = typeof p.member_id === "string" ? p.member_id : null;
    snapshots.push({
      id: uid,
      memberId:
        rawMemberId && isValidMemberId(rawMemberId) ? normalizeMemberId(rawMemberId) : null,
      name: String(p.full_name ?? "Member"),
      email,
      gender: normalizeUserGender(p.gender),
      emailVerified: Boolean(p.email_verified),
      plan: ((c?.plan ?? p.subscription_plan ?? priv.plan) as SubscriptionPlanId) || "free",
      role: (c?.role === "ceo" || c?.role === "founder" ? c.role : priv.role) as
        | "customer"
        | "founder"
        | "ceo",
      accountStatus:
        c?.account_status === "suspended" || p.account_status === "suspended"
          ? "suspended"
          : "active",
      basicCredits: Number(c?.basic_credits ?? priv.credits),
      advancedCredits: Number(c?.advanced_credits ?? priv.credits),
      totalAnalyses: stats?.count ?? 0,
      lastAnalysisAt: stats?.latestAt ?? null,
      lastSignInAt: lastLoginAt,
      lastLoginAt,
      lastActivityAt:
        (typeof p.last_activity_at === "string" ? p.last_activity_at : null) ??
        lastLoginAt,
      loginCount: Number(p.login_count ?? (lastLoginAt ? 1 : 0)),
      registeredAt,
      createdAt: String(p.created_at ?? registeredAt),
      whatsappNumber: typeof p.whatsapp_number === "string" ? p.whatsapp_number : null,
      preferredReportDelivery:
        p.preferred_report_delivery === "whatsapp" ? "whatsapp" : "email",
    });
  }

  snapshots.sort((a, b) => {
    const tA = new Date(a.registeredAt || a.createdAt).getTime();
    const tB = new Date(b.registeredAt || b.createdAt).getTime();
    if (!Number.isNaN(tB) && !Number.isNaN(tA) && tB !== tA) {
      return tB - tA;
    }
    return (b.registeredAt || b.createdAt).localeCompare(a.registeredAt || a.createdAt);
  });

  return { ok: true, users: snapshots, recoveredCount };
}
