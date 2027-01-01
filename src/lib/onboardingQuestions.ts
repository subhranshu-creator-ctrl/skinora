import type { GlowScreenId } from "@/lib/appSections";

export type OnboardingQuestionId =
  | "goals"
  | "age"
  | "skin_type"
  | "concerns"
  | "sleep"
  | "water"
  | "sun"
  | "routine";

export interface OnboardingCardOption {
  value: string;
  label: string;
  description?: string;
}

export interface OnboardingQuestionDefinition {
  id: OnboardingQuestionId;
  screen: GlowScreenId;
  subStep?: number;
  questionNumber: number;
  totalQuestions: number;
  title: string;
  subtitle: string;
  selectionMode: "single_auto" | "multi" | "slider" | "composite";
  autoAdvanceDelayMs: number;
  skippable: boolean;
  options?: readonly OnboardingCardOption[];
}

export const TOTAL_ONBOARDING_QUESTIONS = 8;

export const GOALS_OPTIONS = [
  "Clearer skin",
  "Natural glow",
  "Even skin tone",
  "Smoother-looking skin",
  "Reduce visible spots",
  "Better skin hydration",
  "Build a consistent skincare routine",
] as const;

export const AGE_QUICK_PRESETS = [
  { label: "18–24", value: 21 },
  { label: "25–32", value: 28 },
  { label: "33–42", value: 37 },
  { label: "43–55", value: 48 },
  { label: "56+", value: 58 },
] as const;

export const SKIN_TYPE_CARDS = [
  { name: "Oily", desc: "Shiny, visible pores" },
  { name: "Dry", desc: "Tight, flaky feel" },
  { name: "Combination", desc: "Oily T-zone, balanced cheeks" },
  { name: "Sensitive", desc: "Easily irritated, reactive" },
] as const;

export const CONCERNS_OPTIONS = [
  "Acne & breakouts",
  "Excess oil",
  "Dryness",
  "Dullness",
  "Sensitivity",
  "Dark spots",
  "Fine lines",
  "Visible pores",
] as const;

export const SLEEP_OPTIONS: readonly OnboardingCardOption[] = [
  { value: "< 6 hrs", label: "Under 6 hours", description: "Short rest · skin may recover slower" },
  { value: "6–8 hrs", label: "6 to 8 hours", description: "Balanced overnight barrier repair" },
  { value: "8+ hrs", label: "8+ hours", description: "Full restorative sleep window" },
] as const;

export const WATER_OPTIONS: readonly OnboardingCardOption[] = [
  { value: "< 4 glasses", label: "Under 4 glasses", description: "Light daily fluid intake" },
  { value: "4–7 glasses", label: "4 to 7 glasses", description: "Steady everyday hydration" },
  { value: "8+ glasses", label: "8+ glasses", description: "High daily hydration support" },
] as const;

export const SUN_OPTIONS: readonly OnboardingCardOption[] = [
  { value: "Low", label: "Low exposure", description: "Mostly indoors or shaded light" },
  { value: "Moderate", label: "Moderate exposure", description: "Daily commute or brief errands" },
  { value: "High", label: "High exposure", description: "Frequent outdoor sunlight & UV" },
] as const;

export const ROUTINE_LEVEL_OPTIONS = [
  { value: "Minimal", label: "Minimal", desc: "Cleanser only or water" },
  { value: "Basics", label: "Basics", desc: "Cleanser + moisturiser" },
  { value: "Full routine", label: "Full routine", desc: "Multi-step + SPF" },
] as const;

export const DAILY_TIME_OPTIONS = [
  { value: "5 min", label: "5 min" },
  { value: "10 min", label: "10 min" },
  { value: "15+ min", label: "15+ min" },
] as const;

export const INGREDIENT_SENSITIVITIES = [
  "Retinoids",
  "Salicylic Acid / BHAs",
  "Vitamin C",
  "Niacinamide",
  "Azelaic Acid",
  "Fragrance",
] as const;

export const SCAN_PREP_ITEMS = [
  "Face a window or soft natural light",
  "Remove glasses if possible",
  "Keep hair away from your face",
  "Avoid camera filters or beauty mode",
  "Keep the camera steady at eye level",
] as const;

/**
 * Complete preloaded sequence of GlowAi4U onboarding questions stored in-memory
 * for instant (< 1ms lookup, 240-350ms animated transition) progression with zero per-step API calls.
 */
export const ONBOARDING_QUESTIONS: readonly OnboardingQuestionDefinition[] = [
  {
    id: "goals",
    screen: 2,
    questionNumber: 1,
    totalQuestions: TOTAL_ONBOARDING_QUESTIONS,
    title: "What do you want for your skin?",
    subtitle: "Select all that apply. Your personalised plan adapts around them.",
    selectionMode: "multi",
    autoAdvanceDelayMs: 0,
    skippable: true,
    options: GOALS_OPTIONS.map((g) => ({ value: g, label: g })),
  },
  {
    id: "age",
    screen: 3,
    questionNumber: 2,
    totalQuestions: TOTAL_ONBOARDING_QUESTIONS,
    title: "How old are you?",
    subtitle: "Skin needs evolve with age. This helps calibrate your skin insights.",
    selectionMode: "slider",
    autoAdvanceDelayMs: 0,
    skippable: true,
  },
  {
    id: "skin_type",
    screen: 4,
    questionNumber: 3,
    totalQuestions: TOTAL_ONBOARDING_QUESTIONS,
    title: "What's your skin type?",
    subtitle: "Tap the option that best matches your bare skin midday.",
    selectionMode: "single_auto",
    autoAdvanceDelayMs: 320,
    skippable: true,
    options: SKIN_TYPE_CARDS.map((card) => ({
      value: card.name,
      label: card.name,
      description: card.desc,
    })),
  },
  {
    id: "concerns",
    screen: 5,
    questionNumber: 4,
    totalQuestions: TOTAL_ONBOARDING_QUESTIONS,
    title: "Primary concerns",
    subtitle: "Select up to 3 areas to prioritise.",
    selectionMode: "multi",
    autoAdvanceDelayMs: 0,
    skippable: true,
    options: CONCERNS_OPTIONS.map((c) => ({ value: c, label: c })),
  },
  {
    id: "sleep",
    screen: 6,
    subStep: 0,
    questionNumber: 5,
    totalQuestions: TOTAL_ONBOARDING_QUESTIONS,
    title: "How well do you sleep?",
    subtitle: "Overnight rest influences barrier recovery and morning dullness.",
    selectionMode: "single_auto",
    autoAdvanceDelayMs: 300,
    skippable: true,
    options: SLEEP_OPTIONS,
  },
  {
    id: "water",
    screen: 6,
    subStep: 1,
    questionNumber: 6,
    totalQuestions: TOTAL_ONBOARDING_QUESTIONS,
    title: "Daily water intake?",
    subtitle: "Hydration habits help frame dryness and skin comfort guidance.",
    selectionMode: "single_auto",
    autoAdvanceDelayMs: 300,
    skippable: true,
    options: WATER_OPTIONS,
  },
  {
    id: "sun",
    screen: 6,
    subStep: 2,
    questionNumber: 7,
    totalQuestions: TOTAL_ONBOARDING_QUESTIONS,
    title: "Typical sun exposure?",
    subtitle: "Helps calibrate UV protection and tone-care recommendations.",
    selectionMode: "single_auto",
    autoAdvanceDelayMs: 300,
    skippable: true,
    options: SUN_OPTIONS,
  },
  {
    id: "routine",
    screen: 6,
    subStep: 3,
    questionNumber: 8,
    totalQuestions: TOTAL_ONBOARDING_QUESTIONS,
    title: "Current routine & sensitivities",
    subtitle: "Final step — we only recommend steps that fit your daily time.",
    selectionMode: "composite",
    autoAdvanceDelayMs: 0,
    skippable: true,
  },
] as const;

export function getOnboardingQuestionMeta(
  screen: GlowScreenId,
  lifestyleSubStep: number
): {
  current: OnboardingQuestionDefinition | null;
  next: OnboardingQuestionDefinition | null;
} {
  if (screen < 2 || screen > 6) {
    return { current: null, next: null };
  }
  const index = ONBOARDING_QUESTIONS.findIndex(
    (q) => q.screen === screen && (q.subStep === undefined || q.subStep === lifestyleSubStep)
  );
  if (index === -1) {
    return { current: null, next: null };
  }
  return {
    current: ONBOARDING_QUESTIONS[index] ?? null,
    next: ONBOARDING_QUESTIONS[index + 1] ?? null,
  };
}
