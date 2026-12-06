"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { AnalysisResultPanel } from "@/components/AnalysisResultPanel";
import { ArrowForwardIcon } from "@/components/Icons";
import { SKIN_OBSERVATIONS } from "@/data/alba";
import {
  readImageFile,
  requestSkinAnalysis,
  type PreviewImageFile,
} from "@/lib/ai/client";
import type { CareProfileInput, StructuredAnalysisResult } from "@/lib/ai/types";

interface SkinIntelligenceSectionProps {
  analysis: StructuredAnalysisResult | null;
  profile: CareProfileInput;
  onAnalysisComplete: (result: StructuredAnalysisResult) => void;
  onProfileChange: (patch: Partial<CareProfileInput>) => void;
}

export function SkinIntelligenceSection({
  analysis,
  profile,
  onAnalysisComplete,
  onProfileChange,
}: SkinIntelligenceSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedImage, setSelectedImage] = useState<PreviewImageFile | null>(
    null
  );
  const [concernsInput, setConcernsInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setErrorMsg("");
    try {
      const prepared = await readImageFile(file);
      setSelectedImage(prepared);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not load selected image."
      );
    }
  };

  const handleAnalyze = async () => {
    if (!selectedImage) {
      fileInputRef.current?.click();
      return;
    }

    setIsLoading(true);
    setErrorMsg("");
    try {
      const parsedConcerns = concernsInput
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);

      const mergedProfile: CareProfileInput = {
        ...profile,
        concerns: parsedConcerns.length ? parsedConcerns : profile.concerns,
      };

      const result = await requestSkinAnalysis(
        {
          mimeType: selectedImage.mimeType,
          base64Data: selectedImage.base64Data,
        },
        mergedProfile
      );
      onAnalysisComplete(result);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Skin analysis failed. Please try again."
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section
      id="skin"
      aria-label="Skin Intelligence"
      className="scroll-mt-16 w-full bg-surface-container text-on-surface"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 grid grid-cols-1 lg:grid-cols-12 items-start gap-12 lg:gap-16">
        {/* LEFT SIDE: Editorial Copy, Upload Inputs & CTA */}
        <div className="lg:col-span-5 flex flex-col items-start gap-6">
          <span className="font-label text-label-sm uppercase text-on-surface-variant">
            01 / SKIN INTELLIGENCE
          </span>
          <h2 className="font-display text-headline-lg lg:text-display-lg text-on-surface text-balance">
            Your Skin Has Its Own Story.
          </h2>
          <p className="font-body text-body-lg text-on-surface-variant text-pretty max-w-[42ch]">
            Discover a more informed understanding of your skin through
            personalised AI-powered visual insights.
          </p>

          {/* Compact Optional Context Inputs */}
          <div className="w-full max-w-[44ch] grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="skin-type-input"
                className="font-label text-mono-xs uppercase text-on-surface-variant"
              >
                Skin Type (Optional)
              </label>
              <select
                id="skin-type-input"
                value={profile.skinType ?? ""}
                onChange={(e) =>
                  onProfileChange({ skinType: e.target.value || undefined })
                }
                className="rounded-md border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
              >
                <option value="">Not specified</option>
                <option value="Balanced / Normal">Balanced / Normal</option>
                <option value="Dry">Dry</option>
                <option value="Oily">Oily</option>
                <option value="Combination">Combination</option>
                <option value="Sensitive">Sensitive</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="skin-age-input"
                className="font-label text-mono-xs uppercase text-on-surface-variant"
              >
                Age Range (Optional)
              </label>
              <select
                id="skin-age-input"
                value={profile.ageRange ?? ""}
                onChange={(e) =>
                  onProfileChange({ ageRange: e.target.value || undefined })
                }
                className="rounded-md border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
              >
                <option value="">Prefer not to say</option>
                <option value="18-24">18–24</option>
                <option value="25-34">25–34</option>
                <option value="35-44">35–44</option>
                <option value="45-54">45–54</option>
                <option value="55+">55+</option>
              </select>
            </div>

            <div className="sm:col-span-2 flex flex-col gap-1">
              <label
                htmlFor="skin-concerns-input"
                className="font-label text-mono-xs uppercase text-on-surface-variant"
              >
                Visible Concerns (Optional)
              </label>
              <input
                id="skin-concerns-input"
                type="text"
                value={concernsInput}
                onChange={(e) => setConcernsInput(e.target.value)}
                placeholder="e.g. dryness, redness, uneven texture"
                className="rounded-md border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface placeholder:text-on-surface-variant/65 focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="sr-only"
            aria-label="Upload facial skin photograph"
          />

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex cursor-pointer items-center justify-center rounded-full border border-outline-variant bg-surface-container-lowest text-on-surface px-6 py-3.5 font-body text-label-md transition-colors duration-[220ms] hover:border-primary hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {selectedImage ? "Change Photo" : "Upload Skin Photo"}
            </button>

            <button
              type="button"
              onClick={handleAnalyze}
              disabled={isLoading}
              className="inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-full bg-primary text-on-primary px-7 py-3.5 transition-colors duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed group"
            >
              <span className="font-body text-label-md">
                {isLoading
                  ? "Analysing Skin..."
                  : selectedImage
                    ? "Run Skin Analysis"
                    : "Explore Skin Analysis"}
              </span>
              <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5" />
            </button>
          </div>

          {selectedImage && (
            <div className="flex items-center gap-3 text-body-md text-on-surface-variant">
              <span className="font-label text-mono-xs uppercase">
                Ready: {selectedImage.fileName}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedImage(null);
                  setErrorMsg("");
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="cursor-pointer font-label text-mono-xs uppercase underline underline-offset-4 text-on-surface hover:text-secondary"
              >
                Remove
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="w-full max-w-[44ch] rounded-md border border-[#8E2A2A]/35 bg-surface-container-lowest px-4 py-3 flex items-center justify-between gap-4"
            >
              <p className="font-body text-body-md text-[#8E2A2A]">{errorMsg}</p>
              {selectedImage && (
                <button
                  type="button"
                  onClick={handleAnalyze}
                  className="cursor-pointer shrink-0 font-label text-mono-xs uppercase underline underline-offset-4 text-on-surface"
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>

        {/* RIGHT SIDE: 3D Skin Visualisation / Photo Preview + Analytical Results */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          <div className="relative w-full aspect-[4/3] overflow-hidden rounded-lg bg-surface-container-low border border-outline-variant/60">
            {selectedImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={selectedImage.previewUrl}
                alt="Uploaded facial skin photograph preview"
                className="w-full h-full object-cover"
              />
            ) : (
              <Image
                src="/images/skin-mapping-3d.jpg"
                alt="Layered 3D dermal structures with translucent organic cellular forms and fine analytical mapping lines"
                fill
                sizes="(max-width: 1024px) 100vw, 55vw"
                className="object-cover"
              />
            )}
            <div className="absolute top-5 left-5 bg-surface/90 border border-outline-variant px-3.5 py-1.5 rounded-full">
              <span className="font-label text-mono-xs uppercase text-on-surface">
                {selectedImage
                  ? "Uploaded Facial Photograph — Preview"
                  : "Dermal Surface Mapping — Visual Concept"}
              </span>
            </div>
          </div>

          <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-lg p-6 lg:p-8">
            <div className="flex items-center justify-between gap-4 pb-5 border-b border-outline-variant/60">
              <span className="font-label text-label-sm uppercase text-on-surface-variant">
                {analysis
                  ? "Gemini AI Skin Assessment"
                  : "Visual Surface Observations"}
              </span>
              <span className="font-label text-mono-xs uppercase text-on-surface-variant tabular-nums">
                {analysis
                  ? `${analysis.modelUsed} · Non-Medical`
                  : "5 Active Layers"}
              </span>
            </div>

            {analysis ? (
              <AnalysisResultPanel result={analysis} variant="light" />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 pt-5">
                {SKIN_OBSERVATIONS.map((obs) => (
                  <div key={obs.index} className="flex flex-col gap-1.5">
                    <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                      {obs.index}
                    </span>
                    <span className="font-body text-label-md text-on-surface">
                      {obs.label}
                    </span>
                    <span className="font-label text-mono-xs text-on-surface-variant tabular-nums">
                      {obs.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
