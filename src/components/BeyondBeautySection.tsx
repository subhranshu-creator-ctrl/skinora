import Image from "next/image";

export function BeyondBeautySection() {
  return (
    <section
      aria-label="Beyond Ordinary Beauty"
      className="w-full bg-dark-surface text-on-dark-surface"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-36 flex flex-col items-center text-center gap-10 lg:gap-14">
        <div className="flex flex-col items-center gap-5 max-w-[60ch]">
          <span className="font-label text-label-sm uppercase text-accent">
            Cinematic Biological Intelligence
          </span>
          <h2 className="font-display text-headline-lg lg:text-display-lg text-on-dark-surface text-balance">
            Beyond Ordinary Beauty.
          </h2>
          <p className="font-body text-body-lg text-on-dark-surface/75 text-pretty max-w-[44ch]">
            An entirely different way to understand your personal care needs.
          </p>
        </div>

        <div className="w-full max-w-[1040px] aspect-video relative flex items-center justify-center">
          <Image
            src="/images/sculpture-beyond.png"
            alt="Abstract translucent glass and champagne organic intelligence sculpture illuminated in deep charcoal space"
            fill
            sizes="(max-width: 1080px) 100vw, 1040px"
            className="object-cover sculpture-mask-wide select-none pointer-events-none"
          />
        </div>
      </div>
    </section>
  );
}
