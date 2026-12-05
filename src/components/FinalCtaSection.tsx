import { FINAL_CTA_CONTENT, MODAL_PRESETS, type ModalContent } from "@/data/homepage";

interface FinalCtaSectionProps {
  onOpenModal: (content: ModalContent) => void;
}

export function FinalCtaSection({ onOpenModal }: FinalCtaSectionProps) {
  return (
    <section
      id="get-started"
      className="scroll-mt-20 bg-primary text-on-primary py-16 md:py-24 lg:py-section-lg"
    >
      <div className="max-w-[1280px] mx-auto px-gutter-lg lg:px-gutter-xl text-center flex flex-col items-center gap-7">
        <span className="font-label text-label-md uppercase tracking-widest text-secondary">
          {FINAL_CTA_CONTENT.eyebrow}
        </span>

        <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-primary max-w-2xl text-balance">
          {FINAL_CTA_CONTENT.titlePrefix}{" "}
          <em className="italic font-normal">
            {FINAL_CTA_CONTENT.titleEmphasis}
          </em>
        </h2>

        <p className="font-body text-body-lg text-surface-container max-w-prose text-pretty">
          {FINAL_CTA_CONTENT.description}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
          <button
            type="button"
            onClick={() => onOpenModal(MODAL_PRESETS.journeyStart)}
            className="inline-flex cursor-pointer items-center justify-center rounded-full bg-surface-container-lowest text-on-surface px-7 py-3.5 font-label text-label-lg transition-colors duration-[180ms] ease-out hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-surface-container-lowest"
          >
            {FINAL_CTA_CONTENT.primaryCta}
          </button>
          <button
            type="button"
            onClick={() => onOpenModal(MODAL_PRESETS.createProfile)}
            className="inline-flex cursor-pointer items-center justify-center rounded-full border border-outline-variant bg-transparent text-on-primary px-7 py-3.5 font-label text-label-lg transition-colors duration-[180ms] ease-out hover:bg-on-surface-variant focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-surface-container-lowest"
          >
            {FINAL_CTA_CONTENT.secondaryCta}
          </button>
        </div>
      </div>
    </section>
  );
}
