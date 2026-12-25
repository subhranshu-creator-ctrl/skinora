import "server-only";

import { createClient as createSupabaseJsClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  allocateUniqueMemberId,
  isValidMemberId,
  normalizeMemberId,
} from "@/lib/memberId/generator";
import {
  ensureSupabaseUserRecord,
  findUserById,
  findUserByMemberId,
} from "@/lib/serverStore";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient as createCookieSupabaseClient } from "@/lib/supabase/server";

export function createServiceRoleSupabaseClient(): SupabaseClient | null {
  const { url } = getSupabaseConfig();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceRoleKey) return null;
  return createSupabaseJsClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Ensures the currently authenticated user has a permanent `SB4U-XXXXXX` Member ID.
 * Reuses `get_own_user_profile()` when migrated cleanly, with safe service-role & local mirror fallbacks.
 */
export async function ensureMemberIdForAuthenticatedUser(params: {
  userId: string;
  email: string;
  fullName: string;
  supabaseClient?: SupabaseClient | null;
}): Promise<{ memberId: string | null; registeredAt: string | null }> {
  if (getSupabaseConfig().configured) {
    try {
      const supabase =
        params.supabaseClient ?? (await createCookieSupabaseClient());
      if (supabase) {
        const { data, error } = await supabase.rpc("get_own_user_profile");
        if (!error && data && typeof data === "object") {
          const p = data as Record<string, unknown>;
          const mId =
            typeof p.memberId === "string" && isValidMemberId(p.memberId)
              ? normalizeMemberId(p.memberId)
              : null;
          const regAt =
            typeof p.registeredAt === "string" ? p.registeredAt : null;
          if (mId) {
            return { memberId: mId, registeredAt: regAt };
          }
        }
      }
    } catch {
      // Fallback below if migration or RPC is pending
    }

    const serviceClient = createServiceRoleSupabaseClient();
    if (serviceClient) {
      try {
        const { data: existing } = await serviceClient
          .from("user_profiles")
          .select("member_id, registered_at, created_at")
          .eq("user_id", params.userId)
          .maybeSingle();

        if (
          existing &&
          typeof existing.member_id === "string" &&
          isValidMemberId(existing.member_id)
        ) {
          return {
            memberId: normalizeMemberId(existing.member_id),
            registeredAt: String(
              existing.registered_at ?? existing.created_at ?? ""
            ) || null,
          };
        }

        const newId = await allocateUniqueMemberId(async (candidate) => {
          const { data } = await serviceClient
            .from("user_profiles")
            .select("user_id")
            .eq("member_id", candidate)
            .maybeSingle();
          return Boolean(data);
        });

        await serviceClient
          .from("user_profiles")
          .upsert(
            {
              user_id: params.userId,
              member_id: newId,
              full_name: params.fullName.trim() || "Member",
              email: params.email.trim().toLowerCase(),
            },
            { onConflict: "user_id" }
          );

        const { data: reread } = await serviceClient
          .from("user_profiles")
          .select("member_id, registered_at, created_at")
          .eq("user_id", params.userId)
          .maybeSingle();

        if (
          reread &&
          typeof reread.member_id === "string" &&
          isValidMemberId(reread.member_id)
        ) {
          return {
            memberId: normalizeMemberId(reread.member_id),
            registeredAt: String(
              reread.registered_at ?? reread.created_at ?? ""
            ) || null,
          };
        }
      } catch {
        // Fallback below
      }
    }
  }

  // Offline / pre-migration mirror fallback
  const existingLocal = await findUserById(params.userId);
  if (existingLocal?.memberId && isValidMemberId(existingLocal.memberId)) {
    return {
      memberId: normalizeMemberId(existingLocal.memberId),
      registeredAt: existingLocal.createdAt,
    };
  }

  const ensured = await ensureSupabaseUserRecord({
    id: params.userId,
    name: params.fullName,
    email: params.email,
    emailVerified: true,
  });
  return {
    memberId: ensured.memberId ?? null,
    registeredAt: ensured.createdAt ?? null,
  };
}

/**
 * Strictly backend-only resolution for Member ID -> Email authentication.
 * NEVER exposed through any public lookup API or sent to the browser.
 */
export async function resolveEmailByMemberIdForAuth(
  rawMemberId: string
): Promise<{
  ok: true;
  email: string;
  memberId: string;
  accountStatus: "active" | "suspended";
  source: "supabase" | "local_store";
} | {
  ok: false;
  reason: "invalid_format" | "not_found" | "service_unconfigured";
}> {
  const memberId = normalizeMemberId(rawMemberId);
  if (!isValidMemberId(memberId)) {
    return { ok: false, reason: "invalid_format" };
  }

  if (getSupabaseConfig().configured) {
    const serviceClient = createServiceRoleSupabaseClient();
    if (!serviceClient) {
      return { ok: false, reason: "service_unconfigured" };
    }

    // Try dedicated backend-only RPC first, fallback to direct table query via service_role
    const rpcRes = await serviceClient.rpc("resolve_member_id_for_auth", {
      p_member_id: memberId,
    });
    if (!rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data[0]) {
      const row = rpcRes.data[0] as Record<string, unknown>;
      const email = typeof row.email === "string" ? row.email.trim().toLowerCase() : "";
      if (email) {
        return {
          ok: true,
          email,
          memberId: normalizeMemberId(String(row.member_id ?? memberId)),
          accountStatus:
            row.account_status === "suspended" ? "suspended" : "active",
          source: "supabase",
        };
      }
    }

    const { data, error } = await serviceClient
      .from("user_profiles")
      .select("email, account_status, member_id")
      .eq("member_id", memberId)
      .maybeSingle();

    if (!error && data && typeof data.email === "string") {
      return {
        ok: true,
        email: data.email.trim().toLowerCase(),
        memberId: normalizeMemberId(String(data.member_id ?? memberId)),
        accountStatus:
          data.account_status === "suspended" ? "suspended" : "active",
        source: "supabase",
      };
    }

    return { ok: false, reason: "not_found" };
  }

  const localUser = await findUserByMemberId(memberId);
  if (!localUser || !localUser.memberId) {
    return { ok: false, reason: "not_found" };
  }
  return {
    ok: true,
    email: localUser.email.trim().toLowerCase(),
    memberId: normalizeMemberId(localUser.memberId),
    accountStatus: localUser.accountStatus === "suspended" ? "suspended" : "active",
    source: "local_store",
  };
}
