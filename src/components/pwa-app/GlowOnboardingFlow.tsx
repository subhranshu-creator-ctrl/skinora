"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconCamera,
  IconCheck,
  IconCheckCircle,
  IconChevronLeft,
  IconClock,
  IconCpu,
  IconDroplets,
  IconInfo,
  IconLock,
  IconMinus,
  IconMoon,
  IconPlus,
  IconScanFace,
  IconShieldCheck,
  IconSkinType,
  IconSparkles,
  IconSun,
  IconTrash2,
  IconTrendingUp,
} from "@/components/pwa-app/GlowIcons";
import type { GlowScreenId } from "@/lib/appSections";
import {
  AGE_QUICK_PRESETS,
  CONCERNS_OPTIONS,
  DAILY_TIME_OPTIONS,
  GOALS_OPTIONS,
  INGREDIENT_SENSITIVITIES,
  ROUTINE_LEVEL_OPTIONS,
  SCAN_PREP_ITEMS,
  SKIN_TYPE_CARDS,
  SLEEP_OPTIONS,
  SUN_OPTIONS,
  TOTAL_ONBOARDING_QUESTIONS,
  WATER_OPTIONS,
  getOnboardingQuestionMeta,
} from "@/lib/onboardingQuestions";
import type { PublicUser, UserConcerns } from "@/lib/serverStore";

interface GlowOnboardingFlowProps {
  screen: GlowScreenId;
  user: PublicUser;
  onNavigate: (screen: GlowScreenId) => void;
  onUserUpdated: (updated: PublicUser) => void;
  onToast: (message: string) => void;
}

interface OnboardingDraft {
  goals: string[];
  age: number;
  skinType: string;
  concerns: string[];
  sleep: string;
  water: string;
  sun: string;
  routine: string;
  dailyTime: string;
  ingredientSensitivities: string[];
  updatedAt: number;
}

function getDraftStorageKey(userId: string): string {
  return `glowai4u_onboarding_draft_v1:${userId}`;
}

function readLocalDraft(userId: string): Partial<OnboardingDraft> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getDraftStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OnboardingDraft>;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeLocalDraft(userId: string, draft: OnboardingDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getDraftStorageKey(userId), JSON.stringify(draft));
  } catch {
    // Ignore storage quota issues cleanly
  }
}

export function GlowOnboardingFlow({
  screen,
  user,
  onNavigate,
  onUserUpdated,
  onToast,
}: GlowOnboardingFlowProps) {
  const c = user.concerns;
  const initialDraft = useMemo(
    () => (c?.onboardingCompleted ? null : readLocalDraft(user.id)),
    [c?.onboardingCompleted, user.id]
  );

  const [goals, setGoals] = useState<string[]>(() =>
    initialDraft?.goals && initialDraft.goals.length > 0
      ? initialDraft.goals
      : c?.skinGoals && c.skinGoals.length > 0
        ? c.skinGoals
        : c?.secondaryGoals && c.secondaryGoals.length > 0
          ? c.secondaryGoals
          : ["Clearer skin", "Natural glow"]
  );
  const [age, setAge] = useState<number>(() =>
    typeof initialDraft?.age === "number"
      ? initialDraft.age
      : typeof c?.age === "number"
        ? c.age
        : 26
  );
  const [skinType, setSkinType] = useState<string>(() =>
    initialDraft?.skinType && initialDraft.skinType.trim()
      ? initialDraft.skinType
      : c?.skinType && c.skinType.trim()
        ? c.skinType
        : "Combination"
  );
  const [concerns, setConcerns] = useState<string[]>(() =>
    initialDraft?.concerns && initialDraft.concerns.length > 0
      ? initialDraft.concerns.slice(0, 3)
      : c?.primaryConcerns && c.primaryConcerns.length > 0
        ? c.primaryConcerns.slice(0, 3)
        : ["Dullness", "Visible pores"]
  );
  const [sleep, setSleep] = useState<string>(
    () => initialDraft?.sleep || c?.lifestyle?.sleep || "6–8 hrs"
  );
  const [water, setWater] = useState<string>(
    () => initialDraft?.water || c?.lifestyle?.water || "4–7 glasses"
  );
  const [sun, setSun] = useState<string>(
    () => initialDraft?.sun || c?.lifestyle?.sun || "Moderate"
  );
  const [routine, setRoutine] = useState<string>(
    () => initialDraft?.routine || c?.lifestyle?.routine || c?.currentRoutine || "Basics"
  );
  const [dailyTime, setDailyTime] = useState<string>(
    () => initialDraft?.dailyTime || c?.lifestyle?.time || "10 min"
  );
  const [ingredientSensitivities, setIngredientSensitivities] = useState<string[]>(
    () => initialDraft?.ingredientSensitivities ?? c?.ingredientSensitivities ?? []
  );

  // Split lifestyle (screen 6) into 4 fast 1-question-at-a-time conversational cards
  const [lifestyleSubStep, setLifestyleSubStep] = useState<number>(0);
  const [transitionDir, setTransitionDir] = useState<"forward" | "back">("forward");
  const prevScreenRef = useRef<GlowScreenId>(screen);
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const lastSyncedSignatureRef = useRef<string | null>(null);
  const pendingSignatureRef = useRef<string | null>(null);
  const inFlightSyncRef = useRef<Promise<void> | null>(null);

  const cancelAutoAdvance = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => cancelAutoAdvance(), [cancelAutoAdvance]);

  // Synchronize direction & lifestyle sub-step smoothly on external / browser Back navigation
  useEffect(() => {
    const prev = prevScreenRef.current;
    if (prev !== screen) {
      setTransitionDir(screen < prev ? "back" : "forward");
      if (screen === 6) {
        setLifestyleSubStep(prev > 6 ? 3 : 0);
      }
      prevScreenRef.current = screen;
    }
  }, [screen]);

  // Persist current onboarding choices strictly in localStorage (<1ms, zero API calls per answer)
  useEffect(() => {
    writeLocalDraft(user.id, {
      goals,
      age,
      skinType,
      concerns,
      sleep,
      water,
      sun,
      routine,
      dailyTime,
      ingredientSensitivities,
      updatedAt: Date.now(),
    });
  }, [
    age,
    concerns,
    dailyTime,
    goals,
    ingredientSensitivities,
    routine,
    skinType,
    sleep,
    sun,
    user.id,
    water,
  ]);

  const buildConsolidatedConcerns = useCallback(
    (step: GlowScreenId, completed: boolean): UserConcerns => ({
      ...user.concerns,
      hairType: user.concerns?.hairType ?? "",
      notes: user.concerns?.notes ?? "",
      skinGoals: goals,
      age,
      ageRange: String(age),
      skinType,
      primaryConcerns: concerns,
      primaryGoal: concerns[0] || goals[0] || "Natural glow",
      secondaryGoals: Array.from(new Set([...goals, ...concerns])).slice(0, 6),
      sensitivity: skinType === "Sensitive" ? "High / Reactive" : "Moderate",
      currentRoutine: routine,
      lifestyle: {
        sleep,
        water,
        sun,
        routine,
        time: dailyTime,
      },
      ingredientSensitivities,
      onboardingStep: step,
      onboardingCompleted: completed,
    }),
    [
      age,
      concerns,
      dailyTime,
      goals,
      ingredientSensitivities,
      routine,
      skinType,
      sleep,
      sun,
      user.concerns,
      water,
    ]
  );

  /**
   * Sends the complete consolidated onboarding payload to the backend ONLY on completion
   * or right before scanning — never between individual questions — without blocking UI transitions.
   */
  const syncConsolidatedOnboardingInBackground = useCallback(
    (targetStep: GlowScreenId, completed: boolean) => {
      const mergedConcerns = buildConsolidatedConcerns(targetStep, completed);
      const signature = JSON.stringify({
        goals,
        age,
        skinType,
        concerns,
        sleep,
        water,
        sun,
        routine,
        dailyTime,
        ingredientSensitivities,
        completed,
      });

      // Optimistic client update ensures Scanner (Screen 11) immediately reads latest profile
      onUserUpdated({
        ...user,
        concerns: mergedConcerns,
      });

      if (
        lastSyncedSignatureRef.current === signature ||
        pendingSignatureRef.current === signature
      ) {
        return;
      }
      pendingSignatureRef.current = signature;

      const task = fetch("/api/auth/concerns", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        keepalive: true,
        body: JSON.stringify({
          skinGoals: mergedConcerns.skinGoals,
          age: mergedConcerns.age,
          skinType: mergedConcerns.skinType,
          primaryConcerns: mergedConcerns.primaryConcerns,
          primaryGoal: mergedConcerns.primaryGoal,
          secondaryGoals: mergedConcerns.secondaryGoals,
          sensitivity: mergedConcerns.sensitivity,
          currentRoutine: mergedConcerns.currentRoutine,
          lifestyle: mergedConcerns.lifestyle,
          ingredientSensitivities: mergedConcerns.ingredientSensitivities,
          onboardingStep: targetStep,
          onboardingCompleted: completed,
        }),
      })
        .then(async (res) => {
          const payload = (await res.json().catch(() => ({}))) as {
            user?: PublicUser;
            error?: string;
          };
          if (res.ok && payload.user) {
            lastSyncedSignatureRef.current = signature;
            onUserUpdated(payload.user);
            if (typeof window !== "undefined") {
              window.localStorage.removeItem(getDraftStorageKey(user.id));
            }
          }
        })
        .catch(() => {
          // Silently preserve local answers; retry cleanly when starting scan if needed
        })
        .finally(() => {
          pendingSignatureRef.current = null;
          inFlightSyncRef.current = null;
        });

      inFlightSyncRef.current = task;
    },
    [
      age,
      buildConsolidatedConcerns,
      concerns,
      dailyTime,
      goals,
      ingredientSensitivities,
      onUserUpdated,
      routine,
      skinType,
      sleep,
      sun,
      user,
      water,
    ]
  );

  const navigateStep = useCallback(
    (
      nextScreen: GlowScreenId,
      direction: "forward" | "back",
      nextLifestyleSubStep?: number
    ) => {
      cancelAutoAdvance();
      setTransitionDir(direction);
      if (typeof nextLifestyleSubStep === "number") {
        setLifestyleSubStep(nextLifestyleSubStep);
      }
      prevScreenRef.current = nextScreen;
      if (nextScreen !== screen) {
        onNavigate(nextScreen);
      }
    },
    [cancelAutoAdvance, onNavigate, screen]
  );

  const completeQuestionnaireToScreen = useCallback(
    (destination: GlowScreenId) => {
      cancelAutoAdvance();
      syncConsolidatedOnboardingInBackground(destination, true);
      navigateStep(destination, "forward");
    },
    [cancelAutoAdvance, navigateStep, syncConsolidatedOnboardingInBackground]
  );

  const scheduleAutoAdvance = useCallback(
    (delayMs: number, action: () => void) => {
      cancelAutoAdvance();
      autoAdvanceTimerRef.current = window.setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        action();
      }, delayMs);
    },
    [cancelAutoAdvance]
  );

  // Precomputed in-memory metadata for current & next preloaded questions
  const questionMeta = useMemo(
    () => getOnboardingQuestionMeta(screen, lifestyleSubStep),
    [lifestyleSubStep, screen]
  );

  // Compute self-reported baseline radar vertices purely from questionnaire inputs (<1ms)
  const radarPoints = useMemo(() => {
    const scoreToRadius = (score: number) =>
      18 + (Math.max(25, Math.min(95, score)) / 100) * 58;
    const hydScore = water === "8+ glasses" ? 84 : water === "4–7 glasses" ? 68 : 48;
    const clrScore = concerns.includes("Acne & breakouts") ? 58 : 80;
    const glowScore = goals.includes("Natural glow") ? 76 : 70;
    const texScore = concerns.includes("Visible pores") ? 64 : 78;
    const balScore = sleep === "8+ hrs" ? 84 : sleep === "6–8 hrs" ? 72 : 52;
    const protScore = sun === "Low" ? 84 : sun === "Moderate" ? 66 : 48;

    const angles = [-90, -30, 30, 90, 150, 210].map((deg) => (deg * Math.PI) / 180);
    const radii = [
      scoreToRadius(hydScore),
      scoreToRadius(clrScore),
      scoreToRadius(glowScore),
      scoreToRadius(texScore),
      scoreToRadius(balScore),
      scoreToRadius(protScore),
    ];
    return radii.map((r, i) => ({
      x: Math.round((110 + r * Math.cos(angles[i])) * 10) / 10,
      y: Math.round((100 + r * Math.sin(angles[i])) * 10) / 10,
    }));
  }, [concerns, goals, sleep, sun, water]);

  const toggleGoal = (goal: string) => {
    setGoals((prev) => {
      if (prev.includes(goal)) {
        return prev.length > 1 ? prev.filter((x) => x !== goal) : prev;
      }
      return [...prev, goal];
    });
  };

  const toggleConcern = (concern: string) => {
    setConcerns((prev) => {
      if (prev.includes(concern)) {
        return prev.filter((x) => x !== concern);
      }
      if (prev.length >= 3) {
        onToast("You can select up to 3 concerns");
        return prev;
      }
      return [...prev, concern];
    });
  };

  const cardAnimClass =
    transitionDir === "back" ? "glow-card-enter-backward" : "glow-card-enter-forward";

  /* CONVERSATIONAL QUESTIONS 1–8 (SCREENS 2–6) WITH PERSISTENT PROGRESS HEADER */
  if (screen >= 2 && screen <= 6 && questionMeta.current) {
    const q = questionMeta.current;
    const progressPercent = Math.round(
      (q.questionNumber / TOTAL_ONBOARDING_QUESTIONS) * 100
    );
    const stepKey =
      screen === 6 ? `screen-6-sub-${lifestyleSubStep}` : `screen-${screen}`;

    const handleQuestionBack = () => {
      if (screen === 2) {
        navigateStep(c?.onboardingCompleted ? 13 : 1, "back");
        return;
      }
      if (screen === 6 && lifestyleSubStep > 0) {
        navigateStep(6, "back", lifestyleSubStep - 1);
        return;
      }
      navigateStep((screen - 1) as GlowScreenId, "back");
    };

    const handleQuestionNext = () => {
      if (screen < 5) {
        navigateStep((screen + 1) as GlowScreenId, "forward");
        return;
      }
      if (screen === 5) {
        navigateStep(6, "forward", 0);
        return;
      }
      if (screen === 6 && lifestyleSubStep < 3) {
        navigateStep(6, "forward", lifestyleSubStep + 1);
        return;
      }
      completeQuestionnaireToScreen(7);
    };

    return (
      <section
        data-testid={`glow-screen-${screen}`}
        className="flex flex-col min-h-full px-6 py-6 bg-[#FAF7F1]"
      >
        {/* Persistent Gold & Cream Progress Header */}
        <div className="flex items-center gap-3 mb-6">
          <button
            type="button"
            data-testid="onboarding-back-btn"
            onClick={handleQuestionBack}
            aria-label="Back"
            className="cursor-pointer w-9 h-9 rounded-full bg-white border border-[#E6DEC8] shadow-sm flex items-center justify-center text-[#241F1A] active:scale-95 transition"
          >
            <IconChevronLeft />
          </button>

          <div className="flex-1 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#6E6559]">
              <span data-testid="onboarding-progress-label" className="text-[#8D6E42]">
                Question {q.questionNumber} of {q.totalQuestions}
              </span>
              {questionMeta.next && (
                <span className="text-[10px] font-normal text-[#8E837B] truncate max-w-[140px]">
                  Next: {questionMeta.next.title}
                </span>
              )}
            </div>
            <div className="h-1.5 bg-[#ECE3D0] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#C5A477] to-[#9E7B42] rounded-full transition-[width] duration-300 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {q.skippable && (
            <button
              type="button"
              data-testid="onboarding-skip-btn"
              onClick={handleQuestionNext}
              className="cursor-pointer px-2.5 py-1.5 rounded-full text-xs font-semibold text-[#6E6559] hover:text-[#8D6E42] hover:bg-[#F4EFE5] transition"
            >
              Skip
            </button>
          )}
        </div>

        {/* Animated Question Card Body (only inner card slides cleanly on step change) */}
        <div key={stepKey} className={`flex-1 flex flex-col ${cardAnimClass}`}>
          {/* QUESTION 1: SKIN GOALS */}
          {screen === 2 && (
            <>
              <h2 className="font-glow-serif text-2xl font-semibold text-[#241F1A] mb-1.5">
                {q.title}
              </h2>
              <p className="text-xs text-[#6E6559] mb-5">{q.subtitle}</p>

              <div className="space-y-2.5 flex-1">
                {GOALS_OPTIONS.map((goal) => {
                  const active = goals.includes(goal);
                  return (
                    <button
                      key={goal}
                      type="button"
                      onClick={() => toggleGoal(goal)}
                      className={`cursor-pointer w-full p-4 rounded-2xl text-left flex items-center justify-between transition-all duration-150 active:scale-[0.985] shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border ${
                        active
                          ? "bg-[#FBF6EC] border-[#B69156] ring-1 ring-[#C5A477]/35 text-[#241F1A] font-semibold"
                          : "bg-white border-[#ECE3D0]/80 text-[#241F1A] hover:border-[#C5A477]/70"
                      }`}
                    >
                      <span className="text-[13px]">{goal}</span>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors ${
                          active
                            ? "bg-[#9E7B42] text-white"
                            : "border border-[#D8CCB6]"
                        }`}
                      >
                        {active && <IconCheck className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-5">
                <button
                  type="button"
                  data-testid="onboarding-continue-btn"
                  onClick={handleQuestionNext}
                  className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] active:scale-[0.99] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition"
                >
                  Continue
                </button>
              </div>
            </>
          )}

          {/* QUESTION 2: AGE SELECTION */}
          {screen === 3 && (
            <>
              <h2 className="font-glow-serif text-2xl font-semibold text-[#241F1A] mb-1.5">
                {q.title}
              </h2>
              <p className="text-xs text-[#6E6559] mb-5">{q.subtitle}</p>

              <div className="flex-1 flex flex-col items-center justify-center gap-4">
                <div className="w-full bg-white rounded-3xl shadow-[0_12px_32px_-14px_rgba(36,31,26,0.08)] p-7 flex flex-col items-center border border-[#E6DEC8]">
                  <span className="text-[11px] uppercase tracking-[0.16em] text-[#8D6E42] font-semibold mb-4">
                    Your Age
                  </span>
                  <div className="flex items-center gap-6 mb-5">
                    <button
                      type="button"
                      aria-label="Decrease age"
                      onClick={() => setAge((a) => Math.max(18, a - 1))}
                      className="cursor-pointer w-12 h-12 rounded-2xl bg-[#F6EFE2] border border-[#E6DEC8] text-[#8D6E42] flex items-center justify-center active:scale-95 transition hover:border-[#B69156]"
                    >
                      <IconMinus />
                    </button>
                    <div className="text-center min-w-[90px]">
                      <span className="font-glow-serif text-6xl font-semibold text-[#241F1A]">
                        {age}
                      </span>
                      <p className="text-xs text-[#6E6559] mt-1">years old</p>
                    </div>
                    <button
                      type="button"
                      aria-label="Increase age"
                      onClick={() => setAge((a) => Math.min(65, a + 1))}
                      className="cursor-pointer w-12 h-12 rounded-2xl bg-[#F6EFE2] border border-[#E6DEC8] text-[#8D6E42] flex items-center justify-center active:scale-95 transition hover:border-[#B69156]"
                    >
                      <IconPlus />
                    </button>
                  </div>
                  <input
                    type="range"
                    aria-label="Age slider"
                    min={18}
                    max={65}
                    value={age}
                    onChange={(e) => setAge(Number.parseInt(e.target.value, 10))}
                    className="w-full accent-[#9E7B42] cursor-pointer"
                  />
                  <div className="w-full flex justify-between text-[11px] text-[#6E6559] mt-2">
                    <span>18</span>
                    <span>30</span>
                    <span>45</span>
                    <span>65</span>
                  </div>

                  {/* Quick-tap age brackets for instant one-tap selection */}
                  <div className="flex flex-wrap justify-center gap-1.5 mt-4">
                    {AGE_QUICK_PRESETS.map((preset) => {
                      const near = Math.abs(age - preset.value) <= 3;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setAge(preset.value)}
                          className={`cursor-pointer px-3 py-1 rounded-full text-[11px] font-medium transition border ${
                            near
                              ? "bg-[#FBF6EC] border-[#B69156] text-[#8D6E42] font-semibold"
                              : "bg-[#FAF7F1] border-[#E6DEC8]/70 text-[#6E6559] hover:border-[#C5A477]"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-[#6E6559] bg-white/85 border border-[#E6DEC8] px-4 py-2.5 rounded-2xl">
                  <IconLock className="w-3.5 h-3.5 text-[#437C63] shrink-0" />
                  <span>Used only to tune your skin recommendations.</span>
                </div>
              </div>

              <div className="pt-5">
                <button
                  type="button"
                  data-testid="onboarding-continue-btn"
                  onClick={handleQuestionNext}
                  className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] active:scale-[0.99] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition"
                >
                  Continue
                </button>
              </div>
            </>
          )}

          {/* QUESTION 3: SKIN TYPE (One-tap answer cards with smooth auto-advance) */}
          {screen === 4 && (
            <>
              <h2 className="font-glow-serif text-2xl font-semibold text-[#241F1A] mb-1.5">
                {q.title}
              </h2>
              <p className="text-xs text-[#6E6559] mb-6">{q.subtitle}</p>

              <div className="grid grid-cols-2 gap-3.5 flex-1 content-start">
                {SKIN_TYPE_CARDS.map((card) => {
                  const active = skinType === card.name;
                  return (
                    <button
                      key={card.name}
                      type="button"
                      data-testid={`skin-type-card-${card.name.toLowerCase()}`}
                      onClick={() => {
                        setSkinType(card.name);
                        scheduleAutoAdvance(q.autoAdvanceDelayMs, () =>
                          navigateStep(5, "forward")
                        );
                      }}
                      className={`cursor-pointer p-4 rounded-3xl text-left flex flex-col justify-between h-36 transition-all duration-150 active:scale-[0.97] shadow-[0_8px_22px_-12px_rgba(36,31,26,0.08)] border ${
                        active
                          ? "bg-[#FBF6EC] border-[#B69156] ring-1 ring-[#C5A477]/35"
                          : "bg-white border-[#E6DEC8]/80 hover:border-[#C5A477]"
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div
                          className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-colors ${
                            active
                              ? "bg-[#241F1A] text-[#E6C896]"
                              : "bg-[#FAF7F1] text-[#8D6E42] border border-[#E6DEC8]/70"
                          }`}
                        >
                          <IconSkinType type={card.name} />
                        </div>
                        {active && (
                          <span className="w-5 h-5 rounded-full bg-[#9E7B42] text-white flex items-center justify-center">
                            <IconCheck className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-[#241F1A]">{card.name}</p>
                        <p className="text-[11px] text-[#6E6559] leading-tight mt-0.5">
                          {card.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="pt-5 space-y-2">
                <p className="text-center text-[11px] text-[#6E6559]">
                  Tap a card to select &amp; advance automatically
                </p>
                <button
                  type="button"
                  data-testid="onboarding-continue-btn"
                  onClick={handleQuestionNext}
                  className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] active:scale-[0.99] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition"
                >
                  Continue with {skinType}
                </button>
              </div>
            </>
          )}

          {/* QUESTION 4: PRIMARY CONCERNS (UP TO 3) */}
          {screen === 5 && (
            <>
              <div className="flex items-start justify-between gap-2 mb-5">
                <div>
                  <h2 className="font-glow-serif text-2xl font-semibold text-[#241F1A] mb-1">
                    {q.title}
                  </h2>
                  <p className="text-xs text-[#6E6559]">{q.subtitle}</p>
                </div>
                <span className="shrink-0 px-3 py-1 rounded-full bg-[#FBF6EC] border border-[#C5A477]/55 text-[#8D6E42] text-xs font-bold">
                  {concerns.length} / 3
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 flex-1 content-start">
                {CONCERNS_OPTIONS.map((item) => {
                  const active = concerns.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleConcern(item)}
                      className={`cursor-pointer p-4 rounded-2xl text-left text-[13px] font-medium flex items-center justify-between gap-2 transition-all duration-150 active:scale-[0.98] shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border ${
                        active
                          ? "bg-[#FBF6EC] border-[#B69156] ring-1 ring-[#C5A477]/35 text-[#8D6E42] font-semibold"
                          : "bg-white border-[#ECE3D0]/80 text-[#241F1A] hover:border-[#C5A477]"
                      }`}
                    >
                      <span>{item}</span>
                      {active && <IconCheck className="w-3.5 h-3.5 shrink-0 text-[#9E7B42]" />}
                    </button>
                  );
                })}
              </div>

              <div className="pt-5">
                <button
                  type="button"
                  data-testid="onboarding-continue-btn"
                  onClick={handleQuestionNext}
                  className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] active:scale-[0.99] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition"
                >
                  Continue
                </button>
              </div>
            </>
          )}

          {/* QUESTION 5: SLEEP DURATION (ONE-TAP AUTO-ADVANCE) */}
          {screen === 6 && lifestyleSubStep === 0 && (
            <>
              <div className="w-11 h-11 rounded-2xl bg-[#F6EFE2] border border-[#E6DEC8] text-[#8D6E42] flex items-center justify-center mb-3">
                <IconMoon className="w-5 h-5" />
              </div>
              <h2 className="font-glow-serif text-2xl font-semibold text-[#241F1A] mb-1.5">
                {q.title}
              </h2>
              <p className="text-xs text-[#6E6559] mb-5">{q.subtitle}</p>

              <div className="space-y-3 flex-1">
                {SLEEP_OPTIONS.map((opt) => {
                  const active = sleep === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`sleep-card-${opt.value}`}
                      onClick={() => {
                        setSleep(opt.value);
                        scheduleAutoAdvance(q.autoAdvanceDelayMs, () =>
                          navigateStep(6, "forward", 1)
                        );
                      }}
                      className={`cursor-pointer w-full p-4 rounded-3xl text-left flex items-center justify-between gap-3 transition-all duration-150 active:scale-[0.985] shadow-[0_8px_22px_-12px_rgba(36,31,26,0.08)] border ${
                        active
                          ? "bg-[#FBF6EC] border-[#B69156] ring-1 ring-[#C5A477]/35"
                          : "bg-white border-[#E6DEC8]/80 hover:border-[#C5A477]"
                      }`}
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#241F1A]">{opt.label}</p>
                        {opt.description && (
                          <p className="text-xs text-[#6E6559] mt-0.5">{opt.description}</p>
                        )}
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center ${
                          active ? "bg-[#9E7B42] text-white" : "border border-[#D8CCB6]"
                        }`}
                      >
                        {active && <IconCheck className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-5">
                <button
                  type="button"
                  data-testid="onboarding-continue-btn"
                  onClick={handleQuestionNext}
                  className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] active:scale-[0.99] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition"
                >
                  Continue
                </button>
              </div>
            </>
          )}

          {/* QUESTION 6: WATER INTAKE (ONE-TAP AUTO-ADVANCE) */}
          {screen === 6 && lifestyleSubStep === 1 && (
            <>
              <div className="w-11 h-11 rounded-2xl bg-[#F6EFE2] border border-[#E6DEC8] text-[#8D6E42] flex items-center justify-center mb-3">
                <IconDroplets className="w-5 h-5" />
              </div>
              <h2 className="font-glow-serif text-2xl font-semibold text-[#241F1A] mb-1.5">
                {q.title}
              </h2>
              <p className="text-xs text-[#6E6559] mb-5">{q.subtitle}</p>

              <div className="space-y-3 flex-1">
                {WATER_OPTIONS.map((opt) => {
                  const active = water === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`water-card-${opt.value}`}
                      onClick={() => {
                        setWater(opt.value);
                        scheduleAutoAdvance(q.autoAdvanceDelayMs, () =>
                          navigateStep(6, "forward", 2)
                        );
                      }}
                      className={`cursor-pointer w-full p-4 rounded-3xl text-left flex items-center justify-between gap-3 transition-all duration-150 active:scale-[0.985] shadow-[0_8px_22px_-12px_rgba(36,31,26,0.08)] border ${
                        active
                          ? "bg-[#FBF6EC] border-[#B69156] ring-1 ring-[#C5A477]/35"
                          : "bg-white border-[#E6DEC8]/80 hover:border-[#C5A477]"
                      }`}
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#241F1A]">{opt.label}</p>
                        {opt.description && (
                          <p className="text-xs text-[#6E6559] mt-0.5">{opt.description}</p>
                        )}
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center ${
                          active ? "bg-[#9E7B42] text-white" : "border border-[#D8CCB6]"
                        }`}
                      >
                        {active && <IconCheck className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-5">
                <button
                  type="button"
                  data-testid="onboarding-continue-btn"
                  onClick={handleQuestionNext}
                  className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] active:scale-[0.99] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition"
                >
                  Continue
                </button>
              </div>
            </>
          )}

          {/* QUESTION 7: SUN EXPOSURE (ONE-TAP AUTO-ADVANCE) */}
          {screen === 6 && lifestyleSubStep === 2 && (
            <>
              <div className="w-11 h-11 rounded-2xl bg-[#F6EFE2] border border-[#E6DEC8] text-[#8D6E42] flex items-center justify-center mb-3">
                <IconSun className="w-5 h-5" />
              </div>
              <h2 className="font-glow-serif text-2xl font-semibold text-[#241F1A] mb-1.5">
                {q.title}
              </h2>
              <p className="text-xs text-[#6E6559] mb-5">{q.subtitle}</p>

              <div className="space-y-3 flex-1">
                {SUN_OPTIONS.map((opt) => {
                  const active = sun === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`sun-card-${opt.value}`}
                      onClick={() => {
                        setSun(opt.value);
                        scheduleAutoAdvance(q.autoAdvanceDelayMs, () =>
                          navigateStep(6, "forward", 3)
                        );
                      }}
                      className={`cursor-pointer w-full p-4 rounded-3xl text-left flex items-center justify-between gap-3 transition-all duration-150 active:scale-[0.985] shadow-[0_8px_22px_-12px_rgba(36,31,26,0.08)] border ${
                        active
                          ? "bg-[#FBF6EC] border-[#B69156] ring-1 ring-[#C5A477]/35"
                          : "bg-white border-[#E6DEC8]/80 hover:border-[#C5A477]"
                      }`}
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#241F1A]">{opt.label}</p>
                        {opt.description && (
                          <p className="text-xs text-[#6E6559] mt-0.5">{opt.description}</p>
                        )}
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center ${
                          active ? "bg-[#9E7B42] text-white" : "border border-[#D8CCB6]"
                        }`}
                      >
                        {active && <IconCheck className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-5">
                <button
                  type="button"
                  data-testid="onboarding-continue-btn"
                  onClick={handleQuestionNext}
                  className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] active:scale-[0.99] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition"
                >
                  Continue
                </button>
              </div>
            </>
          )}

          {/* QUESTION 8: ROUTINE, TIME & INGREDIENT SENSITIVITIES (COMPLETES QUESTIONNAIRE) */}
          {screen === 6 && lifestyleSubStep === 3 && (
            <>
              <h2 className="font-glow-serif text-2xl font-semibold text-[#241F1A] mb-1.5">
                {q.title}
              </h2>
              <p className="text-xs text-[#6E6559] mb-5">{q.subtitle}</p>

              <div className="space-y-3.5 flex-1">
                <div className="bg-white rounded-2xl p-4 shadow-[0_8px_22px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8]/80">
                  <div className="flex items-center gap-2 mb-3">
                    <IconSparkles className="w-4 h-4 text-[#8D6E42]" />
                    <span className="text-xs font-semibold text-[#241F1A]">
                      Current skincare routine
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {ROUTINE_LEVEL_OPTIONS.map((opt) => {
                      const active = routine === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setRoutine(opt.value)}
                          className={`cursor-pointer p-2.5 rounded-xl text-left transition border ${
                            active
                              ? "bg-[#FBF6EC] border-[#B69156] text-[#8D6E42]"
                              : "bg-[#FAF7F1] border-[#E6DEC8]/60 text-[#6E6559]"
                          }`}
                        >
                          <p className="text-xs font-semibold text-[#241F1A]">
                            {opt.label}
                          </p>
                          <p className="text-[10px] leading-tight mt-0.5 text-[#6E6559]">
                            {opt.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-4 shadow-[0_8px_22px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8]/80">
                  <div className="flex items-center gap-2 mb-3">
                    <IconClock className="w-4 h-4 text-[#8D6E42]" />
                    <span className="text-xs font-semibold text-[#241F1A]">
                      Daily time available
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {DAILY_TIME_OPTIONS.map((opt) => {
                      const active = dailyTime === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setDailyTime(opt.value)}
                          className={`cursor-pointer py-2.5 rounded-xl text-xs font-semibold transition border ${
                            active
                              ? "bg-[#FBF6EC] text-[#8D6E42] border-[#B69156]"
                              : "bg-[#FAF7F1] text-[#6E6559] border-[#E6DEC8]/60"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-4 shadow-[0_8px_22px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8]/80">
                  <span className="text-xs font-semibold text-[#241F1A] block mb-2.5">
                    Ingredient sensitivities (optional)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {INGREDIENT_SENSITIVITIES.map((ing) => {
                      const picked = ingredientSensitivities.includes(ing);
                      return (
                        <button
                          key={ing}
                          type="button"
                          onClick={() =>
                            setIngredientSensitivities((prev) =>
                              prev.includes(ing)
                                ? prev.filter((x) => x !== ing)
                                : [...prev, ing]
                            )
                          }
                          className={`cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-medium border transition ${
                            picked
                              ? "bg-[#FBF6EC] border-[#B69156] text-[#8D6E42] font-semibold"
                              : "bg-[#FAF7F1] border-[#E6DEC8]/70 text-[#6E6559]"
                          }`}
                        >
                          {ing}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="pt-5">
                <button
                  type="button"
                  data-testid="onboarding-continue-btn"
                  onClick={handleQuestionNext}
                  className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] active:scale-[0.99] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition"
                >
                  View My Profile Preview
                </button>
              </div>
            </>
          )}
        </div>
      </section>
    );
  }

  /* SCREEN 07 — PERSONALISED SKIN PROFILE PREVIEW */
  if (screen === 7) {
    const polygonStr = radarPoints.map((p) => `${p.x},${p.y}`).join(" ");
    const chips = Array.from(new Set([...goals.slice(0, 3), ...concerns]));

    return (
      <section data-testid="glow-screen-7" className="flex flex-col min-h-full px-6 py-6 bg-[#FAF7F1]">
        <div className="flex items-center gap-3 mb-5">
          <button
            type="button"
            data-testid="onboarding-back-btn"
            onClick={() => navigateStep(6, "back", 3)}
            aria-label="Back"
            className="cursor-pointer w-9 h-9 rounded-full bg-white border border-[#E6DEC8] shadow-sm flex items-center justify-center text-[#241F1A]"
          >
            <IconChevronLeft />
          </button>
          <div className="flex-1 h-1.5 bg-[#ECE3D0] rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-[#C5A477] to-[#9E7B42] rounded-full" style={{ width: "100%" }} />
          </div>
          <span className="text-[11px] font-semibold text-[#437C63]">Ready</span>
        </div>

        <div className={`flex-1 flex flex-col ${cardAnimClass}`}>
          <h2 className="font-glow-serif text-2xl font-semibold text-[#241F1A] mb-1">
            Your skin profile
          </h2>
          <p className="text-xs text-[#6E6559] mb-4">
            Self-reported baseline built from your saved answers.
          </p>

          <div className="flex-1 space-y-3.5">
            <div className="bg-white rounded-3xl p-4 shadow-[0_10px_28px_-14px_rgba(36,31,26,0.08)] border border-[#E6DEC8] flex flex-col items-center">
              <svg viewBox="0 0 220 190" className="w-48 h-44" role="img" aria-label="Self-reported skin profile chart">
                <polygon points="110,25 178,64 178,136 110,175 42,136 42,64" fill="#FAF7F1" stroke="#E6DEC8" strokeWidth="1" />
                <polygon points="110,50 156,76 156,124 110,150 64,124 64,76" fill="none" stroke="#E6DEC8" strokeWidth="1" />
                <polygon points="110,75 133,88 133,112 110,125 87,112 87,88" fill="none" stroke="#E6DEC8" strokeWidth="1" />
                <polygon
                  points={polygonStr}
                  fill="#C5A477"
                  fillOpacity="0.22"
                  stroke="#9E7B42"
                  strokeWidth="2"
                />
                {radarPoints.map((pt, i) => (
                  <circle key={i} cx={pt.x} cy={pt.y} r="3" fill="#9E7B42" />
                ))}
                <text x="110" y="16" textAnchor="middle" fontSize="9" fill="#6E6559" fontWeight="600">
                  Hydration
                </text>
                <text x="184" y="64" textAnchor="start" fontSize="9" fill="#6E6559" fontWeight="600">
                  Clarity
                </text>
                <text x="184" y="140" textAnchor="start" fontSize="9" fill="#6E6559" fontWeight="600">
                  Glow
                </text>
                <text x="110" y="186" textAnchor="middle" fontSize="9" fill="#6E6559" fontWeight="600">
                  Texture
                </text>
                <text x="36" y="140" textAnchor="end" fontSize="9" fill="#6E6559" fontWeight="600">
                  Balance
                </text>
                <text x="36" y="64" textAnchor="end" fontSize="9" fill="#6E6559" fontWeight="600">
                  Protection
                </text>
              </svg>
              <div className="w-full grid grid-cols-2 gap-2.5 mt-2 pt-3 border-t border-[#E6DEC8]/70 text-xs">
                <div>
                  <span className="text-[#6E6559]">Skin Type</span>
                  <p className="font-semibold text-[#241F1A]">{skinType}</p>
                </div>
                <div>
                  <span className="text-[#6E6559]">Age</span>
                  <p className="font-semibold text-[#241F1A]">{age} yrs</p>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-4 shadow-[0_6px_20px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8] space-y-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8D6E42]">
                Goals &amp; Concerns
              </span>
              <div className="flex flex-wrap gap-1.5">
                {chips.map((ch) => (
                  <span
                    key={ch}
                    className="px-2.5 py-1 rounded-full bg-[#FBF6EC] border border-[#C5A477]/45 text-[#8D6E42] text-[11px] font-medium"
                  >
                    {ch}
                  </span>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl p-4 shadow-[0_6px_20px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8] flex items-center justify-between text-xs">
              <div>
                <span className="text-[#6E6559]">Sleep</span>
                <p className="font-semibold text-[#241F1A]">{sleep}</p>
              </div>
              <div>
                <span className="text-[#6E6559]">Water</span>
                <p className="font-semibold text-[#241F1A]">{water}</p>
              </div>
              <div>
                <span className="text-[#6E6559]">Sun</span>
                <p className="font-semibold text-[#241F1A]">{sun}</p>
              </div>
              <div>
                <span className="text-[#6E6559]">Time</span>
                <p className="font-semibold text-[#241F1A]">{dailyTime}</p>
              </div>
            </div>
          </div>

          <div className="pt-5 space-y-2">
            <button
              type="button"
              onClick={() => navigateStep(8, "forward")}
              className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition"
            >
              See How It Works
            </button>
            <button
              type="button"
              onClick={() => completeQuestionnaireToScreen(13)}
              className="cursor-pointer w-full py-2 text-xs font-semibold text-[#6E6559] hover:text-[#241F1A]"
            >
              Go directly to Dashboard
            </button>
          </div>
        </div>
      </section>
    );
  }

  /* SCREEN 08 — HOW GLOWAI4U WORKS */
  if (screen === 8) {
    return (
      <section data-testid="glow-screen-8" className="flex flex-col min-h-full px-6 py-6 bg-[#FAF7F1]">
        <div className="flex items-center justify-between mb-6">
          <button
            type="button"
            onClick={() => navigateStep(7, "back")}
            aria-label="Back"
            className="cursor-pointer w-9 h-9 rounded-full bg-white border border-[#E6DEC8] shadow-sm flex items-center justify-center text-[#241F1A]"
          >
            <IconChevronLeft />
          </button>
          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8D6E42]">
            How it works
          </span>
          <button
            type="button"
            onClick={() => navigateStep(10, "forward")}
            className="cursor-pointer text-xs font-semibold text-[#6E6559] hover:text-[#8D6E42]"
          >
            Skip
          </button>
        </div>

        <div className={`flex-1 flex flex-col ${cardAnimClass}`}>
          <h2 className="font-glow-serif text-2xl font-semibold text-[#241F1A] mb-1">
            Four calm steps to clearer skin
          </h2>
          <p className="text-xs text-[#6E6559] mb-6">
            Simple, private, and designed around consistency.
          </p>

          <div className="space-y-3 flex-1">
            <div className="bg-white rounded-2xl p-4 shadow-[0_6px_20px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8] flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#F6EFE2] border border-[#E6DEC8] text-[#8D6E42] flex items-center justify-center shrink-0">
                <IconCamera />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#241F1A]">1. Capture your face</h3>
                <p className="text-xs text-[#6E6559] mt-0.5 leading-relaxed">
                  Take one guided selfie in natural daylight — no filters or makeup needed.
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-4 shadow-[0_6px_20px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8] flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#F6EFE2] border border-[#E6DEC8] text-[#8D6E42] flex items-center justify-center shrink-0">
                <IconScanFace />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#241F1A]">2. AI analyses visible traits</h3>
                <p className="text-xs text-[#6E6559] mt-0.5 leading-relaxed">
                  OpenCV landmarks &amp; Gemini inspect hydration cues, pores, texture, tone, and clarity.
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-4 shadow-[0_6px_20px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8] flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#F6EFE2] border border-[#E6DEC8] text-[#8D6E42] flex items-center justify-center shrink-0">
                <IconSparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#241F1A]">3. Personalised insights</h3>
                <p className="text-xs text-[#6E6559] mt-0.5 leading-relaxed">
                  Receive a clean morning &amp; evening routine matched to your skin profile.
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-4 shadow-[0_6px_20px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8] flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#E9F3EE] text-[#437C63] flex items-center justify-center shrink-0">
                <IconTrendingUp />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#241F1A]">4. Track your progress</h3>
                <p className="text-xs text-[#6E6559] mt-0.5 leading-relaxed">
                  Rescan over time to compare changes under consistent daylight.
                </p>
              </div>
            </div>
          </div>

          <div className="pt-5">
            <button
              type="button"
              onClick={() => navigateStep(9, "forward")}
              className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition"
            >
              Next: Photo Guide
            </button>
          </div>
        </div>
      </section>
    );
  }

  /* SCREEN 09 — SCAN PREPARATION */
  if (screen === 9) {
    return (
      <section data-testid="glow-screen-9" className="flex flex-col min-h-full px-6 py-6 bg-[#FAF7F1]">
        <div className="flex items-center justify-between mb-6">
          <button
            type="button"
            onClick={() => navigateStep(8, "back")}
            aria-label="Back"
            className="cursor-pointer w-9 h-9 rounded-full bg-white border border-[#E6DEC8] shadow-sm flex items-center justify-center text-[#241F1A]"
          >
            <IconChevronLeft />
          </button>
          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8D6E42]">
            Scan prep
          </span>
          <button
            type="button"
            onClick={() => navigateStep(10, "forward")}
            className="cursor-pointer text-xs font-semibold text-[#6E6559] hover:text-[#8D6E42]"
          >
            Skip
          </button>
        </div>

        <div className={`flex-1 flex flex-col ${cardAnimClass}`}>
          <h2 className="font-glow-serif text-2xl font-semibold text-[#241F1A] mb-1">
            For the best accuracy
          </h2>
          <p className="text-xs text-[#6E6559] mb-5">
            A quick checklist before we open the camera.
          </p>

          <div className="bg-white rounded-3xl p-5 shadow-[0_10px_28px_-14px_rgba(36,31,26,0.08)] border border-[#E6DEC8] space-y-4 flex-1">
            {SCAN_PREP_ITEMS.map((txt, idx) => (
              <div key={txt} className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#FBF6EC] border border-[#C5A477]/45 text-[#8D6E42] flex items-center justify-center shrink-0 text-xs font-bold">
                  0{idx + 1}
                </div>
                <span className="text-sm font-medium text-[#241F1A]">{txt}</span>
              </div>
            ))}

            <div className="mt-4 p-3.5 rounded-2xl bg-[#FAF7F1] border border-[#E6DEC8] text-xs text-[#6E6559] flex items-start gap-2.5">
              <IconInfo className="w-4 h-4 text-[#8D6E42] shrink-0 mt-0.5" />
              <span>
                Even lighting improves image-quality scoring and helps avoid
                shadow-related misreadings.
              </span>
            </div>
          </div>

          <div className="pt-5">
            <button
              type="button"
              onClick={() => navigateStep(10, "forward")}
              className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition"
            >
              Prepare My Skin Scan
            </button>
          </div>
        </div>
      </section>
    );
  }

  /* SCREEN 10 — PRIVACY AND CONSENT */
  return (
    <section data-testid="glow-screen-10" className="flex flex-col min-h-full px-6 py-6 bg-[#FAF7F1]">
      <div className="flex items-center justify-between mb-5">
        <button
          type="button"
          onClick={() => navigateStep(9, "back")}
          aria-label="Back"
          className="cursor-pointer w-9 h-9 rounded-full bg-white border border-[#E6DEC8] shadow-sm flex items-center justify-center text-[#241F1A]"
        >
          <IconChevronLeft />
        </button>
        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8D6E42]">
          Privacy
        </span>
        <div className="w-9" />
      </div>

      <div className={`flex-1 flex flex-col ${cardAnimClass}`}>
        <div className="w-12 h-12 rounded-2xl bg-[#FBF6EC] border border-[#C5A477]/50 text-[#8D6E42] flex items-center justify-center mb-4">
          <IconShieldCheck />
        </div>
        <h2 className="font-glow-serif text-2xl font-semibold text-[#241F1A] mb-1">
          Before you scan
        </h2>
        <p className="text-xs text-[#6E6559] mb-5">
          Clear, honest details on how your photograph is handled.
        </p>

        <div className="bg-white rounded-3xl p-5 shadow-[0_10px_28px_-14px_rgba(36,31,26,0.08)] border border-[#E6DEC8] space-y-4 text-xs text-[#241F1A] leading-relaxed flex-1">
          <div className="flex items-start gap-3">
            <IconCamera className="w-4 h-4 text-[#8D6E42] shrink-0 mt-0.5" />
            <p>
              <strong className="block mb-0.5">Photo processing</strong>
              We capture one photograph solely to evaluate visible skin characteristics.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <IconCpu className="w-4 h-4 text-[#8D6E42] shrink-0 mt-0.5" />
            <p>
              <strong className="block mb-0.5">How AI analysis works</strong>
              Your image is securely transmitted to our authenticated OpenCV + Gemini pipeline and returned as structured skincare insights.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <IconTrash2 className="w-4 h-4 text-[#8D6E42] shrink-0 mt-0.5" />
            <p>
              <strong className="block mb-0.5">Control &amp; deletion</strong>
              You can view or permanently delete any saved scan or report from History at any time.
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-[#FBF6EC] text-[#241F1A] flex items-start gap-2.5 border border-[#C5A477]/45">
            <IconInfo className="w-4 h-4 text-[#8D6E42] shrink-0 mt-0.5" />
            <p>
              <strong>Not a medical diagnosis.</strong> GlowAi4U provides cosmetic
              AI estimates only. Consult a licensed dermatologist for persistent or
              medical skin concerns.
            </p>
          </div>
        </div>

        <div className="pt-5 space-y-2.5">
          <button
            type="button"
            data-testid="glow-consent-agree-btn"
            onClick={() => completeQuestionnaireToScreen(11)}
            className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition flex items-center justify-center gap-2"
          >
            <IconCheckCircle className="w-4 h-4 text-[#E6C896]" />
            <span>I Agree &amp; Start Scan</span>
          </button>
          <p className="text-center text-[11px] text-[#6E6559]">
            Zero biometric face-recognition resale. Credits apply only on successful completion.
          </p>
        </div>
      </div>
    </section>
  );
}
