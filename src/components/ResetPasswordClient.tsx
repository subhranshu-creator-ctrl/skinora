"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { EmailOtpType } from "@supabase/supabase-js";
import { AuthCardShell } from "@/components/AuthCardShell";
import { ArrowForwardIcon, EyeIcon, EyeOffIcon } from "@/components/Icons";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";

type RecoveryStatus = "checking" | "ready" | "invalid" | "success";

interface PasswordEvaluation {
  valid: boolean;
  label: "Too weak" | "Fair" | "Strong";
  message: string;
}

function evaluatePassword(password: string): PasswordEvaluation {
  if (password.length < 8) {
    return {
      valid: false,
      label: "Too weak",
      message: "Password must be at least 8 characters long.",
    };
  }
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumberOrSymbol = /[0-9]|[^A-Za-z0-9]/.test(password);
  const hasMixedCase = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const isSimplePattern =
    /^(password|12345678|qwertyui|letmein|welcome)/i.test(password) ||
    /(.)\1{5,}/.test(password);

  if (!hasLetter || !hasNumberOrSymbol || isSimplePattern) {
    return {
      valid: false,
      label: "Too weak",
      message:
        "Use a stronger password combining letters with numbers or symbols.",
    };
  }

  if (password.length >= 10 && hasMixedCase && /[^A-Za-z0-9]/.test(password)) {
    return { valid: true, label: "Strong", message: "" };
  }
  if (password.length >= 10 && (hasMixedCase || hasNumberOrSymbol)) {
    return { valid: true, label: "Strong", message: "" };
  }
  return { valid: true, label: "Fair", message: "" };
}

function extractJwtAmr(accessToken: string | undefined): string[] {
  if (!accessToken) return [];
  const parts = accessToken.split(".");
  if (parts.length !== 3) return [];
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const decoded = JSON.parse(atob(padded)) as {
      amr?: Array<string | { method?: string }>;
    };
    if (!Array.isArray(decoded.amr)) return [];
    return decoded.amr
      .map((entry) => (typeof entry === "string" ? entry : entry?.method || ""))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function stripUrlAuthParams() {
  if (typeof window === "undefined") return;
  if (window.location.search || window.location.hash) {
    window.history.replaceState(window.history.state, "", "/reset-password");
  }
}

export function ResetPasswordClient() {
  const [status, setStatus] = useState<RecoveryStatus>("checking");
  const [linkError, setLinkError] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const recoveryEventSeenRef = useRef(false);
  const completedRef = useRef(false);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    async function verifyRecovery() {
      // Yield a microtask so all state updates occur inside async callbacks rather than synchronously in the effect body.
      await Promise.resolve();
      if (!active) return;

      const { configured } = getSupabaseConfig();
      if (!configured) {
        setLinkError(
          "Authentication is not configured right now. Please contact support."
        );
        setStatus("invalid");
        return;
      }

      const searchParams = new URLSearchParams(window.location.search);
      const rawHash = window.location.hash.startsWith("#")
        ? window.location.hash.slice(1)
        : window.location.hash;
      const hashParams = new URLSearchParams(rawHash);

      const urlError =
        searchParams.get("error") ||
        hashParams.get("error") ||
        searchParams.get("error_code") ||
        hashParams.get("error_code");
      const urlErrorDesc =
        searchParams.get("error_description") || hashParams.get("error_description");

      if (urlError || urlErrorDesc) {
        stripUrlAuthParams();
        setLinkError(
          "This password reset link is invalid, has expired, or was already used. Please request a new reset link."
        );
        setStatus("invalid");
        return;
      }

      const code = searchParams.get("code");
      const tokenHash = searchParams.get("token_hash");
      const type = searchParams.get("type");
      const hashAccessToken = hashParams.get("access_token");
      const hashRefreshToken = hashParams.get("refresh_token");
      const hashType = hashParams.get("type");

      const hasMalformedTokenParams =
        (tokenHash && type !== "recovery") ||
        (type && type !== "recovery") ||
        (hashAccessToken && hashType !== "recovery");

      if (hasMalformedTokenParams) {
        stripUrlAuthParams();
        setLinkError(
          "This password recovery link is malformed or unsupported. Please request a new reset link."
        );
        setStatus("invalid");
        return;
      }

      const supabase = createClient();

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if (!active || completedRef.current) return;
        if (event === "PASSWORD_RECOVERY" && session) {
          recoveryEventSeenRef.current = true;
          setLinkError("");
          setStatus("ready");
        } else if (event === "SIGNED_OUT") {
          recoveryEventSeenRef.current = false;
          setStatus((prev) => (prev === "ready" ? "invalid" : prev));
        }
      });
      unsubscribe = () => subscription.unsubscribe();

      try {
        // 1. Implicit recovery hash fragment fallback (#access_token=...&type=recovery)
        if (hashAccessToken && hashRefreshToken && hashType === "recovery") {
          const { data, error } = await supabase.auth.setSession({
            access_token: hashAccessToken,
            refresh_token: hashRefreshToken,
          });
          stripUrlAuthParams();
          if (!active) return;
          if (error || !data.session) {
            setLinkError(
              "This password reset link has expired or could not be verified. Please request a new one."
            );
            setStatus("invalid");
            return;
          }
          recoveryEventSeenRef.current = true;
          setStatus("ready");
          return;
        }

        // 2. Email OTP token_hash query verification (?token_hash=...&type=recovery)
        if (tokenHash && type === "recovery") {
          const { data, error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: "recovery" as EmailOtpType,
          });
          stripUrlAuthParams();
          if (!active) return;
          if (error || !data.session) {
            setLinkError(
              "This password reset link has expired or has already been used. Please request a new reset link."
            );
            setStatus("invalid");
            return;
          }
          recoveryEventSeenRef.current = true;
          setStatus("ready");
          return;
        }

        // 3. Standard PKCE URL exchange (?code=...) or server-verified recovery session
        const hadCodeInUrl = Boolean(code);
        const initRes = await supabase.auth.initialize();
        if (!active) return;

        if (initRes && "error" in initRes && initRes.error) {
          stripUrlAuthParams();
          setLinkError(
            "This password reset link is invalid, expired, or was opened in a different browser. Please request a new reset link."
          );
          setStatus("invalid");
          return;
        }

        // Allow queued PASSWORD_RECOVERY notification from initialize() to flush cleanly
        await new Promise((resolve) => setTimeout(resolve, 50));
        if (!active || completedRef.current) return;

        const [{ data: userData, error: userErr }, { data: sessData }] =
          await Promise.all([
            supabase.auth.getUser(),
            supabase.auth.getSession(),
          ]);

        if (!active || completedRef.current) return;

        if (userErr || !userData.user || !sessData.session) {
          setLinkError(
            "No valid password recovery session was found. Your reset link may have expired or already been used."
          );
          setStatus("invalid");
          return;
        }

        const amr = extractJwtAmr(sessData.session.access_token);
        const isRecoverySession =
          recoveryEventSeenRef.current ||
          hadCodeInUrl ||
          amr.includes("recovery") ||
          amr.includes("otp");

        if (!isRecoverySession) {
          setLinkError(
            "Open this page using the password reset link sent to your email address."
          );
          setStatus("invalid");
          return;
        }

        setStatus("ready");
      } catch {
        if (!active) return;
        setLinkError(
          "Unable to verify your password recovery session. Please request a new reset link."
        );
        setStatus("invalid");
      }
    }

    void verifyRecovery();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const passwordEval = evaluatePassword(newPassword);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || status !== "ready") return;

    setFormError("");

    if (!passwordEval.valid) {
      setFormError(passwordEval.message);
      return;
    }

    if (newPassword !== confirmPassword) {
      setFormError("Password confirmation does not match.");
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createClient();
      const { data: userCheck, error: sessionErr } =
        await supabase.auth.getUser();

      if (sessionErr || !userCheck.user) {
        setFormError(
          "Your recovery session has expired. Please request a new password reset link."
        );
        setStatus("invalid");
        setLinkError(
          "Your recovery session has expired. Please request a new password reset link."
        );
        setSubmitting(false);
        return;
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        const lower = updateError.message.toLowerCase();
        if (lower.includes("different from the old password") || lower.includes("same_password")) {
          setFormError("Please choose a new password different from your previous password.");
        } else if (lower.includes("weak") || lower.includes("at least")) {
          setFormError("Use a stronger password combining letters with numbers or symbols.");
        } else if (lower.includes("session") || lower.includes("expired") || lower.includes("jwt")) {
          setFormError(
            "Your recovery session has expired. Please request a new password reset link."
          );
          setStatus("invalid");
          setLinkError(
            "Your recovery session has expired. Please request a new password reset link."
          );
        } else {
          setFormError(updateError.message || "Unable to update your password.");
        }
        setSubmitting(false);
        return;
      }

      completedRef.current = true;
      setNewPassword("");
      setConfirmPassword("");

      // Safely close the recovery session so Sign In starts cleanly with the new password.
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      setStatus("success");
    } catch {
      setFormError("Network error while updating your password. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCardShell
      eyebrow="Password Reset"
      heading="Create a New Password."
      description="Choose a strong new password for your SKINBEAUTY account."
      footer={
        <>
          <span className="font-body text-body-md text-on-surface-variant">
            Need a new reset email?
          </span>
          <Link
            href="/forgot-password"
            className="font-body text-label-md font-medium text-[#7A6448] hover:text-on-surface underline underline-offset-4 transition-colors"
          >
            Request Reset Link
          </Link>
        </>
      }
    >
      {status === "checking" && (
        <div
          role="status"
          className="rounded-xl border border-[#C5A477]/50 bg-[#EDE5D8]/50 p-5 font-body text-body-md text-on-surface-variant"
        >
          Verifying your secure recovery link...
        </div>
      )}

      {status === "invalid" && (
        <div
          role="alert"
          className="rounded-xl border border-[#8E2A2A]/30 bg-[#8E2A2A]/8 p-5 flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1.5">
            <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#8E2A2A]">
              Recovery Link Unavailable
            </span>
            <p className="font-body text-body-md text-on-surface">
              {linkError ||
                "This password reset link is invalid or has expired. Please request a new reset link."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/forgot-password"
              className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md hover:bg-secondary transition-colors"
            >
              <span>Request New Reset Link</span>
              <ArrowForwardIcon className="h-4 w-4" />
            </Link>
            <Link
              href="/signin"
              className="rounded-full border border-[#C5A477] bg-surface px-5 py-2.5 font-body text-label-md text-on-surface hover:bg-[#EDE5D8] transition-colors"
            >
              Back to Sign In
            </Link>
          </div>
        </div>
      )}

      {status === "success" && (
        <div
          role="status"
          className="rounded-xl border border-[#C5A477] bg-[#EDE5D8]/75 p-5 flex flex-col gap-4"
        >
          <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
            Password Updated
          </span>
          <p className="font-body text-body-md text-on-surface">
            Your password has been reset successfully.
          </p>
          <div>
            <Link
              href="/signin"
              className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md hover:bg-secondary transition-colors"
            >
              <span>Return to Sign In</span>
              <ArrowForwardIcon className="h-4 w-4" />
            </Link>
          </div>
        </div>
      )}

      {status === "ready" && (
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label
              htmlFor="reset-new-password"
              className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
            >
              New Password
            </label>
            <div className="relative">
              <input
                id="reset-new-password"
                type={showNewPassword ? "text" : "password"}
                required
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters with letters and numbers"
                className="w-full rounded-lg border border-outline-variant bg-surface px-4 py-3 pr-12 font-body text-body-md text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                className="cursor-pointer absolute inset-y-0 right-2 flex items-center justify-center px-2 text-on-surface-variant hover:text-on-surface transition-colors"
              >
                {showNewPassword ? (
                  <EyeOffIcon className="h-4 w-4" />
                ) : (
                  <EyeIcon className="h-4 w-4" />
                )}
              </button>
            </div>
            {newPassword.length > 0 && (
              <div className="flex items-center justify-between gap-2 text-xs font-body">
                <span className="text-on-surface-variant">
                  Minimum 8 characters, including letters and numbers or symbols
                </span>
                <span
                  className={
                    passwordEval.label === "Strong"
                      ? "font-medium text-[#5A6B4A]"
                      : passwordEval.label === "Fair"
                        ? "font-medium text-[#7A6448]"
                        : "font-medium text-[#8E2A2A]"
                  }
                >
                  {passwordEval.label}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <label
              htmlFor="reset-confirm-password"
              className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
            >
              Confirm New Password
            </label>
            <div className="relative">
              <input
                id="reset-confirm-password"
                type={showConfirmPassword ? "text" : "password"}
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your new password"
                className="w-full rounded-lg border border-outline-variant bg-surface px-4 py-3 pr-12 font-body text-body-md text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={
                  showConfirmPassword
                    ? "Hide confirm password"
                    : "Show confirm password"
                }
                className="cursor-pointer absolute inset-y-0 right-2 flex items-center justify-center px-2 text-on-surface-variant hover:text-on-surface transition-colors"
              >
                {showConfirmPassword ? (
                  <EyeOffIcon className="h-4 w-4" />
                ) : (
                  <EyeIcon className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-[#8E2A2A]/30 bg-[#8E2A2A]/8 px-4 py-3 font-body text-body-md text-[#8E2A2A]"
            >
              {formError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full cursor-pointer inline-flex items-center justify-center gap-2.5 rounded-full bg-primary text-on-primary px-7 py-3.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60 disabled:cursor-not-allowed group"
          >
            <span>{submitting ? "Updating Password..." : "Update Password"}</span>
            <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] group-hover:translate-x-0.5" />
          </button>
        </form>
      )}
    </AuthCardShell>
  );
}
