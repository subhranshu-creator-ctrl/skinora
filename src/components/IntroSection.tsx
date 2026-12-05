import { INTRO_CONTENT } from "@/data/homepage";

export function IntroSection() {
  return (
    <section
      id="about"
      className="scroll-mt-20 bg-surface-container-lowest border-y border-outline-variant py-16 md:py-24 lg:py-section-lg"
    >
      <div className="max-w-[1280px] mx-auto px-gutter-lg lg:px-gutter-xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-start">
          <div className="lg:col-span-5 flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <span className="w-6 h-px bg-secondary" aria-hidden="true" />
              <span className="font-label text-label-md uppercase tracking-widest text-on-surface-variant">
                {INTRO_CONTENT.eyebrow}
              </span>
            </div>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface text-balance">
              {INTRO_CONTENT.headline}
            </h2>
          </div>

          <div className="lg:col-span-7 flex flex-col gap-8">
            <p className="font-body text-body-lg text-on-surface text-pretty">
              {INTRO_CONTENT.lead}
            </p>
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              {INTRO_CONTENT.body}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pt-6 border-t border-outline-variant">
              {INTRO_CONTENT.pillars.map((pillar) => (
                <div key={pillar.title} className="flex flex-col gap-2">
                  <h3 className="font-title text-title-md text-on-surface">
                    {pillar.title}
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                    {pillar.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
