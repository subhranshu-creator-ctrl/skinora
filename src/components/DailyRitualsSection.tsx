"use client";

import { useState } from "react";
import { HAIR_ROUTINE_COLUMNS, SKIN_ROUTINE_COLUMNS } from "@/data/alba";

export function DailyRitualsSection() {
  const [activeTab, setActiveTab] = useState<"skin" | "hair">("skin");
  const columns =
    activeTab === "skin" ? SKIN_ROUTINE_COLUMNS : HAIR_ROUTINE_COLUMNS;

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      setActiveTab((prev) => (prev === "skin" ? "hair" : "skin"));
    }
  };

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

        {/* Active Routine Timeline */}
        <div
          id="routine-tabpanel"
          role="tabpanel"
          aria-labelledby={
            activeTab === "skin" ? "routine-tab-skin" : "routine-tab-hair"
          }
          className="grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-12 pt-8 border-t border-outline-variant/60"
        >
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
      </div>
    </section>
  );
}
