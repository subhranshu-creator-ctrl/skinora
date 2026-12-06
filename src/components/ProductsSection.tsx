import { Interactive3DCard } from "@/components/Interactive3DCard";
import { ScrollRevealBlock } from "@/components/ScrollRevealBlock";

export function ProductsSection() {
  return (
    <section
      id="products"
      aria-label="Products"
      className="scroll-mt-20 w-full bg-surface text-on-surface"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-7 sm:py-8 flex items-center justify-center [perspective:1200px]">
        <ScrollRevealBlock offsetY={8}>
          <Interactive3DCard
            tone="light"
            intensity="standard"
            className="rounded-full bg-[#EDE5D8]/75 border border-[#C5A477]/65 px-6 sm:px-8 py-3 shadow-[0_16px_36px_-14px_rgba(145,121,88,0.24)] hover:border-[#C5A477]"
          >
            <p className="relative z-20 font-body text-[14px] sm:text-[15px] leading-relaxed tracking-[0.01em] text-on-surface-variant text-center md:whitespace-nowrap">
              Products from trusted skincare and haircare brands —{" "}
              <span className="font-medium text-[#98774D]">Coming Soon.</span>
            </p>
          </Interactive3DCard>
        </ScrollRevealBlock>
      </div>
    </section>
  );
}
