import Image from "next/image";
import { ArrowForwardIcon } from "@/components/Icons";
import { HAIR_OBSERVATIONS } from "@/data/alba";

export function HairIntelligenceSection() {
  return (
    <section
      id="hair"
      aria-label="Hair Intelligence"
      className="scroll-mt-16 w-full bg-dark-surface text-on-dark-surface"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 grid grid-cols-1 lg:grid-cols-12 items-center gap-12 lg:gap-16">
        {/* LEFT SIDE: 3D Scientific Hair Visualisation + Minimal Analytical Preview */}
        <div className="lg:col-span-7 order-2 lg:order-1 flex flex-col gap-6">
          <div className="relative w-full aspect-[4/3] overflow-hidden rounded-lg border border-on-dark-surface/15">
            <Image
              src="/images/hair-mapping-3d.jpg"
              alt="3D scientific hair and scalp follicle visualisation with softly illuminated translucent strands in deep charcoal space"
              fill
              sizes="(max-width: 1024px) 100vw, 55vw"
              className="object-cover"
            />
            <div className="absolute top-5 left-5 bg-dark-surface/90 border border-on-dark-surface/20 px-3.5 py-1.5 rounded-full">
              <span className="font-label text-mono-xs uppercase text-accent">
                Follicular &amp; Scalp Mapping
              </span>
            </div>
          </div>

          <div className="border border-on-dark-surface/20 rounded-lg p-6 lg:p-8 bg-dark-surface">
            <div className="flex items-center justify-between gap-4 pb-5 border-b border-on-dark-surface/15">
              <span className="font-label text-label-sm uppercase text-accent">
                Scalp &amp; Strand Observations
              </span>
              <span className="font-label text-mono-xs uppercase text-on-dark-surface/70 tabular-nums">
                5 Visual Markers
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 pt-5">
              {HAIR_OBSERVATIONS.map((obs) => (
                <div key={obs.index} className="flex flex-col gap-1.5">
                  <span className="font-label text-mono-xs uppercase text-accent">
                    {obs.index}
                  </span>
                  <span className="font-body text-label-md text-on-dark-surface">
                    {obs.label}
                  </span>
                  <span className="font-label text-mono-xs text-on-dark-surface/70">
                    {obs.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT SIDE: Editorial Copy & CTA */}
        <div className="lg:col-span-5 order-1 lg:order-2 flex flex-col items-start gap-6">
          <span className="font-label text-label-sm uppercase text-accent">
            02 / HAIR INTELLIGENCE
          </span>
          <h2 className="font-display text-headline-lg lg:text-display-lg text-on-dark-surface text-balance">
            Every Strand Has a Story.
          </h2>
          <p className="font-body text-body-lg text-on-dark-surface/80 text-pretty max-w-[42ch]">
            Explore your hair and scalp through intelligent visual insights and
            personalised care guidance.
          </p>
          <div className="pt-2">
            <a
              href="#space"
              className="inline-flex items-center justify-center gap-2.5 rounded-full bg-accent text-on-accent px-7 py-3.5 transition-colors duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent group"
            >
              <span className="font-body text-label-md">
                Explore Hair Intelligence
              </span>
              <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
