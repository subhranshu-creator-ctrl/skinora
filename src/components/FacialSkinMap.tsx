"use client";

import { useState } from "react";

export interface FacialRegionData {
  region_id: string;
  label: string;
  visible: boolean;
  score: number | null;
  concern_prominence: "low" | "moderate" | "elevated" | "unavailable";
  confidence: number;
  observations: string[];
  evidence: string;
  suggested_care: string;
  unavailable_reason?: string | null;
  basis?: "observed" | "estimated" | "not_assessable" | "not_enough_image_information";
  severity_label?: "None" | "Mild" | "Moderate" | "Prominent" | "Not assessable";
  detected_concerns?: string[];
}

function confidenceBandLabel(conf: number): string {
  if (conf >= 0.78) return "High confidence";
  if (conf >= 0.55) return "Moderate confidence";
  if (conf > 0) return "Low confidence";
  return "Unavailable";
}

function inferRegionBasis(region: FacialRegionData): "Observed" | "Estimated" | "Not assessable" {
  if (!region.visible) return "Not assessable";
  if (region.basis === "observed") return "Observed";
  if (region.basis === "not_assessable" || region.basis === "not_enough_image_information") {
    return "Not assessable";
  }
  if (region.evidence?.toLowerCase().includes("gemini vision")) return "Observed";
  return "Estimated";
}

function resolveRegionSeverity(region: FacialRegionData): string {
  if (!region.visible) return "Not assessable";
  if (region.severity_label) return region.severity_label;
  switch (region.concern_prominence) {
    case "low":
      return "Mild";
    case "moderate":
      return "Moderate";
    case "elevated":
      return "Prominent";
    default:
      return "Not assessable";
  }
}

interface FacialSkinMapProps {
  regions: FacialRegionData[];
  isAdvanced: boolean;
}

const REGION_COORDS: Record<string, { x: number; y: number }> = {
  forehead: { x: 130, y: 58 },
  left_under_eye: { x: 93, y: 112 },
  right_under_eye: { x: 167, y: 112 },
  nose: { x: 130, y: 136 },
  left_cheek: { x: 80, y: 156 },
  right_cheek: { x: 180, y: 156 },
  chin: { x: 130, y: 214 },
  jawline: { x: 88, y: 204 },
};

function badgeTone(prominence: FacialRegionData["concern_prominence"]): string {
  switch (prominence) {
    case "low":
      return "bg-[#EDE5D8] border-[#7A6448]/45 text-[#292721]";
    case "moderate":
      return "bg-[#E9D7CE]/75 border-[#B78478]/60 text-[#4E2F2A]";
    case "elevated":
      return "bg-[#DFC1BA]/85 border-[#9E5A50]/65 text-[#4A1F1A]";
    default:
      return "bg-[#F3EFE6] border-[#C5A477]/45 text-[#6E6A63]";
  }
}

function pinFill(prominence: FacialRegionData["concern_prominence"]): string {
  switch (prominence) {
    case "low":
      return "#7A6448";
    case "moderate":
      return "#B97D6E";
    case "elevated":
      return "#934D43";
    default:
      return "#ACA69C";
  }
}

export function FacialSkinMap({ regions, isAdvanced }: FacialSkinMapProps) {
  const [selectedId, setSelectedId] = useState<string>(
    regions[0]?.region_id ?? "forehead"
  );

  if (regions.length === 0) return null;

  const active =
    regions.find((r) => r.region_id === selectedId) ?? regions[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Anatomical Interactive Diagram */}
      <div className="lg:col-span-5 rounded-2xl bg-[#F5F1E8] border border-[#C5A477]/55 p-5 flex flex-col items-center gap-4">
        <div className="w-full flex items-center justify-between gap-2">
          <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
            8-Zone Facial Map
          </span>
          <span className="font-body text-xs text-on-surface-variant">
            Select a zone to inspect
          </span>
        </div>

        <svg
          viewBox="0 0 260 270"
          role="img"
          aria-label="Interactive eight-region facial mapping diagram"
          className="w-full max-w-[260px] h-auto select-none"
        >
          {/* Minimalist Editorial Face Contour */}
          <path
            d="M130 22 C84 22 52 58 50 112 C48 168 74 234 130 248 C186 234 212 168 210 112 C208 58 176 22 130 22 Z"
            fill="#FAF8F4"
            stroke="#C5A477"
            strokeWidth="1.4"
          />
          {/* Subtle brow, eye, nose & lip guides */}
          <path d="M74 92 Q93 84 112 91" fill="none" stroke="#B69D7C" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M148 91 Q167 84 186 92" fill="none" stroke="#B69D7C" strokeWidth="1.2" strokeLinecap="round" />
          <ellipse cx="93" cy="100" rx="13" ry="5.5" fill="none" stroke="#B69D7C" strokeWidth="1.1" />
          <ellipse cx="167" cy="100" rx="13" ry="5.5" fill="none" stroke="#B69D7C" strokeWidth="1.1" />
          <path d="M130 100 L126 146 Q130 151 134 146" fill="none" stroke="#C5A477" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M110 180 Q130 188 150 180" fill="none" stroke="#C49A8E" strokeWidth="1.3" strokeLinecap="round" />

          {/* Zone Pins */}
          {regions.map((region) => {
            const coord = REGION_COORDS[region.region_id];
            if (!coord) return null;
            const isSelected = region.region_id === active.region_id;
            const color = pinFill(region.concern_prominence);
            return (
              <g
                key={region.region_id}
                onClick={() => setSelectedId(region.region_id)}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                aria-label={`Inspect ${region.label}`}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedId(region.region_id);
                  }
                }}
              >
                {isSelected && (
                  <circle
                    cx={coord.x}
                    cy={coord.y}
                    r="13"
                    fill="none"
                    stroke="#292721"
                    strokeWidth="1.5"
                    strokeDasharray="2 2"
                  />
                )}
                <circle
                  cx={coord.x}
                  cy={coord.y}
                  r={isSelected ? 8.5 : 6.5}
                  fill={color}
                  stroke="#FAF8F4"
                  strokeWidth="1.8"
                >
                  <title>{region.label}</title>
                </circle>
              </g>
            );
          })}
        </svg>

        <div className="flex flex-wrap items-center justify-center gap-3 text-[11.5px] font-body text-on-surface-variant">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#7A6448]" />
            Low concern
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#B97D6E]" />
            Moderate
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#934D43]" />
            Elevated
          </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#ACA69C]" />
              Not enough image info
            </span>
          </div>
      </div>

      {/* Zone Selector Grid + Detailed Inspector */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {regions.map((reg) => {
            const isSelected = reg.region_id === active.region_id;
            return (
              <button
                key={reg.region_id}
                type="button"
                onClick={() => setSelectedId(reg.region_id)}
                className={`cursor-pointer rounded-xl border px-3 py-2 text-left transition-colors ${
                  isSelected
                    ? "border-[#292721] bg-[#292721] text-[#F5F1E8]"
                    : "border-[#C5A477]/50 bg-surface hover:bg-[#EDE5D8]/60 text-on-surface"
                }`}
              >
                <span className="block font-body text-[12.5px] font-medium truncate">
                  {reg.label}
                </span>
                <span
                  className={`font-label text-[10.5px] tabular-nums ${
                    isSelected ? "text-[#D8C2A0]" : "text-on-surface-variant"
                  }`}
                >
                  {reg.visible && reg.score !== null ? `${reg.score}/100` : "Not enough info"}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Region Details */}
        <div className="rounded-2xl bg-surface border border-[#C5A477]/55 p-5 flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-outline-variant/50">
            <div>
              <span className="font-label text-mono-xs uppercase text-[#7A6448] block">
                Region Assessment
              </span>
              <h3 className="font-display text-[24px] leading-tight text-on-surface">
                {active.label}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[#C5A477]/55 bg-surface px-2.5 py-1 font-label text-[10px] uppercase text-[#7A6448]">
                {inferRegionBasis(active)}
              </span>
              <span
                className={`rounded-full border px-3 py-1 font-label text-[10px] uppercase ${badgeTone(
                  active.concern_prominence
                )}`}
              >
                {active.visible
                  ? `Severity: ${resolveRegionSeverity(active)}`
                  : "Not assessable"}
              </span>
              {active.visible && active.score !== null && (
                <span className="rounded-full bg-[#292721] text-[#F5F1E8] px-3 py-1 font-label text-[10.5px] tabular-nums">
                  Score {active.score}/100 · {confidenceBandLabel(active.confidence)} ({Math.round(active.confidence * 100)}%)
                </span>
              )}
            </div>
          </div>

          {!active.visible ? (
            <p className="font-body text-body-md text-[#8E2A2A]">
              Not enough image information: {active.unavailable_reason || "Region is insufficiently visible, blurred, or obscured by shadows."}
            </p>
          ) : (
            <>
              {active.detected_concerns && active.detected_concerns.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {active.detected_concerns.map((concern) => (
                    <span
                      key={concern}
                      className="rounded-full bg-[#EDE5D8]/80 border border-[#C5A477]/50 px-2.5 py-0.5 font-body text-[12px] text-on-surface"
                    >
                      {concern}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                  Detected Observations
                </span>
                <ul className="flex flex-col gap-1">
                  {active.observations.map((obs) => (
                    <li
                      key={obs}
                      className="font-body text-body-md text-on-surface flex items-start gap-2"
                    >
                      <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#B97D6E] shrink-0" />
                      <span>{obs}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {isAdvanced && (
                <div className="flex flex-col gap-1">
                  <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                    Visual Evidence
                  </span>
                  <p className="font-body text-[13.5px] text-on-surface-variant">
                    {active.evidence}
                  </p>
                </div>
              )}

              <div className="flex flex-col gap-1">
                <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                  Suggested Region Care
                </span>
                <p className="font-body text-[13.5px] text-on-surface-variant">
                  {active.suggested_care}
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
