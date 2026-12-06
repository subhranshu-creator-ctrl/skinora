import { Interactive3DCard } from "@/components/Interactive3DCard";
import { ScrollHairline, ScrollRevealBlock } from "@/components/ScrollRevealBlock";
import { ScrollRevealText } from "@/components/ScrollRevealText";

export function PersonalSpaceSection() {
  return (
    <section
      id="space"
      aria-label="Personal Care Space"
      className="scroll-mt-20 w-full bg-surface-container-low text-on-surface relative"
    >
      <ScrollHairline className="w-full h-px bg-outline-variant/50" />
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 flex flex-col gap-12 lg:gap-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
          <div className="lg:col-span-7 flex flex-col gap-3">
            <ScrollRevealBlock offsetY={8}>
              <span className="font-label text-label-sm uppercase text-on-surface-variant">
                02 / PERSONAL CARE SPACE
              </span>
            </ScrollRevealBlock>
            <ScrollRevealText
              as="h2"
              text="Your Personal Care Space."
              tone="light-primary"
              startRatio={0.9}
              endRatio={0.48}
              className="font-display text-headline-lg lg:text-display-lg text-on-surface text-balance"
            />
          </div>
          <div className="lg:col-span-5">
            <ScrollRevealText
              as="p"
              text="Everything you need to understand and follow your personal skin and hair journey."
              tone="light-secondary"
              startRatio={0.86}
              endRatio={0.38}
              spread={0.28}
              className="font-body text-body-lg text-on-surface-variant text-pretty max-w-[44ch]"
            />
          </div>
        </div>

        {/* Large Editorial Dashboard Interface Mockup */}
        <ScrollRevealBlock delayMs={80} offsetY={16} className="[perspective:1600px]">
          <Interactive3DCard
            tone="light"
            intensity="subtle"
            className="w-full bg-surface-container-lowest border border-[#C5A477]/60 shadow-[0_24px_56px_-20px_rgba(145,121,88,0.22)] rounded-2xl p-6 lg:p-10 flex flex-col gap-8"
          >
          {/* Top Editorial Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-outline-variant/60">
            <div className="flex flex-wrap items-center gap-4">
              <span className="font-display text-headline-md text-on-surface">
                Claire Laurent — Care Overview
              </span>
              <span className="font-label text-mono-xs uppercase px-3 py-1 rounded-full bg-surface-container text-on-surface">
                Latest Analysis · Today, 08:40
              </span>
            </div>
            <div className="flex items-center gap-6">
              <div className="flex flex-col items-end">
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  Routine Consistency
                </span>
                <span className="font-label text-label-sm text-on-surface tabular-nums">
                  18 Days Active
                </span>
              </div>
            </div>
          </div>

          {/* Main Dashboard Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 [perspective:1400px]">
            {/* Skin Overview + Minimal Chart */}
            <Interactive3DCard
              tone="light"
              intensity="standard"
              className="lg:col-span-4 flex flex-col justify-between gap-6 p-6 bg-[#EDE5D8]/65 rounded-xl border border-[#C5A477]/55 shadow-[0_18px_40px_-16px_rgba(145,121,88,0.20)] hover:border-[#C5A477]"
            >
              <div className="relative z-20 flex flex-col gap-2">
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  Skin Overview
                </span>
                <p className="font-display text-headline-md text-on-surface">
                  Balanced &amp; Calm
                </p>
                <p className="font-body text-body-md text-on-surface-variant">
                  Hydration equilibrium improved across cheek and forehead zones
                  over 4 weeks.
                </p>
              </div>
              <div className="relative z-20 flex flex-col gap-2">
                <svg
                  viewBox="0 0 280 64"
                  className="w-full h-16 overflow-visible"
                  aria-hidden="true"
                >
                  <path
                    d="M0,48 C40,46 70,38 110,32 C150,26 190,22 280,14"
                    fill="none"
                    stroke="#292B25"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M0,54 C50,52 90,48 140,42 C190,36 230,30 280,26"
                    fill="none"
                    stroke="#CBB9A9"
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                  />
                  <circle cx="280" cy="14" r="3.5" fill="#292B25" />
                </svg>
                <div className="flex items-center justify-between font-label text-mono-xs text-on-surface-variant tabular-nums">
                  <span>WK 01</span>
                  <span>WK 02</span>
                  <span>WK 03</span>
                  <span>WK 04</span>
                </div>
              </div>
            </Interactive3DCard>

            {/* Hair Overview + Progress Indicators */}
            <Interactive3DCard
              tone="light"
              intensity="standard"
              className="lg:col-span-4 flex flex-col justify-between gap-6 p-6 bg-[#EDE5D8]/65 rounded-xl border border-[#C5A477]/55 shadow-[0_18px_40px_-16px_rgba(145,121,88,0.20)] hover:border-[#C5A477]"
            >
              <div className="relative z-20 flex flex-col gap-2">
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  Hair Overview
                </span>
                <p className="font-display text-headline-md text-on-surface">
                  Resilient Strand &amp; Scalp
                </p>
                <p className="font-body text-body-md text-on-surface-variant text-balance">
                  Scalp comfort and mid-length moisture retention remain steady
                  following weekly oil care.
                </p>
              </div>
              <div className="relative z-20 flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between font-label text-mono-xs text-on-surface">
                    <span>Scalp Comfort</span>
                    <span className="tabular-nums">86%</span>
                  </div>
                  <div className="w-full h-1.5 bg-surface-container rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full"
                      style={{ width: "86%" }}
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between font-label text-mono-xs text-on-surface">
                    <span>Strand Smoothness</span>
                    <span className="tabular-nums">78%</span>
                  </div>
                  <div className="w-full h-1.5 bg-surface-container rounded-full overflow-hidden">
                    <div
                      className="h-full bg-accent rounded-full"
                      style={{ width: "78%" }}
                    />
                  </div>
                </div>
              </div>
            </Interactive3DCard>

            {/* AI-Generated Insights & Upcoming Reminders */}
            <Interactive3DCard
              tone="light"
              intensity="standard"
              className="lg:col-span-4 flex flex-col justify-between gap-6 p-6 bg-[#D8C2A0] text-[#292721] rounded-xl border border-[#C5A477] shadow-[0_22px_48px_-16px_rgba(143,114,72,0.28)]"
            >
              <div className="relative z-20 flex flex-col gap-2">
                <span className="font-label text-mono-xs uppercase text-[#6E5634]">
                  AI-Generated Insights
                </span>
                <p className="font-body text-body-md text-[#292721]/90 text-pretty">
                  Cooler ambient humidity this week suggests layering a
                  lightweight ceramide serum before your morning SPF.
                </p>
              </div>
              <div className="relative z-20 pt-4 border-t border-[#C5A477]/55 flex flex-col gap-2.5">
                <span className="font-label text-mono-xs uppercase text-[#6E5634]">
                  Upcoming Reminders
                </span>
                <div className="flex items-center justify-between text-body-md font-body">
                  <span>Evening Barrier Ritual</span>
                  <span className="font-label text-mono-xs text-[#292721]/75 tabular-nums">
                    21:30
                  </span>
                </div>
                <div className="flex items-center justify-between text-body-md font-body">
                  <span>Weekly Scalp Exfoliation</span>
                  <span className="font-label text-mono-xs text-[#292721]/75 tabular-nums">
                    Sun, 19:00
                  </span>
                </div>
              </div>
            </Interactive3DCard>
          </div>

          {/* Bottom Row: Personalised Care Routines Summary */}
          <div className="relative z-20 pt-6 border-t border-outline-variant/60 grid grid-cols-1 md:grid-cols-3 gap-4 [perspective:1200px]">
            <Interactive3DCard
              tone="light"
              intensity="subtle"
              className="flex items-center justify-between gap-4 rounded-xl bg-[#EDE5D8]/50 border border-[#C5A477]/45 p-4"
            >
              <div>
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  Morning Skin Routine
                </span>
                <p className="font-body text-label-md text-on-surface">
                  Gentle Cleanse · Hydration · SPF
                </p>
              </div>
              <span className="font-label text-mono-xs uppercase text-on-surface px-2.5 py-1 rounded-full border border-[#C5A477]/65 tabular-nums">
                3/3 Done
              </span>
            </Interactive3DCard>
            <Interactive3DCard
              tone="light"
              intensity="subtle"
              className="flex items-center justify-between gap-4 rounded-xl bg-[#EDE5D8]/50 border border-[#C5A477]/45 p-4"
            >
              <div>
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  Evening Skin Routine
                </span>
                <p className="font-body text-label-md text-on-surface">
                  Oil Cleanse · Peptide Serum · Cream
                </p>
              </div>
              <span className="font-label text-mono-xs uppercase text-on-surface-variant px-2.5 py-1 rounded-full border border-[#C5A477]/65">
                Scheduled
              </span>
            </Interactive3DCard>
            <Interactive3DCard
              tone="light"
              intensity="subtle"
              className="flex items-center justify-between gap-4 rounded-xl bg-[#EDE5D8]/50 border border-[#C5A477]/45 p-4"
            >
              <div>
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  Hair &amp; Scalp Schedule
                </span>
                <p className="font-body text-label-md text-on-surface">
                  Botanical Mist · Bristle Massage
                </p>
              </div>
              <span className="font-label text-mono-xs uppercase text-on-surface px-2.5 py-1 rounded-full border border-[#C5A477]/65 tabular-nums">
                1/2 Done
              </span>
            </Interactive3DCard>
          </div>
          </Interactive3DCard>
        </ScrollRevealBlock>
      </div>
    </section>
  );
}
