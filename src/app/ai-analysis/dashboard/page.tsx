import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AiAnalysisDashboard } from "@/components/AiAnalysisDashboard";
import { getSessionUser } from "@/lib/auth";
import { listAnalysesForUser } from "@/lib/serverStore";

export const metadata: Metadata = {
  title: "AI Analysis Dashboard — Skinbeauty4u",
  description:
    "Authenticated Skinbeauty4u AI skin, hair, and scalp analysis dashboard.",
  robots: { index: false, follow: false },
};

async function DashboardGate({
  searchParams,
}: {
  searchParams: Promise<{ focus?: string | string[] }>;
}) {
  await connection();
  const params = await searchParams;
  const rawFocus = Array.isArray(params.focus) ? params.focus[0] : params.focus;
  const initialFocus = rawFocus === "hair" ? "hair" : "skin";
  const user = await getSessionUser();
  if (!user) {
    const nextUrl =
      initialFocus === "hair"
        ? "/ai-analysis/dashboard?focus=hair"
        : "/ai-analysis/dashboard";
    redirect(`/signin?next=${encodeURIComponent(nextUrl)}`);
  }

  const analyses = await listAnalysesForUser(user.id);
  return (
    <AiAnalysisDashboard
      initialUser={user}
      initialAnalyses={analyses}
      initialFocus={initialFocus}
    />
  );
}

export default function AiAnalysisDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ focus?: string | string[] }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-surface flex items-center justify-center font-body text-body-md text-on-surface-variant">
          Loading your AI Analysis dashboard...
        </div>
      }
    >
      <DashboardGate searchParams={searchParams} />
    </Suspense>
  );
}
