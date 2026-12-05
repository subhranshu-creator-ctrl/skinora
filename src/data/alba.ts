export const AI_RESPONSES: Record<string, string> = {
  "What does my skin need?":
    "Your cheek zones show mild seasonal dryness while your T-zone remains balanced. Prioritise gentle barrier-supporting hydration in the morning and avoid over-exfoliating this week.",
  "Help me build a morning routine.":
    "A calm three-step morning works best for your current profile: lukewarm amino-acid cleansing, a humectant essence on damp skin, and a broad-spectrum mineral UV veil.",
  "How can I improve my scalp-care routine?":
    "Try a three-minute evening massage before applying a lightweight botanical tonic, and switch to a gentle clarifying rinse once every seven days.",
};

export const AI_PROMPT_CHIPS = Object.keys(AI_RESPONSES);

export function getContextualAiResponse(question: string): string {
  const q = question.toLowerCase();
  if (q.includes("hair") || q.includes("scalp") || q.includes("strand") || q.includes("flak")) {
    return "Your scalp profile shows balanced hydration with mild crown sensitivity. A pre-wash botanical oil massage followed by a gentle sulfate-free cleanse twice weekly helps sustain strand elasticity.";
  }
  if (q.includes("morning") || q.includes("spf") || q.includes("sun")) {
    return "Keep mornings minimal: rinse with lukewarm water or an amino cleanser, apply a humectant serum onto damp skin, and finish with broad-spectrum mineral protection.";
  }
  if (q.includes("night") || q.includes("evening") || q.includes("repair")) {
    return "In the evening, dissolve surface buildup with a gentle lipid cleanser, apply a peptide-niacinamide serum, and seal with a ceramide barrier cream.";
  }
  if (q.includes("dry") || q.includes("hydrat") || q.includes("barrier") || q.includes("red")) {
    return "Focus on lipid replenishment and avoiding high-strength acids for the next 7 days. Layering humectants under ceramides restores calm cheek-zone hydration.";
  }
  return "Based on your personal profile, keep your daily steps focused on gentle cleansing, consistent barrier hydration, and weekly visual check-ins to track how your skin and hair respond.";
}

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

export const ANALYSIS_DATES = ["Oct 12", "Nov 02", "Nov 19", "Dec 05"] as const;
export type AnalysisDate = (typeof ANALYSIS_DATES)[number];

interface ComparisonSnapshot {
  afterBadge: string;
  label: string;
  title: string;
  description: string;
  metrics: { label: string; value: string }[];
  noteDate: string;
  note: string;
}

export const COMPARISON_DATA: Record<
  "skin" | "hair",
  {
    beforeSrc: string;
    afterSrc: string;
    beforeAlt: string;
    afterAlt: string;
    snapshots: Record<AnalysisDate, ComparisonSnapshot>;
  }
> = {
  skin: {
    beforeSrc: "/images/skincare-editorial.jpg",
    afterSrc: "/images/skin-mapping-3d.jpg",
    beforeAlt: "Baseline skin visual observation",
    afterAlt: "Current skin visual observation",
    snapshots: {
      "Oct 12": {
        afterBadge: "Week 01 · Oct 12",
        label: "Skin Image Comparison · Baseline Check-In",
        title: "Initial Barrier Assessment",
        description:
          "Baseline observation captured mild cheek dehydration following autumn temperature shifts alongside a balanced T-zone.",
        metrics: [
          { label: "Surface Hydration Consistency", value: "Baseline" },
          { label: "Morning Routine Adherence", value: "74%" },
        ],
        noteDate: "Oct 12",
        note: '"Beginning a simplified barrier-first routine with reduced exfoliation frequency."',
      },
      "Nov 02": {
        afterBadge: "Week 04 · Nov 02",
        label: "Skin Image Comparison · 4-Week Continuity",
        title: "Early Hydration Equilibrium",
        description:
          "Mid-cycle check-ins show calmer morning cheek tone and more even moisture retention across lower humidity days.",
        metrics: [
          { label: "Surface Hydration Consistency", value: "+7%" },
          { label: "Morning Routine Adherence", value: "84%" },
        ],
        noteDate: "Nov 02",
        note: '"Adding humectant essence on damp skin noticeably reduced mid-day tightness."',
      },
      "Nov 19": {
        afterBadge: "Week 06 · Nov 19",
        label: "Skin Image Comparison · 6-Week Continuity",
        title: "Refined Texture Continuity",
        description:
          "Surface redness remains low while evening ceramide layering supports overnight barrier recovery.",
        metrics: [
          { label: "Surface Hydration Consistency", value: "+11%" },
          { label: "Morning Routine Adherence", value: "89%" },
        ],
        noteDate: "Nov 19",
        note: '"Skin texture feels smoother around the jawline with consistent evening care."',
      },
      "Dec 05": {
        afterBadge: "Week 08 · Dec 05",
        label: "Skin Image Comparison · 8-Week Continuity",
        title: "Steady Barrier Calmness",
        description:
          "Visual records show more uniform surface hydration and calmer tone across morning check-ins since simplifying your evening routine.",
        metrics: [
          { label: "Surface Hydration Consistency", value: "+14%" },
          { label: "Morning Routine Adherence", value: "92%" },
        ],
        noteDate: "Dec 05",
        note: '"Switched to a gentler amino cleanser this month; skin feels noticeably less tight after morning rinsing."',
      },
    },
  },
  hair: {
    beforeSrc: "/images/haircare-editorial.jpg",
    afterSrc: "/images/hair-mapping-3d.jpg",
    beforeAlt: "Baseline hair visual observation",
    afterAlt: "Current hair visual observation",
    snapshots: {
      "Oct 12": {
        afterBadge: "Week 01 · Oct 12",
        label: "Hair Image Comparison · Baseline Check-In",
        title: "Initial Scalp & Strand Mapping",
        description:
          "Baseline check-in noted mild crown dryness and occasional seasonal static along mid-length strands.",
        metrics: [
          { label: "Scalp Hydration Equilibrium", value: "Baseline" },
          { label: "Weekly Scalp Care Adherence", value: "70%" },
        ],
        noteDate: "Oct 12",
        note: '"Starting pre-wash camellia oil conditioning once a week before cleansing."',
      },
      "Nov 02": {
        afterBadge: "Week 04 · Nov 02",
        label: "Hair Image Comparison · 4-Week Continuity",
        title: "Calmer Scalp Environment",
        description:
          "Surface flaking markers dropped as gentle sulfate-free cleansing replaced heavier clarifying washes.",
        metrics: [
          { label: "Scalp Hydration Equilibrium", value: "+9%" },
          { label: "Weekly Scalp Care Adherence", value: "81%" },
        ],
        noteDate: "Nov 02",
        note: '"Nightly three-minute scalp massage is already easing crown tension."',
      },
      "Nov 19": {
        afterBadge: "Week 06 · Nov 19",
        label: "Hair Image Comparison · 6-Week Continuity",
        title: "Smoother Cuticle Alignment",
        description:
          "Strand smoothness and mid-length moisture retention improved noticeably after switching to amino-lipid conditioning.",
        metrics: [
          { label: "Scalp Hydration Equilibrium", value: "+14%" },
          { label: "Weekly Scalp Care Adherence", value: "85%" },
        ],
        noteDate: "Nov 19",
        note: '"Mid-lengths feel softer with less post-wash frizz in damp weather."',
      },
      "Dec 05": {
        afterBadge: "Week 08 · Dec 05",
        label: "Hair Image Comparison · 8-Week Continuity",
        title: "Balanced Scalp & Strand Shine",
        description:
          "Hairline and crown check-ins reflect consistent moisture retention and calmer scalp comfort following weekly botanical oil care.",
        metrics: [
          { label: "Scalp Hydration Equilibrium", value: "+18%" },
          { label: "Weekly Scalp Care Adherence", value: "88%" },
        ],
        noteDate: "Dec 05",
        note: '"Adding a pre-wash camellia oil massage noticeably calmed crown dryness within three weeks."',
      },
    },
  },
};

export interface EssayArticle {
  id: string;
  tag: string;
  title: string;
  summary: string;
  body: string[];
  relatedHref: string;
  relatedLabel: string;
}

export const KNOWLEDGE_ESSAYS: Record<string, EssayArticle> = {
  "skin-barrier": {
    id: "skin-barrier",
    tag: "01 / Skin Science",
    title: "The Architecture of the Skin Barrier",
    summary:
      "How lipid bilayers, ambient humidity, and gentle cleansing shape daily dermal resilience.",
    body: [
      "Your outermost dermal layer—the stratum corneum—functions like an architectural mortar of corneocytes held together by ceramides, cholesterol, and free fatty acids.",
      "When ambient humidity drops or harsh surfactants strip away these lipids, transepidermal water loss accelerates, showing up visually as fine surface tightness or localized redness.",
      "skinbeauty prioritises barrier-first observation: tracking texture and hydration shifts calmly over weeks so your routine supports resilience rather than chasing short-term intensity.",
    ],
    relatedHref: "#skin",
    relatedLabel: "Explore Skin Intelligence",
  },
  "hair-porosity": {
    id: "hair-porosity",
    tag: "02 / Hair Science",
    title: "Porosity & Strand Elasticity",
    summary:
      "Understanding cuticle alignment and moisture retention across hair textures.",
    body: [
      "Hair porosity describes how readily the outer cuticle layer absorbs and retains water. Raised cuticles absorb moisture quickly yet lose it just as fast; tightly bound cuticles resist heavy buildup.",
      "Matching conditioning weight and wash cadence to your strand's natural elasticity prevents both dryness at the ends and heaviness near the crown.",
      "Through structured visual continuity, skinbeauty helps calibrate lightweight hydration and protective thermal habits around your hair's real behaviour.",
    ],
    relatedHref: "#hair",
    relatedLabel: "Explore Hair Intelligence",
  },
  "ceramides-peptides": {
    id: "ceramides-peptides",
    tag: "03 / Ingredient Knowledge",
    title: "Ceramides & Peptides",
    summary:
      "How biomimetic lipids support skin comfort without heaviness.",
    body: [
      "Biomimetic ceramides mirror the skin's own intercellular lipids, reinforcing barrier cohesion without occlusive weight—making them suited to both drier and balanced complexions.",
      "Paired with signal peptides and soothing humectants like panthenol, daily formulations remain streamlined, purposeful, and gentle across changing seasons.",
    ],
    relatedHref: "#ai-care",
    relatedLabel: "Ask skinbeauty Companion",
  },
  "follicular-ecosystem": {
    id: "follicular-ecosystem",
    tag: "04 / Scalp Health",
    title: "The Follicular Ecosystem",
    summary:
      "Why scalp balance is the quiet foundation of stronger hair.",
    body: [
      "Each hair strand emerges from a living follicular environment shaped by sebum equilibrium, microbiome diversity, and local micro-circulation.",
      "Gentle periodic exfoliation paired with non-greasy botanical tonics supports comfort at the root without disrupting scalp hydration—establishing steady conditions for healthy growth.",
    ],
    relatedHref: "#hair",
    relatedLabel: "Explore Hair Intelligence",
  },
};

export type AlbaDialogState =
  | { type: "essay"; essay: EssayArticle }
  | { type: "journey" }
  | { type: "contact" }
  | { type: "privacy" }
  | { type: "terms" }
  | { type: "journal" }
  | null;
