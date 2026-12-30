import type { AnalysisFocusId, AnalysisTierId } from "@/data/alba";
import type { OpenCvSkinInspection } from "@/lib/ai/cvBridge";
import type { UserConcerns } from "@/lib/serverStore";

export interface ConsultationMetricInput {
  dimension_id: string;
  label: string;
  score: number | null;
  available: boolean;
  status_label: string;
}

export interface ConsultationConcernInput {
  concern_id: string;
  concern_name: string;
  location: string;
  severity: "mild" | "moderate" | "notable";
  recommended_care: string;
}

export interface ConsultationRoutineStep {
  step_number: number;
  step_name: string;
  category: string;
  identified_observation: string;
  what_it_does: string;
  why_recommended: string;
  product_characteristics: string;
  how_to_use: string;
  frequency_of_use: string;
  precautions: string;
}

export interface ConsultationIngredientItem {
  ingredient_id: string;
  name: string;
  purpose: string;
  potential_benefits: string;
  suitable_goals: string[];
  how_to_introduce: string;
  potential_irritation: string;
  compatibility_notes: string;
  personalized_relevance: string;
  avoid_due_to_sensitivity: boolean;
  match_status: "recommended" | "optional" | "caution" | "avoid";
}

export interface ProductCompatibilityAssessment {
  overall_status: "compatible" | "caution" | "conflict_detected";
  detected_actives_in_current_products: string[];
  conflicts: string[];
  sensitivity_overlaps: string[];
  routine_gaps: string[];
  compatibility_summary: string;
}

export interface ThirtyDayPhase {
  week_range: string;
  title: string;
  focus: string;
  actions: string[];
  watch_for: string;
}

export interface ProfileVsObservedComparison {
  distinction_note: string;
  user_reported: {
    skin_type: string;
    sensitivity: string;
    primary_goal: string;
    secondary_goals: string[];
    current_routine: string;
    current_products: string;
    ingredient_sensitivities: string[];
    product_reactions: string;
    age_range: string;
  };
  ai_observed: {
    focus: AnalysisFocusId;
    ita_tone_band: string;
    landmark_method: string;
    visible_region_count: number;
    total_regions: number;
    observed_skin_signals: string[];
  };
  alignment_insights: string[];
}

export interface PersonalizedConsultationOutput {
  ingredient_guidance: ConsultationIngredientItem[];
  product_compatibility: ProductCompatibilityAssessment;
  profile_vs_observed: ProfileVsObservedComparison;
  morning_steps: ConsultationRoutineStep[];
  evening_steps: ConsultationRoutineStep[];
  plan_30_days: ThirtyDayPhase[];
  cautious_ingredients: string[];
  practical_habits: string[];
  positive_characteristics: string[];
  professional_guidance_note: string;
  filtered_recommendations: string[];
  morning_routine_lines: string[];
  evening_routine_lines: string[];
}

interface IngredientSpec {
  ingredient_id: string;
  name: string;
  sensitivity_keys: readonly string[];
  purpose: string;
  potential_benefits: string;
  suitable_goals: string[];
  how_to_introduce: string;
  potential_irritation: string;
  compatibility_notes: string;
  concern_triggers: readonly string[];
  dimension_triggers: readonly string[];
  strong_active: boolean;
}

const INGREDIENTS_CATALOG: readonly IngredientSpec[] = [
  {
    ingredient_id: "ceramides",
    name: "Ceramides (Barrier Lipids)",
    sensitivity_keys: ["ceramide"],
    purpose:
      "Skin-identical lipids that support comfort across dry, tight-feeling, or sensitized surface areas.",
    potential_benefits:
      "Helps reduce visible flaking appearance and supports tolerance alongside targeted skincare steps.",
    suitable_goals: ["Barrier comfort", "Dryness relief", "Sensitive / reactive skin"],
    how_to_introduce:
      "Use morning and evening inside a simple fragrance-free moisturizer — no ramp-up period needed.",
    potential_irritation:
      "Very low irritation risk across most self-reported skin types.",
    compatibility_notes:
      "Pairs safely with all cosmetic ingredients and helps buffer stronger leave-on actives.",
    concern_triggers: ["dry", "flak", "redness", "sensitive", "texture"],
    dimension_triggers: ["dryness_flaking_indicators", "redness_appearance", "texture_appearance"],
    strong_active: false,
  },
  {
    ingredient_id: "panthenol",
    name: "Panthenol (Pro-Vitamin B5)",
    sensitivity_keys: ["panthenol", "vitamin b5"],
    purpose:
      "Calming humectant and conditioning agent that helps ease transient tightness after cleansing.",
    potential_benefits:
      "Leaves reactive or stressed-looking cheeks feeling softer and calmer without heavy occlusion.",
    suitable_goals: ["Soothing redness look", "Barrier comfort", "Reactive recovery"],
    how_to_introduce:
      "Apply daily in hydrating toners, serums, or lotions both AM and PM.",
    potential_irritation: "Minimal irritation risk; gentle starting point for beginners.",
    compatibility_notes: "Compatible with Niacinamide, SPF, Hyaluronic Acid, and gentle cleansers.",
    concern_triggers: ["redness", "dry", "sensitive", "reactive", "calm"],
    dimension_triggers: ["redness_appearance", "dryness_flaking_indicators"],
    strong_active: false,
  },
  {
    ingredient_id: "hyaluronic_acid",
    name: "Hyaluronic Acid & Glycerin",
    sensitivity_keys: ["hyaluronic"],
    purpose:
      "Lightweight humectants that attract surface water to improve temporary plumpness and supple feel.",
    potential_benefits:
      "Softens shallow dehydration lines visually without adding heavy oil sheen in the T-zone.",
    suitable_goals: ["Lightweight hydration", "Fine-line plumping", "Combination & oily skin"],
    how_to_introduce:
      "Press onto damp skin immediately after cleansing, then follow with moisturizer.",
    potential_irritation:
      "Very gentle; always layer underneath a moisturizer in dry climates so moisture does not evaporate.",
    compatibility_notes:
      "Universally compatible with every cleanser, active serum, and sunscreen.",
    concern_triggers: ["dry", "hydrat", "fine line", "eye", "texture"],
    dimension_triggers: ["dryness_flaking_indicators", "fine_lines_appearance", "under_eye_appearance"],
    strong_active: false,
  },
  {
    ingredient_id: "niacinamide",
    name: "Niacinamide (Vitamin B3, 2–5%)",
    sensitivity_keys: ["niacinamide", "vitamin b3"],
    purpose:
      "Multi-benefit cosmetic vitamin that helps balance visible T-zone shine, pore look, and uneven tone.",
    potential_benefits:
      "Supports smoother-looking oil distribution and gentle brightening without harsh exfoliation.",
    suitable_goals: ["Oil balance", "Pore appearance", "Tone evenness", "Redness look"],
    how_to_introduce:
      "Prefer gentle 2–5% formulas once daily; avoid jumping directly to 10%+ concentrations on reactive skin.",
    potential_irritation:
      "High concentrations (10%+) can trigger temporary warmth or stinging in sensitive individuals.",
    compatibility_notes:
      "Pairs smoothly with Ceramides, Panthenol, Hyaluronic Acid, Azelaic Acid, and SPF.",
    concern_triggers: ["pore", "shine", "oil", "blemish", "tone", "redness"],
    dimension_triggers: ["surface_shine", "pore_appearance", "tone_evenness", "redness_appearance"],
    strong_active: false,
  },
  {
    ingredient_id: "azelaic_acid",
    name: "Azelaic Acid (10% Suspension/Cream)",
    sensitivity_keys: ["azelaic"],
    purpose:
      "Gentle dicarboxylic acid suited to uneven tonal patches, redness look, and visible post-blemish marks.",
    potential_benefits:
      "Helps refine mottled tone and mild redness cues without strong phototoxicity.",
    suitable_goals: ["Visible redness look", "Post-blemish marks", "Uneven tone"],
    how_to_introduce:
      "Start 2–3 evenings per week over moisturizer on dry skin to minimize mild prickling.",
    potential_irritation:
      "Temporary itching or mild warmth can happen during the first week if applied to wet skin.",
    compatibility_notes:
      "Combines safely with Niacinamide and Ceramides; avoid stacking on the same night as BHA or Retinoids.",
    concern_triggers: ["redness", "tone", "pigment", "spot", "blemish"],
    dimension_triggers: ["redness_appearance", "tone_evenness", "visible_blemish_activity"],
    strong_active: true,
  },
  {
    ingredient_id: "vitamin_c",
    name: "Vitamin C (Stabilized Derivatives / L-Ascorbic)",
    sensitivity_keys: ["vitamin c", "ascorbic", "l-ascorbic"],
    purpose:
      "Daytime antioxidant cosmetic ingredient supporting brightness and uneven tone care under sunscreen.",
    potential_benefits:
      "Complements UV protection for dullness, uneven tone cues, and infraorbital brightness support.",
    suitable_goals: ["Tone brightness", "Uneven spots", "Daytime antioxidant support"],
    how_to_introduce:
      "Use 3 mornings weekly with gentle derivatives (e.g., SAP/MAP/THD) before moisturizer and SPF if sensitive.",
    potential_irritation:
      "Low-pH L-ascorbic acid serums frequently sting irritated or reactive skin barriers.",
    compatibility_notes:
      "Keep in the Morning Routine under SPF; separate from evening BHA/AHA and Retinoids.",
    concern_triggers: ["tone", "pigment", "bright", "spot", "dull", "eye"],
    dimension_triggers: ["tone_evenness", "under_eye_appearance"],
    strong_active: true,
  },
  {
    ingredient_id: "salicylic_acid",
    name: "Salicylic Acid (BHA, 0.5–2%)",
    sensitivity_keys: ["salicylic", "bha", "aha/bha", "aha", "exfoliant", "glycolic", "lactic"],
    purpose:
      "Oil-soluble beta-hydroxy exfoliant that helps clear surface oil congestion in pores.",
    potential_benefits:
      "Helps reduce visible pore buildup and focal blemish-like congestion on oily/combination zones.",
    suitable_goals: ["Pore refinement", "Blemish-prone congestion", "Oily T-zone"],
    how_to_introduce:
      "Limit leave-on BHA to 1–2 evenings per week, or use a brief wash-off cleanser for sensitive tolerance.",
    potential_irritation:
      "Overuse leads to peeling, barrier tightness, and rebound sensitivity.",
    compatibility_notes:
      "Never layer in the same evening with Retinoids, AHAs, or Benzoyl Peroxide; pair with Ceramide moisturizer.",
    concern_triggers: ["blemish", "pore", "acne", "oil", "congest"],
    dimension_triggers: ["visible_blemish_activity", "pore_appearance", "surface_shine"],
    strong_active: true,
  },
  {
    ingredient_id: "retinoids",
    name: "Retinoids (Gentle Retinol / Granactive Retinoid)",
    sensitivity_keys: ["retinoid", "retinol", "retinal", "tretinoin", "adapalene"],
    purpose:
      "Evening vitamin A cosmetic derivatives supporting long-term surface smoothness and crease uniformity.",
    potential_benefits:
      "Gradually refines uneven surface texture and pore look over consistent 8–12 week cycles.",
    suitable_goals: ["Smooth texture", "Fine-line care", "Pore refinement"],
    how_to_introduce:
      "Introduce 1–2 nights weekly (0.1–0.3% buffered between moisturizer layers); strictly evening-only with daily AM SPF.",
    potential_irritation:
      "Commonly causes temporary dryness, flaking, and sun sensitivity. Avoid during pregnancy/breastfeeding and ask a doctor.",
    compatibility_notes:
      "Never stack on the same evening with Salicylic Acid (BHA), AHAs, or Benzoyl Peroxide.",
    concern_triggers: ["texture", "fine line", "aging", "smooth", "pore"],
    dimension_triggers: ["texture_appearance", "fine_lines_appearance", "pore_appearance"],
    strong_active: true,
  },
];

const PRODUCT_KEYWORD_RULES: ReadonlyArray<{
  label: string;
  key: string;
  patterns: readonly RegExp[];
  sensitivityMatchKeys: readonly string[];
}> = [
  {
    label: "Retinoid (Retinol / Retinal / Tretinoin)",
    key: "retinoid",
    patterns: [/\bretinol\b/i, /\bretinal\b/i, /\bretinoid\b/i, /\badapalene\b/i, /\btretinoin\b/i],
    sensitivityMatchKeys: ["retinoid", "retinol", "retinal", "tretinoin"],
  },
  {
    label: "Exfoliating Acid (Salicylic BHA / Glycolic / Lactic AHA)",
    key: "exfoliant",
    patterns: [/\bsalicylic\b/i, /\bbha\b/i, /\baha\b/i, /\bglycolic\b/i, /\blactic\b/i, /\bexfoli/i],
    sensitivityMatchKeys: ["salicylic", "bha", "aha", "glycolic", "exfoliant"],
  },
  {
    label: "Benzoyl Peroxide",
    key: "bpo",
    patterns: [/\bbenzoyl\b/i, /\bbpo\b/i],
    sensitivityMatchKeys: ["benzoyl"],
  },
  {
    label: "Vitamin C (L-Ascorbic / Brightening Serum)",
    key: "vitamin_c",
    patterns: [/\bvitamin\s*c\b/i, /\bascorbic\b/i],
    sensitivityMatchKeys: ["vitamin c", "ascorbic"],
  },
  {
    label: "Niacinamide",
    key: "niacinamide",
    patterns: [/\bniacinamide\b/i, /\bvitamin\s*b3\b/i],
    sensitivityMatchKeys: ["niacinamide", "vitamin b3"],
  },
  {
    label: "Fragrance / Essential Oils",
    key: "fragrance",
    patterns: [/\bfragrance\b/i, /\bperfume\b/i, /\bessential oil/i, /\blavender\b/i, /\bcitrus oil/i],
    sensitivityMatchKeys: ["fragrance", "perfume"],
  },
  {
    label: "Physical Scrub",
    key: "scrub",
    patterns: [/\bscrub\b/i, /\bwalnut\b/i, /\bapricot\b/i],
    sensitivityMatchKeys: ["scrub", "fragrance"],
  },
  {
    label: "Daily Sunscreen / SPF",
    key: "spf",
    patterns: [/\bspf\b/i, /\bsunscreen\b/i, /\bsunblock\b/i],
    sensitivityMatchKeys: [],
  },
];

/**
 * Scrubs non-cosmetic medical diagnoses and unsupported biological claims
 * so every Phase 2 output stays strictly educational and cosmetic.
 */
export function scrubMedicalAndUnsupportedClaims(text: string): string {
  return String(text || "")
    .replace(/\badequately moisturi[sz]ed\b/gi, "visually matte-to-balanced on surface inspection")
    .replace(/\b(?:skin\s+)?barrier\s+is\s+(?:fully\s+)?intact\b/gi, "surface appearance looks calm with no pronounced visible flaking")
    .replace(/\bintact\s+skin\s+barrier\b/gi, "calm-looking visible skin surface")
    .replace(/\bacne vulgaris\b/gi, "visible blemish-like surface congestion")
    .replace(/\b(?:diagnose[sd]?|diagnosis of)\b/gi, "cosmetic observation of")
    .replace(/\b(?:atopic\s+)?dermatitis\b/gi, "visible reactive redness and flaking cues (consult a dermatologist to evaluate)")
    .replace(/\beczema\b/gi, "dry, reactive-looking patches (consult a dermatologist for medical evaluation)")
    .replace(/\brosacea\b/gi, "persistent facial redness appearance (consult a dermatologist to evaluate)")
    .replace(/\bpsoriasis\b/gi, "localized scaling appearance (consult a dermatologist for medical evaluation)")
    .replace(/\bmelasma\b/gi, "uneven pigmented patches (consult a dermatologist for evaluation)")
    .replace(/\b(?:prescribe[sd]?|prescription(?:\s+medication)?|isotretinoin|antibiotic|topical\s+steroid|hydroquinone)\b/gi, "dermatologist-guided care")
    .replace(/\b(?:cures?|heals\s+disease|treats\s+disease|medical\s+treatment)\b/gi, "cosmetic daily care")
    .replace(/\bslufate[-\s]*free\b/gi, "sulfate-free")
    .replace(/\bsulpate[-\s]*free\b/gi, "sulfate-free")
    .replace(/\bsulfate\s+free\b/gi, "sulfate-free")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function getNormalizedSensitivityFlags(concerns: UserConcerns | null): string[] {
  if (!concerns) return [];
  const rawList = Array.isArray(concerns.ingredientSensitivities)
    ? concerns.ingredientSensitivities
    : [];
  const cleaned = rawList
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const reactionsLower = (concerns.productReactions || "").toLowerCase();
  if (reactionsLower) {
    for (const spec of INGREDIENTS_CATALOG) {
      if (spec.sensitivity_keys.some((k) => reactionsLower.includes(k))) {
        if (!cleaned.some((c) => c.toLowerCase().includes(spec.sensitivity_keys[0]))) {
          cleaned.push(spec.name.split(" (")[0]);
        }
      }
    }
    if (
      (reactionsLower.includes("fragrance") || reactionsLower.includes("perfume")) &&
      !cleaned.some((c) => c.toLowerCase().includes("fragrance"))
    ) {
      cleaned.push("Fragrance");
    }
  }

  return Array.from(new Set(cleaned));
}

function isIngredientFlagged(
  text: string,
  avoidSpecs: readonly IngredientSpec[],
  fragranceAvoided: boolean
): string | null {
  const lower = text.toLowerCase();
  for (const spec of avoidSpecs) {
    if (spec.sensitivity_keys.some((k) => lower.includes(k))) {
      return spec.name.split(" (")[0];
    }
  }
  if (fragranceAvoided && /\b(fragrance|parfum|essential oil|scented)\b/i.test(lower)) {
    return "Fragrance";
  }
  return null;
}

export function buildPersonalizedSkinConsultation(params: {
  concerns: UserConcerns | null;
  tier: AnalysisTierId;
  focus: AnalysisFocusId;
  dimensions: ConsultationMetricInput[];
  structuredConcerns: ConsultationConcernInput[];
  itaToneBand?: string;
  landmarkMethod?: string;
  visibleRegionCount: number;
  totalRegions: number;
  cvInspection?: OpenCvSkinInspection | null;
  rawMorningSteps?: ConsultationRoutineStep[];
  rawEveningSteps?: ConsultationRoutineStep[];
  rawCautious?: string[];
  rawHabits?: string[];
  rawRecommendations?: string[];
  positiveCharacteristics?: string[];
}): PersonalizedConsultationOutput {
  const concerns = params.concerns;
  const sensitivityLevel = (concerns?.sensitivity || "Low").toLowerCase();
  const isHighSensitivity =
    sensitivityLevel.includes("high") || sensitivityLevel.includes("reactive");
  const isModerateSensitivity =
    !isHighSensitivity && sensitivityLevel.includes("moderate");

  const skinTypeSelf = (concerns?.skinType || "Not provided").trim();
  const skinTypeLower = skinTypeSelf.toLowerCase();
  const primaryGoal = (concerns?.primaryGoal || "Balanced daily care").trim();
  const secondaryGoals = Array.isArray(concerns?.secondaryGoals)
    ? concerns.secondaryGoals
    : [];
  const currentRoutine = (concerns?.currentRoutine || "Not provided").trim();
  const currentProducts = (concerns?.currentProducts || "").trim();
  const productReactions = (concerns?.productReactions || "").trim();
  const ageRange = (concerns?.ageRange || "").trim();
  const sensitivityFlags = getNormalizedSensitivityFlags(concerns);
  const sensTextLower = `${sensitivityFlags.join(" ")} ${productReactions}`.toLowerCase();
  const fragranceAvoided =
    isHighSensitivity ||
    sensTextLower.includes("fragrance") ||
    sensTextLower.includes("perfume");

  const dimById = new Map<string, ConsultationMetricInput>();
  for (const d of params.dimensions) {
    dimById.set(d.dimension_id, d);
  }

  const lowScoringDims = params.dimensions
    .filter((d) => d.available && typeof d.score === "number" && d.score < 76)
    .map((d) => d.dimension_id);

  const observedConcernsText = params.structuredConcerns
    .map((c) => `${c.concern_name} ${c.location}`)
    .join(" ")
    .toLowerCase();
  const goalsText = `${primaryGoal} ${secondaryGoals.join(" ")}`.toLowerCase();
  const combinedSignalsText = `${observedConcernsText} ${goalsText} ${skinTypeLower}`;

  // 1. Evaluate ingredient suitability & avoidance
  const avoidedSpecs: IngredientSpec[] = [];
  const ingredientGuidance: ConsultationIngredientItem[] = INGREDIENTS_CATALOG.map(
    (spec) => {
      const avoid = spec.sensitivity_keys.some((k) => sensTextLower.includes(k));
      if (avoid) avoidedSpecs.push(spec);

      const triggeredByMetric = spec.dimension_triggers.some((id) =>
        lowScoringDims.includes(id)
      );
      const triggeredByConcern = spec.concern_triggers.some((kw) =>
        combinedSignalsText.includes(kw)
      );
      const matchedReasons: string[] = [];
      if (triggeredByMetric) {
        matchedReasons.push("observed photo surface metrics");
      }
      if (triggeredByConcern) {
        matchedReasons.push("your stated skin goals/type");
      }

      let matchStatus: ConsultationIngredientItem["match_status"] = "optional";
      let relevance = "";

      if (avoid) {
        matchStatus = "avoid";
        relevance = `Excluded from active suggestions due to your self-reported sensitivity/reaction profile (${sensitivityFlags.join(", ") || productReactions}). Do not introduce without dermatologist guidance.`;
      } else if (spec.strong_active && isHighSensitivity) {
        matchStatus = "caution";
        relevance = `Approach cautiously: you reported High / Reactive sensitivity. Prioritize gentle barrier support (Ceramides, Panthenol, SPF) before considering ${spec.name.split(" (")[0]}.`;
      } else if (matchedReasons.length > 0) {
        matchStatus = "recommended";
        relevance = `Recommended based on ${matchedReasons.join(" and ")}; introduce one formulation at a time and patch-test first.`;
      } else if (!spec.strong_active) {
        matchStatus = "recommended";
        relevance = "Gentle foundational support suitable across routine levels.";
      } else {
        matchStatus = "optional";
        relevance =
          "Optional maintenance ingredient; only consider after core cleanse, moisturize, and SPF steps feel comfortable.";
      }

      return {
        ingredient_id: spec.ingredient_id,
        name: spec.name,
        purpose: spec.purpose,
        potential_benefits: spec.potential_benefits,
        suitable_goals: spec.suitable_goals,
        how_to_introduce: spec.how_to_introduce,
        potential_irritation: spec.potential_irritation,
        compatibility_notes: spec.compatibility_notes,
        personalized_relevance: relevance,
        avoid_due_to_sensitivity: avoid,
        match_status: matchStatus,
      };
    }
  );

  // Sort: recommended first, then optional, caution, avoid
  const statusRank: Record<ConsultationIngredientItem["match_status"], number> = {
    recommended: 0,
    optional: 1,
    caution: 2,
    avoid: 3,
  };
  ingredientGuidance.sort((a, b) => statusRank[a.match_status] - statusRank[b.match_status]);

  // 2. Assess current products for active conflicts, SPF gaps, and sensitivity overlaps
  const detectedActives: string[] = [];
  const detectedKeys = new Set<string>();
  const sensitivityOverlaps: string[] = [];

  if (currentProducts) {
    for (const rule of PRODUCT_KEYWORD_RULES) {
      if (rule.patterns.some((p) => p.test(currentProducts))) {
        detectedActives.push(rule.label);
        detectedKeys.add(rule.key);
        if (
          rule.sensitivityMatchKeys.some((k) => sensTextLower.includes(k)) ||
          (rule.key === "fragrance" && isHighSensitivity)
        ) {
          sensitivityOverlaps.push(
            `Your listed current products include ${rule.label}, which overlaps with your reported sensitivity/reaction preferences.`
          );
        }
      }
    }
  }

  const conflicts: string[] = [];
  if (detectedKeys.has("retinoid") && detectedKeys.has("exfoliant")) {
    conflicts.push(
      "Active stacking alert: current products mention both a Retinoid and an Exfoliating Acid (AHA/BHA). Use them on separate alternating evenings to limit barrier stinging."
    );
  }
  if (detectedKeys.has("retinoid") && detectedKeys.has("bpo")) {
    conflicts.push(
      "Active irritation overlap: pairing Benzoyl Peroxide and Retinol/Tretinoin in the same evening increases dryness risk; keep Benzoyl Peroxide as a wash-off morning step or separate nights."
    );
  }
  if (detectedKeys.has("scrub") && (isHighSensitivity || isModerateSensitivity)) {
    conflicts.push(
      "Mechanical friction risk: physical scrubs alongside self-reported sensitivity can irritate visible redness; switch to gentle non-abrasive cleansing."
    );
  }

  const routineGaps: string[] = [];
  if (
    currentProducts &&
    !detectedKeys.has("spf") &&
    (detectedKeys.has("retinoid") ||
      detectedKeys.has("exfoliant") ||
      detectedKeys.has("vitamin_c"))
  ) {
    routineGaps.push(
      "No daily sunscreen (SPF) noted alongside active exfoliating/antioxidant/retinoid products — add broad-spectrum SPF 30–50+ every morning."
    );
  }

  const compatibilityStatus: ProductCompatibilityAssessment["overall_status"] =
    sensitivityOverlaps.length > 0 || conflicts.length > 0
      ? conflicts.length > 0 && sensitivityOverlaps.length > 0
        ? "conflict_detected"
        : "caution"
      : routineGaps.length > 0
        ? "caution"
        : "compatible";

  const compatibilitySummary =
    sensitivityOverlaps.length > 0 || conflicts.length > 0
      ? "Review highlighted active conflicts or sensitivity overlaps below before introducing any new leave-on treatment."
      : routineGaps.length > 0
        ? "No direct ingredient clashes detected in your current products, though adding daily morning SPF is strongly advised."
        : currentProducts
          ? "No ingredient clashes detected among your listed current products; introduce only one new item at a time."
          : "No current product list provided; start gently with fragrance-free cleanser, moisturizer, and SPF 30–50+.";

  const productCompatibility: ProductCompatibilityAssessment = {
    overall_status: compatibilityStatus,
    detected_actives_in_current_products: detectedActives,
    conflicts,
    sensitivity_overlaps: sensitivityOverlaps,
    routine_gaps: routineGaps,
    compatibility_summary: compatibilitySummary,
  };

  // 3. Explicit Distinction: Self-Reported Profile vs AI Image-Based Observations
  const shineDim = dimById.get("surface_shine");
  const redDim = dimById.get("redness_appearance");
  const dryDim = dimById.get("dryness_flaking_indicators");
  const toneDim = dimById.get("tone_evenness");
  const texDim = dimById.get("texture_appearance");
  const blemishDim = dimById.get("visible_blemish_activity");
  const poreDim = dimById.get("pore_appearance");

  const observedSignals: string[] = [];
  if (shineDim?.available && shineDim.score !== null) {
    observedSignals.push(
      `Surface shine balance: ${shineDim.score}/100 (${shineDim.status_label})`
    );
  }
  if (redDim?.available && redDim.score !== null) {
    observedSignals.push(
      `Redness appearance: ${redDim.score}/100 (${redDim.status_label})`
    );
  }
  if (texDim?.available && texDim.score !== null) {
    observedSignals.push(
      `Texture appearance: ${texDim.score}/100 (${texDim.status_label})`
    );
  }
  if (toneDim?.available && toneDim.score !== null) {
    observedSignals.push(
      `Tone evenness: ${toneDim.score}/100 (${toneDim.status_label})`
    );
  }
  if (blemishDim?.available && blemishDim.score !== null) {
    observedSignals.push(
      `Visible blemish activity: ${blemishDim.score}/100 (${blemishDim.status_label})`
    );
  }

  const alignmentInsights: string[] = [];
  if (
    skinTypeLower.includes("dry") &&
    shineDim?.available &&
    shineDim.score !== null &&
    shineDim.score < 72
  ) {
    alignmentInsights.push(
      "Contrast noted: You self-reported Dry skin, while camera imagery captured mild surface shine in central zones — dehydration tightness can coexist with T-zone reflection or moisturizer residue."
    );
  } else if (
    skinTypeLower.includes("oily") &&
    dryDim?.available &&
    dryDim.score !== null &&
    dryDim.score < 72
  ) {
    alignmentInsights.push(
      "Contrast noted: You self-reported Oily skin, yet surface micro-flaking cues appeared around cheeks/chin — avoid harsh stripping cleansers that dehydrate the top surface."
    );
  }

  if (isHighSensitivity) {
    alignmentInsights.push(
      "Profile safety priority: Self-reported High / Reactive sensitivity automatically excludes harsh acids and high-strength retinoids even if photo surface texture scores look tolerant."
    );
  }
  if (sensitivityFlags.length > 0) {
    alignmentInsights.push(
      `Sensitivity exclusions applied: Avoided ${sensitivityFlags.join(", ")} across suggested AM/PM routine steps based on your questionnaire.`
    );
  }
  if (alignmentInsights.length === 0) {
    alignmentInsights.push(
      skinTypeSelf !== "Not provided"
        ? `Self-reported profile (${skinTypeSelf}, sensitivity: ${concerns?.sensitivity || "Low"}) aligns cleanly with visible camera observations; both inputs jointly shape your AM/PM steps.`
        : "No self-reported skin type saved yet; routine focuses conservatively on gentle visual surface cues until you update your questionnaire."
    );
  }

  const profileVsObserved: ProfileVsObservedComparison = {
    distinction_note:
      "Self-reported profile answers capture how your skin feels and reacts over time (tightness, stinging, past product reactions), whereas AI observations capture only single-photo visual surface cues under lighting.",
    user_reported: {
      skin_type: skinTypeSelf,
      sensitivity: concerns?.sensitivity || "Not provided",
      primary_goal: primaryGoal,
      secondary_goals: secondaryGoals,
      current_routine: currentRoutine,
      current_products: currentProducts || "Not specified",
      ingredient_sensitivities: sensitivityFlags,
      product_reactions: productReactions || "None reported",
      age_range: ageRange || "Not specified",
    },
    ai_observed: {
      focus: params.focus,
      ita_tone_band: params.itaToneBand || "Assessed visually",
      landmark_method: params.landmarkMethod || "gemini_vision_regions",
      visible_region_count: params.visibleRegionCount,
      total_regions: params.totalRegions || 8,
      observed_skin_signals: observedSignals,
    },
    alignment_insights: alignmentInsights,
  };

  // 4. Filter Gemini routine steps against sensitivities + enrich with observation/rationale
  const filterRoutineStep = (
    step: ConsultationRoutineStep,
    period: "AM" | "PM"
  ): ConsultationRoutineStep => {
    const stepFull = `${step.step_name} ${step.product_characteristics} ${step.how_to_use} ${step.why_recommended}`;
    const flaggedName = isIngredientFlagged(stepFull, avoidedSpecs, fragranceAvoided);
    if (flaggedName) {
      return {
        step_number: step.step_number,
        step_name:
          flaggedName === "Fragrance"
            ? `Fragrance-Free Barrier ${period === "AM" ? "Hydrator" : "Recovery Moisturizer"}`
            : `Gentle ${flaggedName}-Free Support Step`,
        category: step.category || (period === "AM" ? "Protect" : "Repair"),
        identified_observation: `[Self-Reported Profile Override] Replaced ${flaggedName} step based on your sensitivity profile.`,
        what_it_does:
          "Delivers calm hydration and barrier-lipid comfort without triggering reported sensitivity.",
        why_recommended: `Automatically swapped out ${flaggedName} because you flagged sensitivity or adverse reactions to it.`,
        product_characteristics:
          "Fragrance-free, alcohol-free, ceramide or panthenol calming formulation.",
        how_to_use: `Apply gently to ${period === "AM" ? "clean damp skin before sunscreen" : "clean skin every evening"}.`,
        frequency_of_use: period === "AM" ? "Daily AM" : "Daily PM",
        precautions: "Patch-test along the jawline for 48 hours before full-face use.",
      };
    }

    const baseWhy = scrubMedicalAndUnsupportedClaims(step.why_recommended);
    const enrichedWhy =
      baseWhy ||
      `Chosen by combining your ${skinTypeSelf !== "Not provided" ? `${skinTypeSelf} profile` : "skin goals"} with visible facial zone findings.`;

    return {
      ...step,
      step_name: scrubMedicalAndUnsupportedClaims(step.step_name),
      identified_observation:
        scrubMedicalAndUnsupportedClaims(step.identified_observation) ||
        `[Image & Profile] Aligned with ${primaryGoal}`,
      what_it_does: scrubMedicalAndUnsupportedClaims(step.what_it_does),
      why_recommended: enrichedWhy,
      product_characteristics:
        scrubMedicalAndUnsupportedClaims(step.product_characteristics) ||
        (fragranceAvoided ? "Fragrance-free, gentle pH-balanced formula" : "Gentle non-comedogenic formulation"),
      how_to_use: scrubMedicalAndUnsupportedClaims(step.how_to_use),
      precautions: scrubMedicalAndUnsupportedClaims(step.precautions) || "Patch-test new products first.",
    };
  };

  let amSteps = (params.rawMorningSteps ?? []).map((s) => filterRoutineStep(s, "AM"));
  let pmSteps = (params.rawEveningSteps ?? []).map((s) => filterRoutineStep(s, "PM"));

  // Deterministic Phase 2 AM fallback/completion if Gemini steps are missing
  if (amSteps.length < 3) {
    const cleanObs =
      shineDim?.available && shineDim.score !== null && shineDim.score < 74
        ? `[Image Observation] Mild T-zone surface shine (${shineDim.score}/100) + [Profile] ${skinTypeSelf} skin`
        : `[Self-Reported Profile] ${skinTypeSelf} comfort (${concerns?.sensitivity || "Low"} sensitivity)`;

    const supportIngredient = ingredientGuidance.find(
      (i) => i.match_status === "recommended" && i.ingredient_id === "niacinamide"
    )
      ? "2–5% Niacinamide + Panthenol"
      : "Panthenol + Hyaluronic Acid";

    amSteps = [
      {
        step_number: 1,
        step_name:
          skinTypeLower.includes("dry") || isHighSensitivity
            ? "Non-Foaming Cream / Amino Cleanser"
            : "pH-Balanced Gentle Gel Cleanser",
        category: "Cleanse",
        identified_observation: cleanObs,
        what_it_does: "Lifts overnight oil and residue without leaving skin feeling tight.",
        why_recommended: `Matched to ${skinTypeSelf} skin with ${concerns?.sensitivity || "Low"} sensitivity to preserve surface comfort.`,
        product_characteristics: "Sulfate-free, fragrance-free, lukewarm rinse.",
        how_to_use: "Massage for 20–30 seconds with lukewarm water and pat gently dry.",
        frequency_of_use: "Daily AM (water-only rinse optional for very dry cheeks)",
        precautions: "Avoid hot water or abrasive washcloths.",
      },
      {
        step_number: 2,
        step_name: `Calming Treatment & Moisturizer (${supportIngredient})`,
        category: "Hydrate & Balance",
        identified_observation:
          toneDim?.available && toneDim.score !== null && toneDim.score < 76
            ? `[Image Observation] Tone evenness ${toneDim.score}/100 + [Goal] ${primaryGoal}`
            : `[Profile] ${primaryGoal}`,
        what_it_does: "Supports surface smoothness, reduces dry feel, and softens visible shine/tone unevenness.",
        why_recommended: `Combines ${supportIngredient} without triggering avoided actives (${sensitivityFlags.join(", ") || "none listed"}).`,
        product_characteristics:
          skinTypeLower.includes("oily")
            ? "Lightweight gel-cream oil-free lotion with Ceramides or Niacinamide"
            : "Ceramide & Panthenol barrier lotion, fragrance-free",
        how_to_use: "Apply a pea-sized layer across face and neck onto slightly damp skin.",
        frequency_of_use: "Daily AM",
        precautions: "Patch-test near the ear/jawline for 24–48 hours when trying a new bottle.",
      },
      {
        step_number: 3,
        step_name: "Broad-Spectrum Sunscreen SPF 30–50+",
        category: "Sun Protection",
        identified_observation:
          "[Clinical Prevention Standard] UV exposure drives visible dark spots and premature fine lines.",
        what_it_does: "Shields skin against UVA/UVB rays so brightening or calming steps remain effective.",
        why_recommended: "Essential daily final AM step across all skin types and ITA tone bands.",
        product_characteristics: isHighSensitivity
          ? "Mineral Zinc Oxide / Titanium Dioxide SPF 50, fragrance-free"
          : "Lightweight broad-spectrum fluid or mineral hybrid SPF 30–50+, PA+++",
        how_to_use: "Apply two finger-lengths evenly 15 minutes before sun exposure.",
        frequency_of_use: "Every morning + reapply every 2–3 hours outdoors",
        precautions: "Avoid direct eye margins; cleanse off thoroughly each evening.",
      },
    ];
  }

  // Deterministic Phase 2 PM fallback/completion respecting active safety rules
  if (pmSteps.length < 2) {
    const needsPoreCare =
      ((blemishDim?.available && (blemishDim.score ?? 100) < 76) ||
        (poreDim?.available && (poreDim.score ?? 100) < 76) ||
        goalsText.includes("acne") ||
        goalsText.includes("pore")) &&
      !isHighSensitivity &&
      !avoidedSpecs.some((s) => s.ingredient_id === "salicylic_acid");

    const needsAzelaic =
      ((redDim?.available && (redDim.score ?? 100) < 76) ||
        (toneDim?.available && (toneDim.score ?? 100) < 76)) &&
      !avoidedSpecs.some((s) => s.ingredient_id === "azelaic_acid");

    const pmStep2Name = needsPoreCare
      ? "Targeted Evening BHA / Niacinamide Step (2x Weekly)"
      : needsAzelaic
        ? "Gentle Azelaic & Panthenol Tone Serum (Alternating Nights)"
        : "Barrier-Comfort Ceramide Recovery Cream";

    pmSteps = [
      {
        step_number: 1,
        step_name: "Evening Gentle Cleanse",
        category: "Cleanse",
        identified_observation: "[Daily Hygiene] Removes daytime sunscreen, dust, and excess sebum.",
        what_it_does: "Prepares surface skin for overnight calming recovery without stripping.",
        why_recommended: `Safe nightly reset compatible with ${skinTypeSelf} skin and ${concerns?.sensitivity || "Low"} sensitivity.`,
        product_characteristics: "Non-stripping cream or amino gel cleanser, fragrance-free.",
        how_to_use: "Cleanse gently for 30 seconds; use micellar pre-cleanse if wearing heavy makeup/SPF.",
        frequency_of_use: "Every evening",
        precautions: "Do not double-exfoliate with scrubs.",
      },
      {
        step_number: 2,
        step_name: pmStep2Name,
        category: needsPoreCare || needsAzelaic ? "Targeted Care" : "Moisturize",
        identified_observation:
          needsPoreCare
            ? `[Image Observation] Pore/blemish focus + [Profile Safety] BHA permitted`
            : needsAzelaic
              ? `[Image Observation] Redness/tone focus + [Profile] ${concerns?.sensitivity || "Low"} sensitivity`
              : `[Self-Reported Profile] Sensitivity & barrier comfort priority`,
        what_it_does:
          needsPoreCare
            ? "Gently decongests T-zone oil buildup without daily harshness."
            : needsAzelaic
              ? "Supports calmer-looking cheek redness and post-mark evenness."
              : "Replenishes lipids and moisture overnight with minimal irritation risk.",
        why_recommended: `Respects your sensitivity flags (${sensitivityFlags.join(", ") || "none"}) and limits over-exfoliation.`,
        product_characteristics: "Fragrance-free, single-active focus.",
        how_to_use:
          needsPoreCare || needsAzelaic
            ? "Apply thin layer 2–3 nights weekly on completely dry skin, followed by moisturizer."
            : "Press evenly across face and neck before sleep.",
        frequency_of_use: needsPoreCare || needsAzelaic ? "2–3 evenings/week (plain moisturizer on other nights)" : "Every evening",
        precautions:
          "Never apply Retinoids and BHA/AHA on the same evening; stop and rinse if stinging occurs.",
      },
      {
        step_number: 3,
        step_name: "Overnight Lipid Moisturizer Lock",
        category: "Barrier Seal",
        identified_observation: "[Profile & Recovery] Prevents overnight transepidermal water loss.",
        what_it_does: "Locks in soothing humectants while keeping the surface comfortable by morning.",
        why_recommended: "Essential recovery buffer for all skin types, especially when introducing targeted steps.",
        product_characteristics: "Ceramides NP/AP/EOP, Squalane, Glycerin, fragrance-free.",
        how_to_use: "Apply generously as the final step at night.",
        frequency_of_use: "Daily PM",
        precautions: "Use lighter gel-lotion amount across forehead/nose if oily.",
      },
    ];
  }

  amSteps = amSteps.map((s, idx) => ({ ...s, step_number: idx + 1 }));
  pmSteps = pmSteps.map((s, idx) => ({ ...s, step_number: idx + 1 }));

  // 5. 30-Day Phased Introduction Roadmap (Phase 2 personalization)
  const primaryActiveName =
    ingredientGuidance.find((i) => i.match_status === "recommended")?.name.split(" (")[0] ||
    "Ceramides & Panthenol";
  const plan30Days: ThirtyDayPhase[] = [
    {
      week_range: "Week 1",
      title: "Calm Baseline & Patch Testing",
      focus: `Establish Gentle Cleanse, Moisturize & Daily SPF (${concerns?.sensitivity || "Low"} sensitivity protocol)`,
      actions: [
        "Switch strictly to fragrance-free cleanser and moisturizer for 7 days.",
        sensitivityFlags.length > 0
          ? `Pause any existing products containing ${sensitivityFlags.join(", ")}.`
          : "Verify current products do not stack two strong actives on the same evening.",
        "Patch-test any new formula on a small jawline area for 48 hours.",
      ],
      watch_for: "Check whether post-wash tightness or cheek warmth eases.",
    },
    {
      week_range: "Week 2",
      title: "Consistent AM Sun Protection",
      focus: "Stabilize daily UV protection and evening hydration seal",
      actions: [
        "Apply broad-spectrum SPF 30–50+ every morning consistently.",
        "Keep evening routine simple so the skin surface remains comfortable.",
        conflicts.length > 0
          ? "Separate conflicting actives from your previous products onto alternate nights."
          : "Maintain steady sleep and lukewarm wash temperature.",
      ],
      watch_for: "Observe midday shine balance vs afternoon dryness.",
    },
    {
      week_range: "Week 3",
      title: `Slow Introduction: ${primaryActiveName}`,
      focus: `Targeted support for ${primaryGoal}`,
      actions: [
        `Introduce one ${primaryActiveName} step 2–3 times weekly on alternate days.`,
        "Always buffer with moisturizer if sensitivity is Moderate or High.",
        "Avoid changing more than one product per two-week window.",
      ],
      watch_for: "Monitor for redness, stinging, or flaking; step down frequency immediately if reactive.",
    },
    {
      week_range: "Week 4",
      title: "Matched-Light Reassessment",
      focus: "Compare progress cleanly in Skinbeauty4u My Progress",
      actions: [
        "Take a follow-up scan in the same front window daylight without makeup or filters.",
        "Compare region scores and surface shine/tone trends against Week 1 baseline.",
        "Consult a dermatologist if persistent breakouts, pain, or stubborn patches remain.",
      ],
      watch_for: "Review 30-day comfort and visual evenness before adding another active.",
    },
  ];

  // 6. Filter top-level recommendations & cautious list
  const cautiousMerged = new Set<string>(
    (params.rawCautious ?? []).map(scrubMedicalAndUnsupportedClaims)
  );
  if (avoidedSpecs.length > 0) {
    cautiousMerged.add(
      `Avoid based on your sensitivity profile: ${sensitivityFlags.join(", ")}.`
    );
  }
  if (conflicts.length > 0) {
    for (const c of conflicts) cautiousMerged.add(c);
  }
  if (cautiousMerged.size === 0) {
    cautiousMerged.add(
      "Do not combine strong exfoliating acids (AHA/BHA) and Retinoids in the same evening."
    );
  }

  const rawFilteredRecs = (params.rawRecommendations ?? [])
    .map(scrubMedicalAndUnsupportedClaims)
    .filter((rec) => {
      const flag = isIngredientFlagged(rec, avoidedSpecs, fragranceAvoided);
      return !flag;
    });

  const filteredRecommendations =
    rawFilteredRecs.length > 0
      ? rawFilteredRecs.slice(0, 5)
      : [
          `Focus daily care on your ${skinTypeSelf} skin type and goal (${primaryGoal}) with a simple AM/PM routine.`,
          `Avoid self-reported sensitivity triggers (${sensitivityFlags.join(", ") || "patch-test every new item"}).`,
          "Follow consistent morning SPF 30–50+ and capture future scans under even daylight.",
        ];

  const practicalHabits = Array.from(
    new Set([
      ...(params.rawHabits ?? []).map(scrubMedicalAndUnsupportedClaims),
      "Wash with lukewarm water and pat gently with a clean soft towel rather than rubbing.",
      "Introduce only one new skincare product every 14 days so tolerance is easy to track.",
      "Capture follow-up scans under matched front daylight for accurate My Progress comparisons.",
    ])
  ).slice(0, 5);

  const positiveChars =
    params.positiveCharacteristics && params.positiveCharacteristics.length > 0
      ? params.positiveCharacteristics
      : ["Calm surface zones prioritized for low-irritation maintenance."];

  const guidanceNote =
    "Phase 2 Personalized Cosmetic Guidance combines your saved questionnaire preferences with validated single-photo observations. It is not a medical diagnosis; consult a licensed dermatologist for persistent, painful, or worsening skin concerns.";

  return {
    ingredient_guidance: ingredientGuidance,
    product_compatibility: productCompatibility,
    profile_vs_observed: profileVsObserved,
    morning_steps: amSteps,
    evening_steps: pmSteps,
    plan_30_days: params.tier === "advanced" ? plan30Days : plan30Days.slice(0, 2),
    cautious_ingredients: Array.from(cautiousMerged).slice(0, 6),
    practical_habits: practicalHabits,
    positive_characteristics: positiveChars,
    professional_guidance_note: guidanceNote,
    filtered_recommendations: filteredRecommendations,
    morning_routine_lines: amSteps.map(
      (s) => `${s.step_name}: ${s.how_to_use} (${s.why_recommended})`
    ),
    evening_routine_lines: pmSteps.map(
      (s) => `${s.step_name}: ${s.how_to_use} (${s.why_recommended})`
    ),
  };
}
