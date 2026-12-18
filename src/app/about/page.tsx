import type { Metadata } from "next";
import { AboutPageClient } from "@/components/AboutPageClient";

export const metadata: Metadata = {
  title: "About Skinbeauty4u — SKINBEAUTY",
  description:
    "Skinbeauty4u makes personalised skincare guidance more accessible, convenient, and understandable for everyone.",
};

export default function AboutPage() {
  return <AboutPageClient />;
}
