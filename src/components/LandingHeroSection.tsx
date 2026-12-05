"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { ArrowForwardIcon } from "@/components/Icons";

export function LandingHeroSection() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const handleMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const relX = (event.clientX - rect.left) / rect.width - 0.5;
    const relY = (event.clientY - rect.top) / rect.height - 0.5;
    setOffset({ x: relX, y: relY });
  };

  const handleMouseLeave = () => {
    setOffset({ x: 0, y: 0 });
  };

  return (
    <section
      id="home"
      aria-label="Hero"
      className="scroll-mt-24 w-full bg-surface text-on-surface"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 pt-6 pb-20 lg:pt-10 lg:pb-28 grid grid-cols-1 lg:grid-cols-[45fr_55fr] items-center gap-12 lg:gap-8">
        {/* LEFT SIDE (~45%): Editorial Typography & Refined CTAs */}
        <div className="flex flex-col items-start gap-7 relative z-10">
          <div className="animate-hero-reveal flex items-center gap-3">
            <span className="w-5 h-px bg-outline-variant" aria-hidden="true" />
            <span className="font-label text-label-sm uppercase text-on-surface-variant">
              Your Personal Beauty Intelligence
            </span>
          </div>

          <h1 className="animate-hero-reveal-delay-1 font-display text-display-lg-mobile lg:text-display-lg text-on-surface text-balance">
            Understand Your Skin.
            <br />
            Discover Your Hair.
            <br />
            <span className="italic font-normal">
              Meet Your AI Care Companion.
            </span>
          </h1>

          <p className="animate-hero-reveal-delay-2 font-body text-body-lg text-on-surface-variant text-pretty max-w-[44ch]">
            An intelligent approach to understanding your skin and hair,
            designed around your individual needs.
          </p>

          <div className="animate-hero-reveal-delay-3 flex flex-wrap items-center gap-4 pt-1">
            <a
              href="#skin"
              className="inline-flex items-center justify-center gap-2.5 rounded-full bg-primary text-on-primary px-7 py-3.5 transition-colors duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99] group"
            >
              <span className="font-body text-label-md">
                Explore Skin Analysis
              </span>
              <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5" />
            </a>

            <a
              href="#hair"
              className="inline-flex items-center justify-center rounded-full border border-outline-variant bg-transparent text-on-surface px-7 py-3.5 transition-colors duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-surface-container hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99]"
            >
              <span className="font-body text-label-md">
                Explore Hair Analysis
              </span>
            </a>
          </div>
        </div>

        {/* RIGHT SIDE (~55%): SKIN BEAUTY Logo Emblem + Subtle Lighting & Floating Labels */}
        <div
          ref={stageRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          className="relative w-full min-h-[420px] sm:min-h-[500px] lg:min-h-[640px] flex items-center justify-center"
        >
          <div
            aria-hidden="true"
            className="absolute inset-12 rounded-full bg-surface-container/50 blur-3xl pointer-events-none"
          />

          <div className="relative w-full max-w-[640px] flex items-center justify-center pointer-events-none px-2 sm:px-4">
            <div
              className="w-full transition-transform duration-300 ease-out will-change-transform"
              style={{
                transform: `translate3d(${(offset.x * 14).toFixed(2)}px, ${(offset.y * 14).toFixed(2)}px, 0)`,
              }}
            >
              <div className="animate-gentle-float relative w-full">
                <Image
                  src="/images/skinbeauty-logo.png"
                  alt="SKIN BEAUTY emblem featuring male and female profiles within a botanical and molecular ring"
                  width={1536}
                  height={1024}
                  priority
                  sizes="(max-width: 1024px) 100vw, 52vw"
                  className="w-full h-auto object-contain sculpture-mask-wide select-none pointer-events-none"
                />
              </div>
            </div>
          </div>

          {/* Floating Label 01 */}
          <div
            className="pointer-events-none select-none hidden sm:flex items-center gap-3 absolute top-8 left-4 lg:top-12 lg:left-2 transition-transform duration-300 ease-out"
            style={{
              transform: `translate3d(${(-offset.x * 14).toFixed(2)}px, ${(-offset.y * 14).toFixed(2)}px, 0)`,
            }}
          >
            <div className="flex items-center gap-2.5 bg-surface/90 border border-outline-variant/60 px-3.5 py-1.5 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true" />
              <span className="font-label text-label-sm uppercase text-on-surface">
                01 — Skin Intelligence
              </span>
            </div>
            <span className="w-10 lg:w-14 h-px bg-outline-variant" aria-hidden="true" />
          </div>

          {/* Floating Label 02 */}
          <div
            className="pointer-events-none select-none hidden sm:flex items-center gap-3 absolute top-14 right-2 lg:top-20 lg:right-0 transition-transform duration-300 ease-out"
            style={{
              transform: `translate3d(${(-offset.x * 18).toFixed(2)}px, ${(-offset.y * 18).toFixed(2)}px, 0)`,
            }}
          >
            <span className="w-10 lg:w-14 h-px bg-outline-variant" aria-hidden="true" />
            <div className="flex items-center gap-2.5 bg-surface/90 border border-outline-variant/60 px-3.5 py-1.5 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true" />
              <span className="font-label text-label-sm uppercase text-on-surface">
                02 — Hair Intelligence
              </span>
            </div>
          </div>

          {/* Floating Label 03 */}
          <div
            className="pointer-events-none select-none hidden sm:flex items-center gap-3 absolute bottom-6 left-8 lg:bottom-10 lg:left-10 transition-transform duration-300 ease-out"
            style={{
              transform: `translate3d(${(-offset.x * 12).toFixed(2)}px, ${(-offset.y * 12).toFixed(2)}px, 0)`,
            }}
          >
            <div className="flex items-center gap-2.5 bg-surface/90 border border-outline-variant/60 px-3.5 py-1.5 rounded-full">
              <span
                className="w-1.5 h-1.5 rounded-full bg-accent border border-primary/40"
                aria-hidden="true"
              />
              <span className="font-label text-label-sm uppercase text-on-surface">
                03 — Personal Care
              </span>
            </div>
            <span className="w-10 lg:w-14 h-px bg-outline-variant" aria-hidden="true" />
          </div>
        </div>
      </div>
    </section>
  );
}
