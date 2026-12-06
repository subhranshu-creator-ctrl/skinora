"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { AnalysisResultPanel } from "@/components/AnalysisResultPanel";
import { ArrowForwardIcon } from "@/components/Icons";
import { HAIR_OBSERVATIONS } from "@/data/alba";
import {
  readImageFile,
  requestHairAnalysis,
  type PreviewImageFile,
} from "@/lib/ai/client";
import type { CareProfileInput, StructuredAnalysisResult } from "@/lib/ai/types";

interface HairIntelligenceSectionProps {
  analysis: StructuredAnalysisResult | null;
  profile: CareProfileInput;
  onAnalysisComplete: (result: StructuredAnalysisResult) => void;
  onProfileChange: (patch: Partial<CareProfileInput>) => void;
}

export function HairIntelligenceSection({
  analysis,
  profile,
  onAnalysisComplete,
  onProfileChange,
}: HairIntelligenceSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedImages, setSelectedImages] = useState<PreviewImageFile[]>([]);
  const [concernsInput, setConcernsInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleFilesChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files ?? []).slice(0, 2);
    if (files.length === 0) return;
    setErrorMsg("");
    try {
      const prepared = await Promise.all(files.map((f) => readImageFile(f)));
      setSelectedImages(prepared);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not load selected image(s)."
      );
    }
  };

  const handleAnalyze = async () => {
    if (selectedImages.length === 0) {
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

      const result = await requestHairAnalysis(
        selectedImages.map((img) => ({
          mimeType: img.mimeType,
          base64Data: img.base64Data,
        })),
        mergedProfile
      );
      onAnalysisComplete(result);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Hair analysis failed. Please try again."
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section
      id="hair"
      aria-label="Hair Intelligence"
      className="scroll-mt-16 w-full bg-dark-surface text-on-dark-surface"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 grid grid-cols-1 lg:grid-cols-12 items-start gap-12 lg:gap-16">
        {/* LEFT SIDE: 3D Scientific Hair Visualisation / Upload Previews + Results */}
        <div className="lg:col-span-7 order-2 lg:order-1 flex flex-col gap-6">
          <div className="relative w-full aspect-[4/3] overflow-hidden rounded-lg border border-on-dark-surface/15">
            {selectedImages.length > 0 ? (
              <div
                className={`grid h-full w-full ${
                  selectedImages.length === 2 ? "grid-cols-2 gap-1" : "grid-cols-1"
                }`}
              >
                {selectedImages.map((img) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={img.fileName}
                    src={img.previewUrl}
                    alt={`Uploaded hair or scalp photograph: ${img.fileName}`}
                    className="w-full h-full object-cover"
                  />
                ))}
              </div>
            ) : (
              <Image
                src="/images/hair-mapping-3d.jpg"
                alt="3D scientific hair and scalp follicle visualisation with softly illuminated translucent strands in deep charcoal space"
                fill
                sizes="(max-width: 1024px) 100vw, 55vw"
                className="object-cover"
              />
            )}
            <div className="absolute top-5 left-5 bg-dark-surface/90 border border-on-dark-surface/20 px-3.5 py-1.5 rounded-full">
              <span className="font-label text-mono-xs uppercase text-accent">
                {selectedImages.length > 0
                  ? `${selectedImages.length} Photo${selectedImages.length > 1 ? "s" : ""} Ready`
                  : "Follicular & Scalp Mapping"}
              </span>
            </div>
          </div>

          <div className="border border-on-dark-surface/20 rounded-lg p-6 lg:p-8 bg-dark-surface">
            <div className="flex items-center justify-between gap-4 pb-5 border-b border-on-dark-surface/15">
              <span className="font-label text-label-sm uppercase text-accent">
                {analysis
                  ? "Gemini AI Hair & Scalp Assessment"
                  : "Scalp & Strand Observations"}
              </span>
              <span className="font-label text-mono-xs uppercase text-on-dark-surface/70 tabular-nums">
                {analysis
                  ? `${analysis.modelUsed} · Non-Medical`
                  : "5 Visual Markers"}
              </span>
            </div>

            {analysis ? (
              <AnalysisResultPanel result={analysis} variant="dark" />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 pt-5">
                {HAIR_OBSERVATIONS.map((obs) => (
                  <div key={obs.index} className="flex flex-col gap-1.5">
                    <span className="font-label text-mono-xs uppercase text-accent">
                      {obs.index}
                    </span>
                    <span className="font-body text-label-md text-on-dark-surface">
                      {obs.label}
                    </span>
                    <span className="font-label text-mono-xs text-on-dark-surface/70">
                      {obs.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT SIDE: Editorial Copy, Hair Upload Inputs & CTA */}
        <div className="lg:col-span-5 order-1 lg:order-2 flex flex-col items-start gap-6">
          <span className="font-label text-label-sm uppercase text-accent">
            02 / HAIR INTELLIGENCE
          </span>
          <h2 className="font-display text-headline-lg lg:text-display-lg text-on-dark-surface text-balance">
            Every Strand Has a Story.
          </h2>
          <p className="font-body text-body-lg text-on-dark-surface/80 text-pretty max-w-[42ch]">
            Explore your hair and scalp through intelligent visual insights and
            personalised care guidance.
          </p>

          <div className="w-full max-w-[44ch] grid grid-cols-1 gap-3 pt-1">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="hair-type-input"
                className="font-label text-mono-xs uppercase text-accent"
              >
                Hair Type (Optional)
              </label>
              <select
                id="hair-type-input"
                value={profile.hairType ?? ""}
                onChange={(e) =>
                  onProfileChange({ hairType: e.target.value || undefined })
                }
                className="rounded-md border border-on-dark-surface/25 bg-dark-surface px-3 py-2 font-body text-body-md text-on-dark-surface focus:border-accent focus:outline-none"
              >
                <option value="">Not specified</option>
                <option value="Straight (Type 1)">Straight (Type 1)</option>
                <option value="Wavy (Type 2)">Wavy (Type 2)</option>
                <option value="Curly (Type 3)">Curly (Type 3)</option>
                <option value="Coily (Type 4)">Coily (Type 4)</option>
                <option value="Fine / Thinning">Fine / Thinning</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="hair-concerns-input"
                className="font-label text-mono-xs uppercase text-accent"
              >
                Hair / Scalp Concerns (Optional)
              </label>
              <input
                id="hair-concerns-input"
                type="text"
                value={concernsInput}
                onChange={(e) => setConcernsInput(e.target.value)}
                placeholder="e.g. frizz, dryness, flaking, thinning"
                className="rounded-md border border-on-dark-surface/25 bg-dark-surface px-3 py-2 font-body text-body-md text-on-dark-surface placeholder:text-on-dark-surface/45 focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFilesChange}
            className="sr-only"
            aria-label="Upload hair and scalp photographs (up to 2)"
          />

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex cursor-pointer items-center justify-center rounded-full border border-on-dark-surface/30 bg-transparent text-on-dark-surface px-6 py-3.5 font-body text-label-md transition-colors duration-[220ms] hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {selectedImages.length > 0
                ? "Change Photo(s)"
                : "Upload Hair / Scalp Photo"}
            </button>

            <button
              type="button"
              onClick={handleAnalyze}
              disabled={isLoading}
              className="inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-full bg-accent text-on-accent px-7 py-3.5 transition-colors duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50 disabled:cursor-not-allowed group"
            >
              <span className="font-body text-label-md">
                {isLoading
                  ? "Analysing Hair..."
                  : selectedImages.length > 0
                    ? "Run Hair Analysis"
                    : "Explore Hair Intelligence"}
              </span>
              <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5" />
            </button>
          </div>

          {selectedImages.length > 0 && (
            <div className="flex items-center gap-3 text-body-md text-on-dark-surface/75">
              <span className="font-label text-mono-xs uppercase">
                {selectedImages.map((i) => i.fileName).join(" · ")}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedImages([]);
                  setErrorMsg("");
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="cursor-pointer font-label text-mono-xs uppercase underline underline-offset-4 text-accent"
              >
                Remove
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="w-full max-w-[44ch] rounded-md border border-accent/40 bg-on-dark-surface/5 px-4 py-3 flex items-center justify-between gap-4"
            >
              <p className="font-body text-body-md text-accent">{errorMsg}</p>
              {selectedImages.length > 0 && (
                <button
                  type="button"
                  onClick={handleAnalyze}
                  className="cursor-pointer shrink-0 font-label text-mono-xs uppercase underline underline-offset-4 text-on-dark-surface"
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
