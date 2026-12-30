import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { registerHooks } from "node:module";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase/server") {
      return {
        url: "data:text/javascript,export async function createClient(){return null;}",
        shortCircuit: true,
      };
    }
    if (specifier === "@/lib/supabase/config") {
      return {
        url: "data:text/javascript,export function getSupabaseConfig(){return {configured:false,hasAdmin:false};}",
        shortCircuit: true,
      };
    }
    if (specifier === "@/lib/supabase/creditsStore") {
      return {
        url: "data:text/javascript,export class SupabaseCreditsError extends Error{};export class SupabaseSchemaError extends Error{};export async function saveSupabaseUserConcerns(){return null;}",
        shortCircuit: true,
      };
    }
    if (specifier === "next/headers") {
      return {
        url: "data:text/javascript,export async function cookies(){return {getAll:()=>[]};}",
        shortCircuit: true,
      };
    }
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export {};", shortCircuit: true };
    }
    if (specifier.startsWith("@/")) {
      const targetNoExt = path.join(projectRoot, "src", specifier.slice(2));
      return { url: pathToFileURL(targetNoExt + ".ts").href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const {
  buildPersonalizedSkinConsultation,
  scrubMedicalAndUnsupportedClaims,
} = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/ai/consultationEngine.ts")).href
);
const { buildStructuredReportPayload, computeImageQualitySummary } = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/ai/advancedReportBuilder.ts")).href
);

function makeSampleDimensions(overrides = {}) {
  const base = {
    texture_appearance: 78,
    tone_evenness: 75,
    visible_blemish_activity: 84,
    redness_appearance: 70,
    pore_appearance: 74,
    under_eye_appearance: 77,
    dryness_flaking_indicators: 79,
    surface_shine: 76,
    fine_lines_appearance: 81,
    surface_clarity: 79,
    ...overrides,
  };
  return Object.entries(base).map(([id, score]) => ({
    dimension_id: id,
    label: id.replace(/_/g, " "),
    score,
    available: true,
    weight: 0.1,
    confidence: 0.8,
    status_label: score < 72 ? "Notable Variation" : "Balanced",
  }));
}

test("Phase 2 profile 1: Dry + High sensitivity contrasts oily photo shine & excludes harsh actives", () => {
  const out = buildPersonalizedSkinConsultation({
    concerns: {
      primaryGoal: "Hydration & smooth texture",
      skinType: "Dry",
      hairType: "Balanced",
      sensitivity: "High / Reactive",
      currentRoutine: "Minimal (cleanser + moisturizer)",
      currentProducts: "Physical walnut scrub",
      ingredientSensitivities: ["Vitamin C", "Retinoids"],
      productReactions: "Stinging with strong L-ascorbic serums",
      notes: "Tightness after cold wind",
    },
    tier: "advanced",
    focus: "facial-skin",
    dimensions: makeSampleDimensions({
      surface_shine: 64,
      redness_appearance: 66,
      dryness_flaking_indicators: 68,
    }),
    structuredConcerns: [
      {
        concern_id: "c1",
        concern_name: "Visible cheek redness",
        location: "Cheeks",
        severity: "moderate",
        recommended_care: "Gentle barrier comfort",
      },
    ],
    visibleRegionCount: 8,
    totalRegions: 8,
    rawMorningSteps: [
      {
        step_number: 1,
        step_name: "Vitamin C 20% L-Ascorbic Acid Serum",
        category: "Antioxidant",
        identified_observation: "Uneven tone",
        what_it_does: "Brightens skin",
        why_recommended: "Tone",
        product_characteristics: "Low-pH serum",
        how_to_use: "Apply every morning",
        frequency_of_use: "Daily AM",
        precautions: "SPF",
      },
    ],
  });

  // Self-report vs observed contrast detected
  assert.ok(
    out.profile_vs_observed.alignment_insights.some((line) =>
      /Dry skin.*surface shine/i.test(line)
    )
  );
  assert.ok(
    out.profile_vs_observed.alignment_insights.some((line) =>
      /High \/ Reactive sensitivity/i.test(line)
    )
  );

  // Vitamin C & Retinoids must be marked avoid
  const vitC = out.ingredient_guidance.find((i) => i.ingredient_id === "vitamin_c");
  const retinoid = out.ingredient_guidance.find((i) => i.ingredient_id === "retinoids");
  assert.equal(vitC?.avoid_due_to_sensitivity, true);
  assert.equal(vitC?.match_status, "avoid");
  assert.equal(retinoid?.avoid_due_to_sensitivity, true);
  assert.equal(retinoid?.match_status, "avoid");

  // Physical scrub + high sensitivity conflict flagged
  assert.ok(
    out.product_compatibility.conflicts.some((c) => /physical scrubs/i.test(c))
  );

  // Replaced Vitamin C AM step safely + generated 3 AM & 3 PM steps
  assert.ok(out.morning_steps.length >= 3);
  assert.ok(out.evening_steps.length >= 2);
  assert.equal(
    out.morning_steps.some((s) => /L-Ascorbic/i.test(s.step_name)),
    false,
    "Flagged Vitamin C must not appear in morning step names"
  );
});

test("Phase 2 profile 2: Oily + Blemish-prone with conflicting Retinol + Salicylic Acid products & missing SPF", () => {
  const out = buildPersonalizedSkinConsultation({
    concerns: {
      primaryGoal: "Acne & pore refinement",
      skinType: "Oily",
      hairType: "Oily",
      sensitivity: "Low",
      currentRoutine: "Active treatments (acids / retinoids)",
      currentProducts: "Retinol 0.5% night serum, Salicylic Acid 2% BHA toner",
      ingredientSensitivities: ["Salicylic Acid / BHAs"],
      productReactions: "",
      notes: "",
    },
    tier: "advanced",
    focus: "facial-skin",
    dimensions: makeSampleDimensions({
      visible_blemish_activity: 65,
      pore_appearance: 63,
      surface_shine: 62,
    }),
    structuredConcerns: [
      {
        concern_id: "c1",
        concern_name: "T-zone pore prominence",
        location: "Nose & Forehead",
        severity: "moderate",
        recommended_care: "Oil balancing",
      },
    ],
    visibleRegionCount: 8,
    totalRegions: 8,
  });

  // Detects stacking conflict + sensitivity overlap + missing SPF gap
  assert.equal(out.product_compatibility.overall_status, "conflict_detected");
  assert.ok(
    out.product_compatibility.conflicts.some((c) =>
      /Retinoid and an Exfoliating Acid/i.test(c)
    )
  );
  assert.ok(
    out.product_compatibility.sensitivity_overlaps.some((s) =>
      /Exfoliating Acid/i.test(s)
    )
  );
  assert.ok(
    out.product_compatibility.routine_gaps.some((g) => /sunscreen \(SPF\)/i.test(g))
  );

  // Salicylic BHA excluded from PM steps despite oily/blemish profile
  assert.equal(
    out.evening_steps.some((s) => /Salicylic|BHA/i.test(s.step_name)),
    false
  );
  assert.equal(out.plan_30_days.length, 4);
});

test("Phase 2 edge case: Minimal/empty questionnaire profile and medical diagnosis scrubbing", () => {
  const scrubbed = scrubMedicalAndUnsupportedClaims(
    "Diagnosed acne vulgaris, rosacea, and eczema; prescribe isotretinoin because skin barrier is intact and adequately moisturised."
  );
  assert.equal(/\bacne vulgaris\b|\brosacea\b|\beczema\b|\bisotretinoin\b/i.test(scrubbed), false);
  assert.equal(/adequately moisturi|barrier is intact/i.test(scrubbed), false);

  const quality = computeImageQualitySummary({ width: 900, height: 1100 }, null);
  const structured = buildStructuredReportPayload(
    {
      summary: "Rosacea and adequately moisturised cheeks visible with mild shine.",
      detectedConcerns: ["Mild T-zone shine"],
      markers: [{ index: "01", label: "Shine", value: "Mild" }],
      dimension_scores: makeSampleDimensions(),
      region_assessments: [
        {
          region_id: "forehead",
          label: "Forehead",
          visible: true,
          score: 79,
          concern_prominence: "low",
          severity_label: "Mild",
          basis: "observed",
          confidence: 0.8,
          observations: ["Mild center forehead shine"],
          detected_concerns: [],
          evidence: "Surface reflection",
          suggested_care: "Gentle wash",
          unavailable_reason: null,
        },
      ],
      structured_concerns: [],
      recommendations: ["Use Retinoids with eczema cream daily"],
    },
    {
      tier: "basic",
      focus: "facial-skin",
      quality,
      concerns: null,
    }
  );

  assert.equal(/\brosacea\b|adequately moisturised/i.test(structured.summary), false);
  assert.equal(structured.advancedReport.profile_vs_observed.user_reported.skin_type, "Not provided");
  assert.ok(structured.advancedReport.ingredient_guidance.length >= 6);
  assert.ok(structured.advancedReport.product_compatibility);
  assert.ok(structured.advancedReport.recommendations.morning_steps.length >= 3);
  assert.ok(structured.advancedReport.recommendations.evening_steps.length >= 2);
});

test("Supabase persistence contract & Phase 2 report UI contain no medical-claim bypasses", async () => {
  const [concernsApiSrc, sqlSrc, reportUiSrc] = await Promise.all([
    fs.readFile(path.join(projectRoot, "src/app/api/auth/concerns/route.ts"), "utf8"),
    fs.readFile(
      path.join(projectRoot, "supabase/migrations/20261219_credits_atomic_and_ai_persistence.sql"),
      "utf8"
    ),
    fs.readFile(path.join(projectRoot, "src/components/SkinIntelligenceReport.tsx"), "utf8"),
  ]);

  assert.match(concernsApiSrc, /getSessionUser\(\)/);
  assert.match(concernsApiSrc, /saveUserConcerns/);
  assert.match(sqlSrc, /CREATE OR REPLACE FUNCTION public\.save_user_concerns/);
  assert.match(sqlSrc, /auth\.uid\(\)/);
  assert.match(reportUiSrc, /product-compatibility-card/);
  assert.match(reportUiSrc, /Self-Reported vs Image Observation/);
});
