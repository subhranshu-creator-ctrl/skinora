import type { Metadata } from "next";
import { Cormorant_Garamond, DM_Mono, Inter, Manrope, Montserrat } from "next/font/google";
import { AriaAssistant } from "@/components/AriaAssistant";
import { FloatingReviewsButton } from "@/components/FloatingReviewsButton";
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
  title: "Skinbeauty4u — YOUR SKIN, YOUR HAIR, OUR SCIENCE",
  description:
    "Skinbeauty4u — YOUR SKIN, YOUR HAIR, OUR SCIENCE. An intelligent approach to understanding your skin and hair, designed around your individual needs.",
  openGraph: {
    title: "Skinbeauty4u — YOUR SKIN, YOUR HAIR, OUR SCIENCE",
    description:
      "Skinbeauty4u — An intelligent approach to understanding your skin and hair, designed around your individual needs.",
    siteName: "Skinbeauty4u",
  },
  twitter: {
    card: "summary_large_image",
    title: "Skinbeauty4u — YOUR SKIN, YOUR HAIR, OUR SCIENCE",
    description:
      "Skinbeauty4u — An intelligent approach to understanding your skin and hair, designed around your individual needs.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${cormorant.variable} ${manrope.variable} ${montserrat.variable} ${dmMono.variable} ${inter.variable} h-full scroll-smooth`}
    >
      <body className="min-h-full flex flex-col bg-surface text-on-surface antialiased selection:bg-accent selection:text-on-accent overflow-x-hidden">
        {children}
        <FloatingReviewsButton />
        <AriaAssistant />
      </body>
    </html>
  );
}
