"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { AlbaModal } from "@/components/AlbaModal";
import { Footer } from "@/components/Footer";
import { ArrowForwardIcon, InstagramIcon } from "@/components/Icons";
import { LandingNavbar } from "@/components/LandingNavbar";
import type { AlbaDialogState } from "@/data/alba";
import type { PublicLeadershipProfile } from "@/lib/seo";

interface CofounderProfileClientProps {
  profile: PublicLeadershipProfile;
  hasPortrait: boolean;
  websiteUrl: string;
}

export function CofounderProfileClient({
  profile,
  hasPortrait,
  websiteUrl,
}: CofounderProfileClientProps) {
  const [dialog, setDialog] = useState<AlbaDialogState>(null);

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <LandingNavbar />

      <main className="flex-1 w-full">
        <article className="w-full max-w-[1040px] mx-auto px-6 sm:px-10 py-14 sm:py-20 lg:py-24 flex flex-col gap-14">
          {/* Editorial Hero: Portrait + Identity */}
          <header className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 items-center pb-12 border-b border-outline-variant/60">
            <div className="md:col-span-5 flex justify-center">
              <div className="w-full max-w-[340px] sm:max-w-[370px] aspect-square rounded-full p-2.5 sm:p-3 bg-gradient-to-br from-[#F4EDE0] via-[#FAF8F2] to-[#E9DBC3] border border-[#C5A477]/75 shadow-[0_22px_54px_-18px_rgba(39,33,28,0.22)]">
                <div className="relative w-full h-full overflow-hidden rounded-full bg-[#FAF8F2] ring-1 ring-[#C5A477]/50 flex items-center justify-center">
                  {hasPortrait ? (
                    <Image
                      src={profile.portraitRelPath}
                      alt={`${profile.name} — ${profile.organizationDesignation}`}
                      fill
                      priority
                      sizes="(max-width: 768px) 340px, 370px"
                      className="object-cover object-center scale-[1.13]"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-center px-6 py-8 gap-4">
                      <div className="flex h-24 w-24 items-center justify-center rounded-full border border-[#C5A477] bg-[#FAF8F2] shadow-inner">
                        <span className="font-display italic text-[34px] text-[#7A6448] tracking-[0.04em]">
                          SS
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        <p className="font-display text-[22px] text-[#27211C]">
                          {profile.name}
                        </p>
                        <p className="font-label text-[10.5px] uppercase tracking-[0.16em] text-[#7A6448]">
                          {profile.designation}
                        </p>
                        <p className="font-body text-[12px] text-[#5D584F] max-w-[26ch] mx-auto pt-1.5 leading-relaxed">
                          Skinbeauty4u Leadership Profile
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="md:col-span-7 flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <span className="font-label text-[11px] uppercase tracking-[0.2em] text-[#7A6448]">
                  Leadership Profile ·{" "}
                  <em className="font-display italic text-[13px] normal-case tracking-[0.02em]">
                    Skinbeauty4u
                  </em>
                </span>
                <h1 className="font-display text-[40px] sm:text-[48px] lg:text-[54px] leading-[1.06] tracking-[-0.01em] text-on-surface">
                  {profile.name}
                </h1>
                <p className="font-display italic text-[22px] sm:text-[25px] text-[#7A6448]">
                  {profile.organizationDesignation}
                </p>
              </div>

              <p className="font-body text-body-lg text-on-surface-variant leading-relaxed text-pretty">
                {profile.shortBio}
              </p>

              {/* Official Public Links */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  href="/ai-analysis"
                  className="inline-flex items-center gap-2 rounded-full bg-[#27211C] text-[#FAF8F2] px-5 py-2.5 font-body text-[13px] font-medium hover:bg-[#3A352E] transition-colors"
                >
                  <span>Explore Skinbeauty4u AI</span>
                  <ArrowForwardIcon className="h-4 w-4" />
                </Link>

                <a
                  href={profile.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full border border-[#C5A477] bg-[#FAF8F2] px-4 py-2.5 font-body text-[13px] text-[#27211C] hover:border-[#27211C] transition-colors"
                >
                  <InstagramIcon className="h-4 w-4 text-[#7A6448]" />
                  <span>{profile.instagramHandle}</span>
                </a>

                {profile.linkedInUrl && (
                  <a
                    href={profile.linkedInUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-full border border-outline-variant bg-white px-4 py-2.5 font-body text-[13px] text-[#27211C] hover:border-[#27211C] transition-colors"
                  >
                    <span>LinkedIn Profile</span>
                  </a>
                )}
              </div>
            </div>
          </header>

          {/* Biography & Startup Story */}
          <section
            aria-labelledby="cofounder-bio-heading"
            className="grid grid-cols-1 md:grid-cols-12 gap-8"
          >
            <div className="md:col-span-4">
              <span className="font-label text-[10.5px] uppercase tracking-[0.16em] text-[#7A6448]">
                01 / Biography
              </span>
              <h2
                id="cofounder-bio-heading"
                className="font-display text-[28px] sm:text-[32px] leading-[1.14] text-on-surface mt-2"
              >
                Leadership at{" "}
                <em className="italic font-medium">Skinbeauty4u</em>
              </h2>
            </div>

            <div className="md:col-span-8 flex flex-col gap-5 font-body text-body-lg text-on-surface-variant leading-relaxed text-pretty">
              {profile.paragraphs.map((para) => (
                <p key={para}>{para}</p>
              ))}
            </div>
          </section>

          {/* Why Skinbeauty4u Was Founded */}
          <section
            aria-labelledby="cofounder-origin-heading"
            className="pt-10 border-t border-outline-variant/60 grid grid-cols-1 md:grid-cols-12 gap-8"
          >
            <div className="md:col-span-4">
              <span className="font-label text-[10.5px] uppercase tracking-[0.16em] text-[#7A6448]">
                02 / Startup Purpose
              </span>
              <h2
                id="cofounder-origin-heading"
                className="font-display text-[28px] sm:text-[32px] leading-[1.14] text-on-surface mt-2"
              >
                Why Skinbeauty4u Was Built
              </h2>
            </div>

            <div className="md:col-span-8 flex flex-col gap-5 font-body text-body-lg text-on-surface-variant leading-relaxed text-pretty">
              {profile.whyFounded.map((para) => (
                <p key={para}>{para}</p>
              ))}
            </div>
          </section>

          {/* Vision, Mission & AI Platform */}
          <section
            aria-labelledby="cofounder-vision-heading"
            className="pt-10 border-t border-outline-variant/60 flex flex-col gap-8"
          >
            <div>
              <span className="font-label text-[10.5px] uppercase tracking-[0.16em] text-[#7A6448]">
                03 / Direction &amp; Platform
              </span>
              <h2
                id="cofounder-vision-heading"
                className="font-display text-[28px] sm:text-[32px] leading-[1.14] text-on-surface mt-2"
              >
                Vision, Mission &amp; AI Skin Analysis
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="rounded-2xl border border-[#C5A477]/50 bg-[#FAF8F2] p-6 sm:p-7 flex flex-col gap-2.5">
                <span className="font-label text-[10.5px] uppercase tracking-[0.14em] text-[#7A6448]">
                  Vision
                </span>
                <p className="font-body text-[15px] text-[#27211C] leading-relaxed">
                  {profile.vision}
                </p>
              </div>
              <div className="rounded-2xl border border-[#C5A477]/50 bg-[#FAF8F2] p-6 sm:p-7 flex flex-col gap-2.5">
                <span className="font-label text-[10.5px] uppercase tracking-[0.14em] text-[#7A6448]">
                  Mission
                </span>
                <p className="font-body text-[15px] text-[#27211C] leading-relaxed">
                  {profile.mission}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-outline-variant/70 bg-white p-6 sm:p-8 flex flex-col gap-3">
              <span className="font-label text-[10.5px] uppercase tracking-[0.14em] text-[#0F3D2E]">
                AI-Powered Skin Analysis Online Platform
              </span>
              <p className="font-body text-body-lg text-on-surface-variant leading-relaxed">
                {profile.platformOverview}
              </p>
              <p className="font-body text-[13px] text-[#6B655D]">
                Note: Skinbeauty4u provides informational cosmetic insights and
                does not provide clinical diagnoses or medical treatment.
              </p>
            </div>
          </section>

          {/* Verified Entity & Navigation Footer */}
          <section
            aria-labelledby="cofounder-links-heading"
            className="pt-10 border-t border-outline-variant/60 flex flex-col sm:flex-row sm:items-center justify-between gap-6"
          >
            <div className="space-y-1">
              <h2
                id="cofounder-links-heading"
                className="font-display text-[22px] text-on-surface"
              >
                Official Skinbeauty4u Links
              </h2>
              <p className="font-body text-[13.5px] text-on-surface-variant">
                Website:{" "}
                <a
                  href={websiteUrl}
                  className="text-on-surface underline underline-offset-4 decoration-[#C5A477]"
                >
                  {websiteUrl}
                </a>{" "}
                · Instagram:{" "}
                <a
                  href={profile.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-on-surface underline underline-offset-4 decoration-[#C5A477]"
                >
                  {profile.instagramHandle}
                </a>
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href="/about"
                className="rounded-full border border-outline-variant bg-white px-4 py-2 font-body text-[13px] text-on-surface hover:border-[#C5A477] transition-colors"
              >
                About Skinbeauty4u
              </Link>
              <Link
                href="/contact"
                className="rounded-full border border-outline-variant bg-white px-4 py-2 font-body text-[13px] text-on-surface hover:border-[#C5A477] transition-colors"
              >
                Contact Support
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
