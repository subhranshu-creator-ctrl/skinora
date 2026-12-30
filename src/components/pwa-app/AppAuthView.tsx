"use client";

import Link from "next/link";
import { useState } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import {
  IconArrowRight,
  IconChevronLeft,
  IconInfo,
  IconWifi,
  IconBatteryFull,
} from "@/components/pwa-app/GlowIcons";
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
  if (
    lower.includes("invalid login credentials") ||
    lower.includes("invalid credentials")
  ) {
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
  const [language, setLanguage] = useState("English");
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [gender, setGender] = useState<UserGender | "">("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(
    null
  );
  const [newMemberId, setNewMemberId] = useState<string | null>(null);
  const captchaSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";

  const resetMessages = () => {
    setError("");
    setPendingVerificationEmail(null);
  };

  const handleSignIn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetMessages();

    const trimmedIdentifier = identifier.trim();
    if (!trimmedIdentifier) {
      setError("Please enter your Email Address or Member ID.");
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
        error?: string;
        user?: { id: string };
      };
      if (!res.ok || !data.user) {
        setError(mapAuthError(data.error || "Sign in failed.", false));
        return;
      }

      await fetch("/api/auth/track-login", {
        method: "POST",
        credentials: "same-origin",
      }).catch(() => undefined);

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
      setError("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!validGender) {
      setError("Please select Male or Female.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const supabaseConfig = getSupabaseConfig();
      if (!supabaseConfig.configured) {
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

      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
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
        const confirmData = (await regConfirm.json()) as {
          memberId?: string | null;
        };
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

  return (
    <div className="min-h-dvh w-full font-glow-sans text-[#1C1A17] flex items-center justify-center lg:p-6 bg-[linear-gradient(135deg,#F5ECE3_0%,#FAF6F0_50%,#FDECE5_100%)]">
      {/* Desktop shell mirrors attached GlowAi4U prototype proportions */}
      <main className="relative w-full h-[100dvh] lg:w-[393px] lg:h-[844px] lg:rounded-[44px] lg:shadow-[0_28px_80px_-20px_rgba(28,26,23,0.22),0_0_0_10px_#1C1A17,0_0_0_12px_#3A3531] bg-[#FAF6F0] flex flex-col overflow-hidden">
        {/* Status Bar (Desktop cosmetic only matching prototype) */}
        <div className="hidden lg:flex items-center justify-between px-7 pt-3 pb-1 text-[11px] font-semibold text-[#1C1A17] shrink-0 z-30">
          <span>9:41</span>
          <div className="w-24 h-6 bg-[#1C1A17] rounded-full" />
          <div className="flex items-center gap-1.5">
            <IconWifi className="w-3.5 h-3.5" />
            <IconBatteryFull className="w-4 h-4" />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto no-scrollbar flex flex-col">
          {/* SCREEN 01 — WELCOME SCREEN */}
          {stage === "welcome" && (
            <section
              data-testid="app-welcome-screen"
              className="flex flex-col justify-between min-h-full px-6 py-8 bg-gradient-to-b from-[#FDECE5] via-[#FAF6F0] to-[#FAF6F0]"
            >
              {/* Top bar */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#D95D39] flex items-center justify-center text-white font-glow-serif font-bold text-lg shadow-sm">
                    G
                  </div>
                  <span className="font-glow-serif font-semibold text-xl tracking-tight text-[#1C1A17]">
                    GlowAi4U
                  </span>
                </div>
                <select
                  aria-label="Select app language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="text-xs font-medium bg-white/90 text-[#1C1A17] px-3 py-1.5 rounded-full border border-[#EDE5DC] shadow-sm outline-none cursor-pointer"
                >
                  <option value="English">EN</option>
                  <option value="हिन्दी">HI</option>
                  <option value="ଓଡ଼ିଆ">OR</option>
                  <option value="Español">ES</option>
                </select>
              </div>

              {/* Hero Illustration matching prototype */}
              <div className="my-6 flex flex-col items-center">
                <div className="relative w-60 h-60 flex items-center justify-center">
                  <div className="absolute inset-4 rounded-full bg-[#FCD5C5]/50 blur-2xl" />
                  <svg viewBox="0 0 240 240" className="relative w-56 h-56 drop-shadow-sm">
                    <circle
                      cx="120"
                      cy="120"
                      r="102"
                      fill="none"
                      stroke="#D95D39"
                      strokeOpacity="0.18"
                      strokeWidth="1.5"
                      strokeDasharray="6 8"
                    />
                    <circle
                      cx="120"
                      cy="120"
                      r="88"
                      fill="#FFFFFF"
                      fillOpacity="0.72"
                      stroke="#FCD5C5"
                      strokeWidth="2"
                    />
                    <path
                      d="M84 98 C84 62, 156 62, 156 98 C156 142, 140 170, 120 170 C100 170, 84 142, 84 98 Z"
                      fill="#FDECE5"
                      stroke="#D95D39"
                      strokeWidth="2"
                    />
                    <path
                      d="M98 106 Q106 100 113 106"
                      fill="none"
                      stroke="#1C1A17"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                    <path
                      d="M127 106 Q134 100 142 106"
                      fill="none"
                      stroke="#1C1A17"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                    <path
                      d="M120 108 L120 128 Q116 132 122 133"
                      fill="none"
                      stroke="#D95D39"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M108 144 Q120 152 132 144"
                      fill="none"
                      stroke="#D95D39"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                    <circle cx="96" cy="94" r="3" fill="#4A8C6F" />
                    <circle cx="144" cy="94" r="3" fill="#D95D39" />
                    <circle cx="94" cy="128" r="3" fill="#D95D39" />
                    <circle cx="146" cy="128" r="3" fill="#4A8C6F" />
                    <circle cx="120" cy="78" r="3" fill="#D95D39" />
                    <path
                      d="M120 78 L96 94 L94 128 L120 170 L146 128 L144 94 Z"
                      fill="none"
                      stroke="#D95D39"
                      strokeOpacity="0.28"
                      strokeWidth="1"
                    />
                    <path
                      d="M180 62 L183 70 L191 73 L183 76 L180 84 L177 76 L169 73 L177 70 Z"
                      fill="#D95D39"
                    />
                    <path
                      d="M58 158 L60 163 L65 165 L60 167 L58 172 L56 167 L51 165 L56 163 Z"
                      fill="#4A8C6F"
                    />
                    <path
                      d="M46 66 L46 46 L66 46"
                      fill="none"
                      stroke="#D95D39"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M174 46 L194 46 L194 66"
                      fill="none"
                      stroke="#D95D39"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M194 174 L194 194 L174 194"
                      fill="none"
                      stroke="#D95D39"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M66 194 L46 194 L46 174"
                      fill="none"
                      stroke="#D95D39"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>

                <div className="mt-2 flex items-center gap-2 bg-white px-3.5 py-1.5 rounded-full shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] border border-[#EDE5DC]">
                  <span className="w-2 h-2 rounded-full bg-[#4A8C6F]" />
                  <span className="text-xs font-medium text-[#1C1A17]">
                    AI-powered • 10 visible skin metrics
                  </span>
                </div>
              </div>

              {/* Copy & CTA */}
              <div className="space-y-4">
                <div className="text-center space-y-2">
                  <h1 className="font-glow-serif text-[32px] leading-[1.16] font-semibold text-[#1C1A17]">
                    Understand Your Skin.
                    <br />
                    <span className="text-[#D95D39] italic">Discover Your Glow.</span>
                  </h1>
                  <p className="text-sm text-[#6E655F] leading-relaxed px-2">
                    Personalised AI skin analysis that reads visible skin traits and
                    shapes a calm, science-backed routine for you.
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="app-welcome-signup-btn"
                  onClick={() => {
                    resetMessages();
                    setStage("signup");
                  }}
                  className="cursor-pointer w-full py-4 rounded-2xl bg-[#D95D39] hover:bg-[#C04B2B] active:scale-[0.99] text-white font-semibold text-[15px] shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)] transition flex items-center justify-center gap-2"
                >
                  <span>Get Started</span>
                  <IconArrowRight className="w-4 h-4" />
                </button>

                <p className="text-center text-[12px] text-[#6E655F]">
                  Already have a profile?{" "}
                  <button
                    type="button"
                    data-testid="app-welcome-signin-btn"
                    onClick={() => {
                      resetMessages();
                      setStage("signin");
                    }}
                    className="cursor-pointer text-[#D95D39] font-semibold underline-offset-2 hover:underline"
                  >
                    Sign In to Dashboard
                  </button>
                </p>

                <p className="text-center text-[11px] text-[#6E655F]/80">
                  Cosmetic AI skin estimates, not a medical diagnosis.{" "}
                  <Link href="/" className="underline text-[#6E655F]">
                    Public site
                  </Link>
                </p>
              </div>
            </section>
          )}

          {/* AUTHENTICATION SCREEN (SIGN IN / CREATE ACCOUNT) */}
          {stage !== "welcome" && (
            <section
              data-testid="app-auth-screen"
              className="flex flex-col min-h-full px-6 py-6 bg-[#FAF6F0]"
            >
              <div className="flex items-center justify-between mb-6">
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    setStage("welcome");
                  }}
                  className="cursor-pointer w-9 h-9 rounded-full bg-white shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-center text-[#1C1A17]"
                  aria-label="Back to welcome screen"
                >
                  <IconChevronLeft className="w-5 h-5" />
                </button>
                <div className="flex items-center gap-1.5">
                  <div className="w-6 h-6 rounded-lg bg-[#D95D39] text-white font-glow-serif font-bold text-xs flex items-center justify-center">
                    G
                  </div>
                  <span className="font-glow-serif font-semibold text-base text-[#1C1A17]">
                    GlowAi4U
                  </span>
                </div>
                <div className="w-9" />
              </div>

              <div className="bg-white rounded-3xl p-6 shadow-[0_8px_30px_-6px_rgba(28,26,23,0.05)] border border-[#EDE5DC] flex flex-col gap-4">
                <div>
                  <h1 className="font-glow-serif text-2xl font-semibold text-[#1C1A17]">
                    {stage === "signup" ? "Create Your Profile" : "Welcome Back"}
                  </h1>
                  <p className="text-xs text-[#6E655F] mt-1">
                    {stage === "signup"
                      ? "Free accounts start with 2 Basic & 2 Advanced AI Skin Analyses."
                      : "Sign in with your Email Address or SB4U Member ID."}
                  </p>
                </div>

                {pendingVerificationEmail ? (
                  <div className="rounded-2xl border border-[#4A8C6F]/35 bg-[#E8F3EE] p-4 flex flex-col gap-2">
                    <p className="text-xs font-semibold text-[#4A8C6F]">
                      Verify your email to continue
                    </p>
                    <p className="text-xs text-[#1C1A17] leading-relaxed">
                      We sent a confirmation link to{" "}
                      <strong>{pendingVerificationEmail}</strong>. Confirm your
                      email, then sign in below to resume your onboarding.
                      {newMemberId ? ` Your Member ID is ${newMemberId}.` : ""}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingVerificationEmail(null);
                        setStage("signin");
                      }}
                      className="cursor-pointer self-start rounded-xl bg-[#D95D39] text-white px-4 py-2 text-xs font-semibold mt-1"
                    >
                      Go to Sign In
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={stage === "signup" ? handleSignUp : handleSignIn}
                    className="flex flex-col gap-3.5"
                  >
                    {stage === "signup" && (
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="app-name"
                          className="text-[11px] font-semibold uppercase tracking-wider text-[#6E655F]"
                        >
                          Full Name
                        </label>
                        <input
                          id="app-name"
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Your full name"
                          className="rounded-xl border border-[#EDE5DC] bg-[#FAF6F0] px-3.5 py-2.5 text-sm text-[#1C1A17] focus:border-[#D95D39] focus:outline-none"
                        />
                      </div>
                    )}

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="app-identifier"
                        className="text-[11px] font-semibold uppercase tracking-wider text-[#6E655F]"
                      >
                        {stage === "signup"
                          ? "Email Address"
                          : "Email Address or Member ID"}
                      </label>
                      <input
                        id="app-identifier"
                        type={stage === "signup" ? "email" : "text"}
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder={
                          stage === "signup"
                            ? "you@example.com"
                            : "you@example.com or SB4U-XXXXXX"
                        }
                        className="rounded-xl border border-[#EDE5DC] bg-[#FAF6F0] px-3.5 py-2.5 text-sm text-[#1C1A17] focus:border-[#D95D39] focus:outline-none"
                      />
                    </div>

                    {stage === "signup" && (
                      <div className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6E655F]">
                          Gender (Required)
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          {(["female", "male"] as const).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setGender(opt)}
                              className={`cursor-pointer rounded-xl border py-2.5 text-xs font-semibold transition ${
                                gender === opt
                                  ? "border-[#D95D39] bg-[#FDECE5] text-[#D95D39]"
                                  : "border-[#EDE5DC] bg-[#FAF6F0] text-[#1C1A17]"
                              }`}
                            >
                              {opt === "female" ? "Female" : "Male"}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="app-password"
                          className="text-[11px] font-semibold uppercase tracking-wider text-[#6E655F]"
                        >
                          Password
                        </label>
                        {stage === "signin" && (
                          <Link
                            href="/forgot-password"
                            className="text-xs font-medium text-[#D95D39] hover:underline"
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
                        placeholder={
                          stage === "signup"
                            ? "Minimum 8 characters"
                            : "Enter your password"
                        }
                        className="w-full rounded-xl border border-[#EDE5DC] bg-[#FAF6F0] px-3.5 py-2.5 text-sm text-[#1C1A17] focus:border-[#D95D39] focus:outline-none"
                      />
                    </div>

                    {stage === "signup" && (
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="app-confirm"
                          className="text-[11px] font-semibold uppercase tracking-wider text-[#6E655F]"
                        >
                          Confirm Password
                        </label>
                        <PasswordInput
                          id="app-confirm"
                          required
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          className="w-full rounded-xl border border-[#EDE5DC] bg-[#FAF6F0] px-3.5 py-2.5 text-sm text-[#1C1A17] focus:border-[#D95D39] focus:outline-none"
                        />
                      </div>
                    )}

                    {captchaSiteKey ? (
                      <div className="rounded-xl border border-[#EDE5DC] bg-[#FAF6F0] px-3 py-2 text-[11px] text-[#6E655F] flex items-center gap-2">
                        <IconInfo className="w-3.5 h-3.5 text-[#D95D39] shrink-0" />
                        <span>Bot protection active via Turnstile ({captchaSiteKey.slice(0, 6)}…).</span>
                      </div>
                    ) : null}

                    {error && (
                      <p
                        role="alert"
                        className="rounded-xl border border-[#E07A5F]/40 bg-[#FDECE5] px-3.5 py-2.5 text-xs text-[#C04B2B]"
                      >
                        {error}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#D95D39] hover:bg-[#C04B2B] text-white font-semibold text-sm shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)] disabled:opacity-60 transition"
                    >
                      {submitting
                        ? stage === "signup"
                          ? "Creating Account..."
                          : "Signing In..."
                        : stage === "signup"
                          ? "Create Account & Begin Onboarding"
                          : "Sign In"}
                    </button>
                  </form>
                )}

                <div className="pt-3 border-t border-[#EDE5DC] text-center">
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      setStage(stage === "signup" ? "signin" : "signup");
                    }}
                    className="cursor-pointer text-xs font-medium text-[#6E655F] hover:text-[#D95D39]"
                  >
                    {stage === "signup"
                      ? "Already have an account? Sign In"
                      : "New to GlowAi4U? Create Account"}
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
