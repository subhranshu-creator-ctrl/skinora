import type { Metadata } from "next";
import { OfflineRetryActions } from "@/components/OfflineRetryActions";

export const metadata: Metadata = {
  title: "Offline — GlowAi4U",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <main className="min-h-screen bg-[#FAF6F0] text-[#1C1A17] flex items-center justify-center px-5 py-12 font-glow-sans">
      <section className="w-full max-w-[540px] rounded-3xl border border-[#EDE5DC] bg-[#FFFFFF] px-7 py-9 sm:px-10 sm:py-11 shadow-[0_8px_30px_-6px_rgba(28,26,23,0.05)] flex flex-col items-center text-center gap-6">
        <div className="h-16 w-16 rounded-2xl bg-[#D95D39] text-white flex items-center justify-center font-glow-serif text-3xl font-bold shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)]">
          G
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#D95D39]">
            Connection Paused
          </span>
          <h1 className="font-glow-serif text-[30px] sm:text-[34px] text-[#1C1A17] leading-tight">
            You&apos;re Currently Offline
          </h1>
          <p className="text-[14.5px] leading-relaxed text-[#6E655F] max-w-[44ch] mx-auto">
            GlowAi4U could not reach the network. Public brand pages you have
            already visited remain available offline, and any PDF analysis
            reports downloaded to your device remain in your Downloads folder.
          </p>
        </div>

        <div className="w-full rounded-2xl border border-[#FCD5C5] bg-[#FDECE5]/60 p-4 text-left">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#D95D39]">
            Requires Internet Connection
          </span>
          <p className="text-[13px] text-[#6E655F] mt-1 leading-relaxed">
            Live AI Skin Analysis, account sign-in, credit updates,
            subscriptions, and cloud history sync automatically once your
            connection returns.
          </p>
        </div>

        <OfflineRetryActions />
      </section>
    </main>
  );
}
