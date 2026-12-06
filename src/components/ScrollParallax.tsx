"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { getPrefersReducedMotion, subscribeScroll } from "@/lib/scrollMotion";

interface ScrollParallaxProps {
  children: ReactNode;
  className?: string;
  speed?: number; // max vertical shift in px across viewport traverse
  scaleFrom?: number;
  scaleTo?: number;
}

export function ScrollParallax({
  children,
  className = "",
  speed = 18,
  scaleFrom = 1,
  scaleTo = 1,
}: ScrollParallaxProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      if (getPrefersReducedMotion()) {
        el.style.transform = "none";
        return;
      }

      const vh = window.innerHeight || 800;
      const vw = window.innerWidth || 1024;
      const rect = el.getBoundingClientRect();
      const center = rect.top + rect.height * 0.5;
      // Normalized -1 (below viewport) to +1 (above viewport)
      const normalized = Math.max(-1, Math.min(1, (vh * 0.5 - center) / (vh * 0.85)));

      const mobileFactor = vw < 768 ? 0.55 : 1;
      const translateY = normalized * speed * mobileFactor;

      const scaleProgress = (normalized + 1) * 0.5; // 0..1
      const scale = scaleFrom + (scaleTo - scaleFrom) * scaleProgress;

      el.style.transform = `translate3d(0, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    };

    update();
    const unsubscribe = subscribeScroll(update);

    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    media.addEventListener("change", update);

    return () => {
      unsubscribe();
      media.removeEventListener("change", update);
    };
  }, [speed, scaleFrom, scaleTo]);

  return (
    <div ref={ref} className={`will-change-transform kinetic-parallax ${className}`}>
      {children}
    </div>
  );
}
