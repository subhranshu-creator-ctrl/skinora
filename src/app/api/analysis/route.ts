import { NextResponse } from "next/server";
import type { AnalysisFocusId, AnalysisTierId } from "@/data/alba";
import { getSessionUser } from "@/lib/auth";
import {
  consumeCreditAndRecordAnalysis,
  type UserConcerns,
} from "@/lib/serverStore";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_TIERS = new Set<AnalysisTierId>(["basic", "advanced"]);
const ALLOWED_FOCUSES = new Set<AnalysisFocusId>([
  "skin-and-hair",
  "facial-skin",
  "hair-and-scalp",
]);

interface VisionModelOutput {
  summary: string;
  detectedConcerns: string[];
  markers: { index: string; label: string; value: string }[];
  recommendations: string[];
  suggestedRoutine: { phase: string; steps: string[] }[];
  recommendedProductsNote: string;
}

async function runGeminiVisionAnalysis(params: {
  base64Data: string;
  mimeType: string;
  tier: AnalysisTierId;
  focus: AnalysisFocusId;
  categories: string[];
  concerns: UserConcerns | null;
}): Promise<VisionModelOutput> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("AI_PROVIDER_UNCONFIGURED");
  }

  const markerCount = params.tier === "advanced" ? 5 : 3;
  const concernContext = params.concerns
    ? `User concerns: primaryGoal="${params.concerns.primaryGoal}", skinType="${params.concerns.skinType}", hairType="${params.concerns.hairType}", notes="${params.concerns.notes}".`
    : "No prior questionnaire details provided.";
  const categoryList =
    params.categories.length > 0
      ? params.categories.join(", ")
      : "Skin condition";

  const prompt = [
    "You are SKINBEAUTY's cosmetic personal-care visual analysis assistant for men and women of all skin tones and hair types.",
    "Provide a calm, objective, non-medical assessment of visible skin, hair, and/or scalp characteristics in the uploaded photo.",
    "Important safety rule: explicitly treat this as an informational assessment of visible characteristics for personal-care guidance, NEVER a medical diagnosis.",
    `Analysis Tier: ${params.tier === "advanced" ? "Advanced AI Analysis (detailed multi-zone observations)" : "Basic AI Analysis (core visible observations)"}`,
    `Focus Area: ${params.focus}`,
    `Requested Categories: ${categoryList}`,
    concernContext,
    `Return strict JSON matching this exact schema with ${markerCount} condition insight markers, 2-4 detected visible concerns, 3 concise recommendations, and a Morning/Evening suggested routine:`,
    `{`,
    `  "summary": "2-sentence calm cosmetic overall assessment of visible characteristics (lighting, texture/tone or scalp/strand appearance).",`,
    `  "detectedConcerns": ["Visible concern 1", "Visible concern 2"],`,
    `  "markers": [{ "index": "01", "label": "Condition insight", "value": "Short observation" }],`,
    `  "recommendations": ["Recommendation 1...", "Recommendation 2...", "Recommendation 3..."],`,
    `  "suggestedRoutine": [`,
    `    { "phase": "Morning Routine", "steps": ["Step 1", "Step 2"] },`,
    `    { "phase": "Evening Routine", "steps": ["Step 1", "Step 2"] }`,
    `  ],`,
    `  "recommendedProductsNote": "1 concise sentence suggesting general ingredient categories or routine types to explore in SKINBEAUTY Products."`,
    `}`,
  ].join("\n");

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: params.base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.3,
        },
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`GEMINI_HTTP_${res.status}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("GEMINI_EMPTY_RESPONSE");
  }

  const parsed = JSON.parse(rawText) as Partial<VisionModelOutput>;
  if (
    typeof parsed.summary !== "string" ||
    !Array.isArray(parsed.markers) ||
    !Array.isArray(parsed.recommendations)
  ) {
    throw new Error("GEMINI_INVALID_SCHEMA");
  }

  return {
    summary: parsed.summary,
    detectedConcerns: Array.isArray(parsed.detectedConcerns)
      ? parsed.detectedConcerns
          .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
          .slice(0, 5)
      : [],
    markers: parsed.markers.slice(0, markerCount).map((m, idx) => ({
      index:
        typeof m.index === "string" && m.index
          ? m.index
          : String(idx + 1).padStart(2, "0"),
      label: typeof m.label === "string" ? m.label : "Visible Marker",
      value: typeof m.value === "string" ? m.value : "Observed",
    })),
    recommendations: parsed.recommendations
      .filter((r): r is string => typeof r === "string" && r.trim().length > 0)
      .slice(0, 4),
    suggestedRoutine: Array.isArray(parsed.suggestedRoutine)
      ? parsed.suggestedRoutine
          .filter(
            (r): r is { phase: string; steps: string[] } =>
              Boolean(r) &&
              typeof r.phase === "string" &&
              Array.isArray(r.steps)
          )
          .slice(0, 3)
      : [],
    recommendedProductsNote:
      typeof parsed.recommendedProductsNote === "string"
        ? parsed.recommendedProductsNote
        : "Explore gentle, barrier-supporting formulations suited to your routine.",
  };
}

export async function POST(request: Request) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      {
        error: "Please sign in to access your free AI analysis.",
        code: "UNAUTHORIZED",
      },
      { status: 401 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("image");
    const tierRaw = formData.get("tier");
    const focusRaw = formData.get("focus");
    const categoriesRaw = formData.get("categories");

    let categories: string[] = [];
    if (typeof categoriesRaw === "string" && categoriesRaw.trim().length > 0) {
      try {
        const parsedCats = JSON.parse(categoriesRaw) as unknown;
        if (Array.isArray(parsedCats)) {
          categories = parsedCats
            .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
            .slice(0, 6);
        }
      } catch {
        categories = [];
      }
    }

    const tier: AnalysisTierId =
      typeof tierRaw === "string" && ALLOWED_TIERS.has(tierRaw as AnalysisTierId)
        ? (tierRaw as AnalysisTierId)
        : "basic";
    const focus: AnalysisFocusId =
      typeof focusRaw === "string" &&
      ALLOWED_FOCUSES.has(focusRaw as AnalysisFocusId)
        ? (focusRaw as AnalysisFocusId)
        : categories.includes("Hair and scalp") && categories.length === 1
          ? "hair-and-scalp"
          : categories.includes("Hair and scalp")
            ? "skin-and-hair"
            : "facial-skin";

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "Please upload or capture a valid image before running analysis." },
        { status: 400 }
      );
    }

    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "Uploaded file must be a JPG, PNG, or WebP image." },
        { status: 400 }
      );
    }

    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: "Image size must be 8 MB or smaller." },
        { status: 400 }
      );
    }

    const remainingCredits =
      tier === "advanced"
        ? sessionUser.advancedCredits
        : sessionUser.basicCredits;

    if (!sessionUser.unlimitedAccess && remainingCredits <= 0) {
      return NextResponse.json(
        {
          error: `Your Free plan ${tier === "advanced" ? "Advanced AI Analysis" : "Basic AI Analysis"} quota is exhausted (2 free ${tier} analyses used). Upgrade your plan on Pricing to continue.`,
          code: "QUOTA_EXHAUSTED",
          quota: {
            basicCredits: sessionUser.basicCredits,
            advancedCredits: sessionUser.advancedCredits,
          },
        },
        { status: 403 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64Data = Buffer.from(arrayBuffer).toString("base64");

    const visionOutput = await runGeminiVisionAnalysis({
      base64Data,
      mimeType: file.type,
      tier,
      focus,
      categories,
      concerns: sessionUser.concerns,
    });

    const consumed = await consumeCreditAndRecordAnalysis({
      userId: sessionUser.id,
      tier,
      focus,
      categories,
      summary: visionOutput.summary,
      detectedConcerns: visionOutput.detectedConcerns,
      markers: visionOutput.markers,
      recommendations: visionOutput.recommendations,
      suggestedRoutine: visionOutput.suggestedRoutine,
      recommendedProductsNote: visionOutput.recommendedProductsNote,
    });

    if (!consumed.ok) {
      return NextResponse.json(
        {
          error:
            consumed.code === "QUOTA_EXHAUSTED"
              ? "Your free analysis quota is exhausted. Please upgrade to continue."
              : "Account session is no longer valid.",
          code: consumed.code,
          quota: consumed.user
            ? {
                basicCredits: consumed.user.basicCredits,
                advancedCredits: consumed.user.advancedCredits,
              }
            : null,
        },
        { status: consumed.code === "QUOTA_EXHAUSTED" ? 403 : 401 }
      );
    }

    return NextResponse.json(
      {
        analysis: consumed.analysis,
        user: consumed.user,
        quota: {
          basicCredits: consumed.user.basicCredits,
          advancedCredits: consumed.user.advancedCredits,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "AI_PROVIDER_UNCONFIGURED") {
      return NextResponse.json(
        {
          error:
            "Live AI vision analysis is not active on this server yet (GEMINI_API_KEY is not configured). No analysis credit was deducted.",
          code: "AI_PROVIDER_UNCONFIGURED",
          quota: {
            basicCredits: sessionUser.basicCredits,
            advancedCredits: sessionUser.advancedCredits,
          },
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        error:
          "The AI analysis engine could not process this image right now. No analysis credit was deducted.",
        code: "ANALYSIS_FAILED",
      },
      { status: 502 }
    );
  }
}
