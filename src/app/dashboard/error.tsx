"use client";

import Link from "next/link";
import { useEffect } from "react";

interface DashboardErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function DashboardError({ error, reset }: DashboardErrorProps) {
  useEffect(() => {
    console.error("[DashboardError]", error);
  }, [error]);

  return (
    <div className="min-h-screen bg-[#FAF8F2] text-[#27211C] flex items-center justify-center p-6">
      <div className="w-full max-w-[520px] rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-8 flex flex-col gap-4 shadow-[0_14px_36px_-18px_rgba(39,33,28,0.18)]">
        <span className="font-label text-[10.5px] uppercase tracking-[0.14em] text-[#0F3D2E]">
          <em className="font-display italic text-[14px] normal-case tracking-[0.02em]">
            Skinbeauty4u
          </em>{" "}
          · Member Dashboard
        </span>
        <h1 className="font-display text-[28px] leading-tight text-[#27211C]">
          Unable to load your dashboard right now
        </h1>
        <p className="font-body text-[14.5px] leading-relaxed text-[#5D584F]">
          {error.message ||
            "A temporary server issue prevented loading your account workspace. Your saved analyses and credits remain safe."}
        </p>
        {error.digest && (
          <p className="font-label text-[11px] text-[#7A6448]">
            Error Reference: {error.digest}
          </p>
        )}
        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="cursor-pointer rounded-full bg-[#0F3D2E] text-[#FAF8F2] px-5 py-2.5 font-body text-[13.5px] font-medium hover:bg-[#174F3D] transition-colors"
          >
            Reload Dashboard
          </button>
          <Link
            href="/signin?next=%2Fdashboard"
            className="rounded-full border border-[#D7D1C5] bg-[#FAF8F2] px-5 py-2.5 font-body text-[13.5px] text-[#27211C] hover:border-[#0F3D2E] transition-colors"
          >
            Return to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
