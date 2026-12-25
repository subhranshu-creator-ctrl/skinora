import type { Metadata } from "next";
import { ContactPageClient } from "@/components/ContactPageClient";
import { BRAND_NAME, OFFICIAL_LOGO_URL, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Contact Us — Skinbeauty4u | Support & Enquiries",
  description:
    "Contact Skinbeauty4u support for AI skin analysis assistance, consultancy questions, or partnership enquiries.",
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
    title: "Contact Us — Skinbeauty4u | Support & Enquiries",
    description:
      "Contact Skinbeauty4u support for AI skin analysis assistance, consultancy questions, or partnership enquiries.",
    siteName: BRAND_NAME,
    images: [{ url: OFFICIAL_LOGO_URL, alt: "Skinbeauty4u Official Logo" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Contact Us — Skinbeauty4u | Support & Enquiries",
    description:
      "Contact Skinbeauty4u support for AI skin analysis assistance, consultancy questions, or partnership enquiries.",
    images: [OFFICIAL_LOGO_URL],
  },
};

export default function ContactPage() {
  return <ContactPageClient />;
}
