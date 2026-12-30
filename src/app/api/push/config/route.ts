import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  getUserPushSubscriptionSummary,
  getWebPushPublicConfig,
} from "@/lib/push/server";

export async function GET() {
  const pushConfig = getWebPushPublicConfig();
  const sessionUser = await getSessionUser();

  if (!sessionUser) {
    return NextResponse.json(
      {
        configured: pushConfig.configured,
        publicKey: pushConfig.publicKey,
        authenticated: false,
        subscribed: false,
        subscriptionCount: 0,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const summary = await getUserPushSubscriptionSummary(sessionUser.id);
  return NextResponse.json(
    {
      configured: pushConfig.configured,
      publicKey: pushConfig.publicKey,
      authenticated: true,
      subscribed: summary.subscribed,
      subscriptionCount: summary.subscriptionCount,
      storageReady: summary.storageReady,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
