import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { saveUserConcerns, type UserConcerns } from "@/lib/serverStore";

function cleanStringArray(raw: unknown, maxItems: number): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return Array.from(
    new Set(
      raw
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim().slice(0, 120))
        .filter((item) => item.length > 0)
    )
  ).slice(0, maxItems);
}

export async function PATCH(request: Request) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const existing = sessionUser.concerns;

    const skinGoals = cleanStringArray(body.skinGoals, 8) ?? existing?.skinGoals;
    const primaryConcerns =
      cleanStringArray(body.primaryConcerns, 3) ?? existing?.primaryConcerns;
    const secondaryGoals =
      cleanStringArray(body.secondaryGoals, 8) ?? existing?.secondaryGoals;
    const ingredientSensitivities =
      cleanStringArray(body.ingredientSensitivities, 10) ??
      existing?.ingredientSensitivities;

    const parsedAge =
      typeof body.age === "number" && Number.isFinite(body.age)
        ? Math.min(110, Math.max(13, Math.round(body.age)))
        : existing?.age;

    const incomingLifestyle =
      body.lifestyle && typeof body.lifestyle === "object" && !Array.isArray(body.lifestyle)
        ? (body.lifestyle as Record<string, unknown>)
        : null;
    const lifestyle = incomingLifestyle
      ? {
          sleep:
            typeof incomingLifestyle.sleep === "string"
              ? incomingLifestyle.sleep.trim().slice(0, 40)
              : existing?.lifestyle?.sleep,
          water:
            typeof incomingLifestyle.water === "string"
              ? incomingLifestyle.water.trim().slice(0, 40)
              : existing?.lifestyle?.water,
          sun:
            typeof incomingLifestyle.sun === "string"
              ? incomingLifestyle.sun.trim().slice(0, 40)
              : existing?.lifestyle?.sun,
          routine:
            typeof incomingLifestyle.routine === "string"
              ? incomingLifestyle.routine.trim().slice(0, 40)
              : existing?.lifestyle?.routine,
          time:
            typeof incomingLifestyle.time === "string"
              ? incomingLifestyle.time.trim().slice(0, 40)
              : existing?.lifestyle?.time,
        }
      : existing?.lifestyle;

    const skinType =
      typeof body.skinType === "string"
        ? body.skinType.trim().slice(0, 80)
        : existing?.skinType || "";
    const hairType =
      typeof body.hairType === "string"
        ? body.hairType.trim().slice(0, 80)
        : existing?.hairType || "";
    const notes =
      typeof body.notes === "string"
        ? body.notes.trim().slice(0, 600)
        : existing?.notes || "";
    const sensitivity =
      typeof body.sensitivity === "string"
        ? body.sensitivity.trim().slice(0, 60)
        : existing?.sensitivity ?? (skinType.toLowerCase() === "sensitive" ? "High / Reactive" : undefined);

    const ageRange =
      typeof body.ageRange === "string"
        ? body.ageRange.trim().slice(0, 40)
        : parsedAge
          ? String(parsedAge)
          : existing?.ageRange;

    const currentRoutine =
      typeof body.currentRoutine === "string"
        ? body.currentRoutine.trim().slice(0, 80)
        : lifestyle?.routine || existing?.currentRoutine;

    const currentProducts =
      typeof body.currentProducts === "string"
        ? body.currentProducts.trim().slice(0, 400)
        : existing?.currentProducts;

    const productReactions =
      typeof body.productReactions === "string"
        ? body.productReactions.trim().slice(0, 400)
        : existing?.productReactions;

    const explicitPrimaryGoal =
      typeof body.primaryGoal === "string" ? body.primaryGoal.trim().slice(0, 140) : "";
    const derivedPrimaryGoal =
      explicitPrimaryGoal ||
      primaryConcerns?.[0] ||
      skinGoals?.[0] ||
      existing?.primaryGoal ||
      "Personalised skin care";

    const onboardingCompleted =
      typeof body.onboardingCompleted === "boolean"
        ? body.onboardingCompleted
        : existing?.onboardingCompleted;

    const onboardingStep =
      typeof body.onboardingStep === "number" && Number.isFinite(body.onboardingStep)
        ? Math.min(19, Math.max(1, Math.round(body.onboardingStep)))
        : existing?.onboardingStep;

    const routineRemindersEnabled =
      typeof body.routineRemindersEnabled === "boolean"
        ? body.routineRemindersEnabled
        : existing?.routineRemindersEnabled;

    const language =
      typeof body.language === "string" && body.language.trim()
        ? body.language.trim().slice(0, 32)
        : existing?.language;

    const merged: UserConcerns = {
      primaryGoal: derivedPrimaryGoal,
      skinType,
      hairType,
      notes,
      age: parsedAge,
      ageRange,
      skinGoals,
      primaryConcerns,
      lifestyle,
      onboardingCompleted,
      onboardingStep,
      routineRemindersEnabled,
      language,
      sensitivity,
      secondaryGoals: secondaryGoals ?? primaryConcerns ?? skinGoals,
      currentRoutine,
      currentProducts,
      ingredientSensitivities,
      productReactions,
    };

    const updated = await saveUserConcerns(sessionUser.id, merged);
    if (!updated) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    return NextResponse.json({ user: updated }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Unable to save your skin profile right now." },
      { status: 500 }
    );
  }
}
