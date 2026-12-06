"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { getPrefersReducedMotion } from "@/lib/scrollMotion";

interface ScrollRevealBlockProps {
  children: ReactNode;
  className?: string;
  delayMs?: number;
  offsetY?: number;
}

export function ScrollRevealBlock({
  children,
  className = "",
  delayMs = 0,
  offsetY = 14,
}: ScrollRevealBlockProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (getPrefersReducedMotion()) {
      el.style.opacity = "1";
      el.style.transform = "none";
      return;
    }

    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || 800;

    // Only stage entrance for elements that start below the initial viewport fold
    if (rect.top <= vh * 0.94) {
      el.style.opacity = "1";
      el.style.transform = "translate3d(0, 0, 0)";
      return;
    }

    el.style.opacity = "0";
    el.style.transform = `translate3d(0, ${offsetY}px, 0)`;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            el.style.transition = `opacity 720ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms, transform 780ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms`;
            el.style.opacity = "1";
            el.style.transform = "translate3d(0, 0, 0)";
            observer.disconnect();
          }
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -5% 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [delayMs, offsetY]);

  return (
    <div ref={ref} className={`kinetic-reveal-block ${className}`}>
      {children}
    </div>
  );
}

interface ScrollHairlineProps {
  className?: string;
}

export function ScrollHairline({ className = "" }: ScrollHairlineProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (getPrefersReducedMotion()) {
      el.style.transform = "scaleX(1)";
      el.style.opacity = "1";
      return;
    }

    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    if (rect.top <= vh * 0.94) {
      el.style.transform = "scaleX(1)";
      el.style.opacity = "1";
      return;
    }

    el.style.transformOrigin = "left center";
    el.style.transform = "scaleX(0.18)";
    el.style.opacity = "0.3";

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            el.style.transition =
              "transform 900ms cubic-bezier(0.22, 1, 0.36, 1), opacity 650ms ease-out";
            el.style.transform = "scaleX(1)";
            el.style.opacity = "1";
            observer.disconnect();
          }
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return <div ref={ref} aria-hidden="true" className={className} />;
}
