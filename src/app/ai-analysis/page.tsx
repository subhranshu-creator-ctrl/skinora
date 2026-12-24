import type { Metadata } from "next";
import { AiAnalysisLandingClient } from "@/components/AiAnalysisLandingClient";

export const metadata: Metadata = {
  title: "AI Analysis — Skinbeauty4u | YOUR SKIN, YOUR HAIR, OUR SCIENCE",
  description:
    "Discover how Skinbeauty4u AI evaluates visible skin, hair, and scalp characteristics to provide personalised personal-care insights.",
};

export default function AiAnalysisPage() {
  return <AiAnalysisLandingClient />;
}
