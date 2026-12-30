"use client";

import { useState } from "react";
import { Interactive3DCard } from "@/components/Interactive3DCard";
import { ScrollHairline, ScrollRevealBlock } from "@/components/ScrollRevealBlock";
import { ScrollRevealText } from "@/components/ScrollRevealText";
import { HAIR_ROUTINE_COLUMNS, SKIN_ROUTINE_COLUMNS } from "@/data/glowai4u";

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
      id="rituals"
      aria-label="Personalised Routines"
      className="scroll-mt-20 w-full bg-surface text-on-surface"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 flex flex-col gap-14">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-8">
          <div className="flex flex-col gap-3 max-w-[46ch]">
            <ScrollRevealBlock offsetY={8}>
              <span className="font-label text-label-sm uppercase text-on-surface-variant">
                03 / DAILY RITUALS
              </span>
            </ScrollRevealBlock>
            <ScrollRevealText
              as="h2"
              text="Care That Fits Your Everyday."
              tone="light-primary"
              startRatio={0.9}
              endRatio={0.48}
              className="font-display text-headline-lg lg:text-display-lg text-on-surface text-balance"
            />
            <ScrollRevealText
              as="p"
              text="Discover personalised routines designed around your skin and hair needs."
              tone="light-secondary"
              startRatio={0.86}
              endRatio={0.38}
              spread={0.28}
              className="font-body text-body-lg text-on-surface-variant text-pretty"
            />
          </div>

          {/* Routine Filter Toggle */}
          <ScrollRevealBlock delayMs={100} offsetY={10} className="self-start">
            <div
              role="tablist"
              aria-label="Routine type"
              onKeyDown={handleTabKeyDown}
              className="inline-flex items-center p-1 rounded-full border border-outline-variant bg-surface-container-low"
            >
              <button
                id="routine-tab-skin"
                type="button"
                role="tab"
                aria-selected={activeTab === "skin"}
                aria-controls="routine-tabpanel"
                onClick={() => setActiveTab("skin")}
                className={`btn-3d-tactile cursor-pointer px-5 py-2 rounded-full font-body text-label-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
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
                className={`btn-3d-tactile cursor-pointer px-5 py-2 rounded-full font-body text-label-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                  activeTab === "hair"
                    ? "bg-primary text-on-primary"
                    : "text-on-surface hover:bg-surface-container"
                }`}
              >
                Hair Routine
              </button>
            </div>
          </ScrollRevealBlock>
        </div>

        {/* Active Routine Timeline */}
        <div className="relative pt-8">
          <ScrollHairline className="absolute top-0 left-0 right-0 h-px bg-outline-variant/60" />
          <div
            id="routine-tabpanel"
            role="tabpanel"
            aria-labelledby={
              activeTab === "skin" ? "routine-tab-skin" : "routine-tab-hair"
            }
            className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 [perspective:1400px]"
          >
            {columns.map((column, idx) => (
              <ScrollRevealBlock
                key={column.eyebrow}
                delayMs={idx * 90}
                offsetY={14}
                className="h-full flex"
              >
                <Interactive3DCard
                  tone="light"
                  intensity="standard"
                  className="w-full rounded-2xl bg-[#EDE5D8]/70 border border-[#C5A477]/55 p-6 sm:p-7 flex flex-col gap-5 shadow-[0_18px_42px_-16px_rgba(145,121,88,0.20)] hover:border-[#C5A477]"
                >
                  <div className="relative z-20 flex items-center justify-between">
                    <span className="font-label text-label-sm uppercase text-[#7A6448]">
                      {column.eyebrow}
                    </span>
                    <span className="font-label text-mono-xs uppercase text-on-surface-variant tabular-nums">
                      {column.time}
                    </span>
                  </div>
                  <h3 className="relative z-20 font-display text-headline-md text-on-surface">
                    {column.title}
                  </h3>
                  <ol className="relative z-20 flex flex-col gap-3.5 pt-3 border-t border-[#C5A477]/40">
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
                </Interactive3DCard>
              </ScrollRevealBlock>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
