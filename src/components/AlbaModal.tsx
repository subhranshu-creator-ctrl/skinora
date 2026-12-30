"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowForwardIcon, CloseIcon } from "@/components/Icons";
import { Interactive3DCard } from "@/components/Interactive3DCard";
import { SupportEnquiryForm } from "@/components/SupportEnquiryForm";
import type { AlbaDialogState } from "@/data/alba";

interface AlbaModalProps {
  dialog: AlbaDialogState;
  onClose: () => void;
}

export function AlbaModal({ dialog, onClose }: AlbaModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [isFounderUser, setIsFounderUser] = useState(false);
  const [isCeoUser, setIsCeoUser] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutConfirmation, setCheckoutConfirmation] = useState<{
    referenceCode: string;
    serverCalculatedAmountInr: number;
    billingCycle: string;
    grandfatheredApplied: boolean;
  } | null>(null);

  useEffect(() => {
    if (dialog?.type !== "plan") return;
    let active = true;
    const resetTimer = window.setTimeout(() => {
      if (active) {
        setCheckoutError(null);
        setCheckoutConfirmation(null);
      }
    }, 0);
    fetch("/api/auth/me", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          payload: {
            authenticated?: boolean;
            user?: { isFounder?: boolean; isCeo?: boolean };
          } | null
        ) => {
          if (active) {
            setIsAuthenticated(Boolean(payload?.authenticated));
            setIsFounderUser(Boolean(payload?.authenticated && payload?.user?.isFounder));
            setIsCeoUser(Boolean(payload?.authenticated && payload?.user?.isCeo));
          }
        }
      )
      .catch(() => {
        if (active) {
          setIsAuthenticated(false);
          setIsFounderUser(false);
          setIsCeoUser(false);
        }
      });
    return () => {
      active = false;
      window.clearTimeout(resetTimer);
    };
  }, [dialog]);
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
              {dialog.type === "contact" && "Help & Support"}
              {dialog.type === "privacy" && "Trust & Data Stewardship"}
              {dialog.type === "terms" && "Informational Guidance"}
              {dialog.type === "journal" && "Skinbeauty4u Journal & Channels"}
            </span>
            <h3
              id="alba-modal-title"
              className="font-display text-headline-md text-on-surface"
            >
              {dialog.type === "plan" && "Subscription launching soon"}
              {dialog.type === "journey" && "Begin Your AI Care Journey"}
              {dialog.type === "contact" && (
                <>
                  Contact <em className="italic font-medium">Skinbeauty4u</em>
                </>
              )}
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

            {isFounderUser ? (
              <div className="rounded-lg border border-[#C5A47A] bg-[#F7F1E6] px-4 py-3 text-body-md text-[#5C4932]">
                <span className="font-semibold">Founder Access Active</span> — All Basic &amp; Premium Skin and Hair features are unlocked free for testing with no subscription payment or credit deduction.
              </div>
            ) : isCeoUser ? (
              <div className="rounded-lg border border-[#C5A47A] bg-[#F7F1E6] px-4 py-3 text-body-md text-[#5C4932]">
                <span className="font-semibold">Premium Membership Active</span> — Unlimited Basic &amp; Premium Skin Analysis, Hair Analysis, AI Assessment Reports, and all Premium features are unlocked with no subscription payment or credit deductions.
              </div>
            ) : checkoutConfirmation ? (
              <div className="rounded-lg border border-[#0F3D2E]/35 bg-[#EAF2EE] px-4 py-3 text-body-md text-[#0F3D2E] space-y-1">
                <p className="font-semibold">
                  Order Registered — Ref {checkoutConfirmation.referenceCode}
                </p>
                <p className="text-[13px]">
                  Server-verified amount: <strong>₹{checkoutConfirmation.serverCalculatedAmountInr}</strong> ({checkoutConfirmation.billingCycle}
                  {checkoutConfirmation.grandfatheredApplied
                    ? ", grandfathered subscriber pricing applied"
                    : ""}
                  ). Complete payment verification in your Member Dashboard.
                </p>
              </div>
            ) : (
              <p className="font-body text-body-md text-on-surface text-pretty">
                Pricing and plan allowances are calculated dynamically by the server from the latest published catalog.
              </p>
            )}

            {checkoutError && (
              <p className="rounded-lg border border-[#E8C5BF] bg-[#FBECEA] px-3.5 py-2 font-body text-[13px] text-[#8E352B]">
                {checkoutError}
              </p>
            )}

            <div className="flex flex-col gap-2">
              <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                Included in {dialog.plan.name}
                {(dialog.plan.basicAnalysesLimit !== undefined ||
                  dialog.plan.advancedAnalysesLimit !== undefined) &&
                  ` · ${dialog.plan.basicAnalysesLimit ?? 0} Basic / ${dialog.plan.advancedAnalysesLimit ?? 0} Advanced AI Scans`}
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
              {isFounderUser || isCeoUser ? (
                <Link
                  href="/dashboard"
                  onClick={handleClose}
                  className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <span>
                    {isFounderUser
                      ? "Open Founder Dashboard"
                      : "Open Premium Dashboard"}
                  </span>
                  <ArrowForwardIcon className="h-4 w-4" />
                </Link>
              ) : isAuthenticated ? (
                <button
                  type="button"
                  disabled={checkoutBusy || Boolean(checkoutConfirmation)}
                  onClick={async () => {
                    setCheckoutBusy(true);
                    setCheckoutError(null);
                    try {
                      const res = await fetch("/api/checkout", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          planId: dialog.plan.id,
                          billingCycle: dialog.billingCycle ?? "monthly",
                        }),
                      });
                      const data = await res.json();
                      if (!res.ok) {
                        throw new Error(data.error || "Unable to create order.");
                      }
                      setCheckoutConfirmation({
                        referenceCode: data.payment?.referenceCode ?? "PENDING",
                        serverCalculatedAmountInr: data.serverCalculatedAmountInr,
                        billingCycle: data.billingCycle,
                        grandfatheredApplied: Boolean(data.grandfatheredApplied),
                      });
                    } catch (err) {
                      setCheckoutError(
                        err instanceof Error ? err.message : "Checkout failed."
                      );
                    } finally {
                      setCheckoutBusy(false);
                    }
                  }}
                  className="cursor-pointer inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary disabled:opacity-55"
                >
                  <span>
                    {checkoutConfirmation
                      ? "Order Submitted"
                      : checkoutBusy
                        ? "Calculating Server Total..."
                        : `Proceed to Checkout (${dialog.plan.price})`}
                  </span>
                  <ArrowForwardIcon className="h-4 w-4" />
                </button>
              ) : (
                <Link
                  href="/signin?next=%2Fdashboard%3Ftab%3Dpayments"
                  onClick={handleClose}
                  className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <span>Sign In to Select Plan</span>
                  <ArrowForwardIcon className="h-4 w-4" />
                </Link>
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
                href="/dashboard?tab=hair-analysis"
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

        {/* Contact & Support Modal */}
        {dialog.type === "contact" && (
          <div className="pt-6">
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
                "Skinbeauty4u is built on privacy-first care principles. Uploaded skin and hair images are analysed securely server-side and are not stored without your explicit consent."}
              {dialog.type === "terms" &&
                "Skinbeauty4u provides informational skin and hair care guidance designed to support everyday routines. Insights are educational and do not replace professional medical diagnosis."}
              {dialog.type === "journal" &&
                "Skinbeauty4u curates skin barrier science, scalp observations, and mindful routine intelligence across our platform."}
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
                  <em className="font-display italic normal-case text-[13px] tracking-[0.02em] text-on-surface">
                    Skinbeauty4u
                  </em>{" "}
                  · 2026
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
