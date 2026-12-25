import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPageClient } from "@/components/AuthPageClient";
import { getSessionUser } from "@/lib/auth";
import { sanitizeNextPath } from "@/lib/safeRedirect";

export const metadata: Metadata = {
  title: "Sign Up — Skinbeauty4u",
  description:
    "Create your free Skinbeauty4u account to access AI skin, hair, and scalp analysis.",
  robots: { index: false, follow: false },
};

async function SignUpGate({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  const nextPath = sanitizeNextPath(params.next, "/dashboard");
  const user = await getSessionUser();
  if (user) {
    redirect(nextPath);
  }
  return <AuthPageClient mode="signup" nextPath={nextPath} />;
}

export default function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-surface flex items-center justify-center font-body text-body-md text-on-surface-variant">
          Loading registration...
        </div>
      }
    >
      <SignUpGate searchParams={searchParams} />
    </Suspense>
  );
}
