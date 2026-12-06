"use client";

import { useCallback, useEffect, useRef } from "react";
import { ArrowForwardIcon, CloseIcon } from "@/components/Icons";
import { SupportEnquiryForm } from "@/components/SupportEnquiryForm";
import type { AlbaDialogState } from "@/data/alba";
import { SUPPORT_EMAIL, SUPPORT_MAILTO_HREF } from "@/lib/support/constants";

interface AlbaModalProps {
  dialog: AlbaDialogState;
  onClose: () => void;
}

export function AlbaModal({ dialog, onClose }: AlbaModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const handleClose = useCallback(() => {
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
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="alba-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-primary/45 p-6"
      onClick={handleClose}
    >
      <div
        ref={modalRef}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-lg border border-outline-variant bg-surface-container-lowest p-7 md:p-9 text-on-surface"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-outline-variant/60">
          <div className="flex flex-col gap-1.5">
            <span className="font-label text-mono-xs uppercase text-on-surface-variant">
              {dialog.type === "essay" && dialog.essay.tag}
              {dialog.type === "journey" && "Personalised Biological Intelligence"}
              {dialog.type === "contact" && "Help & Support"}
              {dialog.type === "privacy" && "Trust & Data Stewardship"}
              {dialog.type === "terms" && "Informational Guidance"}
              {dialog.type === "journal" && "skinbeauty Journal & Channels"}
            </span>
            <h3
              id="alba-modal-title"
              className="font-display text-headline-md text-on-surface"
            >
              {dialog.type === "essay" && dialog.essay.title}
              {dialog.type === "journey" && "Begin Your AI Care Journey"}
              {dialog.type === "contact" && "Contact skinbeauty"}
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

        {/* Essay Content */}
        {dialog.type === "essay" && (
          <div className="pt-6 flex flex-col gap-5">
            <p className="font-body text-body-lg text-on-surface text-pretty">
              {dialog.essay.summary}
            </p>
            <div className="flex flex-col gap-3.5">
              {dialog.essay.body.map((paragraph) => (
                <p
                  key={paragraph}
                  className="font-body text-body-md text-on-surface-variant text-pretty"
                >
                  {paragraph}
                </p>
              ))}
            </div>
            <div className="pt-4 border-t border-outline-variant/60 flex flex-wrap items-center justify-between gap-4">
              <a
                href={dialog.essay.relatedHref}
                onClick={handleClose}
                className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span>{dialog.essay.relatedLabel}</span>
                <ArrowForwardIcon className="h-4 w-4" />
              </a>
              <button
                type="button"
                onClick={handleClose}
                className="cursor-pointer font-body text-label-md text-on-surface-variant hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Close Essay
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
                    01 / Skin Intelligence
                  </span>
                  <span className="font-body text-label-md text-on-surface">
                    Explore Dermal Surface Mapping
                  </span>
                </div>
                <ArrowForwardIcon className="h-4 w-4 text-on-surface" />
              </a>
              <a
                href="#hair"
                onClick={handleClose}
                className="flex items-center justify-between rounded-lg border border-outline-variant/80 bg-surface px-5 py-3.5 transition-colors duration-[220ms] hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <div>
                  <span className="font-label text-mono-xs uppercase text-on-surface-variant block">
                    02 / Hair Intelligence
                  </span>
                  <span className="font-body text-label-md text-on-surface">
                    Explore Follicular &amp; Scalp Observations
                  </span>
                </div>
                <ArrowForwardIcon className="h-4 w-4 text-on-surface" />
              </a>
              <a
                href="#ai-care"
                onClick={handleClose}
                className="flex items-center justify-between rounded-lg border border-outline-variant/80 bg-surface px-5 py-3.5 transition-colors duration-[220ms] hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <div>
                  <span className="font-label text-mono-xs uppercase text-on-surface-variant block">
                    03 / AI Companion
                  </span>
                  <span className="font-body text-label-md text-on-surface">
                    Ask a Care Question Now
                  </span>
                </div>
                <ArrowForwardIcon className="h-4 w-4 text-on-surface" />
              </a>
            </div>
          </div>
        )}

        {/* Contact & Support Modal */}
        {dialog.type === "contact" && (
          <div className="pt-6 flex flex-col gap-6">
            <div className="rounded-lg border border-outline-variant/70 bg-surface p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="font-label text-mono-xs uppercase text-on-surface-variant block">
                  Official Support Email
                </span>
                <a
                  href={SUPPORT_MAILTO_HREF}
                  className="font-body text-body-md text-on-surface underline underline-offset-4"
                >
                  {SUPPORT_EMAIL}
                </a>
              </div>
              <a
                href={SUPPORT_MAILTO_HREF}
                className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-5 py-2 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span>Email Us</span>
                <ArrowForwardIcon className="h-3.5 w-3.5" />
              </a>
            </div>

            <SupportEnquiryForm
              onSuccessDone={handleClose}
              onCancel={handleClose}
            />
          </div>
        )}

        {/* Privacy / Terms / Journal Info */}
        {(dialog.type === "privacy" ||
          dialog.type === "terms" ||
          dialog.type === "journal") && (
          <div className="pt-6 flex flex-col gap-5">
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              {dialog.type === "privacy" &&
                "skinbeauty is built on privacy-first care principles. Uploaded skin and hair images are analysed securely server-side and are not stored without your explicit consent."}
              {dialog.type === "terms" &&
                "skinbeauty provides informational skin and hair care guidance designed to support everyday routines. Insights are educational and do not replace professional medical diagnosis."}
              {dialog.type === "journal" &&
                "Editorial essays on skin barrier architecture, scalp care, and biomimetic ingredients are curated inside our Knowledge Centre."}
            </p>
            <div className="pt-3 border-t border-outline-variant/60 flex items-center justify-between gap-4">
              {dialog.type === "journal" ? (
                <a
                  href="#about"
                  onClick={handleClose}
                  className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <span>Visit Knowledge Centre</span>
                  <ArrowForwardIcon className="h-4 w-4" />
                </a>
              ) : (
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  skinbeauty · 2026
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
      </div>
    </div>
  );
}
