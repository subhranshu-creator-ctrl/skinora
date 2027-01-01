"use client";

import Link from "next/link";
import { useState } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import {
  IconArrowRight,
  IconBatteryFull,
  IconChevronLeft,
  IconInfo,
  IconWifi,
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
    <div className="min-h-dvh w-full font-glow-sans text-[#241F1A] flex items-center justify-center lg:p-6 bg-[linear-gradient(145deg,#F3ECE0_0%,#FAF7F1_50%,#EFE7D6_100%)]">
      {/* Native mobile / tablet / desktop studio shell */}
      <main className="relative w-full h-[100dvh] md:max-w-[440px] md:h-[min(868px,calc(100dvh-2rem))] md:rounded-[38px] lg:w-[412px] lg:h-[852px] lg:rounded-[42px] md:shadow-[0_28px_80px_-20px_rgba(36,31,26,0.22),0_0_0_1px_rgba(197,164,119,0.45)] lg:shadow-[0_28px_80px_-20px_rgba(36,31,26,0.25),0_0_0_9px_#241F1A,0_0_0_11px_rgba(197,164,119,0.5)] bg-[#FAF7F1] flex flex-col overflow-hidden">
        {/* Status Bar (Desktop cosmetic only) */}
        <div className="hidden lg:flex items-center justify-between px-7 pt-3 pb-1 text-[11px] font-semibold text-[#241F1A] shrink-0 z-30">
          <span>9:41</span>
          <div className="w-24 h-6 bg-[#241F1A] rounded-full" />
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
              className="flex flex-col justify-between min-h-full px-6 py-7 bg-gradient-to-b from-[#F4EDE0]/80 via-[#FAF7F1] to-[#FAF7F1]"
            >
              {/* Top Brand Lockup */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/glowai4u-emblem.png"
                    alt="GlowAi4U emblem"
                    className="w-9 h-9 rounded-full object-contain border border-[#C5A477]/65 bg-white p-0.5 shadow-sm"
                  />
                  <div>
                    <span className="block font-glow-serif italic font-semibold text-[21px] leading-none tracking-tight text-[#241F1A]">
                      GlowAi4U
                    </span>
                    <span className="block text-[9px] uppercase tracking-[0.14em] text-[#8D6E42] font-semibold mt-0.5">
                      Beauty Science
                    </span>
                  </div>
                </div>
                <select
                  aria-label="Select app language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="text-xs font-semibold bg-white/95 text-[#241F1A] px-3 py-1.5 rounded-full border border-[#E6DEC8] shadow-sm outline-none cursor-pointer"
                >
                  <option value="English">EN</option>
                  <option value="हिन्दी">HI</option>
                  <option value="ଓଡ଼ିଆ">OR</option>
                  <option value="Español">ES</option>
                </select>
              </div>

              {/* Architectural Facial Geometry Illustration in Gold & Cream */}
              <div className="my-5 flex flex-col items-center">
                <div className="relative w-60 h-60 flex items-center justify-center">
                  <div className="absolute inset-4 rounded-full bg-[#E8D5B5]/45 blur-2xl" />
                  <svg viewBox="0 0 240 240" className="relative w-56 h-56 drop-shadow-sm">
                    <circle
                      cx="120"
                      cy="120"
                      r="102"
                      fill="none"
                      stroke="#B69156"
                      strokeOpacity="0.32"
                      strokeWidth="1.4"
                      strokeDasharray="6 8"
                    />
                    <circle
                      cx="120"
                      cy="120"
                      r="88"
                      fill="#FFFFFF"
                      fillOpacity="0.82"
                      stroke="#DFCEA9"
                      strokeWidth="1.8"
                    />
                    <path
                      d="M84 98 C84 62, 156 62, 156 98 C156 142, 140 170, 120 170 C100 170, 84 142, 84 98 Z"
                      fill="#F7F0E2"
                      stroke="#9E7B42"
                      strokeWidth="1.9"
                    />
                    <path
                      d="M98 106 Q106 100 113 106"
                      fill="none"
                      stroke="#241F1A"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                    <path
                      d="M127 106 Q134 100 142 106"
                      fill="none"
                      stroke="#241F1A"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                    <path
                      d="M120 108 L120 128 Q116 132 122 133"
                      fill="none"
                      stroke="#9E7B42"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M108 144 Q120 152 132 144"
                      fill="none"
                      stroke="#9E7B42"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                    <circle cx="96" cy="94" r="3" fill="#437C63" />
                    <circle cx="144" cy="94" r="3" fill="#B69156" />
                    <circle cx="94" cy="128" r="3" fill="#B69156" />
                    <circle cx="146" cy="128" r="3" fill="#437C63" />
                    <circle cx="120" cy="78" r="3" fill="#9E7B42" />
                    <path
                      d="M120 78 L96 94 L94 128 L120 170 L146 128 L144 94 Z"
                      fill="none"
                      stroke="#B69156"
                      strokeOpacity="0.4"
                      strokeWidth="1"
                    />
                    <path
                      d="M180 62 L183 70 L191 73 L183 76 L180 84 L177 76 L169 73 L177 70 Z"
                      fill="#C5A477"
                    />
                    <path
                      d="M58 158 L60 163 L65 165 L60 167 L58 172 L56 167 L51 165 L56 163 Z"
                      fill="#437C63"
                    />
                    <path
                      d="M46 66 L46 46 L66 46"
                      fill="none"
                      stroke="#B69156"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M174 46 L194 46 L194 66"
                      fill="none"
                      stroke="#B69156"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M194 174 L194 194 L174 194"
                      fill="none"
                      stroke="#B69156"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M66 194 L46 194 L46 174"
                      fill="none"
                      stroke="#B69156"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>

                <div className="mt-2 flex items-center gap-2 bg-white px-4 py-1.5 rounded-full shadow-[0_4px_16px_-6px_rgba(36,31,26,0.08)] border border-[#E6DEC8]">
                  <span className="w-2 h-2 rounded-full bg-[#437C63]" />
                  <span className="text-xs font-medium text-[#241F1A]">
                    AI-powered · 10 visible skin metrics
                  </span>
                </div>
              </div>

              {/* Copy & CTA */}
              <div className="space-y-4">
                <div className="text-center space-y-2">
                  <h1 className="font-glow-serif text-[32px] leading-[1.15] font-semibold text-[#241F1A]">
                    Understand Your Skin.
                    <br />
                    <span className="text-[#9E7B42] italic">Discover Your Glow.</span>
                  </h1>
                  <p className="text-sm text-[#6E6559] leading-relaxed px-2">
                    Personalised AI skin analysis that reads visible traits and
                    builds a calm, science-backed daily routine for you.
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="app-welcome-signup-btn"
                  onClick={() => {
                    resetMessages();
                    setStage("signup");
                  }}
                  className="cursor-pointer w-full py-4 rounded-2xl bg-[#241F1A] hover:bg-[#383028] active:scale-[0.99] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-[15px] shadow-[0_14px_30px_-10px_rgba(36,31,26,0.38)] transition flex items-center justify-center gap-2"
                >
                  <span>Get Started</span>
                  <IconArrowRight className="w-4 h-4 text-[#E6C896]" />
                </button>

                <p className="text-center text-[12px] text-[#6E6559]">
                  Already have a profile?{" "}
                  <button
                    type="button"
                    data-testid="app-welcome-signin-btn"
                    onClick={() => {
                      resetMessages();
                      setStage("signin");
                    }}
                    className="cursor-pointer text-[#8D6E42] font-semibold underline-offset-2 hover:underline"
                  >
                    Sign In to Dashboard
                  </button>
                </p>

                <p className="text-center text-[11px] text-[#6E6559]/85">
                  Cosmetic AI skin estimates, not a medical diagnosis.{" "}
                  <Link href="/" className="underline text-[#6E6559]">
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
              className="flex flex-col min-h-full px-6 py-6 bg-[#FAF7F1]"
            >
              <div className="flex items-center justify-between mb-5">
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    setStage("welcome");
                  }}
                  className="cursor-pointer w-9 h-9 rounded-full bg-white border border-[#E6DEC8] shadow-sm flex items-center justify-center text-[#241F1A]"
                  aria-label="Back to welcome screen"
                >
                  <IconChevronLeft className="w-5 h-5" />
                </button>
                <div className="flex items-center gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/glowai4u-emblem.png"
                    alt="GlowAi4U emblem"
                    className="w-7 h-7 rounded-full object-contain border border-[#C5A477]/60 bg-white p-0.5"
                  />
                  <span className="font-glow-serif italic font-semibold text-base text-[#241F1A]">
                    GlowAi4U
                  </span>
                </div>
                <div className="w-9" />
              </div>

              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#EFE9DD] border border-[#E6DEC8] mb-4">
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    setStage("signin");
                  }}
                  className={`cursor-pointer py-2 rounded-xl text-xs font-semibold transition ${
                    stage === "signin"
                      ? "bg-white text-[#241F1A] shadow-sm border border-[#E6DEC8]"
                      : "text-[#6E6559]"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    setStage("signup");
                  }}
                  className={`cursor-pointer py-2 rounded-xl text-xs font-semibold transition ${
                    stage === "signup"
                      ? "bg-white text-[#241F1A] shadow-sm border border-[#E6DEC8]"
                      : "text-[#6E6559]"
                  }`}
                >
                  Create Account
                </button>
              </div>

              <div className="bg-white rounded-3xl p-6 shadow-[0_12px_34px_-14px_rgba(36,31,26,0.08)] border border-[#E6DEC8] flex flex-col gap-4">
                <div>
                  <h1 className="font-glow-serif text-2xl font-semibold text-[#241F1A]">
                    {stage === "signup" ? "Create Your Profile" : "Welcome Back"}
                  </h1>
                  <p className="text-xs text-[#6E6559] mt-1">
                    {stage === "signup"
                      ? "Free accounts start with 2 Basic & 2 Advanced AI Skin Analyses."
                      : "Sign in with your Email Address or SB4U Member ID."}
                  </p>
                </div>

                {pendingVerificationEmail ? (
                  <div className="rounded-2xl border border-[#437C63]/35 bg-[#E9F3EE] p-4 flex flex-col gap-2">
                    <p className="text-xs font-semibold text-[#437C63]">
                      Verify your email to continue
                    </p>
                    <p className="text-xs text-[#241F1A] leading-relaxed">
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
                      className="cursor-pointer self-start rounded-xl bg-[#241F1A] text-[#FAF7F1] px-4 py-2 text-xs font-semibold mt-1 border border-[#C5A477]/45"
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
                          className="text-[11px] font-semibold uppercase tracking-wider text-[#8D6E42]"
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
                          className="rounded-xl border border-[#E6DEC8] bg-[#FAF7F1] px-3.5 py-2.5 text-sm text-[#241F1A] focus:border-[#B69156] focus:bg-white focus:outline-none"
                        />
                      </div>
                    )}

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="app-identifier"
                        className="text-[11px] font-semibold uppercase tracking-wider text-[#8D6E42]"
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
                        className="rounded-xl border border-[#E6DEC8] bg-[#FAF7F1] px-3.5 py-2.5 text-sm text-[#241F1A] focus:border-[#B69156] focus:bg-white focus:outline-none"
                      />
                    </div>

                    {stage === "signup" && (
                      <div className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8D6E42]">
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
                                  ? "border-[#B69156] bg-[#FBF6EC] text-[#8D6E42] ring-1 ring-[#C5A477]/35"
                                  : "border-[#E6DEC8] bg-[#FAF7F1] text-[#241F1A]"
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
                          className="text-[11px] font-semibold uppercase tracking-wider text-[#8D6E42]"
                        >
                          Password
                        </label>
                        {stage === "signin" && (
                          <Link
                            href="/forgot-password"
                            className="text-xs font-medium text-[#8D6E42] hover:underline"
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
                        className="w-full rounded-xl border border-[#E6DEC8] bg-[#FAF7F1] px-3.5 py-2.5 text-sm text-[#241F1A] focus:border-[#B69156] focus:bg-white focus:outline-none"
                      />
                    </div>

                    {stage === "signup" && (
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="app-confirm"
                          className="text-[11px] font-semibold uppercase tracking-wider text-[#8D6E42]"
                        >
                          Confirm Password
                        </label>
                        <PasswordInput
                          id="app-confirm"
                          required
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          className="w-full rounded-xl border border-[#E6DEC8] bg-[#FAF7F1] px-3.5 py-2.5 text-sm text-[#241F1A] focus:border-[#B69156] focus:bg-white focus:outline-none"
                        />
                      </div>
                    )}

                    {captchaSiteKey ? (
                      <div className="rounded-xl border border-[#E6DEC8] bg-[#FAF7F1] px-3 py-2 text-[11px] text-[#6E6559] flex items-center gap-2">
                        <IconInfo className="w-3.5 h-3.5 text-[#8D6E42] shrink-0" />
                        <span>Bot protection active via Turnstile ({captchaSiteKey.slice(0, 6)}…).</span>
                      </div>
                    ) : null}

                    {error && (
                      <p
                        role="alert"
                        className="rounded-xl border border-[#B86A3A]/35 bg-[#F8EDE4] px-3.5 py-2.5 text-xs text-[#8E4722]"
                      >
                        {error}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] disabled:opacity-60 transition"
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

                <div className="pt-3 border-t border-[#E6DEC8] text-center">
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      setStage(stage === "signup" ? "signin" : "signup");
                    }}
                    className="cursor-pointer text-xs font-medium text-[#6E6559] hover:text-[#8D6E42]"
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
