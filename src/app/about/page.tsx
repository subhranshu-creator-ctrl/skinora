import type { Metadata } from "next";
import { AboutPageClient } from "@/components/AboutPageClient";
import { BRAND_NAME, OFFICIAL_LOGO_URL, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  title: "About GlowAi4U — Co-Founder & CEO Subhranshu Sekhar",
  description:
    "Learn about GlowAi4U, led by Co-Founder & CEO Subhranshu Sekhar, making AI-assisted personalised skincare guidance clear and accessible.",
  alternates: {
    canonical: "/about",
  },
  openGraph: {
    type: "website",
    url: `${SITE_URL}/about`,
    title: "About GlowAi4U — Co-Founder & CEO Subhranshu Sekhar",
    description:
      "Learn about GlowAi4U, led by Co-Founder & CEO Subhranshu Sekhar, making AI-assisted personalised skincare guidance clear and accessible.",
    siteName: BRAND_NAME,
    images: [{ url: OFFICIAL_LOGO_URL, alt: "GlowAi4U Official Logo" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "About GlowAi4U — Co-Founder & CEO Subhranshu Sekhar",
    description:
      "Learn about GlowAi4U, led by Co-Founder & CEO Subhranshu Sekhar.",
    images: [OFFICIAL_LOGO_URL],
  },
};

export default function AboutPage() {
  return <AboutPageClient />;
}
