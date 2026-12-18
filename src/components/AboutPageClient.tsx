"use client";

import Link from "next/link";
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
        <article className="w-full max-w-[860px] mx-auto px-6 sm:px-10 py-14 sm:py-20 lg:py-24 flex flex-col gap-12 sm:gap-14">
          {/* Editorial Header */}
          <header className="flex flex-col gap-4 pb-8 border-b border-outline-variant/60">
            <span className="font-label text-mono-xs uppercase tracking-[0.18em] text-[#7A6448]">
              Our Story &amp; Stewardship
            </span>
            <h1 className="font-display text-[38px] sm:text-[46px] lg:text-[52px] leading-[1.08] tracking-[-0.01em] text-on-surface">
              About Skinbeauty4u
            </h1>
          </header>

          {/* Meet Our Founders */}
          <section
            aria-labelledby="founders-heading"
            className="flex flex-col gap-6"
          >
            <h2
              id="founders-heading"
              className="font-display text-[28px] sm:text-[34px] leading-[1.16] text-on-surface"
            >
              Meet Our Founders
            </h2>

            <div className="flex flex-col gap-5 font-body text-body-lg text-on-surface-variant leading-relaxed text-pretty">
              <p className="text-on-surface">
                Hi! I&apos;m{" "}
                <strong className="font-semibold text-on-surface">
                  Kanhu Charan, Founder of Skinbeauty4u
                </strong>
                , working alongside{" "}
                <strong className="font-semibold text-on-surface">
                  Subhranshu Sekhar Panda, our Co-Founder
                </strong>
                .
              </p>

              <p>
                We started Skinbeauty4u with a simple vision: to make
                personalised skincare guidance more accessible, convenient, and
                understandable for everyone.
              </p>

              <p>
                We believe that understanding your skin should not be
                complicated or expensive. Everyone deserves the opportunity to
                learn about their skin, understand their concerns, and discover a
                skincare routine that suits their individual needs.
              </p>

              <p>
                We created Skinbeauty4u to bring technology and skincare
                together. Through our platform, users can explore AI-assisted
                skin analysis, understand visible skin concerns, receive
                personalised skincare guidance, and track their skin journey over
                time — all from the comfort of their homes.
              </p>

              <p>
                Our goal is not just to provide skincare recommendations, but to
                help people make more informed decisions about their skin with
                confidence.
              </p>
            </div>

            <blockquote className="mt-2 border-l-2 border-[#C5A477] pl-5 sm:pl-6 py-1.5">
              <p className="font-display text-[22px] sm:text-[26px] leading-snug text-on-surface text-pretty">
                <strong className="font-medium">
                  Skinbeauty4u is more than a skincare platform; it is our
                  journey towards making smarter, more accessible skincare a
                  reality for everyone.
                </strong>
              </p>
            </blockquote>
          </section>

          <hr className="border-outline-variant/55" />

          {/* How We Use Your Data */}
          <section
            aria-labelledby="data-usage-heading"
            className="flex flex-col gap-6"
          >
            <h2
              id="data-usage-heading"
              className="font-display text-[28px] sm:text-[34px] leading-[1.16] text-on-surface"
            >
              How We Use Your Data
            </h2>

            <div className="flex flex-col gap-5 font-body text-body-lg text-on-surface-variant leading-relaxed text-pretty">
              <p>
                We use the information you provide to create and manage your
                account, analyse uploaded skin images, prepare your personalised
                Skin Consultancy Report, support progress tracking when you
                choose to save it, maintain platform security, and improve our
                services.
              </p>

              <p>
                We respect your privacy. We do not sell your personal
                information or make your uploaded images publicly available
                without your permission.
              </p>

              <p>
                Our platform provides AI-assisted skincare insights for
                informational and cosmetic guidance. It is not a substitute for
                professional medical advice, diagnosis, or treatment.
              </p>

              <p className="text-on-surface pt-1">
                <strong className="font-semibold">
                  Please read our policies carefully before creating an account.
                </strong>
              </p>
            </div>

            <ul className="flex flex-col gap-2.5 pl-1 font-body text-body-md text-on-surface">
              <li className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[#B89566]"
                />
                <button
                  type="button"
                  onClick={() => setDialog({ type: "privacy" })}
                  className="cursor-pointer text-[#7A6448] hover:text-on-surface underline underline-offset-4 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                >
                  Privacy Policy
                </button>
              </li>
              <li className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[#B89566]"
                />
                <button
                  type="button"
                  onClick={() => setDialog({ type: "terms" })}
                  className="cursor-pointer text-[#7A6448] hover:text-on-surface underline underline-offset-4 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                >
                  Terms &amp; Conditions
                </button>
              </li>
            </ul>

            <div className="pt-6 border-t border-outline-variant/55">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 font-body text-body-md font-medium text-[#7A6448] hover:text-on-surface underline underline-offset-4 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
              >
                Back to Skinbeauty4u: https://skinbeauty4u.in/
              </Link>
            </div>
          </section>
        </article>
      </main>

      <Footer onOpenDialog={setDialog} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
