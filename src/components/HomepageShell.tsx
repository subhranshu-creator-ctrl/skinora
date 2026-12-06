"use client";

import { useState } from "react";
import type { AlbaDialogState } from "@/data/alba";
import type {
  CareProfileInput,
  RecommendationsResult,
  StructuredAnalysisResult,
} from "@/lib/ai/types";
import { AiCompanionSection } from "@/components/AiCompanionSection";
import { AlbaModal } from "@/components/AlbaModal";
import { BeyondBeautySection } from "@/components/BeyondBeautySection";
import { ClosingCtaSection } from "@/components/ClosingCtaSection";
import { DailyRitualsSection } from "@/components/DailyRitualsSection";
import { EditorialStatementSection } from "@/components/EditorialStatementSection";
import { Footer } from "@/components/Footer";
import { HairIntelligenceSection } from "@/components/HairIntelligenceSection";
import { HelpSupportSection } from "@/components/HelpSupportSection";
import { KnowledgeCentreSection } from "@/components/KnowledgeCentreSection";
import { LandingHeroSection } from "@/components/LandingHeroSection";
import { LandingNavbar } from "@/components/LandingNavbar";
import { PersonalSpaceSection } from "@/components/PersonalSpaceSection";
import { SkinIntelligenceSection } from "@/components/SkinIntelligenceSection";
import { VisualComparisonSection } from "@/components/VisualComparisonSection";

export function HomepageShell() {
  const [dialog, setDialog] = useState<AlbaDialogState>(null);
  const [profile, setProfile] = useState<CareProfileInput>({});
  const [skinAnalysis, setSkinAnalysis] =
    useState<StructuredAnalysisResult | null>(null);
  const [hairAnalysis, setHairAnalysis] =
    useState<StructuredAnalysisResult | null>(null);
  const [recommendations, setRecommendations] =
    useState<RecommendationsResult | null>(null);

  const handleProfilePatch = (patch: Partial<CareProfileInput>) => {
    setProfile((prev) => ({ ...prev, ...patch }));
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <LandingNavbar />

      <main className="flex-1 w-full">
        <LandingHeroSection />
        <EditorialStatementSection />
        <BeyondBeautySection />
        <SkinIntelligenceSection
          analysis={skinAnalysis}
          profile={profile}
          onAnalysisComplete={setSkinAnalysis}
          onProfileChange={handleProfilePatch}
        />
        <HairIntelligenceSection
          analysis={hairAnalysis}
          profile={profile}
          onAnalysisComplete={setHairAnalysis}
          onProfileChange={handleProfilePatch}
        />
        <AiCompanionSection
          skinAnalysis={skinAnalysis}
          hairAnalysis={hairAnalysis}
          profile={profile}
        />
        <PersonalSpaceSection
          skinAnalysis={skinAnalysis}
          hairAnalysis={hairAnalysis}
          recommendations={recommendations}
        />
        <DailyRitualsSection
          profile={profile}
          skinAnalysis={skinAnalysis}
          hairAnalysis={hairAnalysis}
          recommendations={recommendations}
          onProfileChange={handleProfilePatch}
          onRecommendationsGenerated={setRecommendations}
        />
        <VisualComparisonSection />
        <KnowledgeCentreSection onOpenDialog={setDialog} />
        <HelpSupportSection />
        <ClosingCtaSection onOpenDialog={setDialog} />
      </main>

      <Footer onOpenDialog={setDialog} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
