import { NextResponse } from "next/server";
import { getPublicWebsiteSettings } from "@/lib/ceo/service";

export async function GET() {
  try {
    const settings = await getPublicWebsiteSettings();
    return NextResponse.json({ settings }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Unable to load website settings." },
      { status: 500 }
    );
  }
}
