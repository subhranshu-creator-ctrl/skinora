import type {
  RecommendationsResult,
  StructuredAnalysisResult,
} from "@/lib/ai/types";

interface PersonalSpaceSectionProps {
  skinAnalysis: StructuredAnalysisResult | null;
  hairAnalysis: StructuredAnalysisResult | null;
  recommendations: RecommendationsResult | null;
}

export function PersonalSpaceSection({
  skinAnalysis,
  hairAnalysis,
  recommendations,
}: PersonalSpaceSectionProps) {
  const latestInsight =
    recommendations?.summary ||
    skinAnalysis?.personalisedRecommendations?.[0] ||
    hairAnalysis?.personalisedRecommendations?.[0] ||
    "Cooler ambient humidity this week suggests layering a lightweight ceramide serum before your morning SPF.";

  return (
    <section
      id="space"
      aria-label="Personal Care Space"
      className="scroll-mt-16 w-full bg-surface-container-low text-on-surface border-t border-outline-variant/50"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 flex flex-col gap-12 lg:gap-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
          <div className="lg:col-span-7 flex flex-col gap-3">
            <span className="font-label text-label-sm uppercase text-on-surface-variant">
              04 / PERSONAL CARE SPACE
            </span>
            <h2 className="font-display text-headline-lg lg:text-display-lg text-on-surface text-balance">
              Your Personal Care Space.
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="font-body text-body-lg text-on-surface-variant text-pretty max-w-[44ch]">
              Everything you need to understand and follow your personal skin
              and hair journey.
            </p>
          </div>
        </div>

        {/* Large Editorial Dashboard Interface */}
        <div className="w-full bg-surface-container-lowest border border-outline-variant/80 rounded-lg p-6 lg:p-10 flex flex-col gap-8">
          {/* Top Editorial Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-outline-variant/60">
            <div className="flex flex-wrap items-center gap-4">
              <span className="font-display text-headline-md text-on-surface">
                {skinAnalysis || hairAnalysis
                  ? "Your Personalised Care Overview"
                  : "Claire Laurent — Care Overview"}
              </span>
              <span className="font-label text-mono-xs uppercase px-3 py-1 rounded-full bg-surface-container text-on-surface">
                {skinAnalysis || hairAnalysis
                  ? "Live Gemini Assessment Active"
                  : "Latest Analysis · Today, 08:40"}
              </span>
            </div>
            <div className="flex items-center gap-6">
              <div className="flex flex-col items-end">
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  Routine Consistency
                </span>
                <span className="font-label text-label-sm text-on-surface tabular-nums">
                  {recommendations ? "Custom Plan Ready" : "18 Days Active"}
                </span>
              </div>
            </div>
          </div>

          {/* Main Dashboard Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Skin Overview + Minimal Chart */}
            <div className="lg:col-span-4 flex flex-col justify-between gap-6 p-6 bg-surface rounded-lg border border-outline-variant/50">
              <div className="flex flex-col gap-2">
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  Skin Overview
                </span>
                <p className="font-display text-headline-md text-on-surface">
                  {skinAnalysis
                    ? skinAnalysis.observedCharacteristics[0]?.status ||
                      "Analysis Complete"
                    : "Balanced & Calm"}
                </p>
                <p className="font-body text-body-md text-on-surface-variant">
                  {skinAnalysis
                    ? skinAnalysis.summary
                    : "Hydration equilibrium improved across cheek and forehead zones over 4 weeks."}
                </p>
              </div>
              <div className="flex flex-col gap-2">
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
            </div>

            {/* Hair Overview + Progress Indicators */}
            <div className="lg:col-span-4 flex flex-col justify-between gap-6 p-6 bg-surface rounded-lg border border-outline-variant/50">
              <div className="flex flex-col gap-2">
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  Hair Overview
                </span>
                <p className="font-display text-headline-md text-on-surface">
                  {hairAnalysis
                    ? hairAnalysis.observedCharacteristics[0]?.status ||
                      "Analysis Complete"
                    : "Resilient Strand & Scalp"}
                </p>
                <p className="font-body text-body-md text-on-surface-variant text-balance">
                  {hairAnalysis
                    ? hairAnalysis.summary
                    : "Scalp comfort and mid-length moisture retention remain steady following weekly oil care."}
                </p>
              </div>
              <div className="flex flex-col gap-3">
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
            </div>

            {/* AI-Generated Insights & Upcoming Reminders */}
            <div className="lg:col-span-4 flex flex-col justify-between gap-6 p-6 bg-dark-surface text-on-dark-surface rounded-lg">
              <div className="flex flex-col gap-2">
                <span className="font-label text-mono-xs uppercase text-accent">
                  AI-Generated Insights
                </span>
                <p className="font-body text-body-md text-on-dark-surface/90 text-pretty">
                  {latestInsight}
                </p>
              </div>
              <div className="pt-4 border-t border-on-dark-surface/15 flex flex-col gap-2.5">
                <span className="font-label text-mono-xs uppercase text-accent">
                  Upcoming Reminders
                </span>
                <div className="flex items-center justify-between text-body-md font-body">
                  <span>Evening Barrier Ritual</span>
                  <span className="font-label text-mono-xs text-on-dark-surface/70 tabular-nums">
                    21:30
                  </span>
                </div>
                <div className="flex items-center justify-between text-body-md font-body">
                  <span>Weekly Scalp Exfoliation</span>
                  <span className="font-label text-mono-xs text-on-dark-surface/70 tabular-nums">
                    Sun, 19:00
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Row: Personalised Care Routines Summary */}
          <div className="pt-6 border-t border-outline-variant/60 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  Morning Skin Routine
                </span>
                <p className="font-body text-label-md text-on-surface">
                  {recommendations?.morningSkincareRoutine
                    .slice(0, 3)
                    .map((s) => s.productType)
                    .join(" · ") || "Gentle Cleanse · Hydration · SPF"}
                </p>
              </div>
              <span className="font-label text-mono-xs uppercase text-on-surface px-2.5 py-1 rounded-full border border-outline-variant tabular-nums">
                {recommendations ? "Personalised" : "3/3 Done"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  Evening Skin Routine
                </span>
                <p className="font-body text-label-md text-on-surface">
                  {recommendations?.nightSkincareRoutine
                    .slice(0, 3)
                    .map((s) => s.productType)
                    .join(" · ") || "Oil Cleanse · Peptide Serum · Cream"}
                </p>
              </div>
              <span className="font-label text-mono-xs uppercase text-on-surface-variant px-2.5 py-1 rounded-full border border-outline-variant">
                Scheduled
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  Hair &amp; Scalp Schedule
                </span>
                <p className="font-body text-label-md text-on-surface">
                  {recommendations?.hairCareRoutine
                    .slice(0, 2)
                    .map((s) => s.productType)
                    .join(" · ") || "Botanical Mist · Bristle Massage"}
                </p>
              </div>
              <span className="font-label text-mono-xs uppercase text-on-surface px-2.5 py-1 rounded-full border border-outline-variant tabular-nums">
                {recommendations ? "Personalised" : "1/2 Done"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
