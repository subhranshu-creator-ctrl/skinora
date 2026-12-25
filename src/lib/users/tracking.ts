import type { SupabaseClient } from "@supabase/supabase-js";
import { recordLocalUserLogin, type PublicUser } from "@/lib/serverStore";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { syncAuthUserToSupabaseTables } from "@/lib/users/supabaseSync";

export interface LoginTrackOutcome {
  ok: boolean;
  source: "supabase" | "local_store";
  lastLoginAt: string | null;
  loginCount: number | null;
  accountStatus: "active" | "suspended";
}

export async function recordSuccessfulLoginForUser(
  user: PublicUser,
  existingSupabaseClient?: SupabaseClient | null
): Promise<LoginTrackOutcome> {
  if (getSupabaseConfig().configured) {
    try {
      const supabase = existingSupabaseClient ?? (await createClient());
      if (supabase) {
        const { data, error } = await supabase.rpc("record_successful_login");
        if (!error && data && typeof data === "object") {
          const row = data as Record<string, unknown>;
          await recordLocalUserLogin(user.id).catch(() => undefined);
          return {
            ok: true,
            source: "supabase",
            lastLoginAt: row.lastLoginAt ? String(row.lastLoginAt) : new Date().toISOString(),
            loginCount: typeof row.loginCount === "number" ? row.loginCount : null,
            accountStatus:
              row.accountStatus === "suspended" ? "suspended" : user.accountStatus,
          };
        }

        // Service-role fallback if record_successful_login() SQL migration hasn't been run yet
        const { data: authRes } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
        if (authRes?.user) {
          await syncAuthUserToSupabaseTables(authRes.user, {
            recordLoginNow: true,
          }).catch(() => undefined);
        }
      }
    } catch {
      // Fallback gracefully without blocking user authentication
    }
  }

  const localRes = await recordLocalUserLogin(user.id).catch(() => null);
  return {
    ok: true,
    source: "local_store",
    lastLoginAt: localRes?.lastLoginAt ?? new Date().toISOString(),
    loginCount: localRes?.loginCount ?? null,
    accountStatus: localRes?.accountStatus ?? user.accountStatus,
  };
}
