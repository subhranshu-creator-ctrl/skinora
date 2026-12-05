import Image from "next/image";
import { KNOWLEDGE_ESSAYS, type AlbaDialogState } from "@/data/alba";

interface KnowledgeCentreSectionProps {
  onOpenDialog: (dialog: AlbaDialogState) => void;
}

export function KnowledgeCentreSection({
  onOpenDialog,
}: KnowledgeCentreSectionProps) {
  return (
    <section
      id="about"
      aria-label="Knowledge Centre"
      className="scroll-mt-16 w-full bg-surface text-on-surface"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 flex flex-col gap-16">
        <div className="flex flex-col gap-3 max-w-[48ch]">
          <span className="font-label text-label-sm uppercase text-on-surface-variant">
            07 / KNOWLEDGE CENTRE
          </span>
          <h2 className="font-display text-headline-lg lg:text-display-lg text-on-surface text-balance">
            Understand More. Care Better.
          </h2>
        </div>

        {/* Asymmetric Editorial Composition */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* 1. Skin Science (Large Feature) */}
          <article className="lg:col-span-6 flex flex-col gap-5 group">
            <div className="relative w-full aspect-[4/5] overflow-hidden rounded-lg bg-surface-container">
              <Image
                src="/images/skincare-editorial.jpg"
                alt="Editorial close-up of natural luminous skin texture in warm morning light"
                fill
                sizes="(max-width: 1024px) 100vw, 46vw"
                className="object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.02]"
              />
            </div>
            <div className="flex flex-col gap-2.5 pt-1">
              <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                01 / Skin Science
              </span>
              <h3 className="font-display text-headline-md text-on-surface">
                The Architecture of the Skin Barrier
              </h3>
              <p className="font-body text-body-md text-on-surface-variant max-w-[46ch]">
                How lipid bilayers, ambient humidity, and gentle cleansing shape
                daily dermal resilience.
              </p>
              <button
                type="button"
                onClick={() =>
                  onOpenDialog({
                    type: "essay",
                    essay: KNOWLEDGE_ESSAYS["skin-barrier"],
                  })
                }
                className="nav-link cursor-pointer self-start font-body text-label-md text-on-surface pt-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
              >
                Read Essay
              </button>
            </div>
          </article>

          {/* Right Column: 3 Varied Editorial Features */}
          <div className="lg:col-span-6 flex flex-col gap-12">
            {/* 2. Hair Science */}
            <article className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center group">
              <div className="relative sm:col-span-6 aspect-[4/3] overflow-hidden rounded-lg bg-surface-container">
                <Image
                  src="/images/haircare-editorial.jpg"
                  alt="Silky natural hair strands catching soft champagne light"
                  fill
                  sizes="(max-width: 640px) 100vw, 24vw"
                  className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.02]"
                />
              </div>
              <div className="sm:col-span-6 flex flex-col gap-2">
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  02 / Hair Science
                </span>
                <h3 className="font-display text-headline-md text-on-surface">
                  Porosity &amp; Strand Elasticity
                </h3>
                <p className="font-body text-body-md text-on-surface-variant">
                  Understanding cuticle alignment and moisture retention across
                  hair textures.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onOpenDialog({
                      type: "essay",
                      essay: KNOWLEDGE_ESSAYS["hair-porosity"],
                    })
                  }
                  className="nav-link cursor-pointer self-start font-body text-label-md text-on-surface pt-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                >
                  Read Essay
                </button>
              </div>
            </article>

            {/* 3. Ingredient Knowledge & 4. Scalp Health */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pt-6 border-t border-outline-variant/60">
              <article className="flex flex-col gap-4 group">
                <div className="relative aspect-square overflow-hidden rounded-lg bg-surface-container">
                  <Image
                    src="/images/ingredient-travertine.jpg"
                    alt="Botanical serum bottle and dish on travertine stone"
                    fill
                    sizes="(max-width: 640px) 100vw, 22vw"
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.02]"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                    03 / Ingredient Knowledge
                  </span>
                  <h3 className="font-display text-headline-md text-on-surface">
                    Ceramides &amp; Peptides
                  </h3>
                  <p className="font-body text-body-md text-on-surface-variant">
                    How biomimetic lipids support skin comfort without
                    heaviness.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenDialog({
                        type: "essay",
                        essay: KNOWLEDGE_ESSAYS["ceramides-peptides"],
                      })
                    }
                    className="nav-link cursor-pointer self-start font-body text-label-md text-on-surface pt-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                  >
                    Explore Guide
                  </button>
                </div>
              </article>

              <article className="flex flex-col gap-4 group">
                <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-surface-container">
                  <Image
                    src="/images/hero-portrait.jpg"
                    alt="Portrait in warm morning daylight illustrating calm skin and hair vitality"
                    fill
                    sizes="(max-width: 640px) 100vw, 22vw"
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.02]"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                    04 / Scalp Health
                  </span>
                  <h3 className="font-display text-headline-md text-on-surface">
                    The Follicular Ecosystem
                  </h3>
                  <p className="font-body text-body-md text-on-surface-variant">
                    Why scalp balance is the quiet foundation of stronger hair.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenDialog({
                        type: "essay",
                        essay: KNOWLEDGE_ESSAYS["follicular-ecosystem"],
                      })
                    }
                    className="nav-link cursor-pointer self-start font-body text-label-md text-on-surface pt-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                  >
                    Explore Guide
                  </button>
                </div>
              </article>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
