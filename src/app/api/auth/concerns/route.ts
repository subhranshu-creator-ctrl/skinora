import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { saveUserConcerns } from "@/lib/serverStore";

export async function PATCH(request: Request) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  try {
    const body = (await request.json()) as {
      primaryGoal?: unknown;
      skinType?: unknown;
      hairType?: unknown;
      notes?: unknown;
    };

    const primaryGoal =
      typeof body.primaryGoal === "string" ? body.primaryGoal.trim() : "";
    const skinType =
      typeof body.skinType === "string" ? body.skinType.trim() : "";
    const hairType =
      typeof body.hairType === "string" ? body.hairType.trim() : "";
    const notes = typeof body.notes === "string" ? body.notes.trim() : "";

    if (!primaryGoal) {
      return NextResponse.json(
        { error: "Please select your primary concern or goal." },
        { status: 400 }
      );
    }

    const updated = await saveUserConcerns(sessionUser.id, {
      primaryGoal: primaryGoal.slice(0, 140),
      skinType: skinType.slice(0, 80),
      hairType: hairType.slice(0, 80),
      notes: notes.slice(0, 600),
    });

    if (!updated) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    return NextResponse.json({ user: updated }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Unable to save your concerns right now." },
      { status: 500 }
    );
  }
}
