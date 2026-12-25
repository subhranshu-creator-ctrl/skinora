"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlbaModal } from "@/components/AlbaModal";
import { Footer } from "@/components/Footer";
import { ArrowForwardIcon } from "@/components/Icons";
import { Interactive3DCard } from "@/components/Interactive3DCard";
import { LandingNavbar } from "@/components/LandingNavbar";
import { ScrollParallax } from "@/components/ScrollParallax";
import { ScrollHairline, ScrollRevealBlock } from "@/components/ScrollRevealBlock";
import { ScrollRevealText } from "@/components/ScrollRevealText";
import type { AlbaDialogState } from "@/data/alba";
import {
  fetchAuthStatus,
  handleAnalysisCtaClick,
  SKIN_ANALYSIS_DASHBOARD_PATH,
} from "@/lib/analysisNavigation";
import { buildSignInRedirectHref } from "@/lib/safeRedirect";
import { getPrefersReducedMotion } from "@/lib/scrollMotion";

const HOW_IT_WORKS_STEPS = [
  {
    step: "STEP 01",
    title: "CREATE YOUR ACCOUNT",
    description:
      "Sign up to access your personal beauty analysis dashboard.",
  },
  {
    step: "STEP 02",
    title: "SHARE YOUR CONCERNS",
    description:
      "Tell us about your skin or hair concerns and answer a few questions.",
  },
  {
    step: "STEP 03",
    title: "AI-POWERED ANALYSIS",
    description:
      "Upload a suitable image and let our AI examine visible skin or hair characteristics.",
  },
  {
    step: "STEP 04",
    title: "GET YOUR PERSONALISED INSIGHTS",
    description:
      "Explore your analysis results, personalized care suggestions and recommended products.",
  },
] as const;

export function AiAnalysisLandingClient() {
  const router = useRouter();
  const [dialog, setDialog] = useState<AlbaDialogState>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchAuthStatus().then((authed) => {
      if (active) setIsAuthenticated(authed);
    });
    return () => {
      active = false;
    };
  }, []);

  const startAnalysisHref = isAuthenticated
    ? SKIN_ANALYSIS_DASHBOARD_PATH
    : buildSignInRedirectHref(SKIN_ANALYSIS_DASHBOARD_PATH);

  const handleExploreHowItWorks = (
    event: React.MouseEvent<HTMLAnchorElement>
  ) => {
    const el = document.getElementById("how-it-works");
    if (!el) return;
    event.preventDefault();
    const headerHeight =
      document.getElementById("site-header")?.getBoundingClientRect().height ??
      80;
    const targetTop = Math.max(
      0,
      el.getBoundingClientRect().top + window.scrollY - headerHeight + 2
    );
    window.scrollTo({
      top: targetTop,
      behavior: getPrefersReducedMotion() ? "auto" : "smooth",
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <LandingNavbar />

      <main className="flex-1 w-full">
        {/* Hero Explanation Section */}
        <section
          aria-label="AI Analysis Overview"
          className="w-full bg-surface text-on-surface"
        >
          <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 pt-12 pb-20 lg:pt-20 lg:pb-28 grid grid-cols-1 lg:grid-cols-12 items-center gap-12 lg:gap-14">
            <div className="lg:col-span-6 flex flex-col items-start gap-6">
              <div className="animate-hero-reveal flex items-center gap-3">
                <span
                  className="w-5 h-px bg-[#B89566]"
                  aria-hidden="true"
                />
                <span className="font-label text-label-sm uppercase tracking-[0.16em] text-[#7A6448]">
                  AI Skin &amp; Hair Intelligence
                </span>
              </div>

              <h1 className="animate-hero-reveal-delay-1 font-display text-display-lg-mobile lg:text-display-lg text-on-surface text-balance">
                Discover What Your Skin Is Telling You.
              </h1>

              <p className="animate-hero-reveal-delay-2 font-body text-body-lg text-on-surface-variant text-pretty max-w-[46ch]">
                Understand your skin and hair with personalized AI-powered
                analysis designed around your individual needs.
              </p>

              <div className="animate-hero-reveal-delay-3 flex flex-wrap items-center gap-4 pt-1">
                <Link
                  href={startAnalysisHref}
                  onClick={(e) =>
                    void handleAnalysisCtaClick(
                      e,
                      SKIN_ANALYSIS_DASHBOARD_PATH,
                      router.push
                    )
                  }
                  className="btn-3d-tactile inline-flex items-center justify-center gap-2.5 rounded-full bg-primary text-on-primary px-7 py-3.5 hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary group"
                >
                  <span className="font-body text-label-md">
                    Start Your Free Analysis
                  </span>
                  <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5" />
                </Link>

                <a
                  href="#how-it-works"
                  onClick={handleExploreHowItWorks}
                  className="btn-3d-tactile inline-flex items-center justify-center rounded-full border border-[#C5A477]/75 bg-transparent text-on-surface px-7 py-3.5 hover:bg-surface-container hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <span className="font-body text-label-md">
                    Explore How It Works
                  </span>
                </a>
              </div>

              <p className="font-label text-mono-xs text-on-surface-variant/90 pt-1">
                Free plan includes 2 Basic AI Skin Analyses &amp; 2 Advanced AI
                Skin Analyses (4 total) with separate usage tracking · Assessment
                of visible characteristics, not a medical diagnosis.
              </p>
            </div>

            {/* Right Editorial Inclusive Image */}
            <div className="lg:col-span-6 [perspective:1400px]">
              <Interactive3DCard
                tone="light"
                intensity="standard"
                className="animate-hero-visual-sync w-full aspect-[4/3] rounded-2xl border border-[#C5A477]/60 bg-surface-container-low shadow-[0_22px_54px_-18px_rgba(145,121,88,0.28)] hover:border-[#C5A477]"
              >
                <ScrollParallax
                  speed={14}
                  scaleFrom={1.04}
                  scaleTo={1.0}
                  className="relative w-full h-full"
                >
                  <Image
                    src="/images/ai-analysis-inclusive-banner.jpg"
                    alt="Adult man and adult woman in natural studio lighting illustrating gender-inclusive SKINBEAUTY4U skin and hair analysis"
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 48vw"
                    className="object-cover object-[50%_20%]"
                  />
                </ScrollParallax>
                <div className="absolute bottom-4 left-4 right-4 sm:right-auto z-20 inline-flex items-center gap-2.5 rounded-full bg-surface/92 backdrop-blur-sm border border-[#C5A47A]/50 px-4 py-1.5">
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-[#B89566]"
                  />
                  <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface">
                    Visible Characteristic Assessment · For Everyone
                  </span>
                </div>
              </Interactive3DCard>
            </div>
          </div>
        </section>

        {/* Four-Step Section: How Does SKINBEAUTY4U AI Work? */}
        <section
          id="how-it-works"
          aria-label="How Does SKINBEAUTY4U AI Work?"
          className="scroll-mt-20 w-full bg-surface-container-low text-on-surface relative"
        >
          <ScrollHairline className="w-full h-px bg-outline-variant/50" />

          <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 flex flex-col gap-14 lg:gap-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
              <div className="lg:col-span-7 flex flex-col gap-3">
                <ScrollRevealBlock offsetY={8}>
                  <span className="font-label text-label-sm uppercase tracking-[0.16em] text-[#7A6448]">
                    OUR METHODOLOGY
                  </span>
                </ScrollRevealBlock>
                <ScrollRevealText
                  as="h2"
                  text="How Does Skinbeauty4u AI Work?"
                  tone="light-primary"
                  startRatio={0.92}
                  endRatio={0.48}
                  className="font-display text-headline-lg lg:text-display-lg text-on-surface text-balance"
                />
              </div>

              <div className="lg:col-span-5">
                <ScrollRevealText
                  as="p"
                  text="A calm four-step journey from personal concern intake to visible skin, hair, and scalp insights."
                  tone="light-secondary"
                  startRatio={0.88}
                  endRatio={0.4}
                  spread={0.28}
                  className="font-body text-body-lg text-on-surface-variant text-pretty max-w-[44ch]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8 [perspective:1400px]">
              {HOW_IT_WORKS_STEPS.map((item, idx) => (
                <ScrollRevealBlock
                  key={item.step}
                  delayMs={idx * 85}
                  offsetY={16}
                  className="h-full flex"
                >
                  <Interactive3DCard
                    as="article"
                    tone="light"
                    intensity="standard"
                    className="w-full rounded-2xl bg-[#EDE5D8]/75 border border-[#C5A477]/65 p-7 sm:p-8 flex flex-col justify-between gap-6 shadow-[0_20px_48px_-16px_rgba(145,121,88,0.22)] hover:border-[#C5A477]"
                  >
                    <div className="relative z-20 flex flex-col gap-4">
                      <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#C5A477]/45">
                        <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                          {item.step}
                        </span>
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-full bg-[#B89566]"
                        />
                      </div>

                      <h3 className="font-display text-[26px] leading-[1.15] font-normal text-on-surface">
                        {item.title}
                      </h3>

                      <p className="font-body text-body-md text-on-surface-variant text-pretty">
                        {item.description}
                      </p>
                    </div>
                  </Interactive3DCard>
                </ScrollRevealBlock>
              ))}
            </div>
          </div>
        </section>

        {/* Bottom Journey Invitation & Free Plan Clarity */}
        <section
          aria-label="Begin Your Free Analysis"
          className="w-full bg-dark-surface text-on-dark-surface"
        >
          <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-20 lg:py-28 flex flex-col items-center text-center gap-7">
            <ScrollRevealBlock offsetY={8}>
              <span className="font-label text-label-sm uppercase tracking-[0.16em] text-accent">
                FREE PLAN ACCESS
              </span>
            </ScrollRevealBlock>

            <ScrollRevealText
              as="h2"
              text="Ready to explore your personal reading?"
              tone="dark-primary"
              startRatio={0.92}
              endRatio={0.48}
              className="font-display text-headline-lg lg:text-display-lg text-on-dark-surface text-balance max-w-[20ch]"
            />

            <ScrollRevealText
              as="p"
              text="Create your account to unlock 2 Basic AI Skin Analyses and 2 Advanced AI Skin Analyses (4 total AI analyses) with separate usage tracking, tailored care guidance, and clear next steps. Visual readings assess visible characteristics only and do not constitute a medical diagnosis."
              tone="dark-secondary"
              startRatio={0.88}
              endRatio={0.42}
              spread={0.28}
              className="font-body text-body-lg text-on-dark-surface/80 text-pretty max-w-[54ch]"
            />

            <ScrollRevealBlock
              delayMs={100}
              offsetY={10}
              className="flex flex-wrap items-center justify-center gap-4 pt-2"
            >
              <Link
                href={startAnalysisHref}
                className="inline-flex items-center justify-center gap-2.5 rounded-full bg-accent text-on-accent px-8 py-3.5 font-body text-label-md font-medium transition-colors duration-[220ms] hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent group"
              >
                <span>Start Your Free Analysis</span>
                <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] group-hover:translate-x-0.5" />
              </Link>

              <Link
                href="/#pricing"
                className="inline-flex items-center justify-center rounded-full border border-on-dark-surface/30 px-7 py-3.5 font-body text-label-md text-on-dark-surface transition-colors duration-[220ms] hover:bg-on-dark-surface/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Explore Glow Tiers
              </Link>
            </ScrollRevealBlock>
          </div>
        </section>
      </main>

      <Footer onOpenDialog={setDialog} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
