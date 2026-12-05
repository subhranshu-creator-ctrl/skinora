"use client";

import { useState } from "react";
import type { AlbaDialogState } from "@/data/alba";
import { AiCompanionSection } from "@/components/AiCompanionSection";
import { AlbaModal } from "@/components/AlbaModal";
import { BeyondBeautySection } from "@/components/BeyondBeautySection";
import { ClosingCtaSection } from "@/components/ClosingCtaSection";
import { DailyRitualsSection } from "@/components/DailyRitualsSection";
import { EditorialStatementSection } from "@/components/EditorialStatementSection";
import { Footer } from "@/components/Footer";
import { HairIntelligenceSection } from "@/components/HairIntelligenceSection";
import { LandingHeroSection } from "@/components/LandingHeroSection";
import { KnowledgeCentreSection } from "@/components/KnowledgeCentreSection";
import { LandingNavbar } from "@/components/LandingNavbar";
import { PersonalSpaceSection } from "@/components/PersonalSpaceSection";
import { SkinIntelligenceSection } from "@/components/SkinIntelligenceSection";
import { VisualComparisonSection } from "@/components/VisualComparisonSection";

export function HomepageShell() {
  const [dialog, setDialog] = useState<AlbaDialogState>(null);

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <LandingNavbar />

      <main className="flex-1 w-full">
        <LandingHeroSection />
        <EditorialStatementSection />
        <BeyondBeautySection />
        <SkinIntelligenceSection />
        <HairIntelligenceSection />
        <AiCompanionSection />
        <PersonalSpaceSection />
        <DailyRitualsSection />
        <VisualComparisonSection />
        <KnowledgeCentreSection onOpenDialog={setDialog} />
        <ClosingCtaSection onOpenDialog={setDialog} />
      </main>

      <Footer onOpenDialog={setDialog} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
