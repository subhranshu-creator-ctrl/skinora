"use client";

import { useState } from "react";
import {
  HAIR_CARE_CONTENT,
  SKIN_CARE_CONTENT,
  type ModalContent,
} from "@/data/homepage";
import { CareShowcaseSection } from "@/components/CareShowcaseSection";
import { FinalCtaSection } from "@/components/FinalCtaSection";
import { Footer } from "@/components/Footer";
import { HeroSection } from "@/components/HeroSection";
import { HowItWorksSection } from "@/components/HowItWorksSection";
import { IntroSection } from "@/components/IntroSection";
import { Navbar } from "@/components/Navbar";
import { PlaceholderModal } from "@/components/PlaceholderModal";

export function HomepageShell() {
  const [modalContent, setModalContent] = useState<ModalContent | null>(null);

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <Navbar onOpenModal={setModalContent} />

      <main className="flex-1">
        <HeroSection onOpenModal={setModalContent} />
        <IntroSection />
        <CareShowcaseSection content={SKIN_CARE_CONTENT} />
        <CareShowcaseSection content={HAIR_CARE_CONTENT} />
        <HowItWorksSection />
        <FinalCtaSection onOpenModal={setModalContent} />
      </main>

      <Footer onOpenModal={setModalContent} />
      <PlaceholderModal
        content={modalContent}
        onClose={() => setModalContent(null)}
      />
    </div>
  );
}
