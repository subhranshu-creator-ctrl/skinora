"use client";

import { useState } from "react";
import { HAIR_ROUTINE_COLUMNS, SKIN_ROUTINE_COLUMNS } from "@/data/alba";
import { requestRecommendations } from "@/lib/ai/client";
import type {
  CareProfileInput,
  RecommendationsResult,
  StructuredAnalysisResult,
} from "@/lib/ai/types";

interface DailyRitualsSectionProps {
  profile: CareProfileInput;
  skinAnalysis: StructuredAnalysisResult | null;
  hairAnalysis: StructuredAnalysisResult | null;
  recommendations: RecommendationsResult | null;
  onProfileChange: (patch: Partial<CareProfileInput>) => void;
  onRecommendationsGenerated: (result: RecommendationsResult) => void;
}

export function DailyRitualsSection({
  profile,
  skinAnalysis,
  hairAnalysis,
  recommendations,
  onProfileChange,
  onRecommendationsGenerated,
}: DailyRitualsSectionProps) {
  const [activeTab, setActiveTab] = useState<"skin" | "hair">("skin");
  const [concernsText, setConcernsText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      setActiveTab((prev) => (prev === "skin" ? "hair" : "skin"));
    }
  };

  const handleGenerate = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsLoading(true);
    setErrorMsg("");

    try {
      const parsedConcerns = concernsText
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);

      const mergedProfile: CareProfileInput = {
        ...profile,
        concerns: parsedConcerns.length
          ? parsedConcerns
          : profile.concerns ?? [],
      };

      const result = await requestRecommendations({
        profile: mergedProfile,
        previousSkinSummary: skinAnalysis?.summary,
        previousHairSummary: hairAnalysis?.summary,
      });

      onRecommendationsGenerated(result);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to generate personalised routines right now."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const columns =
    activeTab === "skin" ? SKIN_ROUTINE_COLUMNS : HAIR_ROUTINE_COLUMNS;

  return (
    <section
      aria-label="Personalised Routines"
      className="w-full bg-surface text-on-surface"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 flex flex-col gap-14">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-8">
          <div className="flex flex-col gap-3 max-w-[46ch]">
            <span className="font-label text-label-sm uppercase text-on-surface-variant">
              05 / DAILY RITUALS
            </span>
            <h2 className="font-display text-headline-lg lg:text-display-lg text-on-surface text-balance">
              Care That Fits Your Everyday.
            </h2>
            <p className="font-body text-body-lg text-on-surface-variant text-pretty">
              Discover personalised routines designed around your skin and hair
              needs.
            </p>
          </div>

          {/* Routine Filter Toggle */}
          <div
            role="tablist"
            aria-label="Routine type"
            onKeyDown={handleTabKeyDown}
            className="inline-flex items-center p-1 rounded-full border border-outline-variant bg-surface-container-low self-start"
          >
            <button
              id="routine-tab-skin"
              type="button"
              role="tab"
              aria-selected={activeTab === "skin"}
              aria-controls="routine-tabpanel"
              onClick={() => setActiveTab("skin")}
              className={`cursor-pointer px-5 py-2 rounded-full font-body text-label-md transition-colors duration-[220ms] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99] ${
                activeTab === "skin"
                  ? "bg-primary text-on-primary"
                  : "text-on-surface hover:bg-surface-container"
              }`}
            >
              Skin Routine
            </button>
            <button
              id="routine-tab-hair"
              type="button"
              role="tab"
              aria-selected={activeTab === "hair"}
              aria-controls="routine-tabpanel"
              onClick={() => setActiveTab("hair")}
              className={`cursor-pointer px-5 py-2 rounded-full font-body text-label-md transition-colors duration-[220ms] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99] ${
                activeTab === "hair"
                  ? "bg-primary text-on-primary"
                  : "text-on-surface hover:bg-surface-container"
              }`}
            >
              Hair Routine
            </button>
          </div>
        </div>

        {/* Personalised Recommendation Inputs */}
        <form
          onSubmit={handleGenerate}
          className="rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-6 lg:p-8 flex flex-col gap-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-outline-variant/60 pb-4">
            <span className="font-label text-label-sm uppercase text-on-surface-variant">
              Personalise Recommendations &amp; Routines
            </span>
            <span className="font-label text-mono-xs uppercase text-on-surface-variant">
              {skinAnalysis || hairAnalysis
                ? "Includes Your Latest Analysis"
                : "Tailored via Gemini AI"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="rec-concerns"
                className="font-label text-mono-xs uppercase text-on-surface-variant"
              >
                Concerns
              </label>
              <input
                id="rec-concerns"
                type="text"
                value={concernsText}
                onChange={(e) => setConcernsText(e.target.value)}
                placeholder="dryness, frizz, sensitivity"
                className="rounded-md border border-outline-variant bg-surface px-3 py-2 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="rec-environment"
                className="font-label text-mono-xs uppercase text-on-surface-variant"
              >
                Environment
              </label>
              <input
                id="rec-environment"
                type="text"
                value={profile.environment ?? ""}
                onChange={(e) =>
                  onProfileChange({ environment: e.target.value || undefined })
                }
                placeholder="humid city, dry indoor AC"
                className="rounded-md border border-outline-variant bg-surface px-3 py-2 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="rec-lifestyle"
                className="font-label text-mono-xs uppercase text-on-surface-variant"
              >
                Lifestyle
              </label>
              <input
                id="rec-lifestyle"
                type="text"
                value={profile.lifestyle ?? ""}
                onChange={(e) =>
                  onProfileChange({ lifestyle: e.target.value || undefined })
                }
                placeholder="daily gym, outdoor commute"
                className="rounded-md border border-outline-variant bg-surface px-3 py-2 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="rec-preferences"
                className="font-label text-mono-xs uppercase text-on-surface-variant"
              >
                Preferences
              </label>
              <input
                id="rec-preferences"
                type="text"
                value={profile.preferences ?? ""}
                onChange={(e) =>
                  onProfileChange({ preferences: e.target.value || undefined })
                }
                placeholder="fragrance-free, 3 steps max"
                className="rounded-md border border-outline-variant bg-surface px-3 py-2 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={isLoading}
                className="w-full cursor-pointer rounded-full bg-primary text-on-primary px-5 py-2.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? "Generating..." : "Generate Routines"}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-md border border-[#8E2A2A]/35 bg-surface px-4 py-3 flex items-center justify-between gap-4"
            >
              <p className="font-body text-body-md text-[#8E2A2A]">{errorMsg}</p>
              <button
                type="submit"
                className="cursor-pointer shrink-0 font-label text-mono-xs uppercase underline underline-offset-4 text-on-surface"
              >
                Retry
              </button>
            </div>
          )}
        </form>

        {/* Active Routine Timeline (Live Gemini Routines or Default Preview) */}
        <div
          id="routine-tabpanel"
          role="tabpanel"
          aria-labelledby={
            activeTab === "skin" ? "routine-tab-skin" : "routine-tab-hair"
          }
          className="flex flex-col gap-10"
        >
          {recommendations ? (
            <>
              {activeTab === "skin" ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-12 pt-8 border-t border-outline-variant/60">
                  {[
                    {
                      eyebrow: "01 — Morning Skincare",
                      title: "Protect & Hydrate",
                      items: recommendations.morningSkincareRoutine,
                    },
                    {
                      eyebrow: "02 — Night Skincare",
                      title: "Restore & Replenish",
                      items: recommendations.nightSkincareRoutine,
                    },
                    {
                      eyebrow: "03 — Weekly Skincare",
                      title: "Refine & Reset",
                      items: recommendations.weeklySkincareRoutine,
                    },
                  ].map((col) => (
                    <div key={col.eyebrow} className="flex flex-col gap-5">
                      <span className="font-label text-label-sm uppercase text-on-surface-variant">
                        {col.eyebrow}
                      </span>
                      <h3 className="font-display text-headline-md text-on-surface">
                        {col.title}
                      </h3>
                      <ol className="flex flex-col gap-4 pt-2 border-t border-outline-variant/40">
                        {col.items.map((item, index) => (
                          <li key={`${item.step}-${index}`} className="flex flex-col gap-1">
                            <span className="font-body text-label-md text-on-surface">
                              0{index + 1} · {item.step} ({item.productType})
                            </span>
                            <span className="font-body text-body-md text-on-surface-variant">
                              {item.usageInstructions}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="pt-8 border-t border-outline-variant/60 flex flex-col gap-6">
                  <span className="font-label text-label-sm uppercase text-on-surface-variant">
                    Personalised Hair-Care Routine
                  </span>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                    {recommendations.hairCareRoutine.map((item, index) => (
                      <div
                        key={`${item.step}-${index}`}
                        className="rounded-lg border border-outline-variant/70 bg-surface-container-lowest p-6 flex flex-col gap-2"
                      >
                        <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                          Step 0{index + 1} · {item.productType}
                        </span>
                        <h3 className="font-display text-headline-md text-on-surface">
                          {item.step}
                        </h3>
                        <p className="font-body text-body-md text-on-surface-variant">
                          {item.usageInstructions}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Ingredient Explanations & Precautions */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-8 border-t border-outline-variant/60">
                <div className="lg:col-span-8 flex flex-col gap-4">
                  <span className="font-label text-label-sm uppercase text-on-surface-variant">
                    Ingredient Explanations
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {recommendations.ingredientExplanations.map((ing) => (
                      <div
                        key={ing.ingredient}
                        className="rounded-lg border border-outline-variant/70 bg-surface-container-lowest p-4 flex flex-col gap-1.5"
                      >
                        <span className="font-body text-label-md text-on-surface">
                          {ing.ingredient}
                        </span>
                        <p className="font-body text-body-md text-on-surface-variant">
                          {ing.benefit}
                        </p>
                        <span className="font-label text-mono-xs text-on-surface-variant">
                          Best for: {ing.suitableFor}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="lg:col-span-4 rounded-lg border border-outline-variant/70 bg-surface-container-low p-6 flex flex-col gap-3">
                  <span className="font-label text-label-sm uppercase text-on-surface-variant">
                    Precautions &amp; Lifestyle
                  </span>
                  <ul className="flex flex-col gap-2 font-body text-body-md text-on-surface-variant">
                    {recommendations.precautions.map((p) => (
                      <li key={p}>• {p}</li>
                    ))}
                    {recommendations.lifestyleTips.map((tip) => (
                      <li key={tip}>• {tip}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-12 pt-8 border-t border-outline-variant/60">
              {columns.map((column) => (
                <div key={column.eyebrow} className="flex flex-col gap-5">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-sm uppercase text-on-surface-variant">
                      {column.eyebrow}
                    </span>
                    <span className="font-label text-mono-xs uppercase text-on-surface-variant tabular-nums">
                      {column.time}
                    </span>
                  </div>
                  <h3 className="font-display text-headline-md text-on-surface">
                    {column.title}
                  </h3>
                  <ol className="flex flex-col gap-3.5 pt-2 border-t border-outline-variant/40">
                    {column.steps.map((step, index) => (
                      <li
                        key={step}
                        className="flex items-baseline gap-3 font-body text-body-md text-on-surface-variant"
                      >
                        <span className="font-label text-mono-xs text-on-surface">
                          0{index + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
