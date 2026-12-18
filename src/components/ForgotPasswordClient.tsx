"use client";

import Link from "next/link";
import { useState } from "react";
import { AuthCardShell } from "@/components/AuthCardShell";
import { ArrowForwardIcon } from "@/components/Icons";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordClient() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    setError("");
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedEmail || !EMAIL_PATTERN.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    setSubmitting(true);

    try {
      const { configured } = getSupabaseConfig();
      if (!configured) {
        setError(
          "Authentication is not configured right now. Please contact support."
        );
        setSubmitting(false);
        return;
      }

      const supabase = createClient();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        trimmedEmail,
        {
          redirectTo: `${window.location.origin}/reset-password`,
        }
      );

      if (resetError) {
        const lower = resetError.message.toLowerCase();
        if (lower.includes("rate limit") || lower.includes("too many") || resetError.status === 429) {
          setError(
            "Too many password reset requests right now. Please wait a moment and try again."
          );
          setSubmitting(false);
          return;
        }
        if (lower.includes("invalid email") || lower.includes("unable to validate email")) {
          setError("Please enter a valid email address.");
          setSubmitting(false);
          return;
        }
        if (lower.includes("fetch") || lower.includes("network")) {
          setError("Network error while sending the reset link. Please try again.");
          setSubmitting(false);
          return;
        }
      }

      // Always show a neutral confirmation message so account existence is not disclosed.
      setSentTo(trimmedEmail);
    } catch {
      setError("Network error while sending the reset link. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCardShell
      eyebrow="Account Recovery"
      heading="Forgot Your Password?"
      description="Don't worry. Enter your registered email address and we'll send you a secure link to reset your password."
      footer={
        <>
          <span className="font-body text-body-md text-on-surface-variant">
            Remembered your password?
          </span>
          <Link
            href="/signin"
            className="font-body text-label-md font-medium text-[#7A6448] hover:text-on-surface underline underline-offset-4 transition-colors"
          >
            Back to Sign In
          </Link>
        </>
      }
    >
      {sentTo ? (
        <div
          role="status"
          className="rounded-xl border border-[#C5A477] bg-[#EDE5D8]/75 p-5 flex flex-col gap-3"
        >
          <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
            Check Your Inbox
          </span>
          <p className="font-body text-body-md text-on-surface">
            If an account is registered with{" "}
            <strong className="font-medium">{sentTo}</strong>, a password reset
            link has been sent. Please check your inbox and spam folder.
          </p>
          <div className="pt-1 flex flex-wrap items-center gap-3">
            <Link
              href="/signin"
              className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md hover:bg-secondary transition-colors"
            >
              <span>Back to Sign In</span>
              <ArrowForwardIcon className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={() => {
                setSentTo("");
                setError("");
              }}
              className="cursor-pointer rounded-full border border-[#C5A477] bg-surface px-4 py-2 font-body text-label-md text-on-surface hover:bg-[#EDE5D8]"
            >
              Try Another Email
            </button>
          </div>
        </div>
      ) : (
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label
              htmlFor="forgot-email"
              className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
            >
              Email
            </label>
            <input
              id="forgot-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-lg border border-outline-variant bg-surface px-4 py-3 font-body text-body-md text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#8E2A2A]/30 bg-[#8E2A2A]/8 px-4 py-3 font-body text-body-md text-[#8E2A2A]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full cursor-pointer inline-flex items-center justify-center gap-2.5 rounded-full bg-primary text-on-primary px-7 py-3.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60 disabled:cursor-not-allowed group"
          >
            <span>{submitting ? "Sending Reset Link..." : "Send Reset Link"}</span>
            <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] group-hover:translate-x-0.5" />
          </button>
        </form>
      )}
    </AuthCardShell>
  );
}
