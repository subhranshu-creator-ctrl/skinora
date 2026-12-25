import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { Cormorant_Garamond, DM_Mono, Inter, Manrope, Montserrat } from "next/font/google";
import { AriaAssistant } from "@/components/AriaAssistant";
import {
  BRAND_NAME,
  OFFICIAL_LOGO_URL,
  SITE_URL,
  buildRootGraphJsonLd,
} from "@/lib/seo";
import "./globals.css";

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-cormorant",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-manrope",
  display: "swap",
});

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-montserrat",
  display: "swap",
});

const dmMono = DM_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-dm-mono",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Skinbeauty4u — YOUR SKIN, YOUR HAIR, OUR SCIENCE",
    template: "%s",
  },
  description:
    "Skinbeauty4u — YOUR SKIN, YOUR HAIR, OUR SCIENCE. AI-powered skin analysis and personalised skincare guidance online platform led by Co-Founder & CEO Subhranshu Sekhar.",
  robots: {
    index: true,
    follow: true,
  },
  verification: {
    google: [
      "VHluGc1_1FTiOJ56N2KGQSREH5o_GIPq36DwyrMAVLk",
      "GIbKoYzItquwORol0vh2AWWBPMpr46gV7YLsdz6Dbxg",
    ],
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    title: "Skinbeauty4u — YOUR SKIN, YOUR HAIR, OUR SCIENCE",
    description:
      "Skinbeauty4u — AI-powered online skin analysis and personalised skincare guidance platform led by Co-Founder & CEO Subhranshu Sekhar.",
    siteName: BRAND_NAME,
    images: [
      {
        url: OFFICIAL_LOGO_URL,
        width: 512,
        height: 512,
        alt: "Skinbeauty4u Official Logo",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Skinbeauty4u — YOUR SKIN, YOUR HAIR, OUR SCIENCE",
    description:
      "Skinbeauty4u — AI-powered online skin analysis and personalised skincare guidance platform.",
    images: [OFFICIAL_LOGO_URL],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const hasPortrait = fs.existsSync(
    path.join(process.cwd(), "public", "images", "subhranshu-sekhar.jpg")
  );
  const organizationGraph = buildRootGraphJsonLd(hasPortrait);

  return (
    <html
      lang="en"
      className={`${cormorant.variable} ${manrope.variable} ${montserrat.variable} ${dmMono.variable} ${inter.variable} h-full scroll-smooth`}
    >
      <body className="min-h-full flex flex-col bg-surface text-on-surface antialiased selection:bg-accent selection:text-on-accent overflow-x-hidden">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationGraph),
          }}
        />
        {children}
        <AriaAssistant />
      </body>
    </html>
  );
}
