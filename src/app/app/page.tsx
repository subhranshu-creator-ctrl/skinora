import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { SkinbeautyAppShell } from "@/components/pwa-app/SkinbeautyAppShell";
import { sanitizeAppTab } from "@/lib/appSections";
import { getSessionUser } from "@/lib/auth";
import { getDashboardDataForUser } from "@/lib/dashboardData";

export const metadata: Metadata = {
  title: "Skinbeauty4u App — AI Skin Companion",
  description:
    "Installable Skinbeauty4u mobile-first AI skin analysis, guided face scanning, routine planner, and progress tracker.",
  robots: {
    index: false,
    follow: false,
  },
};

interface AppPageProps {
  searchParams: Promise<{ tab?: string | string[]; onboarding?: string | string[] }>;
}

async function AppEntryGate({ searchParams }: AppPageProps) {
  await connection();
  const resolved = await searchParams;
  const initialTab = sanitizeAppTab(resolved?.tab);
  const onboardingParam = Array.isArray(resolved?.onboarding)
    ? resolved.onboarding[0]
    : resolved?.onboarding;
  const forceOnboarding = onboardingParam === "1" || onboardingParam === "true";

  const user = await getSessionUser();
  const initialData = user ? await getDashboardDataForUser(user) : null;

  return (
    <SkinbeautyAppShell
      initialData={initialData}
      initialTab={initialTab}
      forceOnboarding={forceOnboarding}
    />
  );
}

export default function AppEntryPage({ searchParams }: AppPageProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#FAF8F2] text-[#27211C] flex items-center justify-center px-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="h-7 w-7 rounded-full border-2 border-[#C5A477] border-t-transparent animate-spin" />
            <p className="font-label text-[11px] uppercase tracking-[0.18em] text-[#8D6E42]">
              Loading Skinbeauty4u...
            </p>
          </div>
        </div>
      }
    >
      <AppEntryGate searchParams={searchParams} />
    </Suspense>
  );
}
