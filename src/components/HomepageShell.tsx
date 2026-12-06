"use client";

import { useState } from "react";
import type { AlbaDialogState } from "@/data/alba";
import { AlbaModal } from "@/components/AlbaModal";
import { ClosingCtaSection } from "@/components/ClosingCtaSection";
import { ConsultSection } from "@/components/ConsultSection";
import { DailyRitualsSection } from "@/components/DailyRitualsSection";
import { Footer } from "@/components/Footer";
import { LandingHeroSection } from "@/components/LandingHeroSection";
import { LandingNavbar } from "@/components/LandingNavbar";
import { PersonalSpaceSection } from "@/components/PersonalSpaceSection";
import { PricingSection } from "@/components/PricingSection";
import { ProductsSection } from "@/components/ProductsSection";
import { SkinIntelligenceSection } from "@/components/SkinIntelligenceSection";

export function HomepageShell() {
  const [dialog, setDialog] = useState<AlbaDialogState>(null);

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <LandingNavbar />

      <main className="flex-1 w-full">
        <LandingHeroSection />
        <SkinIntelligenceSection />
        <PersonalSpaceSection />
        <DailyRitualsSection />
        <PricingSection onOpenDialog={setDialog} />
        <ProductsSection />
        <ConsultSection />
        <ClosingCtaSection onOpenDialog={setDialog} />
      </main>

      <Footer onOpenDialog={setDialog} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
