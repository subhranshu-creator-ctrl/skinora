import type { Metadata } from "next";
import { AiAnalysisLandingClient } from "@/components/AiAnalysisLandingClient";
import { BRAND_NAME, OFFICIAL_LOGO_URL, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  title: "AI Skin & Hair Analysis — Skinbeauty4u | YOUR SKIN, YOUR HAIR, OUR SCIENCE",
  description:
    "Discover how Skinbeauty4u AI evaluates visible skin, hair, and scalp characteristics to provide personalised personal-care insights.",
  alternates: {
    canonical: "/ai-analysis",
  },
  openGraph: {
    type: "website",
    url: `${SITE_URL}/ai-analysis`,
    title: "AI Skin & Hair Analysis — Skinbeauty4u",
    description:
      "Discover how Skinbeauty4u AI evaluates visible skin, hair, and scalp characteristics to provide personalised personal-care insights.",
    siteName: BRAND_NAME,
    images: [{ url: OFFICIAL_LOGO_URL, alt: "Skinbeauty4u Official Logo" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "AI Skin & Hair Analysis — Skinbeauty4u",
    description:
      "Discover how Skinbeauty4u AI evaluates visible skin, hair, and scalp characteristics.",
    images: [OFFICIAL_LOGO_URL],
  },
};

export default function AiAnalysisPage() {
  return <AiAnalysisLandingClient />;
}
