"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowForwardIcon } from "@/components/Icons";
import {
  SUPPORT_QUERY_CATEGORIES,
  SUPPORT_SUCCESS_MESSAGE,
  type SupportQueryCategory,
} from "@/lib/support/constants";
import { sendEnquiryViaEmailJs } from "@/lib/support/emailjs";

interface SupportEnquiryFormProps {
  defaultName?: string;
  defaultEmail?: string;
  onSubmittedSuccess?: () => void;
  onSuccessDone?: () => void;
  onCancel?: () => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SupportEnquiryForm({
  defaultName = "",
  defaultEmail = "",
  onSubmittedSuccess,
  onSuccessDone,
  onCancel,
}: SupportEnquiryFormProps) {
  const uid = useId();
  const submittingRef = useRef(false);
  const lastSubmittedSignatureRef = useRef<string | null>(null);
  const [name, setName] = useState(defaultName);
  const [email, setEmail] = useState(defaultEmail);
  const [category, setCategory] = useState<SupportQueryCategory>(
    SUPPORT_QUERY_CATEGORIES[0]
  );
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const formStartedAtRef = useRef<number>(0);

  useEffect(() => {
    formStartedAtRef.current = Date.now();
  }, []);
  const [touched, setTouched] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submittedMsg, setSubmittedMsg] = useState("");

  const nameError =
    touched && name.trim().length < 2
      ? "Please enter your name (at least 2 characters)."
      : "";
  const emailError =
    touched && !EMAIL_PATTERN.test(email.trim())
      ? "Please enter a valid email address."
      : "";
  const categoryError =
    touched && !SUPPORT_QUERY_CATEGORIES.includes(category)
      ? "Please choose a query category."
      : "";
  const messageError =
    touched && message.trim().length < 10
      ? "Please enter a message of at least 10 characters."
      : "";

  const isValid =
    name.trim().length >= 2 &&
    EMAIL_PATTERN.test(email.trim()) &&
    SUPPORT_QUERY_CATEGORIES.includes(category) &&
    message.trim().length >= 10;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || isSubmitting) return;

    setTouched(true);
    setSubmitError("");

    if (!isValid) return;

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedMessage = message.trim();
    const signature = `${trimmedEmail}|${category}|${trimmedMessage.toLowerCase()}`;
    if (lastSubmittedSignatureRef.current === signature) {
      setSubmitError(
        "This enquiry has already been submitted. Please update your message before sending again."
      );
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const result = await sendEnquiryViaEmailJs({
        name,
        email,
        category,
        message,
        website,
        formStartedAt: formStartedAtRef.current || undefined,
      });

      if (!result.ok) {
        throw new Error(
          "Unable to send your enquiry right now. Please try again."
        );
      }

      lastSubmittedSignatureRef.current = signature;
      setSubmittedMsg(result.message || SUPPORT_SUCCESS_MESSAGE);
      setName(defaultName);
      setEmail(defaultEmail);
      setCategory(SUPPORT_QUERY_CATEGORIES[0]);
      setMessage("");
      setWebsite("");
      formStartedAtRef.current = Date.now();
      setTouched(false);
      onSubmittedSuccess?.();
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Unable to send your enquiry right now. Please try again."
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (submittedMsg) {
    return (
      <div className="flex flex-col gap-5" aria-live="polite">
        <div className="rounded-lg border border-outline-variant/80 bg-surface p-5 flex flex-col gap-2">
          <span className="font-label text-mono-xs uppercase text-on-surface-variant">
            Enquiry Delivered
          </span>
          <p className="font-body text-body-md text-on-surface text-pretty">
            {submittedMsg}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => {
              setSubmittedMsg("");
              setSubmitError("");
              formStartedAtRef.current = Date.now();
            }}
            className="cursor-pointer rounded-full border border-outline-variant px-5 py-2.5 font-body text-label-md text-on-surface hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Send Another Enquiry
          </button>
          {onSuccessDone && (
            <button
              type="button"
              onClick={onSuccessDone}
              className="cursor-pointer rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Done
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div
        aria-hidden="true"
        className="absolute left-[-9999px] h-0 w-0 overflow-hidden"
      >
        <label htmlFor={`${uid}-website`}>Website</label>
        <input
          id={`${uid}-website`}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`${uid}-name`}
            className="font-label text-mono-xs uppercase text-on-surface-variant"
          >
            Name
          </label>
          <input
            id={`${uid}-name`}
            type="text"
            required
            disabled={isSubmitting}
            aria-invalid={Boolean(nameError)}
            aria-describedby={nameError ? `${uid}-name-err` : undefined}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your full name"
            className="rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none disabled:opacity-60"
          />
          {nameError && (
            <span
              id={`${uid}-name-err`}
              role="alert"
              className="font-body text-body-md text-[#8E2A2A]"
            >
              {nameError}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`${uid}-email`}
            className="font-label text-mono-xs uppercase text-on-surface-variant"
          >
            Email
          </label>
          <input
            id={`${uid}-email`}
            type="email"
            required
            disabled={isSubmitting}
            aria-invalid={Boolean(emailError)}
            aria-describedby={emailError ? `${uid}-email-err` : undefined}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none disabled:opacity-60"
          />
          {emailError && (
            <span
              id={`${uid}-email-err`}
              role="alert"
              className="font-body text-body-md text-[#8E2A2A]"
            >
              {emailError}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={`${uid}-category`}
          className="font-label text-mono-xs uppercase text-on-surface-variant"
        >
          Query Category
        </label>
        <select
          id={`${uid}-category`}
          required
          disabled={isSubmitting}
          aria-invalid={Boolean(categoryError)}
          aria-describedby={categoryError ? `${uid}-category-err` : undefined}
          value={category}
          onChange={(e) => setCategory(e.target.value as SupportQueryCategory)}
          className="rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none disabled:opacity-60"
        >
          {SUPPORT_QUERY_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        {categoryError && (
          <span
            id={`${uid}-category-err`}
            role="alert"
            className="font-body text-body-md text-[#8E2A2A]"
          >
            {categoryError}
          </span>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={`${uid}-message`}
          className="font-label text-mono-xs uppercase text-on-surface-variant"
        >
          Message
        </label>
        <textarea
          id={`${uid}-message`}
          rows={4}
          required
          disabled={isSubmitting}
          aria-invalid={Boolean(messageError)}
          aria-describedby={messageError ? `${uid}-message-err` : undefined}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Describe your question or support request..."
          className="rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none disabled:opacity-60"
        />
        {messageError && (
          <span
            id={`${uid}-message-err`}
            role="alert"
            className="font-body text-body-md text-[#8E2A2A]"
          >
            {messageError}
          </span>
        )}
      </div>

      {submitError && (
        <div
          role="alert"
          className="rounded-md border border-[#8E2A2A]/35 bg-surface px-4 py-3 flex flex-col gap-1.5"
        >
          <p className="font-body text-body-md text-[#8E2A2A]">{submitError}</p>
          <p className="font-body text-xs text-on-surface-variant">
            You can also reach us directly at{" "}
            <a
              href="mailto:skinbeauty.support@gmail.com"
              className="underline underline-offset-4 text-[#7A6448] hover:text-on-surface"
            >
              skinbeauty.support@gmail.com
            </a>
            .
          </p>
        </div>
      )}

      <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
        {onCancel && (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="cursor-pointer rounded-full border border-outline-variant px-5 py-2.5 font-body text-label-md text-on-surface hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={isSubmitting}
          aria-busy={isSubmitting}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed group"
        >
          {isSubmitting && (
            <svg
              aria-hidden="true"
              className="h-4 w-4 animate-spin"
              viewBox="0 0 24 24"
              fill="none"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="3"
              />
              <path
                className="opacity-90"
                fill="currentColor"
                d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"
              />
            </svg>
          )}
          <span>{isSubmitting ? "Sending Enquiry..." : "Send Enquiry"}</span>
          {!isSubmitting && (
            <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] group-hover:translate-x-0.5" />
          )}
        </button>
      </div>
    </form>
  );
}
