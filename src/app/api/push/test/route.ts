import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  getWebPushPublicConfig,
  sendPushNotificationToUser,
} from "@/lib/push/server";

export async function POST() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const pushConfig = getWebPushPublicConfig();
  if (!pushConfig.configured) {
    return NextResponse.json(
      {
        error:
          "Web Push server keys (VAPID) are not configured yet in this environment.",
      },
      { status: 503 }
    );
  }

  const delivery = await sendPushNotificationToUser(sessionUser.id, {
    title: "Skinbeauty4u Notifications Active",
    body: "You will be notified here when your AI skin & hair analysis report is ready.",
    url: "/dashboard?tab=settings",
    tag: "skinbeauty4u-test",
  });

  if (delivery.sent === 0) {
    return NextResponse.json(
      {
        error:
          "No active push subscription was found for this account yet. Enable notifications on this device first.",
      },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      sent: delivery.sent,
      removed: delivery.removed,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
