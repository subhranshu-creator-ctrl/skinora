import Link from "next/link";
import { CustomerReviewsCarousel } from "@/components/CustomerReviewsCarousel";
import { AlbaLogoMark, InstagramIcon } from "@/components/Icons";
import type { AlbaDialogState } from "@/data/alba";
import { SUPPORT_EMAIL } from "@/lib/support/constants";

const INSTAGRAM_URL = "https://www.instagram.com/care.skinbeauty4u/";
const FEEDBACK_FORM_URL = "https://forms.gle/N1cLABqRguDVvVKe8";

interface FooterProps {
  onOpenDialog: (dialog: AlbaDialogState) => void;
  showReviewsCarousel?: boolean;
}

export function Footer({
  onOpenDialog,
  showReviewsCarousel = true,
}: FooterProps) {
  return (
    <footer className="w-full bg-dark-surface text-on-dark-surface border-t border-on-dark-surface/15">
      {showReviewsCarousel && <CustomerReviewsCarousel />}
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 pt-16 pb-12 flex flex-col gap-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
          {/* LEFT: Brand Logo & Support Email */}
          <div className="md:col-span-5 flex flex-col gap-4">
            <Link
              href="/#home"
              aria-label="Skinbeauty4u Home"
              className="inline-flex items-center gap-3 self-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
            >
              <AlbaLogoMark className="h-6 w-6 text-on-dark-surface shrink-0" />
              <span className="flex flex-col">
                <span className="font-display italic text-[28px] sm:text-[31px] leading-none text-on-dark-surface tracking-[0.02em]">
                  Skinbeauty4u
                </span>
                <span className="mt-1.5 font-tagline uppercase text-[9px] tracking-[0.18em] text-accent">
                  YOUR SKIN, YOUR HAIR, OUR SCIENCE
                </span>
              </span>
            </Link>
            <p className="font-body text-body-md text-on-dark-surface/70 max-w-[36ch]">
              Quiet-luxury AI intelligence for understanding your skin, hair,
              and everyday rituals with clarity.
            </p>
            <div className="pt-1 flex flex-col gap-1">
              <span className="font-label text-mono-xs uppercase text-accent">
                Support
              </span>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="self-start font-body text-body-md text-on-dark-surface underline underline-offset-4 decoration-on-dark-surface/30 hover:decoration-accent transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                {SUPPORT_EMAIL}
              </a>
            </div>
          </div>

          {/* CENTRE: Platform Links */}
          <div className="md:col-span-4 flex flex-col gap-3">
            <span className="font-label text-mono-xs uppercase text-accent">
              Platform
            </span>
            <nav
              aria-label="Footer Platform Navigation"
              className="flex flex-col gap-2.5 items-start"
            >
              <Link
                href="/ai-analysis"
                className="font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                AI Analysis
              </Link>
              <Link
                href="/#skin"
                className="font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Hair Intelligence
              </Link>
              <Link
                href="/#space"
                className="font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Personal Space
              </Link>
              <Link
                href="/#pricing"
                className="font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Subscription Plans
              </Link>
              <Link
                href="/about"
                className="font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                About Us
              </Link>
              <Link
                href="/cofounder"
                className="font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Co-Founder &amp; CEO
              </Link>
            </nav>
          </div>

          {/* RIGHT: Legal & Contact */}
          <div className="md:col-span-3 flex flex-col gap-3">
            <span className="font-label text-mono-xs uppercase text-accent">
              Connect
            </span>
            <nav
              aria-label="Footer Legal Navigation"
              className="flex flex-col gap-2.5 items-start"
            >
              <Link
                href="/contact"
                className="font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Contact Us
              </Link>
              <a
                href={FEEDBACK_FORM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Feedback &amp; Experience
              </a>
              <Link
                href="/reviews"
                className="font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Customer Reviews
              </Link>
              <button
                type="button"
                onClick={() => onOpenDialog({ type: "privacy" })}
                className="cursor-pointer font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Privacy
              </button>
              <button
                type="button"
                onClick={() => onOpenDialog({ type: "terms" })}
                className="cursor-pointer font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Terms
              </button>
              <button
                type="button"
                onClick={() => onOpenDialog({ type: "journal" })}
                className="cursor-pointer font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Instagram · Journal
              </button>
            </nav>
            <div className="pt-2 flex items-center">
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram @care.skinbeauty4u"
                className="group inline-flex items-center gap-2.5 rounded-full border border-accent/45 bg-on-dark-surface/[0.03] pl-1.5 pr-3.5 py-1 text-on-dark-surface/90 transition-all duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:border-accent hover:text-accent hover:bg-on-dark-surface/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent active:scale-[0.98] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <span className="inline-flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full border border-on-dark-surface/20 text-accent transition-colors group-hover:border-accent/70">
                  <InstagramIcon className="h-[16px] w-[16px] sm:h-[17px] sm:w-[17px] transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-110 motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
                </span>
                <span className="font-body text-[13.5px] sm:text-[14px] tracking-[0.01em] text-on-dark-surface group-hover:text-accent whitespace-nowrap">
                  @care.skinbeauty4u
                </span>
              </a>
            </div>
          </div>
        </div>

        {/* BOTTOM: Copyright & Secondary Links */}
        <div className="pt-8 border-t border-on-dark-surface/15 flex flex-col sm:flex-row items-center justify-between gap-4">
          <span className="font-label text-mono-xs text-on-dark-surface/60">
            &copy; 2026{" "}
            <span className="font-display italic text-[13px] tracking-[0.02em] text-on-dark-surface/85">
              Skinbeauty4u
            </span>
            . All rights reserved.
          </span>
          <div className="flex items-center gap-6">
            <span className="font-label text-mono-xs text-on-dark-surface/60">
              Informational Visual Guidance
            </span>
            <span className="font-label text-mono-xs text-on-dark-surface/60">
              London · Paris · Tokyo
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
