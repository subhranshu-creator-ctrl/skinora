"use client";

import { useEffect, useState } from "react";

type ScrollListener = () => void;

const listeners = new Set<ScrollListener>();
let rafId: number | null = null;
let attached = false;

function flushScrollListeners() {
  rafId = null;
  listeners.forEach((listener) => {
    listener();
  });
}

function scheduleFlush() {
  if (rafId !== null) return;
  rafId = window.requestAnimationFrame(flushScrollListeners);
}

function attachGlobalListeners() {
  if (attached || typeof window === "undefined") return;
  attached = true;
  window.addEventListener("scroll", scheduleFlush, { passive: true });
  window.addEventListener("resize", scheduleFlush, { passive: true });
}

function detachGlobalListeners() {
  if (!attached || typeof window === "undefined") return;
  attached = false;
  window.removeEventListener("scroll", scheduleFlush);
  window.removeEventListener("resize", scheduleFlush);
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
}

export function subscribeScroll(listener: ScrollListener): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  listeners.add(listener);
  attachGlobalListeners();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      detachGlobalListeners();
    }
  };
}

export function getPrefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return reduced;
}

export function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function smoothstep(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

/**
 * Computes normalized 0..1 reveal progress for an element entering the viewport.
 * Smoothly completes to 1 near the bottom of the document so closing sections
 * always reach full clarity without requiring extra scroll slack.
 */
export function computeRevealProgress(
  element: HTMLElement,
  startRatio = 0.9,
  endRatio = 0.42
): number {
  const vh = window.innerHeight || 1;
  const rect = element.getBoundingClientRect();
  const startY = vh * startRatio;
  const endY = vh * endRatio;
  const span = Math.max(startY - endY, 1);

  let progress = clamp01((startY - rect.top) / span);

  if (rect.top < vh * 0.96) {
    const docHeight = document.documentElement.scrollHeight;
    const remaining = Math.max(0, docHeight - (window.scrollY + vh));
    if (remaining < 160) {
      const bottomBoost = clamp01(1 - remaining / 160);
      progress = Math.max(progress, bottomBoost);
    }
  }

  return progress;
}
