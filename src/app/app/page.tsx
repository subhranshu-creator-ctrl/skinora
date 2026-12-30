import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { SkinbeautyAppShell } from "@/components/pwa-app/SkinbeautyAppShell";
import {
  mapTabToGlowScreen,
  sanitizeAppTab,
  sanitizeGlowScreen,
} from "@/lib/appSections";
import { getSessionUser } from "@/lib/auth";
import { getDashboardDataForUser } from "@/lib/dashboardData";

export const metadata: Metadata = {
  title: "GlowAi4U — AI Skincare Companion",
  description:
    "Installable GlowAi4U mobile-first AI skin analysis, guided onboarding, facial scan, personalised routines, and progress tracking.",
  robots: {
    index: false,
    follow: false,
  },
};

interface AppPageProps {
  searchParams: Promise<{
    screen?: string | string[];
    tab?: string | string[];
    onboarding?: string | string[];
  }>;
}

async function AppEntryGate({ searchParams }: AppPageProps) {
  await connection();
  const resolved = await searchParams;
  const hasScreen = resolved?.screen !== undefined;
  const initialScreen = hasScreen
    ? sanitizeGlowScreen(resolved.screen, 13)
    : resolved?.tab !== undefined
      ? mapTabToGlowScreen(sanitizeAppTab(resolved.tab))
      : 13;

  const onboardingParam = Array.isArray(resolved?.onboarding)
    ? resolved.onboarding[0]
    : resolved?.onboarding;
  const forceOnboarding = onboardingParam === "1" || onboardingParam === "true";

  const user = await getSessionUser();
  const initialData = user ? await getDashboardDataForUser(user) : null;

  return (
    <SkinbeautyAppShell
      initialData={initialData}
      initialScreen={initialScreen}
      forceOnboarding={forceOnboarding}
    />
  );
}

export default function AppEntryPage({ searchParams }: AppPageProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#FAF6F0] text-[#1C1A17] flex items-center justify-center px-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="h-7 w-7 rounded-full border-2 border-[#D95D39] border-t-transparent animate-spin" />
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D95D39]">
              Loading GlowAi4U...
            </p>
          </div>
        </div>
      }
    >
      <AppEntryGate searchParams={searchParams} />
    </Suspense>
  );
}
