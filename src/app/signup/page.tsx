import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPageClient } from "@/components/AuthPageClient";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Sign Up — SKINBEAUTY",
  description:
    "Create your free SKINBEAUTY account to access AI skin, hair, and scalp analysis.",
};

function sanitizeNext(raw: string | string[] | undefined): string {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (typeof val === "string" && val.startsWith("/") && !val.startsWith("//")) {
    return val;
  }
  return "/ai-analysis/dashboard";
}

async function SignUpGate({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  const nextPath = sanitizeNext(params.next);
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
