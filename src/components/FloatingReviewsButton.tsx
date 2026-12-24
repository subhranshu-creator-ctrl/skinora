"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const HIDDEN_PREFIXES = [
  "/reviews",
  "/dashboard",
  "/ai-analysis/dashboard",
  "/signin",
  "/signup",
  "/forgot-password",
  "/reset-password",
];

function GoldStarIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2.75l2.74 5.55 6.13.89-4.43 4.32 1.05 6.1L12 16.73 6.51 19.61l1.05-6.1-4.43-4.32 6.13-.89L12 2.75z" />
    </svg>
  );
}

export function FloatingReviewsButton() {
  const pathname = usePathname() || "/";

  if (HIDDEN_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return null;
  }

  return (
    <div className="fixed bottom-[5.05rem] right-4 sm:bottom-[5.95rem] sm:right-6 z-[44]">
      <Link
        href="/reviews"
        aria-label="Read customer reviews and share your feedback"
        className="inline-flex items-center gap-2 rounded-full bg-[#FBF9F3]/95 backdrop-blur-md text-[#27211C] border border-[#C5A477]/85 px-3.5 py-2 sm:px-4 sm:py-2.5 shadow-[0_14px_34px_-10px_rgba(39,33,28,0.28),0_6px_16px_-6px_rgba(182,154,105,0.26)] transition-all duration-300 hover:-translate-y-0.5 hover:border-[#8D6E42] hover:bg-[#F5F1E8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27211C] group"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#27211C] text-[#D8C2A0] border border-[#C5A477]/60 transition-transform duration-300 group-hover:scale-105">
          <GoldStarIcon className="h-3.5 w-3.5" />
        </span>
        <span className="font-label text-[11px] sm:text-[11.5px] uppercase tracking-[0.12em] font-medium text-[#27211C] whitespace-nowrap">
          Reviews
        </span>
      </Link>
    </div>
  );
}
