"use client";

import Image from "next/image";
import { useState } from "react";
import {
  ANALYSIS_DATES,
  COMPARISON_DATA,
  type AnalysisDate,
} from "@/data/alba";

export function VisualComparisonSection() {
  const [activeMode, setActiveMode] = useState<"skin" | "hair">("skin");
  const [selectedDate, setSelectedDate] = useState<AnalysisDate>("Dec 05");

  const modeData = COMPARISON_DATA[activeMode];
  const snapshot = modeData.snapshots[selectedDate];

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      setActiveMode((prev) => (prev === "skin" ? "hair" : "skin"));
    }
  };

  return (
    <section
      aria-label="Visual History and Comparison"
      className="w-full bg-surface-container text-on-surface"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 flex flex-col gap-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-8">
          <div className="flex flex-col gap-3 max-w-[46ch]">
            <span className="font-label text-label-sm uppercase text-on-surface-variant">
              06 / VISUAL CONTINUITY
            </span>
            <h2 className="font-display text-headline-lg lg:text-display-lg text-on-surface text-balance">
              See Your Journey Unfold.
            </h2>
            <p className="font-body text-body-lg text-on-surface-variant text-pretty">
              Keep track of your personal care journey through visual history
              and progress insights.
            </p>
          </div>

          {/* Skin / Hair Image Comparison Toggle */}
          <div
            role="tablist"
            aria-label="Comparison category"
            onKeyDown={handleTabKeyDown}
            className="inline-flex items-center p-1 rounded-full border border-outline-variant bg-surface self-start"
          >
            <button
              id="compare-tab-skin"
              type="button"
              role="tab"
              aria-selected={activeMode === "skin"}
              aria-controls="compare-tabpanel"
              onClick={() => setActiveMode("skin")}
              className={`cursor-pointer px-5 py-2 rounded-full font-body text-label-md transition-colors duration-[220ms] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99] ${
                activeMode === "skin"
                  ? "bg-primary text-on-primary"
                  : "text-on-surface hover:bg-surface-container-low"
              }`}
            >
              Skin Comparison
            </button>
            <button
              id="compare-tab-hair"
              type="button"
              role="tab"
              aria-selected={activeMode === "hair"}
              aria-controls="compare-tabpanel"
              onClick={() => setActiveMode("hair")}
              className={`cursor-pointer px-5 py-2 rounded-full font-body text-label-md transition-colors duration-[220ms] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99] ${
                activeMode === "hair"
                  ? "bg-primary text-on-primary"
                  : "text-on-surface hover:bg-surface-container-low"
              }`}
            >
              Hair Comparison
            </button>
          </div>
        </div>

        {/* Visual Comparison Interface */}
        <div
          id="compare-tabpanel"
          role="tabpanel"
          aria-labelledby={
            activeMode === "skin" ? "compare-tab-skin" : "compare-tab-hair"
          }
          className="bg-surface-container-lowest border border-outline-variant/80 rounded-lg p-6 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start"
        >
          {/* Left: Side-by-Side Image Comparison */}
          <div className="lg:col-span-7 flex flex-col gap-5">
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <div className="aspect-[4/5] rounded-lg overflow-hidden bg-surface-container relative">
                  <Image
                    src={modeData.beforeSrc}
                    alt={modeData.beforeAlt}
                    fill
                    sizes="(max-width: 1024px) 48vw, 28vw"
                    className="object-cover opacity-90"
                  />
                  <span className="absolute bottom-3 left-3 bg-surface/90 px-3 py-1 rounded-full font-label text-mono-xs uppercase text-on-surface">
                    Week 01 · Oct 12
                  </span>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <div className="aspect-[4/5] rounded-lg overflow-hidden bg-surface-container relative">
                  <Image
                    src={modeData.afterSrc}
                    alt={modeData.afterAlt}
                    fill
                    sizes="(max-width: 1024px) 48vw, 28vw"
                    className="object-cover"
                  />
                  <span className="absolute bottom-3 left-3 bg-primary text-on-primary px-3 py-1 rounded-full font-label text-mono-xs uppercase">
                    {snapshot.afterBadge}
                  </span>
                </div>
              </div>
            </div>

            {/* Interactive Historical Timeline Selector */}
            <div className="pt-4 border-t border-outline-variant/60 flex flex-wrap items-center justify-between gap-2">
              <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                Analysis History
              </span>
              <div
                role="group"
                aria-label="Analysis history dates"
                className="flex items-center gap-4 font-label text-mono-xs tabular-nums"
              >
                {ANALYSIS_DATES.map((date) => {
                  const isSelected = selectedDate === date;
                  return (
                    <button
                      key={date}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedDate(date)}
                      className={`cursor-pointer transition-colors duration-[200ms] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary ${
                        isSelected
                          ? "text-on-surface font-medium underline underline-offset-4"
                          : "text-on-surface-variant hover:text-on-surface"
                      }`}
                    >
                      {date}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Progress Indicators & Personal Notes */}
          <div className="lg:col-span-5 flex flex-col gap-7" aria-live="polite">
            <div className="flex flex-col gap-2">
              <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                {snapshot.label}
              </span>
              <h3 className="font-display text-headline-md text-on-surface">
                {snapshot.title}
              </h3>
              <p className="font-body text-body-md text-on-surface-variant text-pretty">
                {snapshot.description}
              </p>
            </div>

            <div className="flex flex-col gap-4 pt-4 border-t border-outline-variant/60">
              <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                Progress Indicators
              </span>
              {snapshot.metrics.map((metric) => (
                <div
                  key={metric.label}
                  className="flex items-center justify-between"
                >
                  <span className="font-body text-body-md text-on-surface">
                    {metric.label}
                  </span>
                  <span className="font-label text-label-sm text-on-surface tabular-nums">
                    {metric.value}
                  </span>
                </div>
              ))}
            </div>

            <div className="p-5 rounded-lg bg-surface border border-outline-variant/60 flex flex-col gap-2">
              <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                Personal Notes · {snapshot.noteDate}
              </span>
              <p className="font-body text-body-md text-on-surface italic">
                {snapshot.note}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
