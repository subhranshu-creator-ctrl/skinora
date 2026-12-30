import fs from "node:fs";
import path from "node:path";
import type { Metadata, Viewport } from "next";
import {
  Cormorant_Garamond,
  DM_Mono,
  Inter,
  Manrope,
  Montserrat,
  Playfair_Display,
  Plus_Jakarta_Sans,
} from "next/font/google";
import { AriaAssistant } from "@/components/AriaAssistant";
import { PwaRuntimeProvider } from "@/components/PwaRuntimeProvider";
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

const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-playfair",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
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
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "GlowAi4U",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#FAF6F0",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const EARLY_PWA_CAPTURE_SCRIPT = `(function(){try{window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__sb4uDeferredInstallPrompt=e;window.dispatchEvent(new CustomEvent('sb4u:install-prompt-ready'));});window.addEventListener('appinstalled',function(){window.__sb4uDeferredInstallPrompt=null;window.__sb4uAppInstalled=true;window.dispatchEvent(new CustomEvent('sb4u:app-installed'));});}catch(_){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  const hasPortrait = fs.existsSync(
    path.join(process.cwd(), "public", "images", "subhranshu-sekhar.jpg")
  );
  const organizationGraph = buildRootGraphJsonLd(hasPortrait);

  return (
    <html
      lang="en"
      className={`${cormorant.variable} ${manrope.variable} ${montserrat.variable} ${dmMono.variable} ${inter.variable} ${playfair.variable} ${jakarta.variable} h-full scroll-smooth`}
    >
      <body className="min-h-full flex flex-col bg-surface text-on-surface antialiased selection:bg-accent selection:text-on-accent overflow-x-hidden">
        <script
          dangerouslySetInnerHTML={{
            __html: EARLY_PWA_CAPTURE_SCRIPT,
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationGraph),
          }}
        />
        <PwaRuntimeProvider>
          {children}
          <AriaAssistant />
        </PwaRuntimeProvider>
      </body>
    </html>
  );
}
