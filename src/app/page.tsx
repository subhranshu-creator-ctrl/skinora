import type { Metadata } from "next";
import { HomepageShell } from "@/components/HomepageShell";
import { BRAND_NAME, OFFICIAL_LOGO_URL, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  title: "GlowAi4U — AI-Powered Skin Analysis | YOUR SKIN, YOUR HAIR, OUR SCIENCE",
  description:
    "GlowAi4U is an AI-powered online skin analysis and personalised skincare guidance platform led by Co-Founder & CEO Subhranshu Sekhar.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    title: "GlowAi4U — AI-Powered Skin Analysis | YOUR SKIN, YOUR HAIR, OUR SCIENCE",
    description:
      "Explore AI-assisted skin analysis, personalised skincare routines, and AI skin analysis reports on GlowAi4U.",
    siteName: BRAND_NAME,
    images: [{ url: OFFICIAL_LOGO_URL, alt: "GlowAi4U Official Logo" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "GlowAi4U — AI-Powered Skin Analysis | YOUR SKIN, YOUR HAIR, OUR SCIENCE",
    description:
      "Explore AI-assisted skin analysis, personalised skincare routines, and AI skin analysis reports on GlowAi4U.",
    images: [OFFICIAL_LOGO_URL],
  },
};

export default function Home() {
  return <HomepageShell />;
}
