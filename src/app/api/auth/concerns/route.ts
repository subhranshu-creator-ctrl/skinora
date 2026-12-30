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
      ageRange?: unknown;
      sensitivity?: unknown;
      secondaryGoals?: unknown;
      currentRoutine?: unknown;
      currentProducts?: unknown;
      ingredientSensitivities?: unknown;
      productReactions?: unknown;
    };

    const primaryGoal =
      typeof body.primaryGoal === "string" ? body.primaryGoal.trim() : "";
    const skinType =
      typeof body.skinType === "string" ? body.skinType.trim() : "";
    const hairType =
      typeof body.hairType === "string" ? body.hairType.trim() : "";
    const notes = typeof body.notes === "string" ? body.notes.trim() : "";
    const ageRange =
      typeof body.ageRange === "string" ? body.ageRange.trim().slice(0, 40) : undefined;
    const sensitivity =
      typeof body.sensitivity === "string" ? body.sensitivity.trim().slice(0, 60) : undefined;
    const currentRoutine =
      typeof body.currentRoutine === "string" ? body.currentRoutine.trim().slice(0, 80) : undefined;
    const currentProducts =
      typeof body.currentProducts === "string" ? body.currentProducts.trim().slice(0, 400) : undefined;
    const productReactions =
      typeof body.productReactions === "string" ? body.productReactions.trim().slice(0, 400) : undefined;
    const secondaryGoals = Array.isArray(body.secondaryGoals)
      ? body.secondaryGoals
          .filter((g): g is string => typeof g === "string" && g.trim().length > 0)
          .slice(0, 6)
      : undefined;
    const ingredientSensitivities = Array.isArray(body.ingredientSensitivities)
      ? body.ingredientSensitivities
          .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
          .slice(0, 10)
      : undefined;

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
      ageRange,
      sensitivity,
      secondaryGoals,
      currentRoutine,
      currentProducts,
      ingredientSensitivities,
      productReactions,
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
