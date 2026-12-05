import Image from "next/image";
import { ArrowForwardIcon } from "@/components/Icons";
import { SKIN_OBSERVATIONS } from "@/data/alba";

export function SkinIntelligenceSection() {
  return (
    <section
      id="skin"
      aria-label="Skin Intelligence"
      className="scroll-mt-16 w-full bg-surface-container text-on-surface"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 grid grid-cols-1 lg:grid-cols-12 items-center gap-12 lg:gap-16">
        {/* LEFT SIDE: Editorial Copy & CTA */}
        <div className="lg:col-span-5 flex flex-col items-start gap-6">
          <span className="font-label text-label-sm uppercase text-on-surface-variant">
            01 / SKIN INTELLIGENCE
          </span>
          <h2 className="font-display text-headline-lg lg:text-display-lg text-on-surface text-balance">
            Your Skin Has Its Own Story.
          </h2>
          <p className="font-body text-body-lg text-on-surface-variant text-pretty max-w-[42ch]">
            Discover a more informed understanding of your skin through
            personalised AI-powered visual insights.
          </p>
          <div className="pt-2">
            <a
              href="#space"
              className="inline-flex items-center justify-center gap-2.5 rounded-full bg-primary text-on-primary px-7 py-3.5 transition-colors duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary group"
            >
              <span className="font-body text-label-md">
                Explore Skin Analysis
              </span>
              <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5" />
            </a>
          </div>
        </div>

        {/* RIGHT SIDE: 3D Skin Visualisation + Subtle Analytical Interface Preview */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          <div className="relative w-full aspect-[4/3] overflow-hidden rounded-lg bg-surface-container-low">
            <Image
              src="/images/skin-mapping-3d.jpg"
              alt="Layered 3D dermal structures with translucent organic cellular forms and fine analytical mapping lines"
              fill
              sizes="(max-width: 1024px) 100vw, 55vw"
              className="object-cover"
            />
            <div className="absolute top-5 left-5 bg-surface/90 border border-outline-variant px-3.5 py-1.5 rounded-full">
              <span className="font-label text-mono-xs uppercase text-on-surface">
                Dermal Surface Mapping — Visual Concept
              </span>
            </div>
          </div>

          <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-lg p-6 lg:p-8">
            <div className="flex items-center justify-between gap-4 pb-5 border-b border-outline-variant/60">
              <span className="font-label text-label-sm uppercase text-on-surface-variant">
                Visual Surface Observations
              </span>
              <span className="font-label text-mono-xs uppercase text-on-surface-variant tabular-nums">
                5 Active Layers
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 pt-5">
              {SKIN_OBSERVATIONS.map((obs) => (
                <div key={obs.index} className="flex flex-col gap-1.5">
                  <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                    {obs.index}
                  </span>
                  <span className="font-body text-label-md text-on-surface">
                    {obs.label}
                  </span>
                  <span className="font-label text-mono-xs text-on-surface-variant tabular-nums">
                    {obs.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
