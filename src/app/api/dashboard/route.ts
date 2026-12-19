import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDashboardDataForUser } from "@/lib/dashboardData";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const payload = await getDashboardDataForUser(user);
  return NextResponse.json(payload, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
