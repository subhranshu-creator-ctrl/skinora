import { MaterialIcon } from "@/components/Icons";
import { HOW_IT_WORKS_CONTENT } from "@/data/homepage";

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-20 py-16 md:py-24 lg:py-section-lg"
    >
      <div className="max-w-[1280px] mx-auto px-gutter-lg lg:px-gutter-xl flex flex-col gap-14">
        <div className="max-w-2xl flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <span className="w-6 h-px bg-secondary" aria-hidden="true" />
            <span className="font-label text-label-md uppercase tracking-widest text-on-surface-variant">
              {HOW_IT_WORKS_CONTENT.eyebrow}
            </span>
          </div>
          <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface text-balance">
            {HOW_IT_WORKS_CONTENT.title}
          </h2>
          <p className="font-body text-body-md text-on-surface-variant text-pretty">
            {HOW_IT_WORKS_CONTENT.subtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-stretch">
          {HOW_IT_WORKS_CONTENT.steps.map((step) => (
            <article
              key={step.label}
              className={`h-full border-t-2 ${step.borderColorClass} pt-6 flex flex-col gap-4`}
            >
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md uppercase tracking-widest text-on-surface-variant">
                  {step.label}
                </span>
                <MaterialIcon
                  name={step.icon}
                  className="h-5 w-5 text-on-surface-variant"
                />
              </div>
              <h3 className="font-headline text-headline-md text-on-surface">
                {step.title}
              </h3>
              <p className="font-body text-body-md text-on-surface-variant text-pretty">
                {step.description}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
