import Image from "next/image";
import { MaterialIcon } from "@/components/Icons";
import type { CareSectionContent } from "@/data/homepage";

interface CareShowcaseSectionProps {
  content: CareSectionContent;
}

export function CareShowcaseSection({ content }: CareShowcaseSectionProps) {
  const isImageLeft = content.imagePosition === "left";
  const sectionBg =
    content.surface === "white"
      ? "bg-surface-container-lowest border-y border-outline-variant"
      : "bg-surface";
  const imageFrameBg =
    content.surface === "white" ? "bg-surface" : "bg-surface-container-lowest";
  const eyebrowBarColor =
    content.eyebrowAccent === "secondary" ? "bg-secondary" : "bg-tertiary";

  return (
    <section
      id={content.id}
      className={`scroll-mt-20 ${sectionBg} py-16 md:py-24 lg:py-section-lg`}
    >
      <div className="max-w-[1280px] mx-auto px-gutter-lg lg:px-gutter-xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          {/* Visual Column */}
          <div
            className={`lg:col-span-6 ${
              isImageLeft ? "" : "order-1 lg:order-2"
            }`}
          >
            <div
              className={`rounded-lg overflow-hidden border border-outline-variant ${imageFrameBg}`}
            >
              <div className="relative w-full aspect-[4/3]">
                <Image
                  src={content.imageSrc}
                  alt={content.imageAlt}
                  fill
                  sizes="(max-width: 1024px) 100vw, 48vw"
                  className={`object-cover ${
                    content.imageObjectPosition === "top"
                      ? "object-top"
                      : "object-center"
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Content Column */}
          <div
            className={`lg:col-span-6 flex flex-col gap-8 ${
              isImageLeft ? "" : "order-2 lg:order-1"
            }`}
          >
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span
                  className={`w-6 h-px ${eyebrowBarColor}`}
                  aria-hidden="true"
                />
                <span className="font-label text-label-md uppercase tracking-widest text-on-surface-variant">
                  {content.eyebrow}
                </span>
              </div>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface text-balance">
                {content.title}
              </h2>
              <p className="font-body text-body-md text-on-surface-variant max-w-prose text-pretty">
                {content.summary}
              </p>
            </div>

            {/* Editorial Hairline List */}
            <div className="flex flex-col border-b border-outline-variant">
              {content.features.map((feature) => (
                <div
                  key={feature.title}
                  className="border-t border-outline-variant py-5 flex items-start gap-4"
                >
                  <MaterialIcon
                    name={feature.icon}
                    className={`h-5 w-5 ${content.iconColorClass} mt-0.5 shrink-0`}
                  />
                  <div className="flex flex-col gap-1">
                    <h3 className="font-title text-title-md text-on-surface">
                      {feature.title}
                    </h3>
                    <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                      {feature.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
