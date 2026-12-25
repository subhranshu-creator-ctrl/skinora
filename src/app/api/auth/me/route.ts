import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { listAnalysesForUser } from "@/lib/serverStore";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { authenticated: false, user: null, analyses: [] },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const analyses = await listAnalysesForUser(user.id);
  return NextResponse.json(
    { authenticated: true, user, analyses },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
