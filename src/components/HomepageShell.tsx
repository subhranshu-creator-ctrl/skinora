"use client";

import Link from "next/link";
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
        <aside
          aria-label="Skinbeauty4u Leadership"
          className="w-full border-t border-[#C5A477]/25 bg-[#FAF8F2] py-5 px-6 md:px-10 lg:px-16"
        >
          <div className="w-full max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3 text-[13px] font-body text-[#5D584F]">
            <p>
              Led by{" "}
              <Link
                href="/cofounder"
                className="font-medium text-[#27211C] underline underline-offset-4 decoration-[#C5A477] hover:text-[#7A6448] transition-colors"
              >
                Subhranshu Sekhar – Co-Founder &amp; CEO of Skinbeauty4u
              </Link>
            </p>
            <div className="flex items-center gap-5">
              <Link
                href="/cofounder"
                className="hover:text-[#27211C] transition-colors"
              >
                Leadership Profile
              </Link>
              <Link
                href="/about"
                className="hover:text-[#27211C] transition-colors"
              >
                About Skinbeauty4u
              </Link>
            </div>
          </div>
        </aside>
      </main>

      <Footer onOpenDialog={setDialog} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
