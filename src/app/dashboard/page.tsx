import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { UserDashboardShell } from "@/components/UserDashboardShell";
import { getSessionUser } from "@/lib/auth";
import { getDashboardDataForUser } from "@/lib/dashboardData";
import { sanitizeDashboardSection } from "@/lib/dashboardSections";
import { buildSignInRedirectHref } from "@/lib/safeRedirect";

export const metadata: Metadata = {
  title: "Member Dashboard — Skinbeauty4u",
  description:
    "Your personal Skinbeauty4u studio for AI skin & hair analysis, history, official PDF reports, plans, and profile settings.",
  robots: { index: false, follow: false },
};

async function DashboardGate({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  await connection();
  const params = await searchParams;
  const rawTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const initialSection = sanitizeDashboardSection(rawTab);
  const requestedPath =
    initialSection === "overview"
      ? "/dashboard"
      : `/dashboard?tab=${initialSection}`;

  const user = await getSessionUser();
  if (!user) {
    redirect(buildSignInRedirectHref(requestedPath));
  }

  const initialData = await getDashboardDataForUser(user);

  return (
    <UserDashboardShell
      initialData={initialData}
      initialSection={initialSection}
    />
  );
}

export default function UserDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF8F2] flex items-center justify-center font-body text-[15px] text-[#5D584F]">
          Loading your Skinbeauty4u dashboard...
        </div>
      }
    >
      <DashboardGate searchParams={searchParams} />
    </Suspense>
  );
}
