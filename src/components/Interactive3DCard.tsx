"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { getPrefersReducedMotion } from "@/lib/scrollMotion";

export interface Interactive3DCardProps {
  children: ReactNode;
  className?: string;
  tone?: "light" | "dark";
  intensity?: "subtle" | "standard";
  as?: "div" | "article";
  ariaLabel?: string;
}

const INTERACTIVE_FORM_TAGS = new Set([
  "INPUT",
  "TEXTAREA",
  "SELECT",
  "OPTION",
]);

export function Interactive3DCard({
  children,
  className = "",
  tone = "light",
  intensity = "standard",
  as = "div",
  ariaLabel,
}: Interactive3DCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);
  const [canHoverTilt, setCanHoverTilt] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const pointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const update = () => {
      const reduced = motionQuery.matches || getPrefersReducedMotion();
      setReducedMotion(reduced);
      setCanHoverTilt(pointerQuery.matches && !reduced);
    };

    update();
    pointerQuery.addEventListener("change", update);
    motionQuery.addEventListener("change", update);
    return () => {
      pointerQuery.removeEventListener("change", update);
      motionQuery.removeEventListener("change", update);
    };
  }, []);

  const maxRotateX = intensity === "subtle" ? 2.2 : 6.5;
  const maxRotateY = intensity === "subtle" ? 2.6 : 7.5;
  const liftY = intensity === "subtle" ? -4 : -10;
  const liftZ = intensity === "subtle" ? 10 : 22;

  const paintSheen = (pctX: number, pctY: number, opacity: string) => {
    const sheen = sheenRef.current;
    if (!sheen) return;
    sheen.style.opacity = opacity;
    sheen.style.background =
      tone === "dark"
        ? `radial-gradient(380px circle at ${pctX.toFixed(1)}% ${pctY.toFixed(1)}%, rgba(232, 207, 178, 0.18), rgba(197, 164, 119, 0.06) 44%, transparent 74%)`
        : `radial-gradient(360px circle at ${pctX.toFixed(1)}% ${pctY.toFixed(1)}%, rgba(255, 251, 242, 0.38), rgba(197, 164, 119, 0.14) 42%, transparent 74%)`;
  };

  const resetCard = () => {
    const card = cardRef.current;
    const sheen = sheenRef.current;
    if (card) {
      card.style.transform = "";
    }
    if (sheen) {
      sheen.style.opacity = "0";
    }
  };

  const handleMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!canHoverTilt) return;
    const targetEl = event.target as HTMLElement | null;
    const targetTag = targetEl?.tagName;
    const activeTag = document.activeElement?.tagName;
    if (
      Boolean(targetEl?.closest("a, button, input, textarea, select, label")) ||
      (targetTag && INTERACTIVE_FORM_TAGS.has(targetTag)) ||
      (activeTag && INTERACTIVE_FORM_TAGS.has(activeTag))
    ) {
      resetCard();
      return;
    }

    const card = cardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const relX = (event.clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
    const relY = (event.clientY - rect.top) / Math.max(rect.height, 1) - 0.5;

    const rotateX = (-relY * maxRotateX).toFixed(2);
    const rotateY = (relX * maxRotateY).toFixed(2);

    card.style.transform = `perspective(1200px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) translate3d(0, ${liftY}px, ${liftZ}px)`;
    paintSheen((relX + 0.5) * 100, (relY + 0.5) * 100, "1");
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || event.pointerType === "mouse") return;
    const targetEl = event.target as HTMLElement | null;
    const targetTag = targetEl?.tagName;
    if (
      Boolean(targetEl?.closest("a, button, input, textarea, select, label")) ||
      (targetTag && INTERACTIVE_FORM_TAGS.has(targetTag))
    ) {
      resetCard();
      return;
    }

    const card = cardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const relX = (event.clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
    const relY = (event.clientY - rect.top) / Math.max(rect.height, 1) - 0.5;

    const pressTiltX = (-relY * 2.5).toFixed(2);
    const pressTiltY = (relX * 2.5).toFixed(2);
    card.style.transform = `perspective(1200px) rotateX(${pressTiltX}deg) rotateY(${pressTiltY}deg) scale(0.988) translate3d(0, 2px, 0)`;
    paintSheen((relX + 0.5) * 100, (relY + 0.5) * 100, "0.95");
  };

  const handlePointerRelease = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") {
      resetCard();
    }
  };

  const Tag = as;

  return (
    <Tag
      ref={cardRef}
      aria-label={ariaLabel}
      onMouseMove={handleMouseMove}
      onMouseLeave={resetCard}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerRelease}
      onPointerCancel={handlePointerRelease}
      className={`relative overflow-hidden transition-[transform,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform motion-reduce:transition-none motion-reduce:transform-none ${className}`}
    >
      {/* Subtle Champagne Top Specular Edge */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent ${
          tone === "dark" ? "via-[#D7B19D]/45" : "via-[#FFFBF2]/75"
        } to-transparent`}
      />

      {/* Soft Champagne Reflection Layer */}
      <div
        ref={sheenRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 opacity-0 transition-opacity duration-300 ease-out"
      />

      {children}
    </Tag>
  );
}
