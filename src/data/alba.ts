export const SKIN_OBSERVATIONS = [
  { index: "01", label: "Skin texture", status: "Refined grain" },
  { index: "02", label: "Visible pigmentation", status: "Even tone" },
  { index: "03", label: "Acne-related patterns", status: "Low activity" },
  { index: "04", label: "Visible redness", status: "Calm cheek zone" },
  { index: "05", label: "Apparent dryness & oiliness", status: "Balanced T-zone" },
];

export const HAIR_OBSERVATIONS = [
  { index: "01", label: "Hair density appearance", status: "Uniform crown" },
  { index: "02", label: "Hair texture", status: "Medium wave" },
  { index: "03", label: "Hairline appearance", status: "Stable contour" },
  { index: "04", label: "Scalp observations", status: "Hydrated surface" },
  { index: "05", label: "Visible flaking", status: "Minimal trace" },
];

export type AnalysisTierId = "basic" | "advanced";
export type AnalysisFocusId = "skin-and-hair" | "facial-skin" | "hair-and-scalp";

export type AnalysisCategoryId =
  | "skin-condition"
  | "acne-pimples"
  | "dark-spots-pigmentation"
  | "wrinkles-fine-lines"
  | "skin-texture"
  | "hair-and-scalp";

export const ANALYSIS_CATEGORIES: {
  id: AnalysisCategoryId;
  label: string;
  description: string;
}[] = [
  {
    id: "skin-condition",
    label: "Skin condition",
    description: "Overall hydration, tone balance & barrier appearance",
  },
  {
    id: "acne-pimples",
    label: "Acne and pimples",
    description: "Visible blemishes, congestion & surface calm",
  },
  {
    id: "dark-spots-pigmentation",
    label: "Dark spots and pigmentation",
    description: "Uneven tone & localized discoloration",
  },
  {
    id: "wrinkles-fine-lines",
    label: "Wrinkles and fine lines",
    description: "Expression lines & surface elasticity cues",
  },
  {
    id: "skin-texture",
    label: "Skin texture",
    description: "Smoothness, pore visibility & surface grain",
  },
  {
    id: "hair-and-scalp",
    label: "Hair and scalp",
    description: "Scalp comfort, hairline & strand appearance",
  },
];

export const AI_PHOTO_GUIDELINES = [
  "Good lighting",
  "Face visible",
  "No filters",
] as const;

export const AI_ANALYSIS_MODES: {
  id: AnalysisTierId;
  label: string;
  summary: string;
}[] = [
  {
    id: "basic",
    label: "Basic AI Analysis",
    summary: "Core visible skin, hair, and scalp surface reading with initial routine guidance.",
  },
  {
    id: "advanced",
    label: "Advanced AI Analysis",
    summary: "Multi-zone facial barrier, pigmentation, pore/texture, and follicular scalp reading.",
  },
];

export const AI_FOCUS_AREAS: { id: AnalysisFocusId; label: string }[] = [
  { id: "skin-and-hair", label: "All Concerns (Skin, Hair & Scalp)" },
  { id: "facial-skin", label: "Facial Skin Concerns" },
  { id: "hair-and-scalp", label: "Hair & Scalp Concerns" },
];

export const AI_QUICK_INSTRUCTIONS = [
  "Use soft, even natural or front lighting without harsh shadows.",
  "Capture a clear, unfiltered view of your face, hairline, or scalp.",
  "Works universally across all skin tones, hair types, men & women.",
] as const;

export interface ImageTelemetry {
  brightnessScore: number;
  lightingStatus: string;
  resolutionLabel: string;
  contrastStatus: string;
}

export interface InclusiveAnalysisResult {
  tierLabel: string;
  focusLabel: string;
  summary: string;
  markers: { index: string; label: string; value: string }[];
  recommendations: string[];
}

export function buildInclusiveAnalysisReading(
  tier: AnalysisTierId,
  focus: AnalysisFocusId,
  telemetry: ImageTelemetry
): InclusiveAnalysisResult {
  const tierLabel =
    tier === "advanced" ? "Advanced AI Analysis" : "Basic AI Analysis";
  const focusLabel =
    AI_FOCUS_AREAS.find((item) => item.id === focus)?.label ??
    "All Concerns (Skin, Hair & Scalp)";

  const skinMarkers = [
    { index: "01", label: "Capture Lighting", value: telemetry.lightingStatus },
    { index: "02", label: "Surface Hydration Balance", value: "T-zone / cheek check" },
    { index: "03", label: "Texture & Pore Clarity", value: telemetry.contrastStatus },
  ];

  const hairMarkers = [
    { index: "01", label: "Capture Lighting", value: telemetry.lightingStatus },
    { index: "02", label: "Scalp & Root Visibility", value: telemetry.resolutionLabel },
    { index: "03", label: "Strand & Hairline Continuity", value: "Even density check" },
  ];

  const combinedMarkers = [
    { index: "01", label: "Capture Lighting", value: telemetry.lightingStatus },
    { index: "02", label: "Facial Barrier & Tone", value: telemetry.contrastStatus },
    { index: "03", label: "Hairline & Scalp Surface", value: telemetry.resolutionLabel },
  ];

  const advancedExtras =
    tier === "advanced"
      ? [
          {
            index: "04",
            label:
              focus === "hair-and-scalp"
                ? "Follicular Zone Balance"
                : "Pigmentation & Redness Contrast",
            value: "Multi-zone mapped",
          },
          {
            index: "05",
            label: "Barrier & Sebum Equilibrium",
            value: "Calibrated across zones",
          },
        ]
      : [];

  const baseMarkers =
    focus === "facial-skin"
      ? skinMarkers
      : focus === "hair-and-scalp"
        ? hairMarkers
        : combinedMarkers;

  const skinRecs = [
    "Cleanse gently with a pH-balanced amino cleanser morning and evening without stripping natural lipids.",
    "Apply humectant hydration onto slightly damp skin followed by broad-spectrum daily UV protection.",
    ...(tier === "advanced"
      ? [
          "Layer ceramides or niacinamide in the evening to support calm tone, barrier resilience, and balanced sebum.",
        ]
      : []),
  ];

  const hairRecs = [
    "Use a gentle sulfate-free scalp cleanser matched to your natural oil and flaking rhythm.",
    "Condition mid-lengths to ends without weighing down the crown or hairline.",
    ...(tier === "advanced"
      ? [
          "Incorporate a light 3-minute scalp massage with non-comedogenic botanical tonic before wash days.",
        ]
      : []),
  ];

  const combinedRecs = [
    "Keep daily cleansing gentle for both facial barrier comfort and scalp equilibrium.",
    "Pair morning skin hydration + SPF with lightweight conditioning along hair lengths.",
    ...(tier === "advanced"
      ? [
          "Track weekly lighting-consistent check-ins across cheek, forehead, and hairline zones to observe gradual progress.",
        ]
      : []),
  ];

  const recommendations =
    focus === "facial-skin"
      ? skinRecs
      : focus === "hair-and-scalp"
        ? hairRecs
        : combinedRecs;

  const summary =
    tier === "advanced"
      ? `Expanded ${focusLabel.toLowerCase()} preview generated from your ${telemetry.resolutionLabel} capture (${telemetry.lightingStatus.toLowerCase()}).`
      : `Core ${focusLabel.toLowerCase()} preview generated from your ${telemetry.resolutionLabel} capture (${telemetry.lightingStatus.toLowerCase()}).`;

  return {
    tierLabel,
    focusLabel,
    summary,
    markers: [...baseMarkers, ...advancedExtras],
    recommendations,
  };
}

export const SKIN_ROUTINE_COLUMNS = [
  {
    eyebrow: "01 — Morning Routine",
    time: "07:30",
    title: "Protect & Hydrate",
    steps: [
      "Lukewarm water or amino-acid cleanse",
      "Humectant essence on damp skin",
      "Broad-spectrum mineral UV veil",
    ],
  },
  {
    eyebrow: "02 — Evening Routine",
    time: "21:30",
    title: "Restore & Replenish",
    steps: [
      "Botanical lipid dissolve & gentle rinse",
      "Targeted peptide & niacinamide serum",
      "Ceramide-rich barrier night cream",
    ],
  },
  {
    eyebrow: "03 — Weekly Care",
    time: "Sun",
    title: "Refine & Reset",
    steps: [
      "Mild PHA enzymatic resurfacing",
      "Soothing oat & panthenol recovery mask",
      "Weekly visual skin check-in",
    ],
  },
];

export const HAIR_ROUTINE_COLUMNS = [
  {
    eyebrow: "01 — Haircare Schedule",
    time: "Every 3 Days",
    title: "Cleanse & Silk",
    steps: [
      "Sulfate-free botanical scalp cleanse",
      "Amino-lipid mid-length conditioning",
      "Leave-in thermal & UV protective mist",
    ],
  },
  {
    eyebrow: "02 — Scalp Care",
    time: "Nightly",
    title: "Microbiome Balance",
    steps: [
      "Three-minute tension-release massage",
      "Lightweight rosemary & peptide tonic",
      "Silk pillowcase friction reduction",
    ],
  },
  {
    eyebrow: "03 — Weekly Maintenance",
    time: "Sun",
    title: "Deep Nourishment",
    steps: [
      "Pre-wash camellia oil scalp treatment",
      "Gentle salicylic scalp clarity rinse",
      "Weekly follicular density check-in",
    ],
  },
];

export interface SubscriptionPlan {
  id: string;
  name: string;
  price: string;
  priceAmount: number;
  pricePeriod: string | null;
  monthlyPriceInr?: number;
  yearlyPriceInr?: number | null;
  currency: "INR";
  badge?: string;
  highlighted?: boolean;
  description: string;
  features: string[];
  ctaLabel: string;
  isActive?: boolean;
  sortOrder?: number;
  basicAnalysesLimit?: number;
  advancedAnalysesLimit?: number;
  version?: number;
  updatedAt?: string;
}

export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: "free",
    name: "Free",
    price: "₹0",
    priceAmount: 0,
    pricePeriod: null,
    monthlyPriceInr: 0,
    yearlyPriceInr: null,
    currency: "INR",
    description: "For first-time users to experience SKINBEAUTY4U (4 total AI analyses).",
    features: [
      "2 Basic AI Skin Analyses",
      "2 Advanced AI Skin Analyses",
      "4 total AI analyses with separate usage tracking",
      "Basic care insights",
      "Initial concern identification",
    ],
    ctaLabel: "Start Free",
    isActive: true,
    sortOrder: 1,
    basicAnalysesLimit: 2,
    advancedAnalysesLimit: 2,
    version: 1,
  },
  {
    id: "starter",
    name: "Starter",
    price: "₹99/month",
    priceAmount: 99,
    pricePeriod: "/month",
    monthlyPriceInr: 99,
    yearlyPriceInr: null,
    currency: "INR",
    badge: "MOST POPULAR",
    highlighted: true,
    description: "For users who want regular care guidance.",
    features: [
      "10 Basic AI analyses per month",
      "3 Advanced AI analyses per month",
      "Personalized basic care routine",
      "Weekly care insights",
      "Saved analysis history",
    ],
    ctaLabel: "Choose Starter",
    isActive: true,
    sortOrder: 2,
    basicAnalysesLimit: 10,
    advancedAnalysesLimit: 3,
    version: 1,
  },
  {
    id: "progress",
    name: "Progress",
    price: "₹349/month",
    priceAmount: 349,
    pricePeriod: "/month",
    monthlyPriceInr: 349,
    yearlyPriceInr: null,
    currency: "INR",
    description: "For users who want to understand and monitor their progress.",
    features: [
      "30 Basic AI analyses per month",
      "10 Advanced AI analyses per month",
      "Personalized skin and hair care routines",
      "Before-and-after progress calendar",
      "Progress comparison insights",
      "Personalized product suggestions",
      "Weekly progress reports",
    ],
    ctaLabel: "Choose Progress",
    isActive: true,
    sortOrder: 3,
    basicAnalysesLimit: 30,
    advancedAnalysesLimit: 10,
    version: 1,
  },
  {
    id: "premium",
    name: "Premium",
    price: "₹749/month",
    priceAmount: 749,
    pricePeriod: "/month",
    monthlyPriceInr: 749,
    yearlyPriceInr: null,
    currency: "INR",
    description: "For users who want a more comprehensive care experience.",
    features: [
      "40 Basic AI analyses per month",
      "25 Advanced AI analyses per month",
      "Advanced progress tracking",
      "Detailed personalized care plans",
      "Monthly progress report",
      "Exclusive product discounts",
      "1 product free on your first AI analysis",
    ],
    ctaLabel: "Choose Premium",
    isActive: true,
    sortOrder: 4,
    basicAnalysesLimit: 40,
    advancedAnalysesLimit: 25,
    version: 1,
  },
];

export type AlbaDialogState =
  | { type: "plan"; plan: SubscriptionPlan; billingCycle?: "monthly" | "yearly" }
  | { type: "journey" }
  | { type: "contact" }
  | { type: "privacy" }
  | { type: "terms" }
  | { type: "journal" }
  | null;
