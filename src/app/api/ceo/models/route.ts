import { NextResponse } from "next/server";
import {
  getCeoModelsAndSystemStatus,
  requireCeoSession,
} from "@/lib/ceo/service";

export async function GET() {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.code },
      { status: guard.status }
    );
  }

  const data = await getCeoModelsAndSystemStatus();
  return NextResponse.json(data, { status: 200 });
}
