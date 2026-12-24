import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { CeoControlCentre } from "@/components/CeoControlCentre";
import {
  getCeoOverviewSnapshot,
  recordCeoAuditEvent,
  requireCeoSession,
} from "@/lib/ceo/service";
import { buildSignInRedirectHref } from "@/lib/safeRedirect";

export const metadata: Metadata = {
  title: "CEO Control Centre — Skinbeauty4u",
  description:
    "Private CEO Control Centre for managing Skinbeauty4u operations, users, AI models, credits, reviews, and website governance.",
  robots: { index: false, follow: false },
};

async function CeoGate() {
  await connection();
  const guard = await requireCeoSession();

  if (!guard.ok) {
    if (guard.status === 401) {
      redirect(buildSignInRedirectHref("/ceo"));
    }

    return (
      <main className="min-h-screen bg-[#FAF8F2] text-[#27211C] flex items-center justify-center px-6 py-16">
        <div className="max-w-md w-full rounded-2xl border border-[#E4DFD4] bg-white p-8 text-center shadow-[0_10px_30px_rgba(39,33,28,0.06)]">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#F7ECEA] border border-[#E8C5BF] text-[#8E352B]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              className="h-6 w-6"
              aria-hidden="true"
            >
              <path d="M12 3l7 4v5c0 4.5-3 8.4-7 9-4-.6-7-4.5-7-9V7l7-4z" />
              <path d="M9.5 9.5l5 5M14.5 9.5l-5 5" />
            </svg>
          </div>
          <p className="font-label text-[10.5px] uppercase tracking-[0.2em] text-[#7A6448]">
            Private CEO Portal
          </p>
          <h1 className="font-display text-[28px] font-medium text-[#27211C] mt-1">
            Access Restricted
          </h1>
          <p className="font-body text-[14px] text-[#5D584F] mt-2 leading-relaxed">
            {guard.error} Only the verified Skinbeauty4u Chief Executive Officer account may access this control centre.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/dashboard"
              className="rounded-full bg-[#27211C] px-5 py-2.5 font-body text-[13.5px] font-medium text-[#FAF8F2] hover:bg-[#3E352D] transition"
            >
              Return to Member Dashboard
            </Link>
            <Link
              href="/"
              className="rounded-full border border-[#D8D0BE] bg-[#FAF8F2] px-5 py-2.5 font-body text-[13.5px] font-medium text-[#27211C] hover:border-[#C5A477] transition"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </main>
    );
  }

  await recordCeoAuditEvent({
    actor: guard.user,
    actionType: "ceo_portal_accessed",
    targetType: "session",
    targetId: guard.user.id,
    reason: "Verified CEO session entered /ceo Control Centre",
  }).catch(() => undefined);

  const initialOverview = await getCeoOverviewSnapshot();

  return <CeoControlCentre ceoUser={guard.user} initialOverview={initialOverview} />;
}

export default function CeoPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF8F2] flex items-center justify-center font-body text-[15px] text-[#5D584F]">
          Verifying Skinbeauty4u CEO credentials...
        </div>
      }
    >
      <CeoGate />
    </Suspense>
  );
}
