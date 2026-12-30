"use client";

import { useMemo, useState } from "react";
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
import type { PublicUser } from "@/lib/serverStore";

const GOALS_OPTIONS = [
  "Clearer skin",
  "Natural glow",
  "Even skin tone",
  "Smoother-looking skin",
  "Reduce visible spots",
  "Better skin hydration",
  "Build a consistent skincare routine",
] as const;

const SKIN_TYPE_CARDS = [
  { name: "Oily", desc: "Shiny, visible pores" },
  { name: "Dry", desc: "Tight, flaky feel" },
  { name: "Combination", desc: "Oily T-zone, balanced cheeks" },
  { name: "Sensitive", desc: "Easily irritated, reactive" },
] as const;

const CONCERNS_OPTIONS = [
  "Acne & breakouts",
  "Excess oil",
  "Dryness",
  "Dullness",
  "Sensitivity",
  "Dark spots",
  "Fine lines",
  "Visible pores",
] as const;

const INGREDIENT_SENSITIVITIES = [
  "Retinoids",
  "Salicylic Acid / BHAs",
  "Vitamin C",
  "Niacinamide",
  "Azelaic Acid",
  "Fragrance",
] as const;

interface GlowOnboardingFlowProps {
  screen: GlowScreenId;
  user: PublicUser;
  onNavigate: (screen: GlowScreenId) => void;
  onUserUpdated: (updated: PublicUser) => void;
  onToast: (message: string) => void;
}

export function GlowOnboardingFlow({
  screen,
  user,
  onNavigate,
  onUserUpdated,
  onToast,
}: GlowOnboardingFlowProps) {
  const c = user.concerns;

  const [goals, setGoals] = useState<string[]>(() =>
    c?.skinGoals && c.skinGoals.length > 0
      ? c.skinGoals
      : c?.secondaryGoals && c.secondaryGoals.length > 0
        ? c.secondaryGoals
        : ["Clearer skin", "Natural glow"]
  );
  const [age, setAge] = useState<number>(() =>
    typeof c?.age === "number" ? c.age : 26
  );
  const [skinType, setSkinType] = useState<string>(() =>
    c?.skinType && c.skinType.trim() ? c.skinType : "Combination"
  );
  const [concerns, setConcerns] = useState<string[]>(() =>
    c?.primaryConcerns && c.primaryConcerns.length > 0
      ? c.primaryConcerns.slice(0, 3)
      : ["Dullness", "Visible pores"]
  );
  const [sleep, setSleep] = useState<string>(() => c?.lifestyle?.sleep || "6–8 hrs");
  const [water, setWater] = useState<string>(() => c?.lifestyle?.water || "4–7 glasses");
  const [sun, setSun] = useState<string>(() => c?.lifestyle?.sun || "Moderate");
  const [routine, setRoutine] = useState<string>(
    () => c?.lifestyle?.routine || c?.currentRoutine || "Basics"
  );
  const [dailyTime, setDailyTime] = useState<string>(() => c?.lifestyle?.time || "10 min");
  const [ingredientSensitivities, setIngredientSensitivities] = useState<string[]>(
    () => c?.ingredientSensitivities ?? []
  );
  const [saving, setSaving] = useState(false);

  const persistOnboarding = async (
    nextScreen: GlowScreenId,
    completed?: boolean
  ) => {
    setSaving(true);
    try {
      const res = await fetch("/api/auth/concerns", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          skinGoals: goals,
          age,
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
          onboardingStep: nextScreen,
          ...(completed !== undefined ? { onboardingCompleted: completed } : {}),
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        user?: PublicUser;
        error?: string;
      };
      if (res.ok && payload.user) {
        onUserUpdated(payload.user);
      } else {
        onToast(payload.error || "Could not save preferences to cloud.");
      }
    } catch {
      onToast("Network error while saving onboarding progress.");
    } finally {
      setSaving(false);
    }
    onNavigate(nextScreen);
  };

  // Compute self-reported baseline radar vertices purely from questionnaire inputs
  const radarPoints = useMemo(() => {
    const scoreToRadius = (score: number) => 18 + (Math.max(25, Math.min(95, score)) / 100) * 58;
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

  /* SCREEN 02 — SKIN GOALS */
  if (screen === 2) {
    return (
      <section data-testid="glow-screen-2" className="flex flex-col min-h-full px-6 py-6 bg-[#FAF6F0]">
        <div className="flex items-center gap-3 mb-6">
          <button
            type="button"
            onClick={() => onNavigate(c?.onboardingCompleted ? 13 : 1)}
            aria-label="Back"
            className="cursor-pointer w-9 h-9 rounded-full bg-white shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-center text-[#1C1A17]"
          >
            <IconChevronLeft />
          </button>
          <div className="flex-1 h-1.5 bg-[#FDECE5] rounded-full overflow-hidden">
            <div className="h-full bg-[#D95D39] rounded-full" style={{ width: "18%" }} />
          </div>
          <span className="text-[11px] font-semibold text-[#6E655F]">1 / 6</span>
        </div>

        <h2 className="font-glow-serif text-2xl font-semibold text-[#1C1A17] mb-1.5">
          What do you want for your skin?
        </h2>
        <p className="text-xs text-[#6E655F] mb-5">
          Select all that apply. Your personalised plan adapts around them.
        </p>

        <div className="space-y-2.5 flex-1">
          {GOALS_OPTIONS.map((goal) => {
            const active = goals.includes(goal);
            return (
              <button
                key={goal}
                type="button"
                onClick={() => toggleGoal(goal)}
                className={`cursor-pointer w-full p-3.5 rounded-2xl text-left flex items-center justify-between transition shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] border ${
                  active
                    ? "bg-[#FDECE5]/65 border-[#D95D39] text-[#1C1A17] font-semibold"
                    : "bg-white border-transparent text-[#1C1A17]"
                }`}
              >
                <span className="text-xs">{goal}</span>
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center ${
                    active ? "bg-[#D95D39] text-white" : "border border-[#EDE5DC]"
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
            disabled={saving}
            onClick={() => void persistOnboarding(3, false)}
            className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#D95D39] hover:bg-[#C04B2B] text-white font-semibold text-sm shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)] transition disabled:opacity-60"
          >
            {saving ? "Saving..." : "Continue"}
          </button>
        </div>
      </section>
    );
  }

  /* SCREEN 03 — AGE SELECTION */
  if (screen === 3) {
    return (
      <section data-testid="glow-screen-3" className="flex flex-col min-h-full px-6 py-6 bg-[#FAF6F0]">
        <div className="flex items-center gap-3 mb-6">
          <button
            type="button"
            onClick={() => onNavigate(2)}
            aria-label="Back"
            className="cursor-pointer w-9 h-9 rounded-full bg-white shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-center text-[#1C1A17]"
          >
            <IconChevronLeft />
          </button>
          <div className="flex-1 h-1.5 bg-[#FDECE5] rounded-full overflow-hidden">
            <div className="h-full bg-[#D95D39] rounded-full" style={{ width: "34%" }} />
          </div>
          <span className="text-[11px] font-semibold text-[#6E655F]">2 / 6</span>
        </div>

        <h2 className="font-glow-serif text-2xl font-semibold text-[#1C1A17] mb-1.5">
          How old are you?
        </h2>
        <p className="text-xs text-[#6E655F] mb-8">
          Skin needs evolve with age. This helps calibrate your skin insights.
        </p>

        <div className="flex-1 flex flex-col items-center justify-center">
          <div className="w-full bg-white rounded-3xl shadow-[0_8px_30px_-6px_rgba(28,26,23,0.05)] p-8 flex flex-col items-center border border-[#EDE5DC]/70">
            <span className="text-[11px] uppercase tracking-widest text-[#6E655F] font-semibold mb-4">
              Your Age
            </span>
            <div className="flex items-center gap-6 mb-6">
              <button
                type="button"
                aria-label="Decrease age"
                onClick={() => setAge((a) => Math.max(18, a - 1))}
                className="cursor-pointer w-12 h-12 rounded-2xl bg-[#FDECE5] text-[#D95D39] flex items-center justify-center active:scale-95 transition"
              >
                <IconMinus />
              </button>
              <div className="text-center min-w-[90px]">
                <span className="font-glow-serif text-6xl font-semibold text-[#1C1A17]">
                  {age}
                </span>
                <p className="text-xs text-[#6E655F] mt-1">years old</p>
              </div>
              <button
                type="button"
                aria-label="Increase age"
                onClick={() => setAge((a) => Math.min(65, a + 1))}
                className="cursor-pointer w-12 h-12 rounded-2xl bg-[#FDECE5] text-[#D95D39] flex items-center justify-center active:scale-95 transition"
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
              className="w-full accent-[#D95D39] cursor-pointer"
            />
            <div className="w-full flex justify-between text-[11px] text-[#6E655F] mt-2">
              <span>18</span>
              <span>30</span>
              <span>45</span>
              <span>65</span>
            </div>
          </div>

          <div className="mt-6 flex items-center gap-2 text-xs text-[#6E655F] bg-white/75 px-4 py-2.5 rounded-2xl">
            <IconLock className="w-3.5 h-3.5 text-[#4A8C6F] shrink-0" />
            <span>Used only to tune your skin recommendations.</span>
          </div>
        </div>

        <div className="pt-5">
          <button
            type="button"
            disabled={saving}
            onClick={() => void persistOnboarding(4, false)}
            className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#D95D39] hover:bg-[#C04B2B] text-white font-semibold text-sm shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)] transition disabled:opacity-60"
          >
            {saving ? "Saving..." : "Continue"}
          </button>
        </div>
      </section>
    );
  }

  /* SCREEN 04 — SKIN TYPE */
  if (screen === 4) {
    return (
      <section data-testid="glow-screen-4" className="flex flex-col min-h-full px-6 py-6 bg-[#FAF6F0]">
        <div className="flex items-center gap-3 mb-6">
          <button
            type="button"
            onClick={() => onNavigate(3)}
            aria-label="Back"
            className="cursor-pointer w-9 h-9 rounded-full bg-white shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-center text-[#1C1A17]"
          >
            <IconChevronLeft />
          </button>
          <div className="flex-1 h-1.5 bg-[#FDECE5] rounded-full overflow-hidden">
            <div className="h-full bg-[#D95D39] rounded-full" style={{ width: "50%" }} />
          </div>
          <span className="text-[11px] font-semibold text-[#6E655F]">3 / 6</span>
        </div>

        <h2 className="font-glow-serif text-2xl font-semibold text-[#1C1A17] mb-1.5">
          What&apos;s your skin type?
        </h2>
        <p className="text-xs text-[#6E655F] mb-6">
          Choose the one that best describes your bare skin midday.
        </p>

        <div className="grid grid-cols-2 gap-3.5 flex-1 content-start">
          {SKIN_TYPE_CARDS.map((card) => {
            const active = skinType === card.name;
            return (
              <button
                key={card.name}
                type="button"
                onClick={() => setSkinType(card.name)}
                className={`cursor-pointer p-4 rounded-3xl text-left flex flex-col justify-between h-36 transition shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] border ${
                  active
                    ? "bg-[#FDECE5]/65 border-[#D95D39]"
                    : "bg-white border-transparent"
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
                    active ? "bg-[#D95D39] text-white" : "bg-[#FAF6F0] text-[#D95D39]"
                  }`}
                >
                  <IconSkinType type={card.name} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#1C1A17]">{card.name}</p>
                  <p className="text-[11px] text-[#6E655F] leading-tight mt-0.5">
                    {card.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="pt-5">
          <button
            type="button"
            disabled={saving}
            onClick={() => void persistOnboarding(5, false)}
            className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#D95D39] hover:bg-[#C04B2B] text-white font-semibold text-sm shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)] transition disabled:opacity-60"
          >
            {saving ? "Saving..." : "Continue"}
          </button>
        </div>
      </section>
    );
  }

  /* SCREEN 05 — PRIMARY SKIN CONCERNS (UP TO 3) */
  if (screen === 5) {
    return (
      <section data-testid="glow-screen-5" className="flex flex-col min-h-full px-6 py-6 bg-[#FAF6F0]">
        <div className="flex items-center gap-3 mb-6">
          <button
            type="button"
            onClick={() => onNavigate(4)}
            aria-label="Back"
            className="cursor-pointer w-9 h-9 rounded-full bg-white shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-center text-[#1C1A17]"
          >
            <IconChevronLeft />
          </button>
          <div className="flex-1 h-1.5 bg-[#FDECE5] rounded-full overflow-hidden">
            <div className="h-full bg-[#D95D39] rounded-full" style={{ width: "67%" }} />
          </div>
          <span className="text-[11px] font-semibold text-[#6E655F]">4 / 6</span>
        </div>

        <div className="flex items-start justify-between gap-2 mb-5">
          <div>
            <h2 className="font-glow-serif text-2xl font-semibold text-[#1C1A17] mb-1">
              Primary concerns
            </h2>
            <p className="text-xs text-[#6E655F]">
              Select up to 3 areas to prioritise.
            </p>
          </div>
          <span className="shrink-0 px-3 py-1 rounded-full bg-[#FDECE5] text-[#D95D39] text-xs font-bold">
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
                className={`cursor-pointer p-3.5 rounded-2xl text-left text-xs font-medium transition shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] border ${
                  active
                    ? "bg-[#FDECE5]/65 border-[#D95D39] text-[#D95D39] font-semibold"
                    : "bg-white border-transparent text-[#1C1A17]"
                }`}
              >
                {item}
              </button>
            );
          })}
        </div>

        <div className="pt-5">
          <button
            type="button"
            disabled={saving}
            onClick={() => void persistOnboarding(6, false)}
            className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#D95D39] hover:bg-[#C04B2B] text-white font-semibold text-sm shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)] transition disabled:opacity-60"
          >
            {saving ? "Saving..." : "Continue"}
          </button>
        </div>
      </section>
    );
  }

  /* SCREEN 06 — DAILY LIFESTYLE */
  if (screen === 6) {
    return (
      <section data-testid="glow-screen-6" className="flex flex-col min-h-full px-6 py-6 bg-[#FAF6F0]">
        <div className="flex items-center gap-3 mb-6">
          <button
            type="button"
            onClick={() => onNavigate(5)}
            aria-label="Back"
            className="cursor-pointer w-9 h-9 rounded-full bg-white shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-center text-[#1C1A17]"
          >
            <IconChevronLeft />
          </button>
          <div className="flex-1 h-1.5 bg-[#FDECE5] rounded-full overflow-hidden">
            <div className="h-full bg-[#D95D39] rounded-full" style={{ width: "84%" }} />
          </div>
          <span className="text-[11px] font-semibold text-[#6E655F]">5 / 6</span>
        </div>

        <h2 className="font-glow-serif text-2xl font-semibold text-[#1C1A17] mb-1">
          Daily lifestyle
        </h2>
        <p className="text-xs text-[#6E655F] mb-5">
          Habits shape how your skin repairs, hydrates, and glows.
        </p>

        <div className="space-y-3.5 flex-1">
          <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]">
            <div className="flex items-center gap-2 mb-3">
              <IconMoon className="w-4 h-4 text-[#D95D39]" />
              <span className="text-xs font-semibold text-[#1C1A17]">Sleep duration</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(["< 6 hrs", "6–8 hrs", "8+ hrs"] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSleep(opt)}
                  className={`cursor-pointer py-2 rounded-xl text-xs transition border ${
                    sleep === opt
                      ? "font-semibold bg-[#FDECE5] text-[#D95D39] border-[#D95D39]/40"
                      : "font-medium bg-[#FAF6F0] text-[#6E655F] border-transparent"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]">
            <div className="flex items-center gap-2 mb-3">
              <IconDroplets className="w-4 h-4 text-[#D95D39]" />
              <span className="text-xs font-semibold text-[#1C1A17]">Daily water intake</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(["< 4 glasses", "4–7 glasses", "8+ glasses"] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setWater(opt)}
                  className={`cursor-pointer py-2 rounded-xl text-xs transition border ${
                    water === opt
                      ? "font-semibold bg-[#FDECE5] text-[#D95D39] border-[#D95D39]/40"
                      : "font-medium bg-[#FAF6F0] text-[#6E655F] border-transparent"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]">
            <div className="flex items-center gap-2 mb-3">
              <IconSun className="w-4 h-4 text-[#D95D39]" />
              <span className="text-xs font-semibold text-[#1C1A17]">Sun exposure</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(["Low", "Moderate", "High"] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSun(opt)}
                  className={`cursor-pointer py-2 rounded-xl text-xs transition border ${
                    sun === opt
                      ? "font-semibold bg-[#FDECE5] text-[#D95D39] border-[#D95D39]/40"
                      : "font-medium bg-[#FAF6F0] text-[#6E655F] border-transparent"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white rounded-2xl p-3.5 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]">
              <div className="flex items-center gap-1.5 mb-2">
                <IconSparkles className="w-3.5 h-3.5 text-[#D95D39]" />
                <span className="text-[11px] font-semibold text-[#1C1A17]">
                  Current routine
                </span>
              </div>
              <select
                aria-label="Current skincare routine"
                value={routine}
                onChange={(e) => setRoutine(e.target.value)}
                className="w-full text-xs bg-[#FAF6F0] rounded-xl px-2.5 py-2 font-medium text-[#1C1A17] outline-none"
              >
                <option value="Minimal">Minimal</option>
                <option value="Basics">Basics</option>
                <option value="Full routine">Full routine</option>
              </select>
            </div>
            <div className="bg-white rounded-2xl p-3.5 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]">
              <div className="flex items-center gap-1.5 mb-2">
                <IconClock className="w-3.5 h-3.5 text-[#D95D39]" />
                <span className="text-[11px] font-semibold text-[#1C1A17]">Daily time</span>
              </div>
              <select
                aria-label="Daily available skincare time"
                value={dailyTime}
                onChange={(e) => setDailyTime(e.target.value)}
                className="w-full text-xs bg-[#FAF6F0] rounded-xl px-2.5 py-2 font-medium text-[#1C1A17] outline-none"
              >
                <option value="5 min">5 min</option>
                <option value="10 min">10 min</option>
                <option value="15+ min">15+ min</option>
              </select>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-3.5 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]">
            <span className="text-[11px] font-semibold text-[#1C1A17] block mb-2">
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
                        prev.includes(ing) ? prev.filter((x) => x !== ing) : [...prev, ing]
                      )
                    }
                    className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium border ${
                      picked
                        ? "bg-[#E07A5F]/15 border-[#D95D39] text-[#C04B2B]"
                        : "bg-[#FAF6F0] border-transparent text-[#6E655F]"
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
            disabled={saving}
            onClick={() => void persistOnboarding(7, true)}
            className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#D95D39] hover:bg-[#C04B2B] text-white font-semibold text-sm shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)] transition disabled:opacity-60"
          >
            {saving ? "Saving Profile..." : "View My Profile Preview"}
          </button>
        </div>
      </section>
    );
  }

  /* SCREEN 07 — PERSONALISED SKIN PROFILE PREVIEW */
  if (screen === 7) {
    const polygonStr = radarPoints.map((p) => `${p.x},${p.y}`).join(" ");
    const chips = Array.from(new Set([...goals.slice(0, 3), ...concerns]));

    return (
      <section data-testid="glow-screen-7" className="flex flex-col min-h-full px-6 py-6 bg-[#FAF6F0]">
        <div className="flex items-center gap-3 mb-5">
          <button
            type="button"
            onClick={() => onNavigate(6)}
            aria-label="Back"
            className="cursor-pointer w-9 h-9 rounded-full bg-white shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-center text-[#1C1A17]"
          >
            <IconChevronLeft />
          </button>
          <div className="flex-1 h-1.5 bg-[#FDECE5] rounded-full overflow-hidden">
            <div className="h-full bg-[#D95D39] rounded-full" style={{ width: "100%" }} />
          </div>
          <span className="text-[11px] font-semibold text-[#4A8C6F]">Done</span>
        </div>

        <h2 className="font-glow-serif text-2xl font-semibold text-[#1C1A17] mb-1">
          Your skin profile
        </h2>
        <p className="text-xs text-[#6E655F] mb-4">
          Self-reported baseline built from your saved answers.
        </p>

        <div className="flex-1 space-y-3.5">
          <div className="bg-white rounded-3xl p-4 shadow-[0_8px_30px_-6px_rgba(28,26,23,0.05)] flex flex-col items-center">
            <svg viewBox="0 0 220 190" className="w-48 h-44" role="img" aria-label="Self-reported skin profile chart">
              <polygon points="110,25 178,64 178,136 110,175 42,136 42,64" fill="#FAF6F0" stroke="#EDE5DC" strokeWidth="1" />
              <polygon points="110,50 156,76 156,124 110,150 64,124 64,76" fill="none" stroke="#EDE5DC" strokeWidth="1" />
              <polygon points="110,75 133,88 133,112 110,125 87,112 87,88" fill="none" stroke="#EDE5DC" strokeWidth="1" />
              <polygon
                points={polygonStr}
                fill="#D95D39"
                fillOpacity="0.18"
                stroke="#D95D39"
                strokeWidth="2"
              />
              {radarPoints.map((pt, i) => (
                <circle key={i} cx={pt.x} cy={pt.y} r="3" fill="#D95D39" />
              ))}
              <text x="110" y="16" textAnchor="middle" fontSize="9" fill="#6E655F" fontWeight="600">
                Hydration
              </text>
              <text x="184" y="64" textAnchor="start" fontSize="9" fill="#6E655F" fontWeight="600">
                Clarity
              </text>
              <text x="184" y="140" textAnchor="start" fontSize="9" fill="#6E655F" fontWeight="600">
                Glow
              </text>
              <text x="110" y="186" textAnchor="middle" fontSize="9" fill="#6E655F" fontWeight="600">
                Texture
              </text>
              <text x="36" y="140" textAnchor="end" fontSize="9" fill="#6E655F" fontWeight="600">
                Balance
              </text>
              <text x="36" y="64" textAnchor="end" fontSize="9" fill="#6E655F" fontWeight="600">
                Protection
              </text>
            </svg>
            <div className="w-full grid grid-cols-2 gap-2.5 mt-2 pt-3 border-t border-[#EDE5DC]/60 text-xs">
              <div>
                <span className="text-[#6E655F]">Skin Type</span>
                <p className="font-semibold text-[#1C1A17]">{skinType}</p>
              </div>
              <div>
                <span className="text-[#6E655F]">Age</span>
                <p className="font-semibold text-[#1C1A17]">{age} yrs</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] space-y-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6E655F]">
              Goals &amp; Concerns
            </span>
            <div className="flex flex-wrap gap-1.5">
              {chips.map((ch) => (
                <span
                  key={ch}
                  className="px-2.5 py-1 rounded-full bg-[#FDECE5] text-[#D95D39] text-[11px] font-medium"
                >
                  {ch}
                </span>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-between text-xs">
            <div>
              <span className="text-[#6E655F]">Sleep</span>
              <p className="font-semibold">{sleep}</p>
            </div>
            <div>
              <span className="text-[#6E655F]">Water</span>
              <p className="font-semibold">{water}</p>
            </div>
            <div>
              <span className="text-[#6E655F]">Sun</span>
              <p className="font-semibold">{sun}</p>
            </div>
            <div>
              <span className="text-[#6E655F]">Time</span>
              <p className="font-semibold">{dailyTime}</p>
            </div>
          </div>
        </div>

        <div className="pt-5 space-y-2">
          <button
            type="button"
            onClick={() => onNavigate(8)}
            className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#D95D39] hover:bg-[#C04B2B] text-white font-semibold text-sm shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)] transition"
          >
            See How It Works
          </button>
          <button
            type="button"
            onClick={() => onNavigate(13)}
            className="cursor-pointer w-full py-2 text-xs font-semibold text-[#6E655F] hover:text-[#1C1A17]"
          >
            Go directly to Dashboard
          </button>
        </div>
      </section>
    );
  }

  /* SCREEN 08 — HOW GLOWAI4U WORKS */
  if (screen === 8) {
    return (
      <section data-testid="glow-screen-8" className="flex flex-col min-h-full px-6 py-6 bg-[#FAF6F0]">
        <div className="flex items-center justify-between mb-6">
          <button
            type="button"
            onClick={() => onNavigate(7)}
            aria-label="Back"
            className="cursor-pointer w-9 h-9 rounded-full bg-white shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-center text-[#1C1A17]"
          >
            <IconChevronLeft />
          </button>
          <span className="text-xs font-semibold text-[#D95D39]">How it works</span>
          <div className="w-9" />
        </div>

        <h2 className="font-glow-serif text-2xl font-semibold text-[#1C1A17] mb-1">
          Four calm steps to clearer skin
        </h2>
        <p className="text-xs text-[#6E655F] mb-6">
          Simple, private, and designed around consistency.
        </p>

        <div className="space-y-3 flex-1">
          <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#FDECE5] text-[#D95D39] flex items-center justify-center shrink-0">
              <IconCamera />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#1C1A17]">1. Capture your face</h3>
              <p className="text-xs text-[#6E655F] mt-0.5 leading-relaxed">
                Take one guided selfie in natural daylight — no filters or makeup needed.
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#FDECE5] text-[#D95D39] flex items-center justify-center shrink-0">
              <IconScanFace />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#1C1A17]">2. AI analyses visible traits</h3>
              <p className="text-xs text-[#6E655F] mt-0.5 leading-relaxed">
                OpenCV landmarks &amp; Gemini inspect hydration cues, pores, texture, tone, and clarity.
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#FDECE5] text-[#D95D39] flex items-center justify-center shrink-0">
              <IconSparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#1C1A17]">3. Personalised insights</h3>
              <p className="text-xs text-[#6E655F] mt-0.5 leading-relaxed">
                Receive a clean morning &amp; evening routine matched to your skin profile.
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#E8F3EE] text-[#4A8C6F] flex items-center justify-center shrink-0">
              <IconTrendingUp />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#1C1A17]">4. Track your progress</h3>
              <p className="text-xs text-[#6E655F] mt-0.5 leading-relaxed">
                Rescan over time to compare changes under consistent daylight.
              </p>
            </div>
          </div>
        </div>

        <div className="pt-5">
          <button
            type="button"
            onClick={() => onNavigate(9)}
            className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#D95D39] hover:bg-[#C04B2B] text-white font-semibold text-sm shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)] transition"
          >
            Next: Photo Guide
          </button>
        </div>
      </section>
    );
  }

  /* SCREEN 09 — SCAN PREPARATION */
  if (screen === 9) {
    const prepItems = [
      "Face a window or soft natural light",
      "Remove glasses if possible",
      "Keep hair away from your face",
      "Avoid camera filters or beauty mode",
      "Keep the camera steady at eye level",
    ];
    return (
      <section data-testid="glow-screen-9" className="flex flex-col min-h-full px-6 py-6 bg-[#FAF6F0]">
        <div className="flex items-center justify-between mb-6">
          <button
            type="button"
            onClick={() => onNavigate(8)}
            aria-label="Back"
            className="cursor-pointer w-9 h-9 rounded-full bg-white shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-center text-[#1C1A17]"
          >
            <IconChevronLeft />
          </button>
          <span className="text-xs font-semibold text-[#D95D39]">Scan prep</span>
          <div className="w-9" />
        </div>

        <h2 className="font-glow-serif text-2xl font-semibold text-[#1C1A17] mb-1">
          For the best accuracy
        </h2>
        <p className="text-xs text-[#6E655F] mb-5">
          A quick checklist before we open the camera.
        </p>

        <div className="bg-white rounded-3xl p-5 shadow-[0_8px_30px_-6px_rgba(28,26,23,0.05)] space-y-4 flex-1">
          {prepItems.map((txt, idx) => (
            <div key={txt} className="flex items-center gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-[#FDECE5] text-[#D95D39] flex items-center justify-center shrink-0 text-xs font-bold">
                0{idx + 1}
              </div>
              <span className="text-sm font-medium text-[#1C1A17]">{txt}</span>
            </div>
          ))}

          <div className="mt-4 p-3.5 rounded-2xl bg-[#FAF6F0] text-xs text-[#6E655F] flex items-start gap-2.5">
            <IconInfo className="w-4 h-4 text-[#D95D39] shrink-0 mt-0.5" />
            <span>
              Even lighting improves image-quality scoring and helps avoid
              shadow-related misreadings.
            </span>
          </div>
        </div>

        <div className="pt-5">
          <button
            type="button"
            onClick={() => onNavigate(10)}
            className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#D95D39] hover:bg-[#C04B2B] text-white font-semibold text-sm shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)] transition"
          >
            Prepare My Skin Scan
          </button>
        </div>
      </section>
    );
  }

  /* SCREEN 10 — PRIVACY AND CONSENT */
  return (
    <section data-testid="glow-screen-10" className="flex flex-col min-h-full px-6 py-6 bg-[#FAF6F0]">
      <div className="flex items-center justify-between mb-5">
        <button
          type="button"
          onClick={() => onNavigate(9)}
          aria-label="Back"
          className="cursor-pointer w-9 h-9 rounded-full bg-white shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-center text-[#1C1A17]"
        >
          <IconChevronLeft />
        </button>
        <span className="text-xs font-semibold text-[#D95D39]">Privacy</span>
        <div className="w-9" />
      </div>

      <div className="w-12 h-12 rounded-2xl bg-[#FDECE5] text-[#D95D39] flex items-center justify-center mb-4">
        <IconShieldCheck />
      </div>
      <h2 className="font-glow-serif text-2xl font-semibold text-[#1C1A17] mb-1">
        Before you scan
      </h2>
      <p className="text-xs text-[#6E655F] mb-5">
        Clear, honest details on how your photograph is handled.
      </p>

      <div className="bg-white rounded-3xl p-5 shadow-[0_8px_30px_-6px_rgba(28,26,23,0.05)] space-y-4 text-xs text-[#1C1A17] leading-relaxed flex-1">
        <div className="flex items-start gap-3">
          <IconCamera className="w-4 h-4 text-[#D95D39] shrink-0 mt-0.5" />
          <p>
            <strong className="block mb-0.5">Photo processing</strong>
            We capture one photograph solely to evaluate visible skin characteristics.
          </p>
        </div>
        <div className="flex items-start gap-3">
          <IconCpu className="w-4 h-4 text-[#D95D39] shrink-0 mt-0.5" />
          <p>
            <strong className="block mb-0.5">How AI analysis works</strong>
            Your image is securely transmitted to our authenticated OpenCV + Gemini pipeline and returned as structured skincare insights.
          </p>
        </div>
        <div className="flex items-start gap-3">
          <IconTrash2 className="w-4 h-4 text-[#D95D39] shrink-0 mt-0.5" />
          <p>
            <strong className="block mb-0.5">Control &amp; deletion</strong>
            You can view or permanently delete any saved scan or report from History at any time.
          </p>
        </div>
        <div className="p-3.5 rounded-2xl bg-[#FDECE5]/65 text-[#1C1A17] flex items-start gap-2.5 border border-[#FCD5C5]">
          <IconInfo className="w-4 h-4 text-[#E07A5F] shrink-0 mt-0.5" />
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
          onClick={() => onNavigate(11)}
          className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#D95D39] hover:bg-[#C04B2B] text-white font-semibold text-sm shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)] transition flex items-center justify-center gap-2"
        >
          <IconCheckCircle className="w-4 h-4" />
          <span>I Agree &amp; Start Scan</span>
        </button>
        <p className="text-center text-[11px] text-[#6E655F]">
          Zero biometric face-recognition resale. Credits apply only on successful completion.
        </p>
      </div>
    </section>
  );
}
