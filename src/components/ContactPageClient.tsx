"use client";

import Link from "next/link";
import { useState } from "react";
import { AlbaModal } from "@/components/AlbaModal";
import { Footer } from "@/components/Footer";
import { LandingNavbar } from "@/components/LandingNavbar";
import { SupportEnquiryForm } from "@/components/SupportEnquiryForm";
import type { AlbaDialogState } from "@/data/alba";
import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from "@/lib/seo";
import { SUPPORT_EMAIL } from "@/lib/support/constants";

export function ContactPageClient() {
  const [dialog, setDialog] = useState<AlbaDialogState>(null);

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <LandingNavbar />

      <main className="flex-1 w-full">
        <div className="w-full max-w-[960px] mx-auto px-6 sm:px-10 py-14 sm:py-20 lg:py-24 flex flex-col gap-12">
          <header className="flex flex-col gap-3 pb-8 border-b border-outline-variant/60">
            <span className="font-label text-[11px] uppercase tracking-[0.2em] text-[#7A6448]">
              Contact &amp; Support ·{" "}
              <em className="font-display italic text-[13px] normal-case tracking-[0.02em]">
                Skinbeauty4u
              </em>
            </span>
            <h1 className="font-display text-[38px] sm:text-[46px] leading-[1.08] tracking-[-0.01em] text-on-surface">
              Get in Touch with Skinbeauty4u
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant max-w-[58ch] leading-relaxed">
              Have a question about AI skin analysis, consultancy reports, account access, or partnerships? Send your enquiry directly to our support team.
            </p>
          </header>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <section
              aria-labelledby="contact-form-heading"
              className="lg:col-span-7 rounded-2xl border border-[#C5A477]/50 bg-white p-6 sm:p-8"
            >
              <h2
                id="contact-form-heading"
                className="font-display text-[26px] text-on-surface mb-4"
              >
                Send a Direct Enquiry
              </h2>
              <SupportEnquiryForm />
            </section>

            <aside className="lg:col-span-5 flex flex-col gap-5">
              <div className="rounded-2xl border border-outline-variant/70 bg-[#FAF8F2] p-6 flex flex-col gap-3">
                <span className="font-label text-[10.5px] uppercase tracking-[0.14em] text-[#7A6448]">
                  Direct Support Email
                </span>
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="font-body text-[15px] font-medium text-on-surface underline underline-offset-4 decoration-[#C5A477] break-all"
                >
                  {SUPPORT_EMAIL}
                </a>
                <p className="font-body text-[13px] text-on-surface-variant">
                  Mon–Sat, 10:00 AM – 6:00 PM IST
                </p>
              </div>

              <div className="rounded-2xl border border-outline-variant/70 bg-[#FAF8F2] p-6 flex flex-col gap-3">
                <span className="font-label text-[10.5px] uppercase tracking-[0.14em] text-[#7A6448]">
                  Official Channels
                </span>
                <div className="flex flex-col gap-2 font-body text-[14px]">
                  <a
                    href={INSTAGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-on-surface underline underline-offset-4 decoration-[#C5A477]"
                  >
                    Instagram: {INSTAGRAM_HANDLE}
                  </a>
                  <Link
                    href="/cofounder"
                    className="text-on-surface underline underline-offset-4 decoration-[#C5A477]"
                  >
                    Leadership: Subhranshu Sekhar (Co-Founder &amp; CEO)
                  </Link>
                  <Link
                    href="/about"
                    className="text-on-surface underline underline-offset-4 decoration-[#C5A477]"
                  >
                    About Skinbeauty4u
                  </Link>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </main>

      <Footer onOpenDialog={setDialog} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
