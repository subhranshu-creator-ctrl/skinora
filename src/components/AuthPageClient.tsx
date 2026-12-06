"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlbaModal } from "@/components/AlbaModal";
import { Footer } from "@/components/Footer";
import { ArrowForwardIcon } from "@/components/Icons";
import { Interactive3DCard } from "@/components/Interactive3DCard";
import { LandingNavbar } from "@/components/LandingNavbar";
import type { AlbaDialogState } from "@/data/alba";

interface AuthPageClientProps {
  mode: "signin" | "signup";
  nextPath: string;
}

export function AuthPageClient({ mode, nextPath }: AuthPageClientProps) {
  const router = useRouter();
  const [dialog, setDialog] = useState<AlbaDialogState>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isSignUp = mode === "signup";
  const switchHref = `${isSignUp ? "/signin" : "/signup"}?next=${encodeURIComponent(nextPath)}`;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    const trimmedEmail = email.trim();
    if (isSignUp && name.trim().length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < (isSignUp ? 8 : 1)) {
      setError(
        isSignUp
          ? "Password must be at least 8 characters long."
          : "Please enter your password."
      );
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isSignUp ? "/api/auth/signup" : "/api/auth/signin";
      const payload = isSignUp
        ? { name: name.trim(), email: trimmedEmail, password }
        : { email: trimmedEmail, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Authentication failed. Please try again.");
        setSubmitting(false);
        return;
      }

      router.push(nextPath);
      router.refresh();
    } catch {
      setError("Network error while connecting to authentication service.");
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <LandingNavbar />

      <main className="flex-1 w-full flex items-center justify-center px-6 md:px-10 py-16 lg:py-24 [perspective:1400px]">
        <Interactive3DCard
          tone="light"
          intensity="subtle"
          className="w-full max-w-[520px] rounded-2xl bg-surface-container-lowest border border-[#C5A477]/65 shadow-[0_22px_52px_-18px_rgba(145,121,88,0.22)] p-7 sm:p-10 flex flex-col gap-7"
        >
          <div className="flex flex-col gap-2.5 pb-5 border-b border-outline-variant/60">
            <span className="font-label text-mono-xs uppercase tracking-[0.16em] text-[#7A6448]">
              {isSignUp ? "Create Free Account" : "Welcome Back"}
            </span>
            <h1 className="font-display text-headline-lg text-on-surface">
              {isSignUp
                ? "Start Your Free Analysis."
                : "Sign In to SKINBEAUTY."}
            </h1>
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              {isSignUp
                ? "Create your account to unlock 1 Basic AI analysis and 1 Advanced AI analysis on the Free plan."
                : "Sign in to access your personal AI Analysis dashboard and remaining credits."}
            </p>
          </div>

          <form
            noValidate
            onSubmit={handleSubmit}
            className="flex flex-col gap-5"
          >
            {isSignUp && (
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="auth-name"
                  className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
                >
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Claire Laurent"
                  className="w-full rounded-lg border border-outline-variant bg-surface px-4 py-3 font-body text-body-md text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
                />
              </div>
            )}

            <div className="flex flex-col gap-2">
              <label
                htmlFor="auth-email"
                className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
              >
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-lg border border-outline-variant bg-surface px-4 py-3 font-body text-body-md text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-2">
              <label
                htmlFor="auth-password"
                className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                autoComplete={isSignUp ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  isSignUp ? "At least 8 characters" : "Enter your password"
                }
                className="w-full rounded-lg border border-outline-variant bg-surface px-4 py-3 font-body text-body-md text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-[#8E2A2A]/30 bg-[#8E2A2A]/8 px-4 py-3 font-body text-body-md text-[#8E2A2A]"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full cursor-pointer inline-flex items-center justify-center gap-2.5 rounded-full bg-primary text-on-primary px-7 py-3.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60 disabled:cursor-not-allowed group"
            >
              <span>
                {submitting
                  ? isSignUp
                    ? "Creating Account..."
                    : "Signing In..."
                  : isSignUp
                    ? "Create Account & Continue"
                    : "Sign In to Dashboard"}
              </span>
              <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] group-hover:translate-x-0.5" />
            </button>
          </form>

          <div className="pt-4 border-t border-outline-variant/60 flex flex-wrap items-center justify-between gap-3">
            <span className="font-body text-body-md text-on-surface-variant">
              {isSignUp
                ? "Already have an account?"
                : "New to SKINBEAUTY?"}
            </span>
            <Link
              href={switchHref}
              className="font-body text-label-md font-medium text-[#7A6448] hover:text-on-surface underline underline-offset-4 transition-colors"
            >
              {isSignUp ? "Sign In" : "Create Free Account"}
            </Link>
          </div>
        </Interactive3DCard>
      </main>

      <Footer onOpenDialog={setDialog} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
