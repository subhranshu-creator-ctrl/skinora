import type { Metadata } from "next";
import { OfflineRetryActions } from "@/components/OfflineRetryActions";

export const metadata: Metadata = {
  title: "Offline — Skinbeauty4u",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <main className="min-h-screen bg-[#FAF8F2] text-[#27211C] flex items-center justify-center px-5 py-12">
      <section className="w-full max-w-[540px] rounded-3xl border border-[#DFD1B4] bg-[#FFFFFF] px-7 py-9 sm:px-10 sm:py-11 shadow-[0_18px_48px_rgba(39,33,28,0.06)] flex flex-col items-center text-center gap-6">
        <div className="h-16 w-16 rounded-full border border-[#C5A477]/65 bg-[#FAF8F2] flex items-center justify-center overflow-hidden p-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/skinbeauty-emblem.png"
            alt="Skinbeauty4u emblem"
            className="h-full w-full object-contain"
          />
        </div>

        <div className="flex flex-col gap-2">
          <span className="font-label text-[10.5px] uppercase tracking-[0.16em] text-[#7A6448]">
            Connection Paused
          </span>
          <h1 className="font-display text-[30px] sm:text-[34px] text-[#27211C] leading-tight">
            You&apos;re Currently Offline
          </h1>
          <p className="font-body text-[14.5px] leading-relaxed text-[#5D584F] max-w-[44ch] mx-auto">
            Skinbeauty4u could not reach the network. Public brand pages you have
            already visited remain available offline, and any PDF consultancy
            reports saved to your device remain in your Downloads folder.
          </p>
        </div>

        <div className="w-full rounded-2xl border border-[#EAE5DA] bg-[#FAF8F2] p-4 text-left">
          <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#0F3D2E]">
            Requires Internet Connection
          </span>
          <p className="font-body text-[13px] text-[#4D4840] mt-1 leading-relaxed">
            Live AI Skin &amp; Hair Analysis, account sign-in, credit updates,
            payments, and cloud report history automatically resume as soon as
            your connection returns.
          </p>
        </div>

        <OfflineRetryActions />
      </section>
    </main>
  );
}
