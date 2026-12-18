import type { Metadata } from "next";
import { AboutPageClient } from "@/components/AboutPageClient";

export const metadata: Metadata = {
  title: "About Skinbeauty4u — Meet Our Founders",
  description:
    "Learn about Skinbeauty4u founders Kanhu Charan and Subhranshu Sekhar Panda, our skincare vision, and how we handle your data.",
};

export default function AboutPage() {
  return <AboutPageClient />;
}
