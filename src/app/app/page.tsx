import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { GlowAi4UAppShell } from "@/components/pwa-app/GlowAi4UAppShell";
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
    <GlowAi4UAppShell
      initialData={initialData}
      initialScreen={initialScreen}
      hasExplicitScreen={hasScreen || resolved?.tab !== undefined}
      forceOnboarding={forceOnboarding}
    />
  );
}

export default function AppEntryPage({ searchParams }: AppPageProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#FAF7F1] text-[#241F1A] flex items-center justify-center px-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="h-7 w-7 rounded-full border-2 border-[#9E7B42] border-t-transparent animate-spin" />
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8D6E42]">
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
