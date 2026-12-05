const STATEMENTS = [
  { index: "01 / Observation", title: "Understand Your Skin." },
  { index: "02 / Structure", title: "Discover Your Hair." },
  { index: "03 / Continuity", title: "Personalise Your Care." },
];

export function EditorialStatementSection() {
  return (
    <section
      aria-label="Philosophy"
      className="w-full bg-surface text-on-surface border-t border-outline-variant/50"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 flex flex-col gap-16 lg:gap-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
          <div className="lg:col-span-7">
            <h2 className="font-display text-headline-lg lg:text-display-lg text-on-surface text-balance">
              Beauty Meets Intelligence.
            </h2>
          </div>
          <div className="lg:col-span-5 lg:pb-2">
            <p className="font-body text-body-lg text-on-surface-variant text-pretty max-w-[42ch]">
              Understanding your skin and hair should feel personal, intuitive,
              and informed.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-16 pt-10 border-t border-outline-variant/60">
          {STATEMENTS.map((item) => (
            <div key={item.index} className="flex flex-col gap-3">
              <span className="font-label text-label-sm uppercase text-on-surface-variant">
                {item.index}
              </span>
              <p className="font-display text-headline-md text-on-surface">
                {item.title}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
