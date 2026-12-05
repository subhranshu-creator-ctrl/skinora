import type { Metadata } from "next";
import { Commissioner, Crimson_Pro, Source_Code_Pro } from "next/font/google";
import "./globals.css";

const crimsonPro = Crimson_Pro({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-crimson",
  display: "swap",
});

const commissioner = Commissioner({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-commissioner",
  display: "swap",
});

const sourceCodePro = Source_Code_Pro({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-source-code",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SKINORA — Intelligent Skin & Hair Care",
  description:
    "Discover personalized skin and hair care with intelligent insights designed around your individual needs.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${crimsonPro.variable} ${commissioner.variable} ${sourceCodePro.variable} h-full scroll-smooth`}
    >
      <body className="min-h-full flex flex-col bg-surface text-on-surface font-body antialiased selection:bg-secondary-container selection:text-on-secondary-container">
        {children}
      </body>
    </html>
  );
}
