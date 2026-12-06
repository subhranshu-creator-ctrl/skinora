import type { Metadata } from "next";
import { AiAnalysisLandingClient } from "@/components/AiAnalysisLandingClient";

export const metadata: Metadata = {
  title: "AI Analysis — SKINBEAUTY | Understand Your Skin & Hair",
  description:
    "Discover how SKINBEAUTY AI evaluates visible skin, hair, and scalp characteristics to provide personalised personal-care insights.",
};

export default function AiAnalysisPage() {
  return <AiAnalysisLandingClient />;
}
