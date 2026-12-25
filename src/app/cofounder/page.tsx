import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { CofounderProfileClient } from "@/components/CofounderProfileClient";
import {
  BRAND_NAME,
  SITE_URL,
  buildCofounderProfilePageGraphJsonLd,
  getPrimaryPublicCofounder,
  resolveCofounderImageUrl,
} from "@/lib/seo";

const cofounder = getPrimaryPublicCofounder();
const hasPortrait = fs.existsSync(
  path.join(process.cwd(), "public", "images", "subhranshu-sekhar.jpg")
);
const portraitUrl = resolveCofounderImageUrl(hasPortrait);

export const metadata: Metadata = {
  title: cofounder.pageTitle,
  description: cofounder.shortBio,
  alternates: {
    canonical: cofounder.slug,
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    type: "profile",
    firstName: "Subhranshu",
    lastName: "Sekhar",
    url: `${SITE_URL}${cofounder.slug}`,
    title: cofounder.pageTitle,
    description: cofounder.shortBio,
    siteName: BRAND_NAME,
    images: [
      {
        url: portraitUrl,
        ...(hasPortrait ? { width: 1254, height: 1254 } : {}),
        alt: `${cofounder.name} — ${cofounder.organizationDesignation}`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: cofounder.pageTitle,
    description: cofounder.shortBio,
    images: [portraitUrl],
  },
};

export default function CofounderPage() {
  const jsonLd = buildCofounderProfilePageGraphJsonLd(hasPortrait);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <CofounderProfileClient
        profile={cofounder}
        hasPortrait={hasPortrait}
        websiteUrl={SITE_URL}
      />
    </>
  );
}
