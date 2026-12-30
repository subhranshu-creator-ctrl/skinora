import { sendNotification } from "web-push";
import { createServiceRoleSupabaseClient } from "@/lib/memberId/service";
import { createClient } from "@/lib/supabase/server";
import { SUPPORT_EMAIL } from "@/lib/support/constants";

export interface PushSubscriptionPayload {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushNotificationMessage {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

interface StoredPushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth_key: string;
  enabled: boolean;
}

function getVapidEnv() {
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const rawSubject = (
    process.env.VAPID_SUBJECT || `mailto:${SUPPORT_EMAIL}`
  ).trim();
  const subject =
    rawSubject.startsWith("mailto:") || rawSubject.startsWith("https://")
      ? rawSubject
      : `mailto:${rawSubject}`;

  return {
    publicKey,
    privateKey,
    subject,
    configured: Boolean(publicKey && privateKey),
  };
}

export function getWebPushPublicConfig(): {
  configured: boolean;
  publicKey: string | null;
} {
  const vapid = getVapidEnv();
  return {
    configured: vapid.configured,
    publicKey: vapid.configured ? vapid.publicKey : null,
  };
}

export function normalizePushSubscriptionInput(
  raw: unknown
): PushSubscriptionPayload | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const endpointRaw =
    typeof record.endpoint === "string" ? record.endpoint.trim() : "";
  if (!endpointRaw || endpointRaw.length > 2048) {
    return null;
  }

  let parsedEndpoint: URL;
  try {
    parsedEndpoint = new URL(endpointRaw);
  } catch {
    return null;
  }
  if (parsedEndpoint.protocol !== "https:") {
    return null;
  }

  const keysRaw = record.keys;
  if (!keysRaw || typeof keysRaw !== "object") {
    return null;
  }
  const keys = keysRaw as Record<string, unknown>;
  const p256dh = typeof keys.p256dh === "string" ? keys.p256dh.trim() : "";
  const auth = typeof keys.auth === "string" ? keys.auth.trim() : "";

  if (!p256dh || !auth || p256dh.length > 512 || auth.length > 256) {
    return null;
  }

  return {
    endpoint: parsedEndpoint.toString(),
    keys: { p256dh, auth },
  };
}

async function resolvePushDbClient() {
  const userClient = await createClient();
  if (userClient) {
    return userClient;
  }
  return createServiceRoleSupabaseClient();
}

export async function getUserPushSubscriptionSummary(userId: string): Promise<{
  subscribed: boolean;
  subscriptionCount: number;
  storageReady: boolean;
}> {
  const client = await resolvePushDbClient();
  if (!client) {
    return { subscribed: false, subscriptionCount: 0, storageReady: false };
  }

  const { data, error } = await client
    .from("push_subscriptions")
    .select("id")
    .eq("user_id", userId)
    .eq("enabled", true);

  if (error) {
    return { subscribed: false, subscriptionCount: 0, storageReady: false };
  }

  const count = Array.isArray(data) ? data.length : 0;
  return {
    subscribed: count > 0,
    subscriptionCount: count,
    storageReady: true,
  };
}

export async function saveUserPushSubscription(params: {
  userId: string;
  subscription: PushSubscriptionPayload;
  userAgent?: string | null;
}): Promise<{ ok: boolean; error?: string; subscriptionCount: number }> {
  const client = await resolvePushDbClient();
  if (!client) {
    return {
      ok: false,
      error: "Database configuration is unavailable.",
      subscriptionCount: 0,
    };
  }

  const nowIso = new Date().toISOString();
  const { error } = await client.from("push_subscriptions").upsert(
    {
      user_id: params.userId,
      endpoint: params.subscription.endpoint,
      p256dh: params.subscription.keys.p256dh,
      auth_key: params.subscription.keys.auth,
      user_agent: (params.userAgent || "").slice(0, 250) || null,
      enabled: true,
      updated_at: nowIso,
    },
    { onConflict: "user_id,endpoint" }
  );

  if (error) {
    return {
      ok: false,
      error: error.message || "Could not store push subscription.",
      subscriptionCount: 0,
    };
  }

  const summary = await getUserPushSubscriptionSummary(params.userId);
  return { ok: true, subscriptionCount: summary.subscriptionCount };
}

export async function removeUserPushSubscription(params: {
  userId: string;
  endpoint?: string | null;
}): Promise<{ ok: boolean; error?: string; subscriptionCount: number }> {
  const client = await resolvePushDbClient();
  if (!client) {
    return {
      ok: false,
      error: "Database configuration is unavailable.",
      subscriptionCount: 0,
    };
  }

  let query = client
    .from("push_subscriptions")
    .delete()
    .eq("user_id", params.userId);
  if (params.endpoint && params.endpoint.trim()) {
    query = query.eq("endpoint", params.endpoint.trim());
  }

  const { error } = await query;
  if (error) {
    return {
      ok: false,
      error: error.message || "Could not remove push subscription.",
      subscriptionCount: 0,
    };
  }

  const summary = await getUserPushSubscriptionSummary(params.userId);
  return { ok: true, subscriptionCount: summary.subscriptionCount };
}

export async function sendPushNotificationToUser(
  userId: string,
  message: PushNotificationMessage
): Promise<{
  configured: boolean;
  sent: number;
  failed: number;
  removed: number;
}> {
  const vapid = getVapidEnv();
  if (!vapid.configured) {
    return { configured: false, sent: 0, failed: 0, removed: 0 };
  }

  const client =
    createServiceRoleSupabaseClient() ?? (await resolvePushDbClient());
  if (!client) {
    return { configured: true, sent: 0, failed: 0, removed: 0 };
  }

  const { data, error } = await client
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth_key, enabled")
    .eq("user_id", userId)
    .eq("enabled", true);

  if (error || !Array.isArray(data) || data.length === 0) {
    return { configured: true, sent: 0, failed: 0, removed: 0 };
  }

  const safeUrl =
    message.url && message.url.startsWith("/") ? message.url : "/dashboard";
  const payloadJson = JSON.stringify({
    title: message.title,
    body: message.body,
    url: safeUrl,
    tag: message.tag || "glowai4u-update",
  });

  let sent = 0;
  let failed = 0;
  let removed = 0;
  const nowIso = new Date().toISOString();

  await Promise.all(
    (data as StoredPushSubscriptionRow[]).map(async (row) => {
      try {
        await sendNotification(
          {
            endpoint: row.endpoint,
            keys: {
              p256dh: row.p256dh,
              auth: row.auth_key,
            },
          },
          payloadJson,
          {
            TTL: 3600,
            vapidDetails: {
              subject: vapid.subject,
              publicKey: vapid.publicKey,
              privateKey: vapid.privateKey,
            },
          }
        );
        sent += 1;
        await client
          .from("push_subscriptions")
          .update({ last_notified_at: nowIso, updated_at: nowIso })
          .eq("id", row.id);
      } catch (err: unknown) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          await client.from("push_subscriptions").delete().eq("id", row.id);
          removed += 1;
        } else {
          failed += 1;
        }
      }
    })
  );

  return { configured: true, sent, failed, removed };
}
