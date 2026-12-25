"use client";

import Link from "next/link";
import { useState } from "react";
import { AlbaModal } from "@/components/AlbaModal";
import { Footer } from "@/components/Footer";
import { ArrowForwardIcon } from "@/components/Icons";
import { Interactive3DCard } from "@/components/Interactive3DCard";
import { LandingNavbar } from "@/components/LandingNavbar";
import { PasswordInput } from "@/components/PasswordInput";
import type { AlbaDialogState } from "@/data/alba";
import { sanitizeNextPath } from "@/lib/safeRedirect";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";

interface AuthPageClientProps {
  mode: "signin" | "signup";
  nextPath: string;
  initialError?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function mapSupabaseAuthError(message: string, isSignUp: boolean): string {
  const lower = message.toLowerCase();
  if (lower.includes("already registered") || lower.includes("already exists")) {
    return "An account with this email already exists. Please sign in instead.";
  }
  if (lower.includes("email not confirmed")) {
    return "Please verify your email address using the confirmation link sent to your inbox before signing in.";
  }
  if (lower.includes("invalid login credentials")) {
    return "Invalid email or password. Please check your credentials and try again.";
  }
  if (lower.includes("password") && lower.includes("at least")) {
    return "Password must be at least 8 characters long.";
  }
  if (lower.includes("invalid email") || lower.includes("unable to validate email")) {
    return "Please enter a valid email address.";
  }
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "Too many attempts right now. Please wait a moment and try again.";
  }
  return (
    message ||
    (isSignUp
      ? "Unable to create your account right now. Please try again."
      : "Authentication failed. Please try again.")
  );
}

export function AuthPageClient({
  mode,
  nextPath,
  initialError = "",
}: AuthPageClientProps) {
  const [dialog, setDialog] = useState<AlbaDialogState>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState(initialError);
  const [verificationSentTo, setVerificationSentTo] = useState("");
  const [resendEmailTarget, setResendEmailTarget] = useState("");
  const [resendStatus, setResendStatus] = useState("");
  const [resending, setResending] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isSignUp = mode === "signup";
  const safeNextPath = sanitizeNextPath(nextPath, "/dashboard");
  const switchHref = `${isSignUp ? "/signin" : "/signup"}?next=${encodeURIComponent(safeNextPath)}`;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setVerificationSentTo("");

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (isSignUp && trimmedName.length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!trimmedEmail || !EMAIL_PATTERN.test(trimmedEmail)) {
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
    if (isSignUp && password !== confirmPassword) {
      setError("Password confirmation does not match.");
      return;
    }

    setSubmitting(true);

    try {
      const { configured } = getSupabaseConfig();
      if (!configured) {
        setError(
          "Supabase authentication is not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local."
        );
        setSubmitting(false);
        return;
      }

      const supabase = createClient();

      if (isSignUp) {
        const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNextPath)}`;
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: {
              full_name: trimmedName,
            },
            emailRedirectTo: redirectTo,
          },
        });

        if (signUpError) {
          setError(mapSupabaseAuthError(signUpError.message, true));
          setSubmitting(false);
          return;
        }

        // Supabase returns empty identities array when email is already registered (anti-enumeration)
        if (
          data.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          setError(
            "An account with this email already exists. Please sign in or check your inbox for an existing verification link."
          );
          setSubmitting(false);
          return;
        }

        if (data.session) {
          await fetch("/api/auth/track-login", {
            method: "POST",
            credentials: "same-origin",
          }).catch(() => undefined);
          await fetch("/api/auth/track-login", {
        method: "POST",
        credentials: "same-origin",
      }).catch(() => undefined);

      window.location.assign(safeNextPath);
          return;
        }

        setVerificationSentTo(trimmedEmail);
        setResendEmailTarget(trimmedEmail);
        setSubmitting(false);
        return;
      }

      const { data, error: signInError } =
        await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

      if (signInError || !data.session) {
        const rawMsg = signInError?.message ?? "Invalid email or password.";
        if (rawMsg.toLowerCase().includes("email not confirmed")) {
          setResendEmailTarget(trimmedEmail);
        }
        setError(mapSupabaseAuthError(rawMsg, false));
        setSubmitting(false);
        return;
      }

      await fetch("/api/auth/track-login", {
        method: "POST",
        credentials: "same-origin",
      }).catch(() => undefined);

      window.location.assign(safeNextPath);
    } catch {
      setError("Network error while connecting to Supabase authentication.");
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    const targetEmail = (resendEmailTarget || email).trim().toLowerCase();
    if (!targetEmail || !EMAIL_PATTERN.test(targetEmail)) return;
    setResending(true);
    setResendStatus("");
    try {
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNextPath)}`;
      const { error: resendErr } = await supabase.auth.resend({
        type: "signup",
        email: targetEmail,
        options: { emailRedirectTo: redirectTo },
      });
      if (resendErr) {
        setResendStatus(mapSupabaseAuthError(resendErr.message, true));
      } else {
        setResendStatus(`Verification link re-sent to ${targetEmail}.`);
      }
    } catch {
      setResendStatus("Unable to resend verification email right now.");
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <LandingNavbar />

      <main className="flex-1 w-full flex items-center justify-center px-6 md:px-10 py-10 sm:py-14 lg:py-16 [perspective:1400px]">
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
              {isSignUp ? (
                "Start Your Free Analysis."
              ) : (
                <>
                  Sign In to{" "}
                  <em className="italic font-medium">Skinbeauty4u</em>.
                </>
              )}
            </h1>
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              {isSignUp
                ? "Create your account to unlock 2 Basic AI Skin Analyses and 2 Advanced AI Skin Analyses (4 total) on the Free plan."
                : "Sign in to access your personal AI Analysis dashboard and remaining credits."}
            </p>
          </div>

          {verificationSentTo ? (
            <div
              role="status"
              className="relative z-20 rounded-xl border border-[#C5A477] bg-[#EDE5D8]/75 p-5 flex flex-col gap-3"
            >
              <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
                Verify Your Email
              </span>
              <p className="font-body text-body-md text-on-surface">
                We sent a confirmation email to{" "}
                <strong className="font-medium">{verificationSentTo}</strong>.
                Please click the verification link in your inbox before signing
                in.
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-3">
                <Link
                  href={`/signin?next=${encodeURIComponent(safeNextPath)}`}
                  className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md hover:bg-secondary transition-colors"
                >
                  <span>Go to Sign In</span>
                  <ArrowForwardIcon className="h-4 w-4" />
                </Link>
                <button
                  type="button"
                  disabled={resending}
                  onClick={() => void handleResendVerification()}
                  className="cursor-pointer rounded-full border border-[#C5A477] bg-surface px-4 py-2 font-body text-label-md text-on-surface hover:bg-[#EDE5D8] disabled:opacity-50"
                >
                  {resending ? "Sending..." : "Resend Verification"}
                </button>
              </div>
              {resendStatus && (
                <p className="font-body text-xs text-[#7A6448]">{resendStatus}</p>
              )}
            </div>
          ) : (
            <form
              noValidate
              onSubmit={handleSubmit}
              className="relative z-20 flex flex-col gap-5"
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
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="auth-password"
                    className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
                  >
                    Password
                  </label>
                  {!isSignUp && (
                    <Link
                      href="/forgot-password"
                      className="font-body text-xs font-medium text-[#7A6448] hover:text-on-surface underline underline-offset-4 transition-colors"
                    >
                      Forgot Password?
                    </Link>
                  )}
                </div>
                <PasswordInput
                  id="auth-password"
                  required
                  autoComplete={isSignUp ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    isSignUp ? "At least 8 characters" : "Enter your password"
                  }
                />
              </div>

              {isSignUp && (
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="auth-confirm-password"
                    className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
                  >
                    Confirm Password
                  </label>
                  <PasswordInput
                    id="auth-confirm-password"
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                  />
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#8E2A2A]/30 bg-[#8E2A2A]/8 px-4 py-3 font-body text-body-md text-[#8E2A2A] flex flex-col gap-2"
                >
                  <span>{error}</span>
                  {resendEmailTarget && (
                    <button
                      type="button"
                      disabled={resending}
                      onClick={() => void handleResendVerification()}
                      className="self-start cursor-pointer underline underline-offset-4 text-xs font-medium text-[#292721] hover:text-[#7A6448] disabled:opacity-50"
                    >
                      {resending
                        ? "Sending verification email..."
                        : "Resend verification email"}
                    </button>
                  )}
                  {resendStatus && (
                    <span className="text-xs text-[#7A6448]">{resendStatus}</span>
                  )}
                </div>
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
          )}

          <div className="relative z-20 pt-4 border-t border-outline-variant/60 flex flex-wrap items-center justify-between gap-3">
            <span className="font-body text-body-md text-on-surface-variant">
              {isSignUp
                ? "Already have an account?"
                : "Don't have an account?"}
            </span>
            <Link
              href={switchHref}
              className="relative z-20 inline-flex items-center py-1.5 px-2.5 -mr-2.5 rounded-md font-body text-label-md font-medium text-[#7A6448] hover:text-on-surface underline underline-offset-4 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {isSignUp ? "Sign in" : "Sign up"}
            </Link>
          </div>
        </Interactive3DCard>
      </main>

      <Footer onOpenDialog={setDialog} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
