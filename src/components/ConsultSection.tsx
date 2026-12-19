"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowForwardIcon } from "@/components/Icons";
import { Interactive3DCard } from "@/components/Interactive3DCard";
import { ScrollHairline, ScrollRevealBlock } from "@/components/ScrollRevealBlock";
import { ScrollRevealText } from "@/components/ScrollRevealText";

export const CONSULTANCY_CONCERN_OPTIONS = [
  "Skin – acne / breakouts",
  "Skin – pigmentation / dark spots",
  "Skin – dryness / sensitivity",
  "Skin – oily skin",
  "Hair – hair fall",
  "Hair – dandruff / scalp issues",
  "Hair – thinning / hair growth",
  "Other",
] as const;

const CONSULTANCY_BENEFITS = [
  "₹129 consultancy report",
  "Skin & hair report",
  "Personally reviewed and analysed by a certified aesthetician — not an AI bot",
] as const;

export interface ConsultancyRequestPayload {
  fullName: string;
  phone: string;
  email: string;
  preferredDate: string;
  concern: string;
  details: string;
  amountInr: 129;
  currency: "INR";
}

interface ConsultFormState {
  fullName: string;
  phone: string;
  email: string;
  preferredDate: string;
  concern: string;
  details: string;
}

type ConsultFormErrors = Partial<Record<keyof ConsultFormState, string>>;

interface ConsultSectionProps {
  onPrepareConsultancy?: (payload: ConsultancyRequestPayload) => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getLocalTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isValidPhoneNumber(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /[a-zA-Z]/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

function validateConsultForm(
  values: ConsultFormState,
  todayIso: string
): ConsultFormErrors {
  const errors: ConsultFormErrors = {};

  if (values.fullName.trim().length < 2) {
    errors.fullName = "Please enter your full name.";
  }

  if (!values.phone.trim()) {
    errors.phone = "Please enter your phone or WhatsApp number.";
  } else if (!isValidPhoneNumber(values.phone)) {
    errors.phone = "Please enter a valid 10-digit phone or WhatsApp number.";
  }

  if (!values.email.trim()) {
    errors.email = "Please enter your email address.";
  } else if (!EMAIL_PATTERN.test(values.email.trim())) {
    errors.email = "Please enter a valid email address.";
  }

  if (!values.preferredDate) {
    errors.preferredDate = "Please select a preferred date.";
  } else if (todayIso && values.preferredDate < todayIso) {
    errors.preferredDate = "Preferred date cannot be in the past.";
  }

  if (!values.concern) {
    errors.concern = "Please select what you need help with.";
  }

  if (values.details.trim().length < 10) {
    errors.details =
      "Please describe your concern briefly (at least 10 characters).";
  }

  return errors;
}

export function ConsultSection({ onPrepareConsultancy }: ConsultSectionProps) {
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const [formValues, setFormValues] = useState<ConsultFormState>({
    fullName: "",
    phone: "",
    email: "",
    preferredDate: "",
    concern: "",
    details: "",
  });
  const [errors, setErrors] = useState<ConsultFormErrors>({});
  const [preparedPayload, setPreparedPayload] =
    useState<ConsultancyRequestPayload | null>(null);
  const [isFounderUser, setIsFounderUser] = useState(false);
  const [isCeoUser, setIsCeoUser] = useState(false);

  useEffect(() => {
    let active = true;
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
            setIsFounderUser(
              Boolean(payload?.authenticated && payload?.user?.isFounder)
            );
            setIsCeoUser(
              Boolean(payload?.authenticated && payload?.user?.isCeo)
            );
          }
        }
      )
      .catch(() => {
        if (active) {
          setIsFounderUser(false);
          setIsCeoUser(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (dateInputRef.current) {
      dateInputRef.current.min = getLocalTodayIso();
    }
  }, [preparedPayload]);

  const updateField = <K extends keyof ConsultFormState>(
    field: K,
    value: ConsultFormState[K]
  ) => {
    setFormValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const currentToday = getLocalTodayIso();
    const validationErrors = validateConsultForm(formValues, currentToday);

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const payload: ConsultancyRequestPayload = {
      fullName: formValues.fullName.trim(),
      phone: formValues.phone.trim(),
      email: formValues.email.trim(),
      preferredDate: formValues.preferredDate,
      concern: formValues.concern,
      details: formValues.details.trim(),
      amountInr: 129,
      currency: "INR",
    };

    onPrepareConsultancy?.(payload);
    setErrors({});
    setPreparedPayload(payload);
  };

  return (
    <section
      id="consult"
      aria-label="Consultancy"
      className="scroll-mt-20 w-full bg-surface-container-low text-on-surface relative"
    >
      <ScrollHairline className="w-full h-px bg-outline-variant/50" />

      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 flex flex-col items-center gap-12 lg:gap-14">
        {/* Heading + Description + 3 Benefits */}
        <div className="w-full max-w-[720px] flex flex-col items-center text-center gap-5">
          <ScrollRevealBlock offsetY={8}>
            <span className="font-label text-label-sm uppercase tracking-[0.16em] text-[#7A6448]">
              CONSULTANCY
            </span>
          </ScrollRevealBlock>

          <ScrollRevealText
            as="h2"
            text="Get your consultancy report"
            tone="light-primary"
            startRatio={0.92}
            endRatio={0.48}
            className="font-display text-headline-lg lg:text-display-lg text-on-surface text-balance"
          />

          <ScrollRevealText
            as="p"
            text="Receive your personal skin and hair consultancy report via WhatsApp and email."
            tone="light-secondary"
            startRatio={0.88}
            endRatio={0.4}
            spread={0.28}
            className="font-body text-body-lg text-on-surface-variant text-pretty max-w-[48ch]"
          />

          <ScrollRevealBlock delayMs={90} offsetY={10} className="pt-2">
            <ul
              aria-label="Consultancy report highlights"
              className="flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center justify-center gap-x-7 gap-y-3 text-left"
            >
              {CONSULTANCY_BENEFITS.map((benefit) => (
                <li
                  key={benefit}
                  className="inline-flex items-center gap-2.5 font-body text-body-md text-on-surface"
                >
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-[#B89566] shrink-0"
                  />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
          </ScrollRevealBlock>
        </div>

        {/* Large White/Ivory Rounded Form Container */}
        <ScrollRevealBlock
          delayMs={100}
          offsetY={16}
          className="w-full max-w-[920px] [perspective:1400px]"
        >
          <Interactive3DCard
            tone="light"
            intensity="subtle"
            className="w-full rounded-2xl bg-surface-container-lowest border border-[#C5A477]/65 shadow-[0_22px_52px_-18px_rgba(145,121,88,0.22)] p-6 sm:p-10 lg:p-12 hover:border-[#C5A477]"
          >
            {preparedPayload ? (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-col gap-6 py-4"
              >
                <div className="flex flex-col gap-2 pb-5 border-b border-outline-variant/60">
                  <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                    {isFounderUser
                      ? "Founder Access · Unlimited Consultancy"
                      : isCeoUser
                        ? "Premium Membership · Unlimited Consultancy"
                        : "Consultancy Request Prepared"}
                  </span>
                  <h3 className="font-display text-headline-md text-on-surface">
                    {isFounderUser
                      ? "Complimentary Founder Consultancy Report Ready"
                      : isCeoUser
                        ? "Complimentary Premium Consultancy Report Ready"
                        : "Payment & consultancy dispatch launching soon"}
                  </h3>
                  <p className="font-body text-body-md text-on-surface-variant text-pretty max-w-[58ch]">
                    {isFounderUser
                      ? "Your request details have been validated under verified Founder Access with unlimited consultancy reports and no payment requirement."
                      : isCeoUser
                        ? "Your request details have been validated under verified Premium Membership with unlimited consultancy reports and no payment requirement."
                        : "Your request details have been validated, however online ₹129 payment processing and WhatsApp/email report dispatch are not live yet. No charge has been made and no report has been generated."}
                  </p>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl bg-surface border border-outline-variant/60 p-5">
                  <div className="flex flex-col gap-0.5">
                    <dt className="font-label text-mono-xs uppercase text-on-surface-variant">
                      Full Name
                    </dt>
                    <dd className="font-body text-body-md text-on-surface">
                      {preparedPayload.fullName}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="font-label text-mono-xs uppercase text-on-surface-variant">
                      Phone / WhatsApp
                    </dt>
                    <dd className="font-body text-body-md text-on-surface tabular-nums">
                      {preparedPayload.phone}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="font-label text-mono-xs uppercase text-on-surface-variant">
                      Email
                    </dt>
                    <dd className="font-body text-body-md text-on-surface">
                      {preparedPayload.email}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="font-label text-mono-xs uppercase text-on-surface-variant">
                      Preferred Date
                    </dt>
                    <dd className="font-body text-body-md text-on-surface tabular-nums">
                      {preparedPayload.preferredDate}
                    </dd>
                  </div>
                  <div className="sm:col-span-2 flex flex-col gap-0.5">
                    <dt className="font-label text-mono-xs uppercase text-on-surface-variant">
                      Concern Focus
                    </dt>
                    <dd className="font-body text-body-md text-on-surface">
                      {preparedPayload.concern}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <button
                    type="button"
                    onClick={() => setPreparedPayload(null)}
                    className="cursor-pointer inline-flex items-center justify-center rounded-full border border-outline-variant bg-transparent text-on-surface px-6 py-3 font-body text-label-md transition-colors duration-[220ms] hover:bg-surface-container hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    Edit Details
                  </button>
                  <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
                    {isFounderUser
                      ? "Founder Access · Unlimited (No Fee)"
                      : isCeoUser
                        ? "Premium Membership · Unlimited (No Fee)"
                        : "Consultancy Fee: ₹129 · Launching Soon"}
                  </span>
                </div>
              </div>
            ) : (
              <form
                noValidate
                onSubmit={handleSubmit}
                className="grid grid-cols-1 md:grid-cols-2 gap-6"
              >
                {/* Row 1: Full Name + Phone / WhatsApp */}
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="consult-full-name"
                    className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
                  >
                    Full Name <span className="text-[#7A6448]">*</span>
                  </label>
                  <input
                    id="consult-full-name"
                    name="fullName"
                    type="text"
                    required
                    autoComplete="name"
                    value={formValues.fullName}
                    aria-invalid={Boolean(errors.fullName)}
                    aria-describedby={
                      errors.fullName ? "consult-full-name-error" : undefined
                    }
                    onChange={(event) =>
                      updateField("fullName", event.target.value)
                    }
                    placeholder="Claire Laurent"
                    className="w-full rounded-lg border border-outline-variant bg-surface px-4 py-3 font-body text-body-md text-on-surface placeholder:text-on-surface-variant/60 transition-colors focus:border-primary focus:outline-none"
                  />
                  {errors.fullName && (
                    <span
                      id="consult-full-name-error"
                      role="alert"
                      className="font-body text-body-md text-[#8E2A2A]"
                    >
                      {errors.fullName}
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="consult-phone"
                    className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
                  >
                    Phone / WhatsApp <span className="text-[#7A6448]">*</span>
                  </label>
                  <input
                    id="consult-phone"
                    name="phone"
                    type="tel"
                    required
                    autoComplete="tel"
                    value={formValues.phone}
                    aria-invalid={Boolean(errors.phone)}
                    aria-describedby={
                      errors.phone ? "consult-phone-error" : undefined
                    }
                    onChange={(event) =>
                      updateField("phone", event.target.value)
                    }
                    placeholder="+91 98765 43210"
                    className="w-full rounded-lg border border-outline-variant bg-surface px-4 py-3 font-body text-body-md text-on-surface placeholder:text-on-surface-variant/60 transition-colors focus:border-primary focus:outline-none"
                  />
                  {errors.phone && (
                    <span
                      id="consult-phone-error"
                      role="alert"
                      className="font-body text-body-md text-[#8E2A2A]"
                    >
                      {errors.phone}
                    </span>
                  )}
                </div>

                {/* Row 2: Email + Preferred Date */}
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="consult-email"
                    className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
                  >
                    Email <span className="text-[#7A6448]">*</span>
                  </label>
                  <input
                    id="consult-email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={formValues.email}
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={
                      errors.email ? "consult-email-error" : undefined
                    }
                    onChange={(event) =>
                      updateField("email", event.target.value)
                    }
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-outline-variant bg-surface px-4 py-3 font-body text-body-md text-on-surface placeholder:text-on-surface-variant/60 transition-colors focus:border-primary focus:outline-none"
                  />
                  {errors.email && (
                    <span
                      id="consult-email-error"
                      role="alert"
                      className="font-body text-body-md text-[#8E2A2A]"
                    >
                      {errors.email}
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="consult-date"
                    className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
                  >
                    Preferred Date <span className="text-[#7A6448]">*</span>
                  </label>
                  <input
                    ref={dateInputRef}
                    id="consult-date"
                    name="preferredDate"
                    type="date"
                    required
                    value={formValues.preferredDate}
                    aria-invalid={Boolean(errors.preferredDate)}
                    aria-describedby={
                      errors.preferredDate ? "consult-date-error" : undefined
                    }
                    onChange={(event) =>
                      updateField("preferredDate", event.target.value)
                    }
                    className="w-full rounded-lg border border-outline-variant bg-surface px-4 py-3 font-body text-body-md text-on-surface transition-colors focus:border-primary focus:outline-none"
                  />
                  {errors.preferredDate && (
                    <span
                      id="consult-date-error"
                      role="alert"
                      className="font-body text-body-md text-[#8E2A2A]"
                    >
                      {errors.preferredDate}
                    </span>
                  )}
                </div>

                {/* Row 3: What do you need help with? */}
                <div className="md:col-span-2 flex flex-col gap-2">
                  <label
                    htmlFor="consult-concern"
                    className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
                  >
                    What do you need help with?{" "}
                    <span className="text-[#7A6448]">*</span>
                  </label>
                  <select
                    id="consult-concern"
                    name="concern"
                    required
                    value={formValues.concern}
                    aria-invalid={Boolean(errors.concern)}
                    aria-describedby={
                      errors.concern ? "consult-concern-error" : undefined
                    }
                    onChange={(event) =>
                      updateField("concern", event.target.value)
                    }
                    className={`w-full rounded-lg border border-outline-variant bg-surface px-4 py-3 font-body text-body-md transition-colors focus:border-primary focus:outline-none ${
                      formValues.concern
                        ? "text-on-surface"
                        : "text-on-surface-variant/75"
                    }`}
                  >
                    <option value="" disabled>
                      Select a skin or hair concern
                    </option>
                    {CONSULTANCY_CONCERN_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                  {errors.concern && (
                    <span
                      id="consult-concern-error"
                      role="alert"
                      className="font-body text-body-md text-[#8E2A2A]"
                    >
                      {errors.concern}
                    </span>
                  )}
                </div>

                {/* Row 4: Tell Us More */}
                <div className="md:col-span-2 flex flex-col gap-2">
                  <label
                    htmlFor="consult-details"
                    className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant"
                  >
                    Tell Us More <span className="text-[#7A6448]">*</span>
                  </label>
                  <textarea
                    id="consult-details"
                    name="details"
                    rows={4}
                    required
                    value={formValues.details}
                    aria-invalid={Boolean(errors.details)}
                    aria-describedby={
                      errors.details ? "consult-details-error" : undefined
                    }
                    onChange={(event) =>
                      updateField("details", event.target.value)
                    }
                    placeholder="Describe your concern, since when, anything you've tried..."
                    className="w-full rounded-lg border border-outline-variant bg-surface px-4 py-3 font-body text-body-md text-on-surface placeholder:text-on-surface-variant/60 transition-colors focus:border-primary focus:outline-none resize-y min-h-[120px]"
                  />
                  {errors.details && (
                    <span
                      id="consult-details-error"
                      role="alert"
                      className="font-body text-body-md text-[#8E2A2A]"
                    >
                      {errors.details}
                    </span>
                  )}
                </div>

                {/* Submit Row */}
                <div className="md:col-span-2 pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <button
                    type="submit"
                    className="btn-3d-tactile w-full sm:w-auto cursor-pointer inline-flex items-center justify-center gap-2.5 rounded-full bg-primary text-on-primary px-8 py-3.5 font-body text-label-md hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary group"
                  >
                    <span>
                      {isFounderUser
                        ? "Get Consultancy Report — Unlimited (Founder)"
                        : isCeoUser
                          ? "Get Consultancy Report — Unlimited (Premium)"
                          : "Get Consultancy Report — ₹129"}
                    </span>
                    <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5" />
                  </button>

                  <span className="font-label text-mono-xs uppercase tracking-[0.1em] text-on-surface-variant">
                    WhatsApp &amp; email delivery
                  </span>
                </div>
              </form>
            )}
          </Interactive3DCard>
        </ScrollRevealBlock>
      </div>
    </section>
  );
}
