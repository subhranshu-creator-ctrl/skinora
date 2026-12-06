"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowForwardIcon, CloseIcon } from "@/components/Icons";
import { Interactive3DCard } from "@/components/Interactive3DCard";
import type { AlbaDialogState } from "@/data/alba";

interface AlbaModalProps {
  dialog: AlbaDialogState;
  onClose: () => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AlbaModal({ dialog, onClose }: AlbaModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [contactForm, setContactForm] = useState({
    name: "",
    email: "",
    message: "",
  });
  const [contactTouched, setContactTouched] = useState(false);
  const [contactSubmitted, setContactSubmitted] = useState(false);

  const handleClose = useCallback(() => {
    setContactSubmitted(false);
    setContactTouched(false);
    setContactForm({ name: "", email: "", message: "" });
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!dialog) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        handleClose();
        return;
      }

      if (event.key === "Tab" && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [dialog, handleClose]);

  if (!dialog) return null;

  const nameError =
    contactTouched && contactForm.name.trim().length === 0
      ? "Please enter your name."
      : "";
  const emailError =
    contactTouched && !EMAIL_PATTERN.test(contactForm.email.trim())
      ? "Please enter a valid email address."
      : "";
  const messageError =
    contactTouched && contactForm.message.trim().length < 5
      ? "Please share a short message (at least 5 characters)."
      : "";

  const isFormValid =
    contactForm.name.trim().length > 0 &&
    EMAIL_PATTERN.test(contactForm.email.trim()) &&
    contactForm.message.trim().length >= 5;

  const handleContactSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setContactTouched(true);
    if (!isFormValid) return;
    setContactSubmitted(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="alba-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-primary/45 backdrop-blur-[2px] p-6 [perspective:1400px]"
      onClick={handleClose}
    >
      <div
        ref={modalRef}
        className="w-full max-w-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <Interactive3DCard
          tone="light"
          intensity="subtle"
          className="w-full max-h-[90vh] overflow-y-auto rounded-2xl border border-[#C5A477]/65 bg-surface-container-lowest p-7 md:p-9 text-on-surface shadow-[0_28px_64px_-18px_rgba(41,39,33,0.34)]"
        >
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-outline-variant/60">
          <div className="flex flex-col gap-1.5">
            <span className="font-label text-mono-xs uppercase text-on-surface-variant">
              {dialog.type === "plan" &&
                `${dialog.plan.name} Tier · ${dialog.plan.price}`}
              {dialog.type === "journey" && "Personalised Biological Intelligence"}
              {dialog.type === "contact" && "Concierge & Inquiries"}
              {dialog.type === "privacy" && "Trust & Data Stewardship"}
              {dialog.type === "terms" && "Informational Guidance"}
              {dialog.type === "journal" && "skinbeauty Journal & Channels"}
            </span>
            <h3
              id="alba-modal-title"
              className="font-display text-headline-md text-on-surface"
            >
              {dialog.type === "plan" && "Subscription launching soon"}
              {dialog.type === "journey" && "Begin Your AI Care Journey"}
              {dialog.type === "contact" && "Connect with skinbeauty"}
              {dialog.type === "privacy" && "Privacy Policy"}
              {dialog.type === "terms" && "Terms of Informational Use"}
              {dialog.type === "journal" && "Instagram · Knowledge Journal"}
            </h3>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={handleClose}
            aria-label="Close dialog"
            className="inline-flex cursor-pointer items-center justify-center w-9 h-9 rounded-full border border-outline-variant text-on-surface transition-colors duration-[220ms] hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.98]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Plan Selection — Subscription Launching Soon */}
        {dialog.type === "plan" && (
          <div className="pt-6 flex flex-col gap-5" aria-live="polite">
            <div className="rounded-lg border border-[#C5A47A]/60 bg-surface p-4 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-3">
                <span className="font-display text-headline-md text-on-surface">
                  {dialog.plan.name}
                </span>
                <span className="font-display text-[26px] leading-none text-on-surface tabular-nums">
                  {dialog.plan.price}
                </span>
              </div>
              <p className="font-body text-body-md text-on-surface-variant">
                {dialog.plan.description}
              </p>
            </div>

            <p className="font-body text-body-md text-on-surface text-pretty">
              Subscription launching soon. Payment processing is not available
              yet—no charge or enrollment has been made.
            </p>

            <div className="flex flex-col gap-2">
              <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                Included in {dialog.plan.name}
              </span>
              <ul className="flex flex-col gap-1.5 font-body text-body-md text-on-surface-variant">
                {dialog.plan.features.map((feature) => (
                  <li key={feature} className="flex items-baseline gap-2">
                    <span
                      aria-hidden="true"
                      className="text-[#7A6448] font-label text-mono-xs"
                    >
                      ·
                    </span>
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-outline-variant/60 flex flex-wrap items-center justify-between gap-3">
              <Link
                href="/ai-analysis"
                onClick={handleClose}
                className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span>Explore AI Analysis</span>
                <ArrowForwardIcon className="h-4 w-4" />
              </Link>
              <button
                type="button"
                onClick={handleClose}
                className="cursor-pointer rounded-full border border-outline-variant px-5 py-2 font-body text-label-md text-on-surface hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* Begin Your AI Care Journey Selector */}
        {dialog.type === "journey" && (
          <div className="pt-6 flex flex-col gap-5">
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              Choose where to begin exploring your personal skin and hair care
              intelligence experience.
            </p>
            <div className="flex flex-col gap-3">
              <a
                href="#skin"
                onClick={handleClose}
                className="flex items-center justify-between rounded-lg border border-outline-variant/80 bg-surface px-5 py-3.5 transition-colors duration-[220ms] hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <div>
                  <span className="font-label text-mono-xs uppercase text-on-surface-variant block">
                    01 / Skin Analysis
                  </span>
                  <span className="font-body text-label-md text-on-surface">
                    Explore Dermal Surface Mapping
                  </span>
                </div>
                <ArrowForwardIcon className="h-4 w-4 text-on-surface" />
              </a>
              <Link
                href="/ai-analysis/dashboard?focus=hair"
                onClick={handleClose}
                className="flex items-center justify-between rounded-lg border border-outline-variant/80 bg-surface px-5 py-3.5 transition-colors duration-[220ms] hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <div>
                  <span className="font-label text-mono-xs uppercase text-on-surface-variant block">
                    Inside AI Analysis
                  </span>
                  <span className="font-body text-label-md text-on-surface">
                    Explore Hair &amp; Scalp Analysis
                  </span>
                </div>
                <ArrowForwardIcon className="h-4 w-4 text-on-surface" />
              </Link>
              <a
                href="#space"
                onClick={handleClose}
                className="flex items-center justify-between rounded-lg border border-outline-variant/80 bg-surface px-5 py-3.5 transition-colors duration-[220ms] hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <div>
                  <span className="font-label text-mono-xs uppercase text-on-surface-variant block">
                    02 / Personal Care Space
                  </span>
                  <span className="font-body text-label-md text-on-surface">
                    View Your Care &amp; Routine Overview
                  </span>
                </div>
                <ArrowForwardIcon className="h-4 w-4 text-on-surface" />
              </a>
            </div>
          </div>
        )}

        {/* Contact Inquiry Form */}
        {dialog.type === "contact" && (
          <div className="pt-6">
            {contactSubmitted ? (
              <div className="flex flex-col gap-5" aria-live="polite">
                <p className="font-body text-body-md text-on-surface text-pretty">
                  Thank you, {contactForm.name}. Your inquiry has been recorded
                  for our studio concierge in this preview experience.
                </p>
                <div className="p-4 rounded-lg bg-surface border border-outline-variant/60">
                  <span className="font-label text-mono-xs uppercase text-on-surface-variant block">
                    Studio Desk
                  </span>
                  <span className="font-body text-body-md text-on-surface">
                    concierge@skinbeauty.example · London · Paris · Tokyo
                  </span>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="cursor-pointer rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form
                noValidate
                onSubmit={handleContactSubmit}
                className="flex flex-col gap-4"
              >
                <p className="font-body text-body-md text-on-surface-variant">
                  Questions about partnerships, editorial research, or upcoming
                  AI diagnostics? Send a note below.
                </p>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="contact-name"
                    className="font-label text-mono-xs uppercase text-on-surface-variant"
                  >
                    Name
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    aria-invalid={Boolean(nameError)}
                    aria-describedby={nameError ? "contact-name-err" : undefined}
                    value={contactForm.name}
                    onChange={(event) =>
                      setContactForm((prev) => ({
                        ...prev,
                        name: event.target.value,
                      }))
                    }
                    placeholder="Claire Laurent"
                    className="rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                  />
                  {nameError && (
                    <span
                      id="contact-name-err"
                      role="alert"
                      className="font-body text-body-md text-[#8E2A2A]"
                    >
                      {nameError}
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="contact-email"
                    className="font-label text-mono-xs uppercase text-on-surface-variant"
                  >
                    Email
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    aria-invalid={Boolean(emailError)}
                    aria-describedby={
                      emailError ? "contact-email-err" : undefined
                    }
                    value={contactForm.email}
                    onChange={(event) =>
                      setContactForm((prev) => ({
                        ...prev,
                        email: event.target.value,
                      }))
                    }
                    placeholder="you@example.com"
                    className="rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                  />
                  {emailError && (
                    <span
                      id="contact-email-err"
                      role="alert"
                      className="font-body text-body-md text-[#8E2A2A]"
                    >
                      {emailError}
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="contact-message"
                    className="font-label text-mono-xs uppercase text-on-surface-variant"
                  >
                    Message
                  </label>
                  <textarea
                    id="contact-message"
                    rows={3}
                    required
                    aria-invalid={Boolean(messageError)}
                    aria-describedby={
                      messageError ? "contact-message-err" : undefined
                    }
                    value={contactForm.message}
                    onChange={(event) =>
                      setContactForm((prev) => ({
                        ...prev,
                        message: event.target.value,
                      }))
                    }
                    placeholder="How can we assist?"
                    className="rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                  />
                  {messageError && (
                    <span
                      id="contact-message-err"
                      role="alert"
                      className="font-body text-body-md text-[#8E2A2A]"
                    >
                      {messageError}
                    </span>
                  )}
                </div>
                <div className="pt-2 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="cursor-pointer rounded-full border border-outline-variant px-5 py-2.5 font-body text-label-md text-on-surface hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="cursor-pointer rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99]"
                  >
                    Send Inquiry
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Privacy / Terms / Journal Info */}
        {(dialog.type === "privacy" ||
          dialog.type === "terms" ||
          dialog.type === "journal") && (
          <div className="pt-6 flex flex-col gap-5">
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              {dialog.type === "privacy" &&
                "skinbeauty is built on privacy-first care principles. No personal photographs, biometric data, or tracking cookies are stored or transmitted in this foundation release."}
              {dialog.type === "terms" &&
                "skinbeauty provides informational skin and hair care guidance designed to support everyday routines. Insights are educational and do not replace professional medical diagnosis."}
              {dialog.type === "journal" &&
                "skinbeauty curates skin barrier science, scalp observations, and mindful routine intelligence across our platform."}
            </p>
            <div className="pt-3 border-t border-outline-variant/60 flex items-center justify-between gap-4">
              {dialog.type === "journal" ? (
                <a
                  href="#skin"
                  onClick={handleClose}
                  className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <span>Explore Skin Intelligence</span>
                  <ArrowForwardIcon className="h-4 w-4" />
                </a>
              ) : (
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  Foundation Release · 2026
                </span>
              )}
              <button
                type="button"
                onClick={handleClose}
                className="cursor-pointer rounded-full border border-outline-variant px-5 py-2 font-body text-label-md text-on-surface hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Close
              </button>
            </div>
          </div>
        )}
        </Interactive3DCard>
      </div>
    </div>
  );
}
