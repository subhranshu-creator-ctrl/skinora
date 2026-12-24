import { NextResponse } from "next/server";
import { getPublishedPricingPlans } from "@/lib/pricing/service";

export async function GET() {
  try {
    const res = await getPublishedPricingPlans({ includeInactive: false });
    return NextResponse.json(
      {
        source: res.source,
        plans: res.plans,
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to load published subscription plans." },
      { status: 500 }
    );
  }
}
