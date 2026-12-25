import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPageClient } from "@/components/AuthPageClient";
import { getSessionUser } from "@/lib/auth";
import { sanitizeNextPath } from "@/lib/safeRedirect";

export const metadata: Metadata = {
  title: "Sign In — Skinbeauty4u",
  description:
    "Sign in to access your Skinbeauty4u AI Analysis dashboard and personal care credits.",
  robots: { index: false, follow: false },
};

async function SignInGate({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; error?: string | string[] }>;
}) {
  const params = await searchParams;
  const nextPath = sanitizeNextPath(params.next, "/dashboard");
  const rawError = Array.isArray(params.error) ? params.error[0] : params.error;
  const user = await getSessionUser();
  if (user) {
    redirect(nextPath);
  }
  return (
    <AuthPageClient
      mode="signin"
      nextPath={nextPath}
      initialError={typeof rawError === "string" ? rawError : ""}
    />
  );
}

export default function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; error?: string | string[] }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-surface flex items-center justify-center font-body text-body-md text-on-surface-variant">
          Loading sign in...
        </div>
      }
    >
      <SignInGate searchParams={searchParams} />
    </Suspense>
  );
}
