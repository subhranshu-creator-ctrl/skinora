"use client";

import { useState, type ReactNode } from "react";
import { GlowModal } from "@/components/GlowModal";
import { Footer } from "@/components/Footer";
import { Interactive3DCard } from "@/components/Interactive3DCard";
import { LandingNavbar } from "@/components/LandingNavbar";
import type { GlowDialogState } from "@/data/glowai4u";

interface AuthCardShellProps {
  eyebrow: string;
  heading: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthCardShell({
  eyebrow,
  heading,
  description,
  children,
  footer,
}: AuthCardShellProps) {
  const [dialog, setDialog] = useState<GlowDialogState>(null);

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <LandingNavbar />

      <main className="flex-1 w-full flex items-center justify-center px-6 md:px-10 py-16 lg:py-24 [perspective:1400px]">
        <Interactive3DCard
          tone="light"
          intensity="subtle"
          className="w-full max-w-[520px] rounded-2xl bg-surface-container-lowest border border-[#C5A477]/65 shadow-[0_22px_52px_-18px_rgba(145,121,88,0.22)] p-7 sm:p-10 flex flex-col gap-7"
        >
          <div className="flex flex-col gap-2.5 pb-5 border-b border-outline-variant/60">
            <span className="font-label text-mono-xs uppercase tracking-[0.16em] text-[#7A6448]">
              {eyebrow}
            </span>
            <h1 className="font-display text-headline-lg text-on-surface">
              {heading}
            </h1>
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              {description}
            </p>
          </div>

          {children}

          {footer && (
            <div className="pt-4 border-t border-outline-variant/60 flex flex-wrap items-center justify-between gap-3">
              {footer}
            </div>
          )}
        </Interactive3DCard>
      </main>

      <Footer onOpenDialog={setDialog} />
      <GlowModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
