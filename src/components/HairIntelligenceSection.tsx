"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowForwardIcon } from "@/components/Icons";
import { Interactive3DCard } from "@/components/Interactive3DCard";
import { ScrollParallax } from "@/components/ScrollParallax";
import { ScrollHairline, ScrollRevealBlock } from "@/components/ScrollRevealBlock";
import { ScrollRevealText } from "@/components/ScrollRevealText";
import {
  fetchAuthStatus,
  HAIR_ANALYSIS_DASHBOARD_PATH,
  handleAnalysisCtaClick,
} from "@/lib/analysisNavigation";
import { buildSignInRedirectHref } from "@/lib/safeRedirect";

type HairInsightId = "texture" | "density" | "scalp" | "hairline";

const HAIR_INSIGHT_CATEGORIES: {
  id: HairInsightId;
  title: string;
  description: string;
}[] = [
  {
    id: "texture",
    title: "Hair Texture",
    description:
      "Understand visible dryness, frizz, roughness and damage.",
  },
  {
    id: "density",
    title: "Hair Density",
    description: "Explore visible hair density and thinning patterns.",
  },
  {
    id: "scalp",
    title: "Scalp Condition",
    description:
      "Identify visible flakes and other observable scalp characteristics.",
  },
  {
    id: "hairline",
    title: "Hairline",
    description: "Review visible hairline shape and coverage patterns.",
  },
];

const SAMPLE_PREVIEW_METRICS = [
  {
    label: "Estimated hair type & texture",
    value: "Medium Wave · Mild Surface Dryness",
  },
  {
    label: "Visible hair concerns",
    value: "Light crown dryness, minimal frizz",
  },
  {
    label: "Personalized hair-care recommendations",
    value: "Gentle amino cleanse + lightweight botanical serum",
  },
  {
    label: "Hair-care routine & progress history",
    value: "Weekly lighting-matched check-ins tracked",
  },
] as const;

const HAIR_STEPS = [
  {
    step: "Step 01",
    title: "Upload a clear photograph.",
    detail:
      "Use natural, even lighting showing your hair lengths, crown, or hairline clearly.",
  },
  {
    step: "Step 02",
    title: "AI examines visible hair and scalp characteristics.",
    detail:
      "Evaluates surface texture, visible density cues, scalp comfort appearance, and hairline pattern.",
  },
  {
    step: "Step 03",
    title: "Receive personalized hair-care insights and recommendations.",
    detail:
      "Review tailored daily routine steps and track visible changes over time.",
  },
] as const;

function HairInsightIcon({ id }: { id: HairInsightId }) {
  const sharedProps = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.45",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "h-5 w-5 text-[#8D6E42] transition-colors duration-300 group-hover:text-[#292721]",
  };

  switch (id) {
    case "texture":
      return (
        <svg {...sharedProps}>
          <path d="M5 4c2.5 3.5 2.5 6.5 0 10s-2.5 4.5 0 6" />
          <path d="M12 4c2.5 3.5 2.5 6.5 0 10s-2.5 4.5 0 6" />
          <path d="M19 4c2.5 3.5 2.5 6.5 0 10s-2.5 4.5 0 6" />
        </svg>
      );
    case "density":
      return (
        <svg {...sharedProps}>
          <circle cx="7" cy="18" r="1.5" />
          <circle cx="12" cy="18" r="1.5" />
          <circle cx="17" cy="18" r="1.5" />
          <path d="M7 16.5V5" />
          <path d="M12 16.5V3.5" />
          <path d="M17 16.5V6.5" />
        </svg>
      );
    case "scalp":
      return (
        <svg {...sharedProps}>
          <path d="M4 16c2.5-3.5 5.2-5 8-5s5.5 1.5 8 5" />
          <path d="M12 11V4" />
          <circle cx="8.5" cy="16.5" r="0.8" fill="currentColor" />
          <circle cx="15.5" cy="16.5" r="0.8" fill="currentColor" />
        </svg>
      );
    case "hairline":
      return (
        <svg {...sharedProps}>
          <path d="M4.5 15.5C6.5 9.5 9.2 6.5 12 6.5s5.5 3 7.5 9" />
          <path d="M7.5 17.5c1.6-2.5 3-3.5 4.5-3.5s2.9 1 4.5 3.5" strokeDasharray="2 2.5" />
        </svg>
      );
  }
}

export function HairIntelligenceSection() {
  const router = useRouter();
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchAuthStatus().then((authed) => {
      if (active) setAuthenticated(authed);
    });
    return () => {
      active = false;
    };
  }, []);

  const hairAnalysisHref = authenticated
    ? HAIR_ANALYSIS_DASHBOARD_PATH
    : buildSignInRedirectHref(HAIR_ANALYSIS_DASHBOARD_PATH);

  return (
    <section
      id="hair"
      aria-label="Hair Intelligence"
      className="scroll-mt-20 w-full bg-[#F5F1E8] text-[#292721] relative overflow-x-clip"
    >
      <ScrollHairline className="w-full h-px bg-[#C5A477]/45" />

      {/* Subtle Warm Ivory & Beige Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(237,229,216,0.85),transparent_60%),radial-gradient(ellipse_at_bottom_left,rgba(216,194,160,0.25),transparent_58%)]"
      />

      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-14 py-20 lg:py-28 flex flex-col gap-14 lg:gap-16">
        {/* TWO-COLUMN EDITORIAL LAYOUT: Visual + Sample Preview (Left) | Story + 4 Insight Categories + CTA (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 items-start gap-10 lg:gap-14">
          {/* LEFT COLUMN: Improved 3D Hair Follicle Visual + Sample Preview */}
          <div className="lg:col-span-5 order-2 lg:order-1 flex flex-col gap-6 [perspective:1400px]">
            <ScrollRevealBlock offsetY={16}>
              <Interactive3DCard
                tone="light"
                intensity="standard"
                ariaLabel="3D hair follicle and cuticle illustration"
                className="w-full aspect-[4/3] sm:aspect-[5/4] rounded-2xl bg-[#27211C] border border-[#C5A477]/70 shadow-[0_26px_60px_-20px_rgba(145,121,88,0.32),0_10px_24px_-10px_rgba(166,141,105,0.18)] overflow-hidden"
              >
                <ScrollParallax
                  speed={16}
                  scaleFrom={1.06}
                  scaleTo={1.01}
                  className="relative w-full h-full"
                >
                  <Image
                    src="/images/hair-mapping-3d.jpg"
                    alt="3D scientific hair and scalp follicle visualisation illustrating cuticle texture and follicular structure"
                    fill
                    sizes="(max-width: 1024px) 100vw, 42vw"
                    className="object-cover object-center contrast-[1.04] brightness-[1.04]"
                  />
                </ScrollParallax>

                {/* Soft Editorial Lighting Edge */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#27211C]/55 via-transparent to-[#F5F1E8]/15"
                />

                <div className="absolute top-4 left-4 z-20 inline-flex items-center gap-2 rounded-full bg-[#F5F1E8]/92 backdrop-blur-sm border border-[#C5A477]/75 px-3.5 py-1.5 shadow-sm">
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-[#B69A69]"
                  />
                  <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#292721]">
                    3D Follicle &amp; Strand Mapping
                  </span>
                </div>
              </Interactive3DCard>
            </ScrollRevealBlock>

            {/* Interactive-Looking Sample Preview */}
            <ScrollRevealBlock delayMs={80} offsetY={14}>
              <Interactive3DCard
                tone="light"
                intensity="subtle"
                ariaLabel="Your Hair, Understood sample analysis preview"
                className="rounded-2xl bg-[#FBF9F3] border border-[#C5A477]/65 p-5 sm:p-6 shadow-[0_20px_48px_-18px_rgba(145,121,88,0.22)] flex flex-col gap-4"
              >
                <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[#C5A477]/40">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#8D6E42]">
                      Sample Preview · Not a Real Analysis
                    </span>
                    <h3 className="font-display text-[24px] leading-tight font-normal text-[#292721]">
                      Your Hair, Understood.
                    </h3>
                  </div>

                  <span className="inline-flex items-center rounded-full bg-[#EDE5D8] border border-[#C5A477]/70 px-3 py-1 font-label text-mono-xs uppercase tracking-[0.1em] text-[#6E5634]">
                    Illustrative Example
                  </span>
                </div>

                {/* Hair Appearance Score Bar */}
                <div className="relative z-20 rounded-xl bg-[#EDE5D8]/60 border border-[#C5A477]/40 p-3.5 flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#5D5F58]">
                      Hair Appearance Score
                    </span>
                    <span className="font-display text-[24px] leading-none text-[#292721] tabular-nums">
                      82<span className="text-[14px] text-[#777267]"> / 100</span>
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="w-full h-1.5 rounded-full bg-[#D6C3B3]/60 overflow-hidden"
                  >
                    <div className="h-full w-[82%] rounded-full bg-gradient-to-r from-[#C5A477] to-[#8D6E42]" />
                  </div>
                </div>

                {/* Sample Output Rows */}
                <ul className="relative z-20 flex flex-col divide-y divide-[#C5A477]/30">
                  {SAMPLE_PREVIEW_METRICS.map((item) => (
                    <li
                      key={item.label}
                      className="py-2.5 first:pt-0 last:pb-0 flex flex-col gap-0.5 rounded-lg transition-colors duration-200 hover:bg-[#EDE5D8]/35 px-1.5 -mx-1.5 motion-reduce:transition-none"
                    >
                      <span className="font-label text-mono-xs uppercase tracking-[0.1em] text-[#8D6E42]">
                        {item.label}
                      </span>
                      <span className="font-inter text-[13px] leading-snug text-[#292721]/90">
                        {item.value}
                      </span>
                    </li>
                  ))}
                </ul>

                <p className="relative z-20 font-label text-mono-xs text-[#777267] pt-1 border-t border-[#C5A477]/30">
                  Sample preview only. Complete an analysis in your workspace to generate personal insights.
                </p>
              </Interactive3DCard>
            </ScrollRevealBlock>
          </div>

          {/* RIGHT COLUMN: Heading + Description + 4 Refined Insight Blocks + CTA */}
          <div className="lg:col-span-7 order-1 lg:order-2 flex flex-col items-start gap-7">
            <div className="flex flex-col items-start gap-4">
              <ScrollRevealBlock offsetY={8}>
                <div className="inline-flex items-center gap-3">
                  <span className="w-5 h-px bg-[#C5A477]" aria-hidden="true" />
                  <span className="font-label text-label-sm uppercase tracking-[0.16em] text-[#8D6E42]">
                    HAIR INTELLIGENCE
                  </span>
                </div>
              </ScrollRevealBlock>

              <ScrollRevealText
                as="h2"
                text="Every Strand Has a Story."
                tone="light-primary"
                startRatio={0.92}
                endRatio={0.48}
                className="font-display text-headline-lg lg:text-display-lg text-[#292721] text-balance"
              />

              <ScrollRevealText
                as="p"
                text="Understand your hair and scalp better with personalized insights into visible hair characteristics and concerns."
                tone="light-secondary"
                startRatio={0.88}
                endRatio={0.4}
                spread={0.28}
                className="font-inter text-[15.5px] leading-[1.68] text-[#292721]/80 text-pretty max-w-[52ch]"
              />
            </div>

            {/* Four Refined Hair Insight Categories (Editorial Blocks, Not Heavy Generic Cards) */}
            <div className="w-full pt-6 border-t border-[#C5A477]/50 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6">
              {HAIR_INSIGHT_CATEGORIES.map((category, idx) => (
                <ScrollRevealBlock
                  key={category.id}
                  delayMs={idx * 60}
                  offsetY={12}
                >
                  <div className="group flex items-start gap-4 rounded-xl p-3 -m-3 transition-colors duration-300 hover:bg-[#EDE5D8]/65 motion-reduce:transition-none">
                    <div className="shrink-0 w-10 h-10 rounded-full bg-[#EDE5D8] border border-[#C5A477]/65 flex items-center justify-center transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105 group-hover:border-[#8D6E42] motion-reduce:transition-none motion-reduce:group-hover:scale-100">
                      <HairInsightIcon id={category.id} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <h3 className="font-display text-[23px] leading-[1.15] font-normal text-[#292721]">
                        {category.title}
                      </h3>
                      <p className="font-inter text-[13.5px] leading-[1.6] text-[#5D5F58]">
                        {category.description}
                      </p>
                    </div>
                  </div>
                </ScrollRevealBlock>
              ))}
            </div>

            {/* Primary CTA & Gentle Non-Diagnostic Clarification */}
            <ScrollRevealBlock
              delayMs={120}
              offsetY={10}
              className="w-full pt-4 border-t border-[#C5A477]/40 flex flex-col items-start gap-3"
            >
              <Link
                href={hairAnalysisHref}
                onClick={(e) =>
                  void handleAnalysisCtaClick(
                    e,
                    HAIR_ANALYSIS_DASHBOARD_PATH,
                    router.push
                  )
                }
                className="btn-3d-tactile inline-flex items-center justify-center gap-2.5 rounded-full bg-[#292721] text-[#F5F1E8] border border-[#292721] px-7 py-3.5 font-inter text-[13.5px] font-medium tracking-[0.02em] shadow-[0_12px_28px_-12px_rgba(41,39,33,0.38)] hover:bg-[#3B382F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#292721] group"
              >
                <span>Explore Hair Analysis</span>
                <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5 motion-reduce:transition-none" />
              </Link>

              <p className="font-label text-mono-xs text-[#777267]">
                Visual assessment of observable hair and scalp appearance only — photographs do not diagnose hair loss or scalp conditions.
              </p>
            </ScrollRevealBlock>
          </div>
        </div>

        {/* THREE-STEP EXPLANATION: A Simpler Way to Understand Your Hair. */}
        <ScrollRevealBlock offsetY={14}>
          <div className="rounded-2xl bg-[#EDE5D8]/75 border border-[#C5A477]/55 p-6 sm:p-8 lg:p-10 flex flex-col gap-6 shadow-[0_16px_40px_-20px_rgba(145,121,88,0.2)]">
            <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-[#C5A477]/45">
              <div className="flex flex-col gap-1">
                <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#8D6E42]">
                  Three-Step Hair Guidance
                </span>
                <h3 className="font-display text-[26px] sm:text-[30px] leading-tight font-normal text-[#292721]">
                  A Simpler Way to Understand Your Hair.
                </h3>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-9">
              {HAIR_STEPS.map((item) => (
                <div key={item.step} className="flex items-start gap-4">
                  <span className="shrink-0 inline-flex items-center justify-center rounded-full bg-[#292721] text-[#F5F1E8] border border-[#C5A477]/65 px-3 py-1 font-label text-mono-xs uppercase tracking-[0.1em]">
                    {item.step}
                  </span>
                  <div className="flex flex-col gap-1">
                    <h4 className="font-inter text-[14.5px] font-medium leading-snug text-[#292721]">
                      {item.title}
                    </h4>
                    <p className="font-inter text-[13px] leading-[1.6] text-[#5D5F58]">
                      {item.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </ScrollRevealBlock>
      </div>
    </section>
  );
}
