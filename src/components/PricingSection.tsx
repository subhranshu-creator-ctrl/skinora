"use client";

import { useEffect, useState } from "react";
import { ArrowForwardIcon } from "@/components/Icons";
import { Interactive3DCard } from "@/components/Interactive3DCard";
import { ScrollHairline, ScrollRevealBlock } from "@/components/ScrollRevealBlock";
import { ScrollRevealText } from "@/components/ScrollRevealText";
import {
  SUBSCRIPTION_PLANS,
  type GlowDialogState,
  type SubscriptionPlan,
} from "@/data/glowai4u";

interface PricingSectionProps {
  onOpenDialog: (dialog: GlowDialogState) => void;
}

const DESKTOP_DEPTH_CLASSES = [
  // 01 Free — subtle back-left layer
  "xl:translate-y-7 xl:-mr-3 xl:z-10 xl:[transform:perspective(1400px)_rotateY(3deg)]",
  // 02 Starter — elevated hero central-left champagne layer
  "xl:-translate-y-4 xl:-mx-2.5 xl:z-30 xl:scale-[1.03]",
  // 03 Progress — slightly elevated central-right layer
  "xl:translate-y-1 xl:-mx-2.5 xl:z-20",
  // 04 Premium — subtle back-right layer
  "xl:translate-y-6 xl:-ml-3 xl:z-10 xl:[transform:perspective(1400px)_rotateY(-3deg)]",
] as const;

function CheckMarkIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M4.5 10.5l3.5 3.5 7.5-8" />
    </svg>
  );
}

function FloatingPricingCard({
  plan,
  index,
  onSelect,
}: {
  plan: SubscriptionPlan;
  index: number;
  onSelect: (plan: SubscriptionPlan) => void;
}) {
  const isStarter = plan.id === "starter";

  return (
    <ScrollRevealBlock
      delayMs={index * 90}
      offsetY={20}
      className={`h-full flex relative transition-[z-index] duration-200 hover:z-40 focus-within:z-40 ${DESKTOP_DEPTH_CLASSES[index] ?? ""}`}
    >
      <Interactive3DCard
        as="article"
        tone="light"
        intensity="standard"
        ariaLabel={`${plan.name} plan — ${plan.price}`}
        className={`w-full rounded-2xl p-7 sm:p-8 xl:px-7 xl:py-9 flex flex-col justify-between gap-7 border ${
          isStarter
            ? "bg-[#D8C2A0] text-[#292721] border-[#C5A477] shadow-[0_28px_64px_-16px_rgba(143,114,72,0.34),0_12px_28px_-10px_rgba(166,141,105,0.22)] hover:shadow-[0_36px_74px_-16px_rgba(143,114,72,0.42),0_16px_34px_-10px_rgba(166,141,105,0.28)]"
            : "bg-[#EDE5D8] text-[#292721] border-[#C5A477]/65 shadow-[0_20px_48px_-16px_rgba(145,121,88,0.22),0_8px_20px_-8px_rgba(166,141,105,0.14)] hover:border-[#C5A477] hover:shadow-[0_30px_64px_-16px_rgba(145,121,88,0.30),0_12px_28px_-10px_rgba(166,141,105,0.20)]"
        }`}
      >
        <div className="relative z-20 flex flex-col gap-6">
          {/* Header Row: Plan Name + Optional Most Popular Badge */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#292721]/65">
                0{index + 1} / Plan
              </span>
              <h3 className="font-display text-[32px] leading-[1.12] font-normal text-[#292721]">
                {plan.name}
              </h3>
            </div>

            {plan.badge && (
              <span className="shrink-0 inline-flex items-center rounded-full bg-[#292721] text-[#F5F1E8] border border-[#C5A477]/70 px-3 py-1 font-label text-mono-xs uppercase tracking-[0.12em] font-medium shadow-[0_6px_16px_-6px_rgba(41,39,33,0.35)]">
                {plan.badge}
              </span>
            )}
          </div>

          {/* Price & Description */}
          <div className="pb-6 border-b border-[#C5A477]/45 flex flex-col gap-3">
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-[44px] sm:text-[48px] leading-none tracking-[-0.02em] font-normal tabular-nums text-[#292721]">
                ₹{plan.priceAmount}
              </span>
              {plan.pricePeriod && (
                <span className="font-inter text-[14px] leading-none text-[#292721]/75">
                  {plan.pricePeriod}
                </span>
              )}
            </div>

            {(plan.basicAnalysesLimit !== undefined ||
              plan.advancedAnalysesLimit !== undefined) && (
              <p className="font-label text-[10.5px] uppercase tracking-[0.11em] text-[#6E5634]">
                {plan.basicAnalysesLimit ?? 0} Basic · {plan.advancedAnalysesLimit ?? 0} Advanced AI Scans
              </p>
            )}

            <p className="font-inter text-[14px] leading-[1.6] text-[#292721]/80 text-pretty">
              {plan.description}
            </p>
          </div>

          {/* Features */}
          <ul
            aria-label={`${plan.name} plan features`}
            className="flex flex-col gap-3"
          >
            {plan.features.map((feature) => (
              <li
                key={feature}
                className="flex items-start gap-2.5 font-inter text-[13.5px] leading-[1.55] text-[#292721]/88"
              >
                <span className="mt-0.5 shrink-0 text-[#8D6E42]">
                  <CheckMarkIcon className="h-4 w-4" />
                </span>
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Action Button */}
        <div className="relative z-20 pt-2 mt-auto">
          <button
            type="button"
            onClick={() => onSelect(plan)}
            className={`btn-3d-tactile w-full cursor-pointer inline-flex items-center justify-center gap-2.5 rounded-full px-6 py-3.5 font-inter text-[13px] font-medium tracking-[0.02em] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#292721] group ${
              isStarter
                ? "bg-[#292721] text-[#F5F1E8] border border-[#292721] shadow-[0_10px_24px_-10px_rgba(41,39,33,0.4)] hover:bg-[#3B382F]"
                : plan.id === "free"
                  ? "bg-[#F5F1E8]/75 text-[#292721] border border-[#C5A477] hover:bg-[#F5F1E8] hover:border-[#292721]"
                  : "bg-[#292721] text-[#F5F1E8] border border-[#292721] hover:bg-[#3B382F]"
            }`}
          >
            <span>{plan.ctaLabel}</span>
            <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5" />
          </button>
        </div>
      </Interactive3DCard>
    </ScrollRevealBlock>
  );
}

export function PricingSection({ onOpenDialog }: PricingSectionProps) {
  const [privilegedRole, setPrivilegedRole] = useState<"none" | "founder" | "ceo">("none");
  const [livePlans, setLivePlans] = useState<SubscriptionPlan[]>(SUBSCRIPTION_PLANS);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");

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
          if (!active) return;
          if (payload?.authenticated && payload?.user?.isFounder) {
            setPrivilegedRole("founder");
          } else if (payload?.authenticated && payload?.user?.isCeo) {
            setPrivilegedRole("ceo");
          } else {
            setPrivilegedRole("none");
          }
        }
      )
      .catch(() => {
        if (active) setPrivilegedRole("none");
      });

    fetch("/api/pricing", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { plans?: SubscriptionPlan[] } | null) => {
        if (active && Array.isArray(data?.plans) && data.plans.length > 0) {
          setLivePlans(data.plans);
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  const supportsYearly = livePlans.some(
    (p) => p.yearlyPriceInr !== null && p.yearlyPriceInr !== undefined
  );

  const displayedPlans = livePlans.map((plan) => {
    const useYearly =
      billingCycle === "yearly" &&
      plan.yearlyPriceInr !== null &&
      plan.yearlyPriceInr !== undefined;
    const priceAmount = useYearly
      ? Number(plan.yearlyPriceInr)
      : plan.monthlyPriceInr ?? plan.priceAmount;
    const pricePeriod =
      priceAmount === 0 ? null : useYearly ? "/year" : "/month";
    return {
      ...plan,
      priceAmount,
      pricePeriod,
      price: pricePeriod ? `₹${priceAmount}${pricePeriod}` : `₹${priceAmount}`,
    };
  });

  const gridColsClass =
    displayedPlans.length <= 3
      ? "xl:grid-cols-3"
      : displayedPlans.length === 4
        ? "xl:grid-cols-4"
        : "xl:grid-cols-4";

  return (
    <section
      id="pricing"
      aria-label="Subscription Plans"
      className="scroll-mt-20 w-full bg-[#F5F1E8] text-[#292721] relative overflow-x-clip"
    >
      <ScrollHairline className="w-full h-px bg-[#C5A477]/45" />

      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-14 py-24 lg:py-32 flex flex-col gap-14 lg:gap-20">
        {/* Heading Area */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-end">
          <div className="lg:col-span-7 flex flex-col gap-3">
            <ScrollRevealBlock offsetY={8}>
              <span className="font-label text-label-sm uppercase tracking-[0.16em] text-[#8D6E42]">
                04 / PRICING
              </span>
            </ScrollRevealBlock>
            <ScrollRevealText
              as="h2"
              text="Pick Your Glow Tier"
              tone="light-primary"
              startRatio={0.92}
              endRatio={0.48}
              className="font-display text-headline-lg lg:text-display-lg text-[#292721] text-balance"
            />
          </div>

          <div className="lg:col-span-5 flex flex-col gap-4">
            <ScrollRevealText
              as="p"
              text="Every plan includes AI analysis. Higher tiers unlock more scans, deeper insights, and expanded access."
              tone="light-secondary"
              startRatio={0.88}
              endRatio={0.4}
              spread={0.28}
              className="font-inter text-[15.5px] leading-[1.65] text-[#292721]/78 text-pretty max-w-[46ch]"
            />
            <div className="flex flex-wrap items-center gap-3">
              <ScrollRevealBlock delayMs={90} offsetY={8}>
                <div className="inline-flex items-center gap-2.5 self-start rounded-full border border-[#C5A477]/70 bg-[#EDE5D8]/80 px-4 py-1.5">
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-[#C5A477]"
                  />
                  <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#6E5634]">
                    {privilegedRole === "ceo"
                      ? "Premium Membership Active · Unlimited Access"
                      : privilegedRole === "founder"
                        ? "Founder Access Active · Unlimited Testing"
                        : "Live Published Pricing"}
                  </span>
                </div>
              </ScrollRevealBlock>

              {supportsYearly && (
                <div
                  role="group"
                  aria-label="Billing Cycle Toggle"
                  className="inline-flex rounded-full border border-[#C5A477]/75 bg-[#EDE5D8] p-1"
                >
                  {(["monthly", "yearly"] as const).map((cycle) => {
                    const activeCycle = billingCycle === cycle;
                    return (
                      <button
                        key={cycle}
                        type="button"
                        onClick={() => setBillingCycle(cycle)}
                        className={`cursor-pointer rounded-full px-3.5 py-1 font-label text-[10.5px] uppercase tracking-[0.12em] transition ${
                          activeCycle
                            ? "bg-[#292721] text-[#F5F1E8]"
                            : "text-[#6E5634] hover:text-[#292721]"
                        }`}
                      >
                        {cycle}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Floating 3D Cards Stage */}
        <div
          className={`xl:py-6 xl:px-2 grid grid-cols-1 md:grid-cols-2 ${gridColsClass} gap-6 md:gap-7 xl:gap-y-10 xl:gap-x-0 items-stretch [perspective:1600px]`}
        >
          {displayedPlans.map((plan, index) => (
            <FloatingPricingCard
              key={plan.id}
              plan={plan}
              index={index}
              onSelect={(selected) =>
                onOpenDialog({ type: "plan", plan: selected, billingCycle })
              }
            />
          ))}
        </div>
      </div>
    </section>
  );
}
