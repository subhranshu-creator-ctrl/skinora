import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import { manageLocalUserSubscription } from "@/lib/serverStore";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

type ManageAction = "status" | "cancel" | "reactivate" | "restore";

const ALLOWED_ACTIONS = new Set<ManageAction>([
  "status",
  "cancel",
  "reactivate",
  "restore",
]);

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  const parsed = await readJsonBodyWithLimit<{ action?: unknown }>(
    request,
    MAX_TEXT_JSON_BYTES
  );
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error, code: "BAD_REQUEST" },
      { status: parsed.status }
    );
  }

  const rawAction =
    typeof parsed.data.action === "string"
      ? (parsed.data.action.trim().toLowerCase() as ManageAction)
      : "status";

  if (!ALLOWED_ACTIONS.has(rawAction)) {
    return NextResponse.json(
      { error: "Invalid subscription management action.", code: "INVALID_ACTION" },
      { status: 400 }
    );
  }

  if (getSupabaseConfig().configured) {
    const supabase = await createClient();
    if (!supabase) {
      return NextResponse.json(
        {
          error: "Subscription service is temporarily unavailable.",
          code: "SUBSCRIPTION_SERVICE_UNAVAILABLE",
        },
        { status: 503 }
      );
    }
    const { data, error } = await supabase.rpc("manage_user_subscription", {
      p_action: rawAction,
    });
    if (error || !data || typeof data !== "object") {
      return NextResponse.json(
        {
          error:
            "Unable to manage subscription in Supabase right now. Please try again shortly.",
          code: "SUBSCRIPTION_SERVICE_UNAVAILABLE",
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { source: "supabase", ...(data as Record<string, unknown>) },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const localResult = await manageLocalUserSubscription(user.id, rawAction);
  return NextResponse.json(
    { source: "local_store", ...localResult },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
