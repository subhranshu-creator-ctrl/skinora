import Image from "next/image";
import { ArrowForwardIcon } from "@/components/Icons";
import type { AlbaDialogState } from "@/data/alba";

interface ClosingCtaSectionProps {
  onOpenDialog: (dialog: AlbaDialogState) => void;
}

export function ClosingCtaSection({ onOpenDialog }: ClosingCtaSectionProps) {
  return (
    <section
      id="get-started"
      aria-label="Begin Your Journey"
      className="scroll-mt-16 w-full bg-dark-surface text-on-dark-surface relative overflow-hidden"
    >
      {/* Subtle Oversized Organic 3D Structure in Background */}
      <div
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center opacity-45 pointer-events-none"
      >
        <Image
          src="/images/sculpture-beyond.png"
          alt=""
          fill
          sizes="100vw"
          className="object-cover sculpture-mask-wide"
        />
      </div>

      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-28 lg:py-40 flex flex-col items-center text-center gap-7">
        <span className="font-label text-label-sm uppercase text-accent">
          Personalised Biological Intelligence
        </span>
        <h2 className="font-display text-headline-lg lg:text-display-lg text-on-dark-surface text-balance max-w-[18ch]">
          Your Skin &amp; Hair Journey Starts With Understanding.
        </h2>
        <p className="font-body text-body-lg text-on-dark-surface/80 text-pretty max-w-[44ch]">
          Discover a more personal and intelligent approach to everyday care.
        </p>
        <div className="pt-3">
          <button
            type="button"
            onClick={() => onOpenDialog({ type: "journey" })}
            className="inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-full bg-accent text-on-accent px-8 py-3.5 transition-colors duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.99] group"
          >
            <span className="font-body text-label-md">
              Begin Your AI Care Journey
            </span>
            <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5" />
          </button>
        </div>
      </div>
    </section>
  );
}
