import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  getWebPushPublicConfig,
  normalizePushSubscriptionInput,
  removeUserPushSubscription,
  saveUserPushSubscription,
} from "@/lib/push/server";

export async function POST(request: Request) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Authentication required to manage push notifications." },
      { status: 401 }
    );
  }

  const pushConfig = getWebPushPublicConfig();
  if (!pushConfig.configured) {
    return NextResponse.json(
      {
        error:
          "Web Push notifications are not configured yet on the server (missing VAPID keys).",
      },
      { status: 503 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid push subscription JSON payload." },
      { status: 400 }
    );
  }

  const subscription = normalizePushSubscriptionInput(rawBody);
  if (!subscription) {
    return NextResponse.json(
      {
        error:
          "Invalid push subscription: valid HTTPS endpoint and Web Push keys are required.",
      },
      { status: 400 }
    );
  }

  const result = await saveUserPushSubscription({
    userId: sessionUser.id,
    subscription,
    userAgent: request.headers.get("user-agent"),
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error || "Unable to save push subscription." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { ok: true, subscriptionCount: result.subscriptionCount },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE(request: Request) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Authentication required to manage push notifications." },
      { status: 401 }
    );
  }

  let endpoint: string | null = null;
  try {
    const body = (await request.json()) as { endpoint?: unknown };
    if (typeof body?.endpoint === "string" && body.endpoint.trim()) {
      endpoint = body.endpoint.trim();
    }
  } catch {
    // Allow DELETE without body to clear all device subscriptions for user
  }

  const result = await removeUserPushSubscription({
    userId: sessionUser.id,
    endpoint,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error || "Unable to disable push notifications." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { ok: true, subscriptionCount: result.subscriptionCount },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
