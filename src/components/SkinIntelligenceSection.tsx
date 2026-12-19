"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowForwardIcon } from "@/components/Icons";
import { Interactive3DCard } from "@/components/Interactive3DCard";
import { ScrollHairline, ScrollRevealBlock } from "@/components/ScrollRevealBlock";
import { ScrollRevealText } from "@/components/ScrollRevealText";
import {
  fetchAuthStatus,
  HAIR_ANALYSIS_DASHBOARD_PATH,
  handleAnalysisCtaClick,
  SKIN_ANALYSIS_DASHBOARD_PATH,
} from "@/lib/analysisNavigation";
import { buildSignInRedirectHref } from "@/lib/safeRedirect";

const ANALYSIS_CAPABILITIES = [
  {
    index: "01",
    title: "Skin texture",
    detail: "Surface grain & pore clarity",
  },
  {
    index: "02",
    title: "Visible pigmentation",
    detail: "Tone balance & spot contrast",
  },
  {
    index: "03",
    title: "Acne-related patterns",
    detail: "Blemish & congestion zones",
  },
  {
    index: "04",
    title: "Visible redness",
    detail: "Cheek & sensitivity cues",
  },
  {
    index: "05",
    title: "Hair texture",
    detail: "Strand pattern & cuticle sheen",
  },
  {
    index: "06",
    title: "Visible scalp concerns",
    detail: "Hairline, root & flaking cues",
  },
] as const;

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    title: "Upload a clear photo.",
    detail:
      "Capture or select an unfiltered, front-facing photo in even natural light.",
  },
  {
    step: "02",
    title: "Let AI analyze visible characteristics.",
    detail:
      "Facial, hair, and scalp cues are evaluated across texture, tone, and balance zones.",
  },
  {
    step: "03",
    title: "Receive personalized insights and care recommendations.",
    detail:
      "Explore structured findings and tailored daily routine guidance in your workspace.",
  },
] as const;

const PREVIEW_METRICS = [
  { label: "Zones Mapped", value: "Forehead · Cheek · Hairline" },
  { label: "Lighting Calibration", value: "Even Natural Daylight" },
  { label: "Reading Mode", value: "Sample Interface Preview" },
] as const;

export function SkinIntelligenceSection() {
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

  const skinAnalysisHref = authenticated
    ? SKIN_ANALYSIS_DASHBOARD_PATH
    : buildSignInRedirectHref(SKIN_ANALYSIS_DASHBOARD_PATH);

  const hairAnalysisHref = authenticated
    ? HAIR_ANALYSIS_DASHBOARD_PATH
    : buildSignInRedirectHref(HAIR_ANALYSIS_DASHBOARD_PATH);

  return (
    <section
      id="skin"
      aria-label="AI Analysis Overview"
      className="scroll-mt-20 w-full bg-[#F5F1E8] text-[#292721] relative overflow-x-clip"
    >
      <ScrollHairline className="w-full h-px bg-[#C5A477]/45" />

      {/* Subtle Warm Ivory & Champagne Ambient Depth */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(237,229,216,0.9),transparent_58%),radial-gradient(ellipse_at_bottom_right,rgba(216,194,160,0.28),transparent_60%)]"
      />

      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-14 py-20 lg:py-28 flex flex-col gap-12 lg:gap-16">
        {/* MAIN SPLIT: Left Editorial Narrative + CTAs | Right Interactive Face Analysis Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-10 lg:gap-12 xl:gap-14">
          {/* LEFT SIDE */}
          <div className="lg:col-span-5 flex flex-col items-start gap-6">
            <ScrollRevealBlock offsetY={8}>
              <div className="inline-flex items-center gap-3">
                <span className="w-5 h-px bg-[#B69A69]" aria-hidden="true" />
                <span className="font-label text-label-sm uppercase tracking-[0.16em] text-[#8D6E42]">
                  01 / SKIN ANALYSIS
                </span>
              </div>
            </ScrollRevealBlock>

            <ScrollRevealText
              as="h2"
              text="Discover What Your Skin Is Telling You."
              tone="light-primary"
              startRatio={0.92}
              endRatio={0.48}
              className="font-display text-headline-lg lg:text-display-lg text-[#292721] text-balance"
            />

            <ScrollRevealText
              as="p"
              text="Get personalized skin and hair insights through intelligent AI analysis and discover care recommendations designed around your needs."
              tone="light-secondary"
              startRatio={0.88}
              endRatio={0.4}
              spread={0.28}
              className="font-inter text-[15.5px] leading-[1.68] text-[#292721]/80 text-pretty max-w-[46ch]"
            />

            <ScrollRevealBlock
              delayMs={90}
              offsetY={10}
              className="flex flex-wrap items-center gap-3.5 pt-1"
            >
              <Link
                href={skinAnalysisHref}
                onClick={(e) =>
                  void handleAnalysisCtaClick(
                    e,
                    SKIN_ANALYSIS_DASHBOARD_PATH,
                    router.push
                  )
                }
                className="btn-3d-tactile inline-flex items-center justify-center gap-2.5 rounded-full bg-[#27211C] text-[#F5F3ED] border border-[#27211C] px-7 py-3.5 font-inter text-[13.5px] font-medium tracking-[0.02em] shadow-[0_12px_28px_-12px_rgba(39,33,28,0.45)] hover:bg-[#3B382F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27211C] group"
              >
                <span>Start Skin Analysis</span>
                <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5 motion-reduce:transition-none" />
              </Link>

              <Link
                href={hairAnalysisHref}
                onClick={(e) =>
                  void handleAnalysisCtaClick(
                    e,
                    HAIR_ANALYSIS_DASHBOARD_PATH,
                    router.push
                  )
                }
                className="btn-3d-tactile inline-flex items-center justify-center gap-2 rounded-full border border-[#C5A477] bg-[#EDE5D8]/70 text-[#292721] px-6 py-3.5 font-inter text-[13.5px] font-medium tracking-[0.02em] hover:bg-[#EDE5D8] hover:border-[#292721] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#292721]"
              >
                <span>Start Hair Analysis</span>
              </Link>
            </ScrollRevealBlock>

            {/* Subtle Photo Quality & Assessment Note */}
            <ScrollRevealBlock
              delayMs={140}
              offsetY={8}
              className="w-full pt-4 border-t border-[#C5A477]/45 flex flex-col gap-1.5"
            >
              <p className="font-inter text-[13px] leading-[1.6] text-[#5D5F58]">
                <span className="font-medium text-[#292721]">Photo guidance:</span>{" "}
                Clear, well-lit, unfiltered photos allow more accurate visible analysis.
              </p>
              <p className="font-label text-mono-xs text-[#777267]">
                Free plan includes 2 Basic &amp; 2 Advanced AI analyses (4 total) · Visual assessment only, not a medical diagnosis.
              </p>
            </ScrollRevealBlock>
          </div>

          {/* RIGHT SIDE: Large Facial Mapping AI Preview + Minimal Info Panel */}
          <div className="lg:col-span-7 [perspective:1500px]">
            <ScrollRevealBlock delayMs={60} offsetY={16}>
              <Interactive3DCard
                tone="light"
                intensity="standard"
                ariaLabel="Interactive AI facial skin and hairline analysis preview"
                className="w-full rounded-2xl border border-[#C5A477]/70 bg-[#FBF9F3] shadow-[0_28px_68px_-20px_rgba(145,121,88,0.28),0_10px_26px_-10px_rgba(166,141,105,0.16)] overflow-hidden"
              >
                {/* Face Analysis Visual Canvas */}
                <div className="relative w-full aspect-[4/3] bg-[#EDE5D8] overflow-hidden">
                  <Image
                    src="/images/ai-face-analysis-preview.jpg"
                    alt="Clean front-facing facial portrait illustrating AI skin, cheekbone, forehead, and hairline mapping zones"
                    fill
                    sizes="(max-width: 1024px) 100vw, 56vw"
                    className="object-cover object-center select-none"
                  />

                  {/* Subtle Radial Edge Vignette for Contrast */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_46%,transparent_48%,rgba(39,33,28,0.12)_100%)]"
                  />

                  {/* Subtle Scanning Indicator Beam */}
                  <div
                    aria-hidden="true"
                    className="animate-ai-scan-beam pointer-events-none absolute inset-x-0 z-10 h-[2px] bg-gradient-to-r from-transparent via-[#C5A477]/90 to-transparent shadow-[0_0_16px_2px_rgba(197,164,119,0.55)]"
                  />

                  {/* Delicate Facial Mapping Points & Zone Geometry SVG */}
                  <svg
                    viewBox="0 0 400 300"
                    fill="none"
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-10 w-full h-full"
                  >
                    {/* Minimalist Corner Viewfinder Ticks */}
                    <path d="M22 36 V22 H36" stroke="#C5A477" strokeOpacity="0.8" strokeWidth="1.2" />
                    <path d="M364 22 H378 V36" stroke="#C5A477" strokeOpacity="0.8" strokeWidth="1.2" />
                    <path d="M22 264 V278 H36" stroke="#C5A477" strokeOpacity="0.8" strokeWidth="1.2" />
                    <path d="M364 278 H378 V264" stroke="#C5A477" strokeOpacity="0.8" strokeWidth="1.2" />

                    {/* Subtle Facial Mapping Contours */}
                    <path
                      d="M164 102 L200 84 L236 102 M164 102 L156 164 L168 202 L200 215 L232 202 L244 164 L236 102"
                      stroke="#C5A477"
                      strokeOpacity="0.55"
                      strokeWidth="0.9"
                      strokeDasharray="3 3"
                    />
                    <path
                      d="M200 48 V215 M156 164 L176 146 L200 144 L224 146 L244 164"
                      stroke="#FEFCF6"
                      strokeOpacity="0.55"
                      strokeWidth="0.75"
                    />

                    {/* Subtle Reticle Rings on Target Skin & Hairline Zones */}
                    <circle cx="200" cy="48" r="7" stroke="#C5A477" strokeOpacity="0.75" strokeWidth="0.85" />
                    <circle cx="200" cy="84" r="8" stroke="#FEFCF6" strokeOpacity="0.75" strokeWidth="0.85" />
                    <circle cx="156" cy="164" r="9" stroke="#C5A477" strokeOpacity="0.8" strokeWidth="0.9" />
                    <circle cx="244" cy="164" r="9" stroke="#C5A477" strokeOpacity="0.8" strokeWidth="0.9" />

                    {/* Key Facial & Hairline Landmark Nodes */}
                    {[
                      [200, 48],
                      [200, 84],
                      [164, 102],
                      [236, 102],
                      [176, 146],
                      [200, 144],
                      [224, 146],
                      [156, 164],
                      [244, 164],
                      [168, 202],
                      [232, 202],
                      [200, 215],
                    ].map(([cx, cy], idx) => (
                      <g key={idx}>
                        <circle
                          cx={cx}
                          cy={cy}
                          r="2.4"
                          fill="#FEFCF6"
                          stroke="#8D6E42"
                          strokeWidth="1"
                        />
                      </g>
                    ))}
                  </svg>

                  {/* Top Preview Status Pill */}
                  <div className="absolute top-4 left-4 z-20 inline-flex items-center gap-2 rounded-full bg-[#27211C]/86 backdrop-blur-sm border border-[#C5A477]/55 px-3.5 py-1.5 shadow-sm">
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-[#C5A477] animate-pulse motion-reduce:animate-none"
                    />
                    <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#F5F3ED]">
                      AI Facial &amp; Hairline Mapping · Preview
                    </span>
                  </div>

                  {/* Subtle Floating Zone Pill (Desktop) */}
                  <div className="hidden sm:flex absolute bottom-4 right-4 z-20 items-center gap-2 rounded-full bg-[#FBF9F3]/92 backdrop-blur-sm border border-[#C5A477]/65 px-3.5 py-1.5 shadow-sm">
                    <span className="font-label text-mono-xs uppercase tracking-[0.1em] text-[#292721]">
                      12 Surface Landmarks Tracked
                    </span>
                  </div>
                </div>

                {/* Minimal Analysis Information Panel */}
                <div className="relative z-20 bg-[#27211C] text-[#F5F3ED] border-t border-[#C5A477]/45 px-5 sm:px-7 py-4 sm:py-5 flex flex-col gap-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#C5A477]/25">
                    <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#D8C2A0]">
                      Analysis Panel · Preview Telemetry
                    </span>
                    <span className="font-label text-mono-xs uppercase tracking-[0.1em] text-[#F5F3ED]/70">
                      Skin &amp; Hair Ready
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {PREVIEW_METRICS.map((item) => (
                      <div key={item.label} className="flex flex-col gap-1">
                        <span className="font-label text-mono-xs uppercase tracking-[0.1em] text-[#D8C2A0]/80">
                          {item.label}
                        </span>
                        <span className="font-inter text-[13px] leading-snug text-[#F5F3ED]">
                          {item.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </Interactive3DCard>
            </ScrollRevealBlock>
          </div>
        </div>

        {/* ANALYSIS CAPABILITIES: Horizontal 6-Item Feature Strip */}
        <div className="pt-10 lg:pt-12 border-t border-[#C5A477]/45 flex flex-col gap-6">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="font-label text-label-sm uppercase tracking-[0.16em] text-[#8D6E42]">
                Analysis Capabilities
              </span>
              <span
                aria-hidden="true"
                className="hidden sm:inline-block w-8 h-px bg-[#C5A477]/60"
              />
              <span className="font-inter text-[14px] text-[#5D5F58]">
                Visible skin, hair &amp; scalp cues evaluated per scan
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 sm:gap-4 [perspective:1400px]">
            {ANALYSIS_CAPABILITIES.map((capability, idx) => (
              <ScrollRevealBlock
                key={capability.title}
                delayMs={idx * 45}
                offsetY={12}
                className="h-full flex"
              >
                <div className="w-full rounded-xl border border-[#C5A477]/55 bg-[#FBF9F3] p-4 sm:p-5 flex flex-col justify-between gap-2.5 shadow-[0_10px_28px_-16px_rgba(145,121,88,0.2)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:border-[#B69A69] hover:shadow-[0_18px_36px_-16px_rgba(145,121,88,0.28)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
                  <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#8D6E42]">
                    {capability.index}
                  </span>
                  <div className="flex flex-col gap-1">
                    <h3 className="font-inter text-[14px] font-medium leading-snug text-[#292721]">
                      {capability.title}
                    </h3>
                    <p className="font-inter text-[12px] leading-relaxed text-[#777267]">
                      {capability.detail}
                    </p>
                  </div>
                </div>
              </ScrollRevealBlock>
            ))}
          </div>
        </div>

        {/* HOW IT WORKS: Compact 3-Step Strip */}
        <ScrollRevealBlock offsetY={14}>
          <div className="rounded-2xl border border-[#C5A477]/60 bg-[#EDE5D8]/75 p-6 sm:p-8 lg:p-9 flex flex-col gap-6 shadow-[0_18px_44px_-20px_rgba(145,121,88,0.2)]">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#C5A477]/45">
              <div className="flex items-center gap-3">
                <span className="font-label text-label-sm uppercase tracking-[0.16em] text-[#8D6E42]">
                  How It Works
                </span>
                <span className="font-display text-[22px] sm:text-[24px] leading-none text-[#292721]">
                  Three Simple Steps
                </span>
              </div>

              <Link
                href="/ai-analysis"
                className="inline-flex items-center gap-1.5 font-inter text-[13px] font-medium text-[#292721] hover:text-[#8D6E42] transition-colors motion-reduce:transition-none group"
              >
                <span>Explore Full Guide</span>
                <ArrowForwardIcon className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
              {HOW_IT_WORKS_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="flex items-start gap-4"
                >
                  <span className="shrink-0 inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#27211C] text-[#F5F3ED] border border-[#C5A477]/60 font-label text-mono-xs tracking-[0.1em]">
                    {item.step}
                  </span>
                  <div className="flex flex-col gap-1">
                    <h3 className="font-inter text-[15px] font-medium leading-snug text-[#292721]">
                      {item.title}
                    </h3>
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
