"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  computeRevealProgress,
  getPrefersReducedMotion,
  smoothstep,
  subscribeScroll,
} from "@/lib/scrollMotion";

export type RevealTone =
  | "light-primary"
  | "light-secondary"
  | "dark-primary"
  | "dark-secondary";

interface TextSegment {
  text: string;
  className?: string;
}

interface ScrollRevealTextProps {
  as?: "h2" | "h3" | "p" | "span" | "div";
  text?: string;
  segments?: TextSegment[];
  className?: string;
  tone?: RevealTone;
  granularity?: "word" | "sentence";
  startRatio?: number;
  endRatio?: number;
  spread?: number;
  verticalDrift?: number;
}

type RgbTuple = readonly [number, number, number];

const TONE_COLORS: Record<RevealTone, { muted: RgbTuple; active: RgbTuple }> = {
  "light-primary": {
    muted: [184, 179, 167], // soft warm stone on ivory
    active: [41, 43, 37], // #292B25
  },
  "light-secondary": {
    muted: [188, 183, 171], // soft muted taupe
    active: [93, 95, 88], // #5D5F58
  },
  "dark-primary": {
    muted: [96, 98, 90], // muted warm slate on charcoal
    active: [245, 243, 237], // #F5F3ED
  },
  "dark-secondary": {
    muted: [88, 90, 82],
    active: [208, 206, 198], // ~on-dark-surface/80
  },
};

function interpolateRgb(muted: RgbTuple, active: RgbTuple, t: number): string {
  const r = Math.round(muted[0] + (active[0] - muted[0]) * t);
  const g = Math.round(muted[1] + (active[1] - muted[1]) * t);
  const b = Math.round(muted[2] + (active[2] - muted[2]) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

interface Token {
  content: string;
  trailingSpace: boolean;
  className?: string;
}

function tokenize(
  text: string | undefined,
  segments: TextSegment[] | undefined,
  granularity: "word" | "sentence"
): { tokens: Token[]; fullText: string } {
  const sourceSegments: TextSegment[] =
    segments && segments.length > 0
      ? segments
      : text
        ? [{ text }]
        : [];

  const fullText = sourceSegments.map((s) => s.text).join(" ").replace(/\s+/g, " ").trim();
  const tokens: Token[] = [];

  if (granularity === "sentence") {
    sourceSegments.forEach((seg, segIdx) => {
      const parts = seg.text.split(/(?<=[.!?])\s+/).filter(Boolean);
      parts.forEach((part, partIdx) => {
        const isLast =
          segIdx === sourceSegments.length - 1 && partIdx === parts.length - 1;
        tokens.push({
          content: part,
          trailingSpace: !isLast,
          className: seg.className,
        });
      });
    });
    return { tokens, fullText };
  }

  sourceSegments.forEach((seg, segIdx) => {
    const words = seg.text.trim().split(/\s+/).filter(Boolean);
    words.forEach((word, wordIdx) => {
      const isLast =
        segIdx === sourceSegments.length - 1 && wordIdx === words.length - 1;
      tokens.push({
        content: word,
        trailingSpace: !isLast,
        className: seg.className,
      });
    });
  });

  return { tokens, fullText };
}

export function ScrollRevealText({
  as = "p",
  text,
  segments,
  className = "",
  tone = "light-primary",
  granularity = "word",
  startRatio = 0.9,
  endRatio = 0.42,
  spread = 0.24,
  verticalDrift = 8,
}: ScrollRevealTextProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const tokenRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const { tokens, fullText } = useMemo(
    () => tokenize(text, segments, granularity),
    [text, segments, granularity]
  );

  const palette = TONE_COLORS[tone];
  const initialColor = interpolateRgb(palette.muted, palette.active, 0);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const applyProgress = () => {
      const reduced = getPrefersReducedMotion();
      const progress = reduced
        ? 1
        : computeRevealProgress(container, startRatio, endRatio);

      if (verticalDrift > 0) {
        const settle = reduced ? 1 : smoothstep(Math.min(progress / 0.38, 1));
        const offsetY = (1 - settle) * verticalDrift;
        container.style.transform =
          offsetY < 0.05 ? "translate3d(0, 0, 0)" : `translate3d(0, ${offsetY.toFixed(2)}px, 0)`;
      }

      const count = tokens.length;
      if (count === 0) return;

      const clampedSpread = Math.min(Math.max(spread, 0.08), 0.75);

      for (let i = 0; i < count; i++) {
        const el = tokenRefs.current[i];
        if (!el) continue;

        if (reduced) {
          el.style.color = interpolateRgb(palette.muted, palette.active, 1);
          continue;
        }

        const stepStart =
          count === 1 ? 0 : (i / (count - 1)) * (1 - clampedSpread);
        const stepEnd = stepStart + clampedSpread;
        const localProgress = smoothstep(
          (progress - stepStart) / Math.max(stepEnd - stepStart, 0.001)
        );

        el.style.color = interpolateRgb(
          palette.muted,
          palette.active,
          localProgress
        );
      }
    };

    applyProgress();
    const unsubscribe = subscribeScroll(applyProgress);

    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    media.addEventListener("change", applyProgress);

    return () => {
      unsubscribe();
      media.removeEventListener("change", applyProgress);
    };
  }, [tokens.length, palette, startRatio, endRatio, spread, verticalDrift]);

  const Tag = as;

  return (
    <div
      ref={containerRef}
      className="will-change-transform kinetic-reveal-wrap"
    >
      <Tag className={className}>
        <span className="sr-only select-none">{fullText}</span>
        <span aria-hidden="true">
          {tokens.map((token, idx) => (
            <span key={`${token.content}-${idx}`}>
              <span
                ref={(el) => {
                  tokenRefs.current[idx] = el;
                }}
                style={{ color: initialColor }}
                className={`kinetic-word transition-colors duration-200 ease-out ${token.className ?? ""}`}
              >
                {token.content}
              </span>
              {token.trailingSpace ? " " : ""}
            </span>
          ))}
        </span>
      </Tag>
    </div>
  );
}
