import { ArrowForwardIcon } from "@/components/Icons";
import { Interactive3DCard } from "@/components/Interactive3DCard";
import { ScrollHairline, ScrollRevealBlock } from "@/components/ScrollRevealBlock";
import { ScrollRevealText } from "@/components/ScrollRevealText";
import type { AlbaDialogState } from "@/data/alba";

interface ClosingCtaSectionProps {
  onOpenDialog: (dialog: AlbaDialogState) => void;
}

export function ClosingCtaSection({ onOpenDialog }: ClosingCtaSectionProps) {
  return (
    <section
      id="get-started"
      aria-label="Begin Your Journey"
      className="scroll-mt-20 w-full bg-[#F5F2E9] text-[#292820] relative overflow-hidden"
    >
      <ScrollHairline className="w-full h-px bg-[#B69A69]/35" />

      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-36 flex justify-center [perspective:1400px]">
        <Interactive3DCard
          tone="light"
          intensity="subtle"
          className="w-full max-w-[820px] rounded-2xl bg-[#FBF9F3] border border-[#B69A69]/35 shadow-[0_18px_46px_-18px_rgba(145,121,88,0.18)] px-6 sm:px-12 lg:px-16 py-14 sm:py-16 lg:py-20 flex flex-col items-center text-center gap-7"
        >
          <ScrollRevealBlock offsetY={8} className="relative z-20">
            <span className="font-label text-label-sm uppercase tracking-[0.14em] text-[#B69A69]">
              Personalised Biological Intelligence
            </span>
          </ScrollRevealBlock>

          <div className="relative z-20">
            <ScrollRevealText
              as="h2"
              text="Your Skin & Hair Journey Starts With Understanding."
              tone="light-primary"
              startRatio={0.92}
              endRatio={0.48}
              className="font-display text-headline-lg lg:text-display-lg text-[#292820] text-balance max-w-[18ch]"
            />
          </div>

          <div className="relative z-20">
            <ScrollRevealText
              as="p"
              text="Discover a more personal and intelligent approach to everyday care."
              tone="light-secondary"
              startRatio={0.88}
              endRatio={0.44}
              spread={0.28}
              className="font-body text-body-lg text-[#777267] text-pretty max-w-[44ch]"
            />
          </div>

          <ScrollRevealBlock
            delayMs={120}
            offsetY={10}
            className="relative z-20 pt-2"
          >
            <button
              type="button"
              onClick={() => onOpenDialog({ type: "journey" })}
              className="btn-3d-tactile inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-full bg-[#EDE5D8] text-[#292820] border border-[#B69A69]/65 px-8 py-3.5 hover:bg-[#E2D5BF] hover:border-[#B69A69] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#292820] group"
            >
              <span className="font-body text-label-md font-medium">
                Begin Your AI Care Journey
              </span>
              <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5" />
            </button>
          </ScrollRevealBlock>
        </Interactive3DCard>
      </div>
    </section>
  );
}
