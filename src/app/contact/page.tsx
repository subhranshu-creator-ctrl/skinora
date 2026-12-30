import type { Metadata } from "next";
import { ContactPageClient } from "@/components/ContactPageClient";
import { BRAND_NAME, OFFICIAL_LOGO_URL, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Contact Us — GlowAi4U | Support & Enquiries",
  description:
    "Contact GlowAi4U support for AI skin analysis assistance, account support, or partnership enquiries.",
  alternates: {
    canonical: "/contact",
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    type: "website",
    url: `${SITE_URL}/contact`,
    title: "Contact Us — GlowAi4U | Support & Enquiries",
    description:
      "Contact GlowAi4U support for AI skin analysis assistance, account support, or partnership enquiries.",
    siteName: BRAND_NAME,
    images: [{ url: OFFICIAL_LOGO_URL, alt: "GlowAi4U Official Logo" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Contact Us — GlowAi4U | Support & Enquiries",
    description:
      "Contact GlowAi4U support for AI skin analysis assistance, account support, or partnership enquiries.",
    images: [OFFICIAL_LOGO_URL],
  },
};

export default function ContactPage() {
  return <ContactPageClient />;
}
