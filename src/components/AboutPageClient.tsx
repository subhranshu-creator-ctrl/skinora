"use client";

import { useState } from "react";
import { AlbaModal } from "@/components/AlbaModal";
import { Footer } from "@/components/Footer";
import { LandingNavbar } from "@/components/LandingNavbar";
import type { AlbaDialogState } from "@/data/alba";

export function AboutPageClient() {
  const [dialog, setDialog] = useState<AlbaDialogState>(null);

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <LandingNavbar />

      <main className="flex-1 w-full">
        <article className="w-full max-w-[820px] mx-auto px-6 sm:px-10 py-14 sm:py-20 lg:py-24 flex flex-col gap-10 sm:gap-12">
          <header className="flex flex-col gap-4 pb-8 border-b border-outline-variant/60">
            <span className="font-label text-mono-xs uppercase tracking-[0.18em] text-[#7A6448]">
              Our Vision
            </span>
            <h1 className="font-display text-[38px] sm:text-[46px] lg:text-[52px] leading-[1.08] tracking-[-0.01em] text-on-surface">
              About Skinbeauty4u
            </h1>
          </header>

          <div className="flex flex-col gap-6 font-body text-body-lg text-on-surface-variant leading-relaxed text-pretty">
            <p className="text-on-surface">
              Skinbeauty4u was created with a simple vision: to make personalised
              skincare guidance more accessible, convenient, and understandable
              for everyone.
            </p>

            <p>
              We believe that understanding your skin should not be complicated
              or expensive. Everyone deserves the opportunity to learn about
              their skin, understand their concerns, and discover a skincare
              routine that suits their individual needs.
            </p>

            <p>
              We created Skinbeauty4u to bring technology and skincare together.
              Through our platform, users can explore AI-assisted skin analysis,
              understand visible skin concerns, receive personalised skincare
              guidance, and track their skin journey over time — all from the
              comfort of their homes.
            </p>

            <p>
              Our goal is not just to provide skincare recommendations, but to
              help people make more informed decisions about their skin with
              confidence.
            </p>
          </div>

          <blockquote className="border-l-2 border-[#C5A477] pl-5 sm:pl-6 py-2">
            <p className="font-display text-[22px] sm:text-[26px] leading-snug text-on-surface text-pretty">
              <strong className="font-medium">
                Skinbeauty4u is more than a skincare platform; it is our
                commitment to making smarter, more accessible skincare a reality
                for everyone.
              </strong>
            </p>
          </blockquote>
        </article>
      </main>

      <Footer onOpenDialog={setDialog} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
