"use client";

import { useEffect, useState } from "react";
import type { AlbaDialogState } from "@/data/alba";
import type { WebsiteSettingsConfig } from "@/lib/serverStore";
import { AlbaModal } from "@/components/AlbaModal";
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
  const [siteSettings, setSiteSettings] = useState<WebsiteSettingsConfig | null>(
    null
  );

  useEffect(() => {
    let active = true;
    fetch("/api/site-settings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { settings?: WebsiteSettingsConfig } | null) => {
        if (active && data?.settings) {
          setSiteSettings(data.settings);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const showAnnouncement =
    Boolean(siteSettings?.announcementEnabled) &&
    Boolean(siteSettings?.announcementText?.trim());
  const showMaintenance =
    Boolean(siteSettings?.maintenanceNoticeEnabled) &&
    Boolean(siteSettings?.maintenanceNoticeText?.trim());

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      {showAnnouncement && (
        <div
          role="status"
          className="w-full bg-[#27211C] text-[#FAF8F2] px-4 py-2 text-center font-body text-[12.5px] tracking-[0.02em]"
        >
          {siteSettings?.announcementText}
        </div>
      )}
      {showMaintenance && (
        <div
          role="note"
          className="w-full bg-[#FBF4E6] text-[#7A5B2B] border-b border-[#E4D1AA] px-4 py-2 text-center font-body text-[12.5px]"
        >
          {siteSettings?.maintenanceNoticeText}
        </div>
      )}
      <LandingNavbar />

      <main className="flex-1 w-full">
        <LandingHeroSection />
        <SkinIntelligenceSection />
        <PersonalSpaceSection />
        <DailyRitualsSection />
        <PricingSection onOpenDialog={setDialog} />
        <ProductsSection />
        <ConsultSection />
      </main>

      <Footer onOpenDialog={setDialog} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
