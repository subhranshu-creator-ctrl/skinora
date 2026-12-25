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
import { normalizeUserGender, type UserGender } from "@/lib/memberId/gender";
import { sanitizeNextPath } from "@/lib/safeRedirect";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";

interface AuthPageClientProps {
  mode: "signin" | "signup";
  nextPath: string;
  initialError?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function mapAuthError(message: string, isSignUp: boolean): string {
  const lower = message.toLowerCase();
  if (lower.includes("already registered") || lower.includes("already exists")) {
    return "An account with this email already exists. Please sign in instead.";
  }
  if (lower.includes("email not confirmed")) {
    return "Please verify your email address using the confirmation link sent to your inbox before signing in.";
  }
  if (lower.includes("invalid login credentials") || lower.includes("invalid credentials")) {
    return "Invalid credentials. Please check your Email / Member ID and password and try again.";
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

interface RegistrationSuccessData {
  memberId: string | null;
  hasSession: boolean;
  email: string;
  name: string;
  emailDeliveryMessage: string;
  emailSent: boolean;
}

export function AuthPageClient({
  mode,
  nextPath,
  initialError = "",
}: AuthPageClientProps) {
  const [dialog, setDialog] = useState<AlbaDialogState>(null);

  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [gender, setGender] = useState<UserGender | "">("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState(initialError);
  const [registrationSuccess, setRegistrationSuccess] =
    useState<RegistrationSuccessData | null>(null);
  const [copiedMemberId, setCopiedMemberId] = useState(false);
  const [resendEmailTarget, setResendEmailTarget] = useState("");
  const [resendStatus, setResendStatus] = useState("");
  const [resending, setResending] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isSignUp = mode === "signup";
  const safeNextPath = sanitizeNextPath(nextPath, "/dashboard");
  const switchHref = `${isSignUp ? "/signin" : "/signup"}?next=${encodeURIComponent(safeNextPath)}`;

  const handleCopyMemberId = async () => {
    if (!registrationSuccess?.memberId) return;
    try {
      await navigator.clipboard.writeText(registrationSuccess.memberId);
      setCopiedMemberId(true);
      window.setTimeout(() => setCopiedMemberId(false), 2400);
    } catch {
      setCopiedMemberId(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setRegistrationSuccess(null);

    const trimmedName = name.trim();
    const trimmedIdentifier = identifier.trim();

    if (isSignUp && trimmedName.length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }

    if (isSignUp) {
      const normalizedEmail = trimmedIdentifier.toLowerCase();
      const validGender = normalizeUserGender(gender);
      if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
        setError("Please enter a valid email address.");
        return;
      }
      if (!validGender) {
        setError("Please select your gender (Male or Female).");
        return;
      }
      if (password.length < 8) {
        setError("Password must be at least 8 characters long.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Password confirmation does not match.");
        return;
      }

      setSubmitting(true);
      try {
        const { configured } = getSupabaseConfig();
        if (!configured) {
          // Offline / local fallback registration
          const localRes = await fetch("/api/auth/signup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
              name: trimmedName,
              email: normalizedEmail,
              gender: validGender,
              password,
            }),
          });
          const localData = (await localRes.json()) as {
            error?: string;
            user?: { memberId?: string | null; name?: string; email?: string };
            memberId?: string | null;
            emailDelivery?: { sent?: boolean; message?: string };
          };
          if (!localRes.ok || !localData.user) {
            setError(localData.error || "Unable to create your account right now.");
            setSubmitting(false);
            return;
          }
          setRegistrationSuccess({
            memberId: localData.memberId ?? localData.user.memberId ?? null,
            hasSession: true,
            email: normalizedEmail,
            name: trimmedName,
            emailSent: Boolean(localData.emailDelivery?.sent),
            emailDeliveryMessage:
              localData.emailDelivery?.message ||
              "Your account has been created. Please copy and save your Member ID above.",
          });
          setSubmitting(false);
          return;
        }

        const supabase = createClient();
        const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNextPath)}`;
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            data: {
              full_name: trimmedName,
              gender: validGender,
            },
            emailRedirectTo: redirectTo,
          },
        });

        if (signUpError) {
          setError(mapAuthError(signUpError.message, true));
          setSubmitting(false);
          return;
        }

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
        }

        // Only display generated Member ID after backend confirms creation
        const regConfirmRes = await fetch("/api/auth/complete-registration", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ userId: data.user?.id ?? "" }),
        });

        let confirmedMemberId: string | null = null;
        let emailSent = false;
        let emailDeliveryMessage = data.session
          ? "Your account has been created. Save your Skinbeauty4u Member ID above."
          : `We sent a confirmation email to ${normalizedEmail}. Verify your email link before signing in.`;

        if (regConfirmRes.ok) {
          const confirmPayload = (await regConfirmRes.json()) as {
            confirmed?: boolean;
            memberId?: string | null;
            emailDelivery?: { sent?: boolean; message?: string };
          };
          if (confirmPayload.confirmed) {
            confirmedMemberId = confirmPayload.memberId ?? null;
            emailSent = Boolean(confirmPayload.emailDelivery?.sent);
            if (confirmPayload.emailDelivery?.message) {
              emailDeliveryMessage = confirmPayload.emailDelivery.message;
            }
          }
        }

        setResendEmailTarget(normalizedEmail);
        setRegistrationSuccess({
          memberId: confirmedMemberId,
          hasSession: Boolean(data.session),
          email: normalizedEmail,
          name: trimmedName,
          emailSent,
          emailDeliveryMessage,
        });
        setSubmitting(false);
        return;
      } catch {
        setError("Network error while connecting to authentication service.");
        setSubmitting(false);
        return;
      }
    }

    // Dual-Login flow (accepts either Email Address OR SB4U-XXXXXX Member ID + Password)
    if (!trimmedIdentifier) {
      setError("Please enter your Email Address or Skinbeauty4u User ID.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          identifier: trimmedIdentifier,
          password,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        code?: string;
        allowResendEmail?: string;
      };

      if (!res.ok || !data.ok) {
        if (data.allowResendEmail) {
          setResendEmailTarget(data.allowResendEmail);
        }
        setError(mapAuthError(data.error || "", false));
        setSubmitting(false);
        return;
      }

      window.location.assign(safeNextPath);
    } catch {
      setError("Network error while signing in. Please try again.");
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    const targetEmail = (resendEmailTarget || identifier).trim().toLowerCase();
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
        setResendStatus(mapAuthError(resendErr.message, true));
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
          className="w-full max-w-[540px] rounded-2xl bg-surface-container-lowest border border-[#C5A477]/65 shadow-[0_22px_52px_-18px_rgba(145,121,88,0.22)] p-7 sm:p-10 flex flex-col gap-7"
        >
          <div className="flex flex-col gap-2.5 pb-5 border-b border-outline-variant/60">
            <span className="font-label text-mono-xs uppercase tracking-[0.16em] text-[#7A6448]">
              {registrationSuccess
                ? "Registration Complete"
                : isSignUp
                  ? "Create Free Account"
                  : "Welcome Back"}
            </span>
            <h1 className="font-display text-headline-lg text-on-surface">
              {registrationSuccess ? (
                "Welcome to Skinbeauty4u!"
              ) : isSignUp ? (
                "Start Your Free Analysis."
              ) : (
                <>
                  Welcome Back to{" "}
                  <em className="italic font-medium">Skinbeauty4u</em>.
                </>
              )}
            </h1>
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              {registrationSuccess
                ? "Your account has been successfully created."
                : isSignUp
                  ? "Create your account to unlock 2 Basic AI Skin Analyses and 2 Advanced AI Skin Analyses (4 total) on the Free plan."
                  : "Sign in using either your registered Email Address or Skinbeauty4u Member ID."}
            </p>
          </div>

          {registrationSuccess ? (
            <div
              role="status"
              className="relative z-20 rounded-2xl border border-[#C5A477] bg-gradient-to-br from-[#FBF8F0] to-[#F3EAD5] p-6 flex flex-col gap-4"
            >
              {registrationSuccess.memberId ? (
                <>
                  <span className="font-label text-[10.5px] uppercase tracking-[0.14em] text-[#7A6448]">
                    Your unique Skinbeauty4u Member ID
                  </span>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C5A477]/80 bg-[#FFFFFF] px-4 py-3.5 shadow-2xs">
                    <span
                      data-testid="registration-member-id"
                      className="font-mono text-[22px] sm:text-[25px] font-bold tracking-[0.08em] text-[#27211C]"
                    >
                      {registrationSuccess.memberId}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyMemberId()}
                      className="cursor-pointer rounded-full border border-[#C5A477] bg-[#FAF8F2] px-4 py-1.5 font-label text-[10.5px] uppercase tracking-[0.1em] text-[#27211C] hover:bg-[#EFE5D1] transition-colors"
                    >
                      {copiedMemberId ? "Copied User ID!" : "Copy User ID"}
                    </button>
                  </div>
                  <p className="font-body text-[13.5px] text-[#4A433D] leading-relaxed">
                    Please save this ID now. You can use{" "}
                    <strong className="font-medium text-[#27211C]">
                      {registrationSuccess.memberId}
                    </strong>{" "}
                    instead of your email address when logging in with your password.
                  </p>
                </>
              ) : (
                <p className="font-body text-[14px] text-[#27211C] leading-relaxed">
                  We sent a verification link to{" "}
                  <strong className="font-medium">{registrationSuccess.email}</strong>. Your unique Skinbeauty4u Member ID will appear on your dashboard right after verifying your email.
                </p>
              )}

              <div
                className={`rounded-xl border px-3.5 py-2.5 font-body text-[12.5px] leading-relaxed ${
                  registrationSuccess.emailSent
                    ? "border-[#B8D0C3] bg-[#EAF2EE] text-[#0F3D2E]"
                    : "border-[#DFD5BE] bg-[#FFFFFF]/80 text-[#5D584F]"
                }`}
              >
                {registrationSuccess.emailDeliveryMessage}
              </div>

              {!registrationSuccess.hasSession && (
                <p className="font-body text-[13px] text-[#5D584F]">
                  Please confirm the verification link sent to{" "}
                  <strong className="text-[#27211C]">{registrationSuccess.email}</strong>{" "}
                  before signing in.
                </p>
              )}

              <div className="pt-1 flex flex-wrap items-center gap-3">
                {registrationSuccess.hasSession ? (
                  <button
                    type="button"
                    onClick={() => window.location.assign(safeNextPath)}
                    className="cursor-pointer inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md hover:bg-secondary transition-colors"
                  >
                    <span>Continue to Dashboard</span>
                    <ArrowForwardIcon className="h-4 w-4" />
                  </button>
                ) : (
                  <>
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
                  </>
                )}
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

              {isSignUp && (
                <fieldset className="flex flex-col gap-2">
                  <legend className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant mb-1">
                    Gender *
                  </legend>
                  <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Gender">
                    {(
                      [
                        { value: "male", label: "Male" },
                        { value: "female", label: "Female" },
                      ] as const
                    ).map((opt) => {
                      const selected = gender === opt.value;
                      return (
                        <label
                          key={opt.value}
                          className={`cursor-pointer flex items-center justify-center gap-2 rounded-xl border px-4 py-3 font-body text-[14px] font-medium transition-all ${
                            selected
                              ? "border-[#8D6E42] bg-[#FBF6EA] text-[#27211C] shadow-[0_6px_16px_-10px_rgba(141,110,66,0.45)]"
                              : "border-outline-variant bg-surface text-on-surface-variant hover:border-[#C5A477]"
                          }`}
                        >
                          <input
                            type="radio"
                            name="gender"
                            value={opt.value}
                            checked={selected}
                            onChange={() => {
                              setGender(opt.value);
                              if (error.toLowerCase().includes("gender")) {
                                setError("");
                              }
                            }}
                            className="accent-[#8D6E42] cursor-pointer"
                          />
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              <div className="flex flex-col gap-2">
                <label
                  htmlFor="auth-identifier"
                  className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
                >
                  {isSignUp
                    ? "Email"
                    : "Email Address or Skinbeauty4u User ID"}
                </label>
                <input
                  id="auth-identifier"
                  type={isSignUp ? "email" : "text"}
                  required
                  autoComplete={isSignUp ? "email" : "username"}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={
                    isSignUp
                      ? "you@example.com"
                      : "Enter your email or SB4U User ID"
                  }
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
