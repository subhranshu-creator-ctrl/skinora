import { NextResponse } from "next/server";
import { getCeoOverviewSnapshot, requireCeoSession } from "@/lib/ceo/service";

export async function GET() {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.code },
      { status: guard.status }
    );
  }

  try {
    const overview = await getCeoOverviewSnapshot();
    return NextResponse.json(overview, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unable to load CEO overview analytics.",
      },
      { status: 500 }
    );
  }
}
