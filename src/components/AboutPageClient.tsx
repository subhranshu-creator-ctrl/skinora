"use client";

import Image from "next/image";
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
        <article className="w-full max-w-[820px] mx-auto px-6 sm:px-10 py-14 sm:py-20 lg:py-24 flex flex-col gap-12">
          <header className="flex flex-col gap-4 pb-8 border-b border-outline-variant/60">
            <h1 className="font-display text-[38px] sm:text-[46px] lg:text-[52px] leading-[1.08] tracking-[-0.01em] text-on-surface">
              About <em className="italic font-medium">Skinbeauty4u</em>
            </h1>
            <p className="font-tagline uppercase text-[11px] tracking-[0.2em] text-[#7A6448]">
              YOUR SKIN, YOUR HAIR, OUR SCIENCE
            </p>
          </header>

          <section
            aria-labelledby="about-ceo-heading"
            className="flex flex-col gap-6 font-body text-body-lg text-on-surface-variant leading-relaxed text-pretty"
          >
            <h2
              id="about-ceo-heading"
              className="font-display text-[26px] sm:text-[32px] leading-[1.18] tracking-[-0.01em] text-on-surface"
            >
              Meet the People Behind Skinbeauty4u
            </h2>

            <div className="rounded-2xl border border-[#C5A477]/55 bg-[#FAF8F2] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="shrink-0 h-24 w-24 sm:h-28 sm:w-28 rounded-full p-1.5 bg-gradient-to-br from-[#F4EDE0] via-[#FAF8F2] to-[#E9DBC3] border border-[#C5A477]/75 shadow-sm overflow-hidden mx-auto sm:mx-0">
                <div className="relative w-full h-full overflow-hidden rounded-full">
                  <Image
                    src="/images/subhranshu-sekhar.jpg"
                    alt="Subhranshu Sekhar Panda — Co-Founder and CEO of Skinbeauty4u"
                    fill
                    sizes="(max-width: 640px) 96px, 112px"
                    className="object-cover object-center scale-[1.13]"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5 text-center sm:text-left">
                <h3 className="font-display text-[24px] sm:text-[26px] leading-tight text-on-surface font-medium">
                  Subhranshu Sekhar Panda
                </h3>
                <p className="font-label text-[12px] uppercase tracking-[0.14em] text-[#7A6448]">
                  Co-Founder and CEO
                </p>
                <p className="font-body text-[14px] text-on-surface-variant leading-relaxed">
                  Co-Founder and CEO of{" "}
                  <em className="font-display italic text-[1.06em] text-on-surface">
                    Skinbeauty4u
                  </em>
                </p>
                <div className="pt-2">
                  <Link
                    href="/cofounder"
                    className="inline-flex items-center gap-2 rounded-full bg-[#27211C] text-[#FAF8F2] px-5 py-2 font-body text-[13px] font-medium hover:bg-[#3A352E] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27211C]"
                  >
                    <span>Leadership Profile</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </div>
            </div>

            <p className="text-on-surface">
              Hi! I&apos;m{" "}
              <strong className="font-semibold text-on-surface">
                Subhranshu Sekhar Panda, Co-Founder and CEO of{" "}
                <em className="font-display italic font-medium text-[1.08em]">
                  Skinbeauty4u
                </em>
                .
              </strong>
            </p>

            <p>
              We started{" "}
              <em className="font-display italic text-[1.08em] text-on-surface">
                Skinbeauty4u
              </em>{" "}
              with a simple vision: to make personalised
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
              We created{" "}
              <em className="font-display italic text-[1.08em] text-on-surface">
                Skinbeauty4u
              </em>{" "}
              to bring technology and skincare together.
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

            <p className="text-on-surface border-l-2 border-[#C5A477] pl-5 sm:pl-6 py-1.5">
              <strong className="font-semibold text-on-surface">
                <em className="font-display italic font-medium text-[1.08em]">
                  Skinbeauty4u
                </em>{" "}
                is more than a skincare platform; it is our journey
                towards making smarter, more accessible skincare a reality for
                everyone.
              </strong>
            </p>
          </section>

          <section
            aria-labelledby="about-data-heading"
            className="pt-10 border-t border-outline-variant/60 flex flex-col gap-6 font-body text-body-lg text-on-surface-variant leading-relaxed text-pretty"
          >
            <h2
              id="about-data-heading"
              className="font-display text-[26px] sm:text-[32px] leading-[1.18] tracking-[-0.01em] text-on-surface"
            >
              How We Use Your Data
            </h2>

            <p>
              We use the information you provide to create and manage your
              account, analyse uploaded skin images, prepare your personalised
              Skin Consultancy Report, support progress tracking when you choose
              to save it, maintain platform security, and improve our services.
            </p>

            <p>
              We respect your privacy. We do not sell your personal information
              or make your uploaded images publicly available without your
              permission.
            </p>

            <p>
              Our platform provides AI-assisted skincare insights for
              informational and cosmetic guidance. It is not a substitute for
              professional medical advice, diagnosis, or treatment.
            </p>

            <p className="text-on-surface">
              <strong className="font-semibold text-on-surface">
                Please read our policies carefully before creating an account.
              </strong>
            </p>

            <ul className="list-disc pl-6 flex flex-col gap-2.5 text-on-surface">
              <li>
                <button
                  type="button"
                  onClick={() => setDialog({ type: "privacy" })}
                  className="cursor-pointer font-body text-body-lg text-on-surface underline underline-offset-4 decoration-[#C5A477] hover:text-[#7A6448] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setDialog({ type: "terms" })}
                  className="cursor-pointer font-body text-body-lg text-on-surface underline underline-offset-4 decoration-[#C5A477] hover:text-[#7A6448] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                >
                  Terms &amp; Conditions
                </button>
              </li>
            </ul>

            <p className="pt-4 text-on-surface">
              <strong className="font-semibold text-on-surface">
                Back to{" "}
                <em className="font-display italic font-medium text-[1.06em]">
                  Skinbeauty4u
                </em>
                :
              </strong>{" "}
              <a
                href="https://skinbeauty4u.in"
                className="underline underline-offset-4 decoration-[#C5A477] text-on-surface hover:text-[#7A6448] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary break-all"
              >
                https://skinbeauty4u.in
              </a>
            </p>
          </section>
        </article>
      </main>

      <Footer onOpenDialog={setDialog} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
