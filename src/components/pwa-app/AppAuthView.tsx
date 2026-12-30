"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import { normalizeUserGender, type UserGender } from "@/lib/memberId/gender";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";

interface AppAuthViewProps {
  onAuthenticated: (isNewRegistration: boolean) => Promise<void> | void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function mapAuthError(message: string, isSignUp: boolean): string {
  const lower = message.toLowerCase();
  if (lower.includes("already registered") || lower.includes("already exists")) {
    return "An account with this email already exists. Please sign in instead.";
  }
  if (lower.includes("email not confirmed")) {
    return "Please verify your email address using the link sent to your inbox before signing in.";
  }
  if (lower.includes("invalid login credentials") || lower.includes("invalid credentials")) {
    return "Invalid credentials. Please check your Email / Member ID and password.";
  }
  if (lower.includes("password") && lower.includes("at least")) {
    return "Password must be at least 8 characters long.";
  }
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "Too many attempts right now. Please wait a moment and try again.";
  }
  return (
    message ||
    (isSignUp
      ? "Unable to create your account right now."
      : "Authentication failed. Please try again.")
  );
}

export function AppAuthView({ onAuthenticated }: AppAuthViewProps) {
  const [stage, setStage] = useState<"welcome" | "signin" | "signup">("welcome");
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [gender, setGender] = useState<UserGender | "">("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const [newMemberId, setNewMemberId] = useState<string | null>(null);

  const resetMessages = () => {
    setError("");
    setPendingVerificationEmail(null);
  };

  const handleSignIn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetMessages();
    const trimmedId = identifier.trim();
    if (!trimmedId) {
      setError("Enter your Email Address or Skinbeauty4u Member ID.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ identifier: trimmedId, password }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(mapAuthError(data.error || "", false));
        return;
      }
      await onAuthenticated(false);
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetMessages();
    const trimmedName = name.trim();
    const normalizedEmail = identifier.trim().toLowerCase();
    const validGender = normalizeUserGender(gender);

    if (trimmedName.length < 2) {
      setError("Enter your full name (at least 2 characters).");
      return;
    }
    if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (!validGender) {
      setError("Select your gender (Male or Female) to personalize your profile.");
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
        const res = await fetch("/api/auth/signup", {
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
        const data = (await res.json()) as {
          error?: string;
          user?: { memberId?: string | null };
          memberId?: string | null;
        };
        if (!res.ok || !data.user) {
          setError(data.error || "Unable to create your account right now.");
          return;
        }
        setNewMemberId(data.memberId ?? data.user.memberId ?? null);
        await onAuthenticated(true);
        return;
      }

      const supabase = createClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent("/app")}`;
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: { full_name: trimmedName, gender: validGender },
          emailRedirectTo: redirectTo,
        },
      });

      if (signUpError) {
        setError(mapAuthError(signUpError.message, true));
        return;
      }

      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError("An account with this email already exists. Please sign in instead.");
        return;
      }

      if (data.session) {
        await fetch("/api/auth/track-login", {
          method: "POST",
          credentials: "same-origin",
        }).catch(() => undefined);
      }

      const regConfirm = await fetch("/api/auth/complete-registration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ userId: data.user?.id ?? "" }),
      });
      if (regConfirm.ok) {
        const confirmData = (await regConfirm.json()) as { memberId?: string | null };
        if (confirmData.memberId) {
          setNewMemberId(confirmData.memberId);
        }
      }

      if (data.session) {
        await onAuthenticated(true);
      } else {
        setPendingVerificationEmail(normalizedEmail);
      }
    } catch {
      setError("Network error while creating your account.");
    } finally {
      setSubmitting(false);
    }
  };

  if (stage === "welcome") {
    return (
      <main
        data-testid="app-welcome-screen"
        className="min-h-screen bg-[#FAF8F2] text-[#27211C] flex flex-col justify-between px-5 py-8 sm:py-12"
      >
        <div className="w-full max-w-[460px] mx-auto flex flex-col items-center text-center gap-6 my-auto">
          <div className="flex flex-col items-center gap-3">
            <div className="h-20 w-20 rounded-full border border-[#C5A477]/70 bg-[#FFFFFF] p-2 shadow-sm flex items-center justify-center">
              <Image
                src="/images/skinbeauty-emblem.png"
                alt="Skinbeauty4u emblem"
                width={96}
                height={96}
                className="h-full w-full object-contain"
                priority
              />
            </div>
            <div>
              <span className="font-display italic text-[32px] text-[#27211C] leading-none block">
                Skinbeauty4u
              </span>
              <span className="font-label text-[10px] uppercase tracking-[0.22em] text-[#7A6448] mt-1 block">
                YOUR SKIN, YOUR HAIR, OUR SCIENCE
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="font-label text-[10.5px] uppercase tracking-[0.16em] text-[#0F3D2E]">
              Step 01 · Welcome
            </span>
            <h1 className="font-display text-[32px] sm:text-[36px] leading-[1.12] text-[#27211C]">
              Intelligent Skincare, Guided Step by Step
            </h1>
            <p className="font-body text-[14.5px] leading-relaxed text-[#5D584F]">
              Complete a calm skin profile, capture a clear front portrait, inspect 10 validated skin metrics across 8 facial zones, and track your routine progress over time.
            </p>
          </div>

          <div className="w-full grid grid-cols-1 gap-2.5 text-left">
            {[
              {
                num: "01",
                title: "Guided Skin Questionnaire",
                desc: "Tailor insights to your skin type, sensitivity, and goals.",
              },
              {
                num: "02",
                title: "Face Scan & 10 Metrics",
                desc: "OpenCV facial landmarks + AI vision assessment with clear uncertainty bounds.",
              },
              {
                num: "03",
                title: "Daily Routine & Progress",
                desc: "AM/PM guidance and side-by-side scan history comparisons.",
              },
            ].map((item) => (
              <div
                key={item.num}
                className="rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] px-4 py-3 flex items-start gap-3"
              >
                <span className="font-label text-[11px] font-medium text-[#7A6448] pt-0.5">
                  {item.num}
                </span>
                <div>
                  <p className="font-body text-[13.5px] font-medium text-[#27211C]">
                    {item.title}
                  </p>
                  <p className="font-body text-[12px] text-[#5D584F]">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="w-full flex flex-col gap-3 pt-2">
            <button
              type="button"
              data-testid="app-welcome-signup-btn"
              onClick={() => {
                resetMessages();
                setStage("signup");
              }}
              className="cursor-pointer w-full rounded-full bg-[#27211C] text-[#FAF8F2] py-3.5 px-6 font-body text-[14.5px] font-medium border border-[#C5A477]/65 hover:bg-[#3A312A] transition-colors"
            >
              Get Started · Create Account
            </button>
            <button
              type="button"
              data-testid="app-welcome-signin-btn"
              onClick={() => {
                resetMessages();
                setStage("signin");
              }}
              className="cursor-pointer w-full rounded-full border border-[#D7D1C5] bg-[#FFFFFF] text-[#27211C] py-3 px-6 font-body text-[14px] font-medium hover:border-[#C5A477] transition-colors"
            >
              I Already Have an Account · Sign In
            </button>
          </div>

          <p className="font-body text-[11.5px] text-[#6B655D]">
            Informational cosmetic guidance only, not a medical diagnosis.{" "}
            <Link href="/" className="underline underline-offset-2 text-[#7A6448]">
              Open public website
            </Link>
          </p>
        </div>
      </main>
    );
  }

  const isSignUp = stage === "signup";

  return (
    <main
      data-testid="app-auth-screen"
      className="min-h-screen bg-[#FAF8F2] text-[#27211C] px-5 py-8 sm:py-12 flex flex-col items-center justify-center"
    >
      <div className="w-full max-w-[440px] rounded-3xl border border-[#DFD1B4] bg-[#FFFFFF] p-6 sm:p-8 shadow-[0_18px_48px_rgba(39,33,28,0.06)] flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              resetMessages();
              setStage("welcome");
            }}
            className="cursor-pointer font-label text-[11px] uppercase tracking-[0.12em] text-[#7A6448] hover:text-[#27211C]"
          >
            ← Welcome
          </button>
          <span className="font-label text-[10.5px] uppercase tracking-[0.14em] text-[#0F3D2E]">
            Step 02 · Account
          </span>
        </div>

        <div>
          <h1 className="font-display text-[28px] leading-tight text-[#27211C]">
            {isSignUp ? "Create Your Profile" : "Welcome Back"}
          </h1>
          <p className="font-body text-[13.5px] text-[#5D584F] mt-1">
            {isSignUp
              ? "Free accounts include 2 Basic + 2 Advanced AI Skin Analyses."
              : "Sign in with your Email Address or SB4U Member ID."}
          </p>
        </div>

        {pendingVerificationEmail ? (
          <div className="rounded-2xl border border-[#B8D0C3] bg-[#EAF2EE] p-4 flex flex-col gap-2">
            <p className="font-body text-[13.5px] font-medium text-[#0F3D2E]">
              Verify your email to continue
            </p>
            <p className="font-body text-[12.5px] text-[#27211C]">
              We sent a confirmation link to <strong>{pendingVerificationEmail}</strong>. Once confirmed, sign in below to begin your skin onboarding.
              {newMemberId ? ` Your Member ID is ${newMemberId}.` : ""}
            </p>
            <button
              type="button"
              onClick={() => {
                setPendingVerificationEmail(null);
                setStage("signin");
              }}
              className="cursor-pointer self-start rounded-full bg-[#27211C] text-[#FAF8F2] px-4 py-2 font-body text-[12.5px] font-medium mt-1"
            >
              Go to Sign In
            </button>
          </div>
        ) : (
          <form
            onSubmit={isSignUp ? handleSignUp : handleSignIn}
            className="flex flex-col gap-4"
          >
            {isSignUp && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="app-name" className="font-label text-[11px] uppercase tracking-[0.1em] text-[#5D584F]">
                  Full Name
                </label>
                <input
                  id="app-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[14px] text-[#27211C] focus:border-[#27211C] focus:outline-none"
                />
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="app-identifier" className="font-label text-[11px] uppercase tracking-[0.1em] text-[#5D584F]">
                {isSignUp ? "Email Address" : "Email Address or Member ID"}
              </label>
              <input
                id="app-identifier"
                type={isSignUp ? "email" : "text"}
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={isSignUp ? "you@example.com" : "you@example.com or SB4U-XXXXXX"}
                className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[14px] text-[#27211C] focus:border-[#27211C] focus:outline-none"
              />
            </div>

            {isSignUp && (
              <div className="flex flex-col gap-1.5">
                <span className="font-label text-[11px] uppercase tracking-[0.1em] text-[#5D584F]">
                  Gender (Required)
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {(["female", "male"] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setGender(opt)}
                      className={`cursor-pointer rounded-xl border py-2.5 font-body text-[13.5px] font-medium transition-colors ${
                        gender === opt
                          ? "border-[#27211C] bg-[#27211C] text-[#FAF8F2]"
                          : "border-[#D8D0BE] bg-[#FAF8F2] text-[#27211C]"
                      }`}
                    >
                      {opt === "female" ? "Female" : "Male"}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="app-password" className="font-label text-[11px] uppercase tracking-[0.1em] text-[#5D584F]">
                  Password
                </label>
                {!isSignUp && (
                  <Link
                    href="/forgot-password"
                    className="font-body text-[12px] text-[#7A6448] hover:underline"
                  >
                    Forgot Password?
                  </Link>
                )}
              </div>
              <PasswordInput
                id="app-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSignUp ? "Minimum 8 characters" : "Enter your password"}
                className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[14px] text-[#27211C] focus:border-[#27211C] focus:outline-none"
              />
            </div>

            {isSignUp && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="app-confirm" className="font-label text-[11px] uppercase tracking-[0.1em] text-[#5D584F]">
                  Confirm Password
                </label>
                <PasswordInput
                  id="app-confirm"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[14px] text-[#27211C] focus:border-[#27211C] focus:outline-none"
                />
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-[#E8C5BF] bg-[#FBECEA] px-3.5 py-2.5 font-body text-[13px] text-[#8E352B]"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="cursor-pointer w-full rounded-full bg-[#27211C] text-[#FAF8F2] py-3 font-body text-[14px] font-medium hover:bg-[#3A312A] disabled:opacity-60 transition-colors"
            >
              {submitting
                ? isSignUp
                  ? "Creating Account..."
                  : "Signing In..."
                : isSignUp
                  ? "Continue to Skin Questionnaire"
                  : "Sign In"}
            </button>
          </form>
        )}

        <div className="pt-2 border-t border-[#EFECE4] text-center">
          <button
            type="button"
            onClick={() => {
              resetMessages();
              setStage(isSignUp ? "signin" : "signup");
            }}
            className="cursor-pointer font-body text-[13px] text-[#7A6448] hover:text-[#27211C]"
          >
            {isSignUp
              ? "Already have an account? Sign In"
              : "New to Skinbeauty4u? Create Account"}
          </button>
        </div>
      </div>
    </main>
  );
}
