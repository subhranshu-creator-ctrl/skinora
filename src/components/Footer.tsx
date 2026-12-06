import Link from "next/link";
import { AlbaLogoMark } from "@/components/Icons";
import type { AlbaDialogState } from "@/data/alba";
import { SUPPORT_EMAIL, SUPPORT_MAILTO_HREF } from "@/lib/support/constants";

interface FooterProps {
  onOpenDialog: (dialog: AlbaDialogState) => void;
}

export function Footer({ onOpenDialog }: FooterProps) {
  return (
    <footer className="w-full bg-dark-surface text-on-dark-surface border-t border-on-dark-surface/15">
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 pt-16 pb-12 flex flex-col gap-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
          {/* LEFT: Brand Logo & Support Email */}
          <div className="md:col-span-5 flex flex-col gap-4">
            <Link
              href="/#home"
              aria-label="skinbeauty Home"
              className="inline-flex items-center gap-3 self-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
            >
              <AlbaLogoMark className="h-6 w-6 text-on-dark-surface" />
              <span className="font-display text-headline-md text-on-dark-surface">
                skinbeauty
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
                href={SUPPORT_MAILTO_HREF}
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
                href="/#home"
                className="font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                About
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
              <button
                type="button"
                onClick={() => onOpenDialog({ type: "contact" })}
                className="cursor-pointer font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Contact Us
              </button>
              <a
                href={SUPPORT_MAILTO_HREF}
                className="font-body text-body-md text-on-dark-surface/85 hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Email Us
              </a>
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
          </div>
        </div>

        {/* BOTTOM: Copyright & Secondary Links */}
        <div className="pt-8 border-t border-on-dark-surface/15 flex flex-col sm:flex-row items-center justify-between gap-4">
          <span className="font-label text-mono-xs text-on-dark-surface/60">
            &copy; 2026 skinbeauty Intelligence. All rights reserved.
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
