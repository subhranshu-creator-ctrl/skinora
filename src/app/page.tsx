import type { Metadata } from "next";
import { HomepageShell } from "@/components/HomepageShell";
import { BRAND_NAME, OFFICIAL_LOGO_URL, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Skinbeauty4u — AI-Powered Skin Analysis | YOUR SKIN, YOUR HAIR, OUR SCIENCE",
  description:
    "Skinbeauty4u is an AI-powered online skin analysis and personalised skincare guidance platform led by Co-Founder & CEO Subhranshu Sekhar.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    title: "Skinbeauty4u — AI-Powered Skin Analysis | YOUR SKIN, YOUR HAIR, OUR SCIENCE",
    description:
      "Explore AI-assisted skin analysis, personalised skincare routines, and skin consultancy reports on Skinbeauty4u.",
    siteName: BRAND_NAME,
    images: [{ url: OFFICIAL_LOGO_URL, alt: "Skinbeauty4u Official Logo" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Skinbeauty4u — AI-Powered Skin Analysis | YOUR SKIN, YOUR HAIR, OUR SCIENCE",
    description:
      "Explore AI-assisted skin analysis, personalised skincare routines, and skin consultancy reports on Skinbeauty4u.",
    images: [OFFICIAL_LOGO_URL],
  },
};

export default function Home() {
  return <HomepageShell />;
}
