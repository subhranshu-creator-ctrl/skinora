import Image from "next/image";
import { HERO_CONTENT, MODAL_PRESETS, type ModalContent } from "@/data/homepage";

interface HeroSectionProps {
  onOpenModal: (content: ModalContent) => void;
}

export function HeroSection({ onOpenModal }: HeroSectionProps) {
  return (
    <section id="home" className="scroll-mt-20 py-12 md:py-20 lg:py-section-lg">
      <div className="max-w-[1280px] mx-auto px-gutter-lg lg:px-gutter-xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          {/* Hero Copy */}
          <div className="lg:col-span-6 flex flex-col gap-7">
            <div className="flex items-center gap-3">
              <span className="w-6 h-px bg-secondary" aria-hidden="true" />
              <span className="font-label text-label-md uppercase tracking-widest text-on-surface-variant">
                {HERO_CONTENT.eyebrow}
              </span>
            </div>

            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface text-balance">
              {HERO_CONTENT.headline}
            </h1>

            <p className="font-body text-body-lg text-on-surface-variant max-w-prose text-pretty">
              {HERO_CONTENT.description}
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => onOpenModal(MODAL_PRESETS.skinAnalysis)}
                className="inline-flex cursor-pointer items-center justify-center rounded-full bg-primary text-on-primary px-7 py-3.5 font-label text-label-lg transition-colors duration-[180ms] ease-out hover:bg-on-surface-variant focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90"
              >
                {HERO_CONTENT.primaryCta}
              </button>
              <a
                href="#hair-care"
                className="inline-flex items-center justify-center rounded-full border border-primary bg-transparent text-primary px-7 py-3.5 font-label text-label-lg transition-colors duration-[180ms] ease-out hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {HERO_CONTENT.secondaryCta}
              </a>
            </div>
          </div>

          {/* Hero Visual + Quiet Diagnostic Snapshot */}
          <div className="lg:col-span-6 flex flex-col gap-4">
            <div className="rounded-lg overflow-hidden border border-outline-variant bg-surface-container-lowest">
              <div className="relative w-full aspect-[4/3]">
                <Image
                  src={HERO_CONTENT.imageSrc}
                  alt={HERO_CONTENT.imageAlt}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 48vw"
                  className="object-cover"
                />
              </div>
            </div>

            {/* Minimalist Personal Profile Snapshot */}
            <div className="rounded-md bg-surface-container-lowest border border-outline-variant px-6 py-4 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 items-center">
              {HERO_CONTENT.snapshotMetrics.map((metric, index) => (
                <div
                  key={metric.label}
                  className={`flex flex-col gap-0.5 ${
                    index > 0
                      ? "border-t sm:border-t-0 sm:border-l border-outline-variant pt-3 sm:pt-0 sm:pl-4"
                      : ""
                  }`}
                >
                  <span className="font-label text-label-md text-on-surface-variant">
                    {metric.label}
                  </span>
                  <span
                    className={`font-title text-title-md text-on-surface ${
                      metric.tabular ? "tabular-nums" : ""
                    }`}
                  >
                    {metric.value}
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
