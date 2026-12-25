"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import {
  clamp01,
  getPrefersReducedMotion,
  subscribeScroll,
} from "@/lib/scrollMotion";

export function LandingHeroSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const textColRef = useRef<HTMLDivElement | null>(null);
  const visualColRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const updateHeroSync = () => {
      const section = sectionRef.current;
      const textCol = textColRef.current;
      const visualCol = visualColRef.current;
      if (!section || !textCol || !visualCol) return;

      if (getPrefersReducedMotion()) {
        textCol.style.transform = "none";
        textCol.style.opacity = "1";
        visualCol.style.transform = "none";
        visualCol.style.opacity = "1";
        return;
      }

      const rect = section.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const vw = window.innerWidth || 1024;
      const exitProgress = clamp01(-rect.top / Math.max(rect.height * 0.85, vh * 0.7));
      const mobileFactor = vw < 768 ? 0.45 : 1;

      const textY = exitProgress * -16 * mobileFactor;
      const visualY = exitProgress * 20 * mobileFactor;
      const visualScale = 1 - exitProgress * 0.025;
      const fade = 1 - exitProgress * 0.16;

      textCol.style.transform = `translate3d(0, ${textY.toFixed(2)}px, 0)`;
      textCol.style.opacity = fade.toFixed(3);

      visualCol.style.transform = `translate3d(0, ${visualY.toFixed(2)}px, 0) scale(${visualScale.toFixed(4)})`;
      visualCol.style.opacity = fade.toFixed(3);
    };

    updateHeroSync();
    const unsubscribe = subscribeScroll(updateHeroSync);
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    media.addEventListener("change", updateHeroSync);

    return () => {
      unsubscribe();
      media.removeEventListener("change", updateHeroSync);
    };
  }, []);

  const handleMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (
      getPrefersReducedMotion() ||
      !window.matchMedia("(hover: hover) and (pointer: fine)").matches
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
      ref={sectionRef}
      id="home"
      aria-label="Hero"
      className="scroll-mt-24 w-full bg-surface text-on-surface"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 pt-6 pb-16 lg:pt-10 lg:pb-24 grid grid-cols-1 lg:grid-cols-[45fr_55fr] items-center gap-10 lg:gap-8">
        {/* LEFT SIDE (~45%): Editorial Typography */}
        <div
          ref={textColRef}
          className="flex flex-col items-start gap-6 relative z-10 will-change-transform kinetic-parallax"
        >
          <div className="animate-hero-reveal flex items-center gap-3">
            <span className="w-5 h-px bg-outline-variant" aria-hidden="true" />
            <span className="font-label text-label-sm uppercase text-on-surface-variant">
              Your Personal Beauty Intelligence
            </span>
          </div>

          <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-on-surface text-balance">
            <span className="block overflow-hidden pb-[0.06em] -mb-[0.06em]">
              <span className="animate-hero-line-1">
                Understand Your Skin.
              </span>
            </span>
            <span className="block overflow-hidden pb-[0.06em] -mb-[0.06em]">
              <span className="animate-hero-line-2">
                Discover Your Hair.
              </span>
            </span>
            <span className="block overflow-hidden pb-[0.08em] -mb-[0.08em] pr-[0.08em]">
              <span className="animate-hero-line-3 italic font-normal">
                Meet Your AI Care Companion.
              </span>
            </span>
          </h1>

          <p className="animate-hero-reveal-delay-2 font-body text-body-lg text-on-surface-variant text-pretty max-w-[44ch]">
            An intelligent approach to understanding your skin and hair,
            designed around your individual needs.
          </p>
        </div>

        {/* RIGHT SIDE (~55%): SKINBEAUTY4U Logo Emblem + 3D Perspective Lighting & Floating Labels */}
        <div
          ref={visualColRef}
          className="w-full will-change-transform kinetic-parallax [perspective:1400px]"
        >
          <div
            ref={stageRef}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            className="relative w-full min-h-[420px] sm:min-h-[500px] lg:min-h-[640px] flex items-center justify-center"
          >
            <div
              aria-hidden="true"
              className="animate-hero-visual-sync absolute inset-12 rounded-full bg-surface-container/50 blur-3xl pointer-events-none"
            />

            <div className="animate-hero-visual-sync relative w-full max-w-[640px] flex items-center justify-center pointer-events-none px-2 sm:px-4">
              <div
                className="w-full transition-transform duration-300 ease-out will-change-transform"
                style={{
                  transform: `perspective(1200px) rotateX(${(-offset.y * 5).toFixed(2)}deg) rotateY(${(offset.x * 6).toFixed(2)}deg) translate3d(${(offset.x * 16).toFixed(2)}px, ${(offset.y * 16).toFixed(2)}px, 12px)`,
                }}
              >
                <div className="animate-gentle-float relative w-full">
                  <Image
                    src="/images/skinbeauty-logo.png"
                    alt="Skinbeauty4u logo featuring male and female profiles within a botanical and molecular ring and tagline YOUR SKIN, YOUR HAIR, OUR SCIENCE"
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
              className="animate-hero-label-1 pointer-events-none select-none hidden sm:flex items-center gap-3 absolute top-8 left-4 lg:top-12 lg:left-2 transition-transform duration-300 ease-out"
              style={{
                transform: `translate3d(${(-offset.x * 16).toFixed(2)}px, ${(-offset.y * 16).toFixed(2)}px, 24px)`,
              }}
            >
              <div className="flex items-center gap-2.5 bg-surface/92 backdrop-blur-sm border border-[#C5A477]/65 px-3.5 py-1.5 rounded-full shadow-[0_12px_28px_-12px_rgba(145,121,88,0.28)]">
                <span className="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true" />
                <span className="font-label text-label-sm uppercase text-on-surface">
                  01 — Skin Intelligence
                </span>
              </div>
              <span className="w-10 lg:w-14 h-px bg-[#C5A477]/65" aria-hidden="true" />
            </div>

            {/* Floating Label 02 */}
            <div
              className="animate-hero-label-2 pointer-events-none select-none hidden sm:flex items-center gap-3 absolute top-14 right-2 lg:top-20 lg:right-0 transition-transform duration-300 ease-out"
              style={{
                transform: `translate3d(${(-offset.x * 20).toFixed(2)}px, ${(-offset.y * 20).toFixed(2)}px, 28px)`,
              }}
            >
              <span className="w-10 lg:w-14 h-px bg-[#C5A477]/65" aria-hidden="true" />
              <div className="flex items-center gap-2.5 bg-surface/92 backdrop-blur-sm border border-[#C5A477]/65 px-3.5 py-1.5 rounded-full shadow-[0_12px_28px_-12px_rgba(145,121,88,0.28)]">
                <span className="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true" />
                <span className="font-label text-label-sm uppercase text-on-surface">
                  02 — Hair Intelligence
                </span>
              </div>
            </div>

            {/* Floating Label 03 */}
            <div
              className="animate-hero-label-3 pointer-events-none select-none hidden sm:flex items-center gap-3 absolute bottom-6 left-8 lg:bottom-10 lg:left-10 transition-transform duration-300 ease-out"
              style={{
                transform: `translate3d(${(-offset.x * 14).toFixed(2)}px, ${(-offset.y * 14).toFixed(2)}px, 22px)`,
              }}
            >
              <div className="flex items-center gap-2.5 bg-surface/92 backdrop-blur-sm border border-[#C5A477]/65 px-3.5 py-1.5 rounded-full shadow-[0_12px_28px_-12px_rgba(145,121,88,0.28)]">
                <span
                  className="w-1.5 h-1.5 rounded-full bg-accent border border-primary/40"
                  aria-hidden="true"
                />
                <span className="font-label text-label-sm uppercase text-on-surface">
                  03 — Personal Care
                </span>
              </div>
              <span className="w-10 lg:w-14 h-px bg-[#C5A477]/65" aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
