"use client";

import { useMemo, useRef, useState } from "react";
import { DownloadPdfButton } from "@/components/DownloadPdfButton";
import { GlowModal } from "@/components/GlowModal";
import {
  IconAlertTriangle,
  IconCheck,
  IconCheckCircle,
  IconChevronLeft,
  IconChevronRight,
  IconMoon,
  IconSend,
  IconSparkles,
  IconStar,
  IconSun,
  IconTrash2,
  IconX,
} from "@/components/pwa-app/GlowIcons";
import type { Phase1SkinReportPayload } from "@/components/SkinIntelligenceReport";
import type { GlowDialogState, SubscriptionPlan } from "@/data/glowai4u";
import {
  buildClientSkinComparison,
  type GlowScreenId,
} from "@/lib/appSections";
import type {
  DashboardAnalysisItem,
  DashboardPayload,
} from "@/lib/dashboardData";
import { downloadOfficialReportPdf } from "@/lib/pdfDownload";

interface GlowDashboardScreensProps {
  screen: GlowScreenId;
  dashboard: DashboardPayload;
  selectedReportId: string;
  onSelectReport: (id: string) => void;
  onNavigate: (screen: GlowScreenId) => void;
  onRefreshDashboard: () => Promise<DashboardPayload | null>;
  onToast: (message: string) => void;
}

interface ChatMessage {
  id: string;
  role: "user" | "edith";
  text: string;
}

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return iso;
  }
}

export function getPhotoPreviewFromItem(item: DashboardAnalysisItem | null): string | null {
  if (!item) return null;
  const stored = item.storedAnalysis;
  if (stored?.imageDataBase64 && stored?.imageMimeType) {
    return `data:${stored.imageMimeType};base64,${stored.imageDataBase64}`;
  }
  const adv = (item.advancedReport ?? {}) as Record<string, unknown>;
  const advPhoto = adv.photo_data_url ?? adv.imageDataUrl;
  if (typeof advPhoto === "string" && advPhoto.startsWith("data:image/")) {
    return advPhoto;
  }
  return null;
}

function getTodayRoutineStorageKey(userId: string): string {
  const isoDay = new Date().toISOString().slice(0, 10);
  return `glowai4u_routine_checks_v1:${userId}:${isoDay}`;
}

export function GlowDashboardScreens({
  screen,
  dashboard,
  selectedReportId,
  onSelectReport,
  onNavigate,
  onRefreshDashboard,
  onToast,
}: GlowDashboardScreensProps) {
  const user = dashboard.user;

  const skinAnalyses = useMemo(() => {
    return [...dashboard.history]
      .filter((a) => a.domain === "skin")
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [dashboard.history]);

  const scoredChronological = useMemo(() => {
    return [...skinAnalyses]
      .filter((a) => typeof a.overallScore === "number")
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }, [skinAnalyses]);

  const latestScan = skinAnalyses[0] ?? null;
  const previousScan = skinAnalyses[1] ?? null;
  const activeReportItem =
    skinAnalyses.find((s) => s.id === selectedReportId) ?? latestScan;

  // Report sub-tab (Screen 14: summary | profile | metrics | advice)
  const [reportTab, setReportTab] = useState<
    "summary" | "profile" | "metrics" | "advice"
  >("summary");
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Local daily AM/PM routine checklist state (Screen 15)
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.localStorage.getItem(getTodayRoutineStorageKey(user.id));
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });

  const toggleRoutineStep = (stepKey: string) => {
    setCheckedSteps((prev) => {
      const next = { ...prev, [stepKey]: !prev[stepKey] };
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            getTodayRoutineStorageKey(user.id),
            JSON.stringify(next)
          );
        } catch {
          // Ignore storage quota cleanly
        }
      }
      return next;
    });
  };

  // Progress comparison selectors (Screen 17)
  const [baselineId, setBaselineId] = useState<string>("");
  const [currentCompareId, setCurrentCompareId] = useState<string>("");

  const effectiveCurrentId =
    currentCompareId && skinAnalyses.some((s) => s.id === currentCompareId)
      ? currentCompareId
      : latestScan?.id ?? "";
  const effectiveBaselineId =
    baselineId && skinAnalyses.some((s) => s.id === baselineId)
      ? baselineId
      : previousScan?.id ?? latestScan?.id ?? "";

  const comparison = useMemo(() => {
    const base = skinAnalyses.find((s) => s.id === effectiveBaselineId);
    const curr = skinAnalyses.find((s) => s.id === effectiveCurrentId);
    if (!base || !curr || base.id === curr.id) return null;
    return buildClientSkinComparison(base, curr);
  }, [effectiveBaselineId, effectiveCurrentId, skinAnalyses]);

  // AI Assistant state (Screen 16 — EDITH)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => {
    const scoreNote =
      latestScan && typeof latestScan.overallScore === "number"
        ? ` Your latest scan scored ${Math.round(latestScan.overallScore)}/100.`
        : "";
    return [
      {
        id: "welcome",
        role: "edith",
        text: `Hi! I'm EDITH, your personal AI skincare assistant. I can help you understand your skin analysis, explain skincare ingredients and guide you towards a personalised skincare routine.${scoreNote}`,
      },
    ];
  });
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const chatMsgCounterRef = useRef(0);

  // Subscription state (Screen 18)
  const activePlans = useMemo(
    () => dashboard.availablePlans.filter((p) => p.isActive !== false),
    [dashboard.availablePlans]
  );
  const [selectedPlanId, setSelectedPlanId] = useState<string>(() => {
    const pop =
      dashboard.availablePlans.find((p) => p.highlighted) ??
      dashboard.availablePlans.find((p) => p.priceAmount > 0) ??
      dashboard.availablePlans[0];
    return pop?.id ?? "progress";
  });
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");
  const [glowDialog, setGlowDialog] = useState<GlowDialogState>(null);
  const [subActionBusy, setSubActionBusy] = useState(false);

  const handleDownloadPdf = async (item: DashboardAnalysisItem) => {
    setDownloadingPdf(true);
    try {
      await downloadOfficialReportPdf({
        reportId: item.id,
        domain: "skin",
        recoverySnapshot: item.storedAnalysis,
      });
      onToast("Official PDF report downloaded");
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Could not prepare PDF report right now."
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleDeleteScan = async (id: string) => {
    if (
      typeof window !== "undefined" &&
      !window.confirm("Delete this saved scan permanently from your account?")
    ) {
      return;
    }
    setDeletingId(id);
    try {
      const res = await fetch(`/api/analysis/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!res.ok) {
        const p = (await res.json().catch(() => ({}))) as { error?: string };
        onToast(p.error || "Unable to delete this analysis.");
        return;
      }
      await onRefreshDashboard();
      onToast("Analysis deleted");
    } catch {
      onToast("Network error while deleting analysis.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleSendChat = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || chatBusy) return;
    chatMsgCounterRef.current += 1;
    const msgSeq = chatMsgCounterRef.current;
    const userMsg: ChatMessage = {
      id: `chat-${msgSeq}-u`,
      role: "user",
      text: trimmed,
    };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setChatInput("");
    setChatBusy(true);

    try {
      const res = await fetch("/api/edith", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          message: trimmed,
          history: nextHistory
            .slice(-8)
            .map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reply?: string;
        error?: string;
      };
      const replyText =
        res.ok && data.reply
          ? data.reply
          : data.error ||
            "EDITH could not reach the AI assistant right now. Please try again in a moment.";
      setChatMessages((prev) => [
        ...prev,
        { id: `chat-${msgSeq}-a`, role: "edith", text: replyText },
      ]);
    } catch {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `chat-${msgSeq}-err`,
          role: "edith",
          text: "Network connection interrupted. Please retry your question.",
        },
      ]);
    } finally {
      setChatBusy(false);
    }
  };

  const handleSubscriptionAction = async (
    action: "cancel" | "reactivate" | "restore"
  ) => {
    setSubActionBusy(true);
    try {
      const res = await fetch("/api/subscription/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };
      await onRefreshDashboard();
      onToast(data.message || data.error || "Subscription updated.");
    } catch {
      onToast("Network error managing subscription.");
    } finally {
      setSubActionBusy(false);
    }
  };

  /* SCREEN 13 — SKIN DASHBOARD (HOME) */
  if (screen === 13) {
    const latestAdv = (latestScan?.advancedReport ??
      null) as (Partial<Phase1SkinReportPayload> & {
      product_compatibility?: {
        compatibility_summary?: string;
        conflicts?: string[];
      };
    }) | null;
    const dims = Array.isArray(latestAdv?.dimension_scores)
      ? latestAdv.dimension_scores.filter((d) => d.available && typeof d.score === "number")
      : [];
    const sortedDims = [...dims].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    const strongestDim = sortedDims[0] ?? null;
    const focusDim = sortedDims.length > 1 ? sortedDims[sortedDims.length - 1] : null;
    const iqScore = latestAdv?.quality_metrics?.image_quality_score;
    const latestScore =
      typeof latestScan?.overallScore === "number"
        ? Math.round(latestScan.overallScore)
        : null;
    const prevScore =
      typeof previousScan?.overallScore === "number"
        ? Math.round(previousScan.overallScore)
        : null;
    const scoreDelta =
      latestScore !== null && prevScore !== null ? latestScore - prevScore : null;
    const ringCircumference = 264;
    const ringOffset =
      latestScore !== null
        ? ringCircumference * (1 - Math.max(0, Math.min(100, latestScore)) / 100)
        : ringCircumference;
    const latestPhoto = getPhotoPreviewFromItem(latestScan);
    const firstName = user.name.split(" ")[0] || "Member";

    return (
      <section
        data-testid="glow-screen-13"
        className="flex flex-col min-h-full px-5 pt-6 pb-24 bg-[#FAF7F1]"
      >
        <div className="flex items-center justify-between mb-5">
          <div>
            <p className="text-[11px] font-semibold text-[#8D6E42] uppercase tracking-[0.14em]">
              {latestScan ? formatShortDate(latestScan.createdAt) : "Ready to Scan"}
            </p>
            <h1 className="font-glow-serif text-2xl font-semibold text-[#241F1A]">
              {firstName}&apos;s Skin Studio
            </h1>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(19)}
            aria-label="Open profile"
            className="cursor-pointer w-10 h-10 rounded-full bg-[#241F1A] border border-[#C5A477]/65 shadow-sm flex items-center justify-center"
          >
            <span className="font-glow-serif font-semibold text-sm text-[#E6C896]">
              {(user.name || user.email || "G").charAt(0).toUpperCase()}
            </span>
          </button>
        </div>

        {!latestScan ? (
          <div className="bg-white rounded-3xl p-6 shadow-[0_12px_34px_-14px_rgba(36,31,26,0.08)] border border-[#E6DEC8] flex flex-col gap-4 mb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="px-3 py-1 rounded-full bg-[#FBF6EC] border border-[#C5A477]/45 text-[#8D6E42] text-[11px] font-semibold">
                {user.concerns?.skinType || "Skin Profile Ready"}
              </span>
              <span className="text-[11px] font-medium text-[#6E6559]">
                {user.unlimitedAccess
                  ? "Unlimited Credits"
                  : `${user.basicCredits} Basic · ${user.advancedCredits} Adv.`}
              </span>
            </div>
            <div>
              <h2 className="font-glow-serif text-xl font-semibold text-[#241F1A]">
                Take your first GlowAi4U face scan
              </h2>
              <p className="text-xs text-[#6E6559] leading-relaxed mt-1">
                No fabricated demo scores here — capture a photo in even daylight to
                unlock your real Skin Index, 10 visible metrics, and morning/evening
                routine.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(9)}
              className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] text-[#FAF7F1] border border-[#C5A477]/45 text-xs font-semibold shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition"
            >
              Start Guided Skin Scan
            </button>
          </div>
        ) : (
          <>
            {/* Score Hero Card */}
            <div className="bg-white rounded-3xl p-5 shadow-[0_12px_34px_-14px_rgba(36,31,26,0.08)] border border-[#E6DEC8] mb-4">
              <div className="flex items-center gap-4">
                <div className="relative w-24 h-24 shrink-0">
                  <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      fill="none"
                      stroke="#ECE3D0"
                      strokeWidth="8"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      fill="none"
                      stroke="#9E7B42"
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      style={{
                        transition: "stroke-dashoffset 0.9s cubic-bezier(0.22, 1, 0.36, 1)",
                      }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-glow-serif text-3xl font-bold text-[#241F1A] leading-none">
                      {latestScore ?? "—"}
                    </span>
                    <span className="text-[10px] text-[#6E6559] font-medium">
                      {latestScore !== null ? "/100" : "Rated"}
                    </span>
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FBF6EC] border border-[#C5A477]/45 text-[#8D6E42] text-[11px] font-semibold">
                      {user.concerns?.skinType || latestScan.tier}
                    </span>
                    {scoreDelta !== null && (
                      <span
                        className={`text-[11px] font-semibold ${
                          scoreDelta >= 0 ? "text-[#437C63]" : "text-[#B86A3A]"
                        }`}
                      >
                        {scoreDelta >= 0 ? `↑ +${scoreDelta}` : `↓ ${scoreDelta}`} pts
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#6E6559] leading-relaxed line-clamp-3">
                    {latestScan.summary}
                  </p>
                  <p className="text-[10px] text-[#6E6559] mt-1.5 flex items-center gap-1">
                    <IconCheckCircle className="w-3 h-3 text-[#437C63]" />
                    <span>
                      Image quality:{" "}
                      {typeof iqScore === "number" ? `${iqScore}/100` : "Checked"}
                    </span>
                  </p>
                </div>
              </div>

              {latestPhoto && (
                <div className="mt-3 pt-3 border-t border-[#E6DEC8]/70 flex items-center gap-3">
                  <div className="w-14 h-16 rounded-xl overflow-hidden bg-[#FAF7F1] border border-[#E6DEC8] shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={latestPhoto}
                      alt="Submitted scan photograph"
                      className="w-full h-full object-contain object-center"
                    />
                  </div>
                  <div className="text-[11px] text-[#6E6559]">
                    <p className="font-semibold text-[#241F1A]">Submitted Photo</p>
                    <p>
                      Cosmetic AI estimate ·{" "}
                      {typeof latestScan.confidencePct === "number"
                        ? `${Math.round(latestScan.confidencePct)}% confidence`
                        : "Validated"}
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-4 pt-3.5 border-t border-[#E6DEC8]/70 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSelectReport(latestScan.id);
                    onNavigate(14);
                  }}
                  className="cursor-pointer flex-1 py-2.5 rounded-xl bg-[#241F1A] hover:bg-[#383028] text-[#FAF7F1] border border-[#C5A477]/45 text-xs font-semibold shadow-sm transition"
                >
                  Full Report
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(15)}
                  className="cursor-pointer flex-1 py-2.5 rounded-xl bg-[#FBF6EC] border border-[#C5A477]/45 text-[#8D6E42] text-xs font-semibold hover:border-[#9E7B42] transition"
                >
                  View Routine
                </button>
              </div>
            </div>

            {/* Strongest / Focus Area */}
            {(strongestDim || focusDim) && (
              <div className="grid grid-cols-2 gap-3 mb-4">
                <div className="bg-white rounded-2xl p-3.5 shadow-[0_8px_22px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8]">
                  <div className="flex items-center gap-1.5 text-[#437C63] text-[11px] font-semibold mb-1.5">
                    <IconStar />
                    <span>Strongest</span>
                  </div>
                  <p className="text-sm font-semibold text-[#241F1A] truncate">
                    {strongestDim?.label ?? "Surface clarity"}
                  </p>
                  <p className="text-[11px] text-[#6E6559] mt-0.5">
                    {strongestDim?.score !== null && strongestDim?.score !== undefined
                      ? `${strongestDim.score}/100 · ${strongestDim.status_label}`
                      : "Assessed"}
                  </p>
                </div>

                <div className="bg-white rounded-2xl p-3.5 shadow-[0_8px_22px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8]">
                  <div className="flex items-center gap-1.5 text-[#8D6E42] text-[11px] font-semibold mb-1.5">
                    <IconAlertTriangle />
                    <span>Focus Area</span>
                  </div>
                  <p className="text-sm font-semibold text-[#241F1A] truncate">
                    {focusDim?.label ?? "Daily protection"}
                  </p>
                  <p className="text-[11px] text-[#6E6559] mt-0.5">
                    {focusDim?.score !== null && focusDim?.score !== undefined
                      ? `${focusDim.score}/100 · Priority care`
                      : "Balanced baseline"}
                  </p>
                </div>
              </div>
            )}

            {/* Key Findings */}
            <div className="bg-white rounded-2xl p-4 shadow-[0_8px_22px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8] mb-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8D6E42] mb-3">
                Key findings
              </h3>
              <div className="space-y-2.5 text-xs">
                {(latestScan.detectedConcerns.length > 0
                  ? latestScan.detectedConcerns.slice(0, 3)
                  : latestScan.recommendations.slice(0, 3)
                ).map((item, idx) => (
                  <div key={item} className="flex items-start gap-2.5">
                    <span
                      className={`w-2 h-2 rounded-full mt-1 shrink-0 ${
                        idx === 0
                          ? "bg-[#437C63]"
                          : idx === 1
                            ? "bg-[#9E7B42]"
                            : "bg-[#B86A3A]"
                      }`}
                    />
                    <p className="text-[#241F1A]">{item}</p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Quick-Jump Actions Row (Routine + Ask EDITH) */}
        <div className="grid grid-cols-2 gap-2.5 mb-4">
          <button
            type="button"
            onClick={() => onNavigate(15)}
            className="cursor-pointer bg-white rounded-2xl p-3.5 border border-[#E6DEC8] shadow-sm text-left hover:border-[#C5A477] transition"
          >
            <div className="flex items-center gap-2 text-[#8D6E42] text-xs font-semibold mb-1">
              <IconSun className="w-4 h-4" />
              <span>Daily Ritual</span>
            </div>
            <p className="text-[11px] text-[#6E6559]">AM &amp; PM checklist</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate(16)}
            className="cursor-pointer bg-white rounded-2xl p-3.5 border border-[#E6DEC8] shadow-sm text-left hover:border-[#C5A477] transition"
          >
            <div className="flex items-center gap-2 text-[#8D6E42] text-xs font-semibold mb-1">
              <IconSparkles className="w-4 h-4" />
              <span>Ask EDITH</span>
            </div>
            <p className="text-[11px] text-[#6E6559]">Ingredient &amp; score coach</p>
          </button>
        </div>

        {/* Upgrade Banner (Signature Obsidian & Brushed Gold) */}
        <button
          type="button"
          onClick={() => onNavigate(18)}
          className="cursor-pointer w-full text-left bg-gradient-to-br from-[#241F1A] via-[#342C24] to-[#241F1A] text-[#FAF7F1] border border-[#C5A477]/55 rounded-2xl p-4 shadow-[0_14px_30px_-14px_rgba(36,31,26,0.45)] flex items-center justify-between"
        >
          <div>
            <p className="text-[10px] uppercase tracking-[0.16em] text-[#E6C896] font-semibold">
              GlowAi4U Pro
            </p>
            <p className="text-sm font-semibold mt-0.5">
              {user.unlimitedAccess
                ? "Unlimited Access Active · View Plans"
                : `${user.basicCredits} Basic · ${user.advancedCredits} Adv. Credits Remaining`}
            </p>
          </div>
          <IconChevronRight className="w-5 h-5 text-[#E6C896]" />
        </button>
      </section>
    );
  }

  /* SCREEN 14 — DETAILED SKIN REPORT (4 STRUCTURED TABS) */
  if (screen === 14) {
    const adv = (activeReportItem?.advancedReport ??
      null) as (Partial<Phase1SkinReportPayload> & {
      profile_vs_observed?: {
        distinction_note?: string;
        user_reported?: Record<string, unknown>;
        ai_observed?: Record<string, unknown>;
        alignment_insights?: string[];
      };
      product_compatibility?: {
        overall_status?: string;
        compatibility_summary?: string;
        conflicts?: string[];
      };
    }) | null;
    const dims = Array.isArray(adv?.dimension_scores) ? adv.dimension_scores : [];
    const userRep = adv?.profile_vs_observed?.user_reported ?? {};
    const alignmentInsights = adv?.profile_vs_observed?.alignment_insights ?? [];
    const photoUrl = getPhotoPreviewFromItem(activeReportItem);

    return (
      <section
        data-testid="glow-screen-14"
        className="flex flex-col min-h-full px-5 pt-6 pb-24 bg-[#FAF7F1]"
      >
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate(13)}
              aria-label="Back to dashboard"
              className="cursor-pointer w-9 h-9 rounded-full bg-white border border-[#E6DEC8] shadow-sm flex items-center justify-center text-[#241F1A]"
            >
              <IconChevronLeft />
            </button>
            <h1 className="font-glow-serif text-xl font-semibold text-[#241F1A]">
              Detailed Report
            </h1>
          </div>
          {activeReportItem?.hasPdfAccess && (
            <DownloadPdfButton
              loading={downloadingPdf}
              onClick={() => void handleDownloadPdf(activeReportItem)}
              label="PDF"
              loadingLabel="Saving..."
              className="min-w-[92px] h-[34px] text-xs px-3 border border-[#C5A477]/45"
            />
          )}
        </div>

        {!activeReportItem ? (
          <div className="bg-white rounded-3xl p-6 text-center shadow-[0_8px_24px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8]">
            <p className="text-xs text-[#6E6559] mb-4">
              Complete your first scan to inspect your detailed 4-part report.
            </p>
            <button
              type="button"
              onClick={() => onNavigate(11)}
              className="cursor-pointer px-5 py-2.5 rounded-xl bg-[#241F1A] text-[#FAF7F1] border border-[#C5A477]/45 text-xs font-semibold"
            >
              Start Scan
            </button>
          </div>
        ) : (
          <>
            {/* 4 Segmented Tabs: Summary | Profile | Metrics | Advice */}
            <div className="grid grid-cols-4 gap-1 bg-[#EFE9DD] border border-[#E6DEC8] p-1 rounded-2xl mb-4 text-[11px] font-semibold">
              {(["summary", "profile", "metrics", "advice"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setReportTab(t)}
                  className={`cursor-pointer py-2 rounded-xl capitalize transition ${
                    reportTab === t
                      ? "bg-[#241F1A] text-[#FAF7F1] shadow-sm"
                      : "text-[#6E6559] hover:text-[#241F1A]"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {reportTab === "summary" && (
              <div className="space-y-3" data-testid="glow-report-summary">
                {photoUrl && (
                  <div className="bg-white rounded-2xl p-3 shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border border-[#E6DEC8] flex items-center gap-3">
                    <div className="w-16 h-20 rounded-xl overflow-hidden bg-[#FAF7F1] border border-[#E6DEC8] shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photoUrl}
                        alt="Analysed photograph"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="text-xs text-[#6E6559]">
                      <p className="font-semibold text-[#241F1A]">
                        Submitted Scan ({activeReportItem.tier.toUpperCase()})
                      </p>
                      <p>{formatShortDate(activeReportItem.createdAt)}</p>
                    </div>
                  </div>
                )}

                <div className="bg-white rounded-2xl p-4 shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border border-[#E6DEC8]">
                  <h3 className="text-xs font-semibold text-[#8D6E42] uppercase tracking-wider mb-2">
                    Overview
                  </h3>
                  <p className="text-xs text-[#241F1A] leading-relaxed">
                    {activeReportItem.summary}
                  </p>
                </div>

                <div className="bg-white rounded-2xl p-4 shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border border-[#E6DEC8] flex items-center justify-between">
                  <div>
                    <p className="text-xs text-[#6E6559]">Estimated Skin Score</p>
                    <p className="font-glow-serif text-2xl font-bold text-[#241F1A]">
                      {typeof activeReportItem.overallScore === "number"
                        ? `${Math.round(activeReportItem.overallScore)} / 100`
                        : "Not enough visual info"}
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-[#E9F3EE] text-[#437C63] text-xs font-semibold">
                    {typeof activeReportItem.confidencePct === "number"
                      ? `${Math.round(activeReportItem.confidencePct)}% Confidence`
                      : "Validated"}
                  </span>
                </div>

                <p className="text-[11px] text-[#6E6559] px-1 leading-relaxed">
                  Cosmetic AI estimate based on visible facial image features only —
                  not a medical diagnosis.
                </p>
              </div>
            )}

            {reportTab === "profile" && (
              <div className="space-y-3" data-testid="glow-report-profile">
                <div className="bg-white rounded-2xl p-4 shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border border-[#E6DEC8] space-y-2.5 text-xs">
                  <div className="flex justify-between py-1.5 border-b border-[#E6DEC8]/60">
                    <span className="text-[#6E6559]">Self-Reported Skin Type</span>
                    <span className="font-semibold text-[#241F1A]">
                      {String(userRep.skin_type ?? user.concerns?.skinType ?? "Not set")}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#E6DEC8]/60">
                    <span className="text-[#6E6559]">Primary Goal</span>
                    <span className="font-semibold text-[#241F1A]">
                      {String(
                        userRep.primary_goal ?? user.concerns?.primaryGoal ?? "Not set"
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#E6DEC8]/60">
                    <span className="text-[#6E6559]">Image Quality</span>
                    <span className="font-semibold text-[#437C63]">
                      {typeof adv?.quality_metrics?.image_quality_score === "number"
                        ? `${adv.quality_metrics.image_quality_score}% (${adv.quality_metrics.quality_status || "Good"})`
                        : "Checked"}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <span className="text-[#6E6559]">Analysis Date</span>
                    <span className="font-semibold text-[#241F1A]">
                      {formatShortDate(activeReportItem.createdAt)}
                    </span>
                  </div>
                </div>

                {alignmentInsights.length > 0 && (
                  <div className="bg-white rounded-2xl p-4 shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border border-[#E6DEC8] space-y-1.5 text-xs">
                    <p className="font-semibold text-[#8D6E42]">
                      Self-Reported vs Image Reconciliation
                    </p>
                    {alignmentInsights.map((note) => (
                      <p key={note} className="text-[#6E6559] leading-relaxed">
                        • {note}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}

            {reportTab === "metrics" && (
              <div className="space-y-2.5" data-testid="glow-report-metrics">
                <div className="bg-white rounded-2xl p-4 shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border border-[#E6DEC8] space-y-3">
                  {dims.length === 0 ? (
                    <p className="text-xs text-[#6E6559]">
                      Metric-level telemetry was not recorded on this scan. Run a fresh
                      scan in good daylight to inspect all 10 skin metrics.
                    </p>
                  ) : (
                    dims.map((dim) => {
                      const avail = dim.available && typeof dim.score === "number";
                      const scoreVal = avail ? Math.round(dim.score!) : 0;
                      const barColor =
                        !avail
                          ? "#E6DEC8"
                          : scoreVal >= 78
                            ? "#437C63"
                            : scoreVal >= 66
                              ? "#9E7B42"
                              : "#B86A3A";
                      return (
                        <div key={dim.dimension_id}>
                          <div className="flex justify-between text-xs mb-1">
                            <span className="font-medium text-[#241F1A]">
                              {dim.label}
                            </span>
                            <span
                              className="font-semibold"
                              style={{ color: avail ? barColor : "#6E6559" }}
                            >
                              {avail ? scoreVal : "Not assessable"}
                            </span>
                          </div>
                          <div className="h-2 bg-[#F4EFE5] rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${avail ? scoreVal : 0}%`, backgroundColor: barColor }}
                            />
                          </div>
                          {dim.uncertainty_note && (
                            <p className="text-[10px] text-[#6E6559] mt-0.5">
                              {dim.uncertainty_note}
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
                <p className="text-[10px] text-[#6E6559] px-1">
                  Cosmetic AI estimates from one photograph; lighting can cause slight variance.
                </p>
              </div>
            )}

            {reportTab === "advice" && (
              <div className="space-y-3" data-testid="glow-report-advice">
                {adv?.product_compatibility?.compatibility_summary && (
                  <div className="bg-white rounded-2xl p-4 shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border border-[#E6DEC8] text-xs">
                    <h3 className="font-semibold text-[#8D6E42] mb-1">
                      Product Compatibility Check
                    </h3>
                    <p className="text-[#241F1A]">
                      {adv.product_compatibility.compatibility_summary}
                    </p>
                    {(adv.product_compatibility.conflicts ?? []).map((c) => (
                      <p key={c} className="text-[#8E4722] mt-1">
                        • {c}
                      </p>
                    ))}
                  </div>
                )}

                <div className="bg-white rounded-2xl p-4 shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border border-[#E6DEC8]">
                  <h3 className="text-xs font-semibold text-[#8D6E42] mb-2">
                    Priority Next Steps
                  </h3>
                  <ul className="space-y-2 text-xs text-[#241F1A] list-disc list-inside">
                    {(activeReportItem.recommendations.length > 0
                      ? activeReportItem.recommendations
                      : ["Maintain a gentle cleanser, calming moisturizer, and daily AM SPF 30–50+."]
                    ).map((rec) => (
                      <li key={rec}>{rec}</li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(15)}
                  className="cursor-pointer w-full py-3 rounded-2xl bg-[#241F1A] text-[#FAF7F1] border border-[#C5A477]/45 text-xs font-semibold shadow-sm"
                >
                  Open Full Routine
                </button>
              </div>
            )}
          </>
        )}
      </section>
    );
  }

  /* SCREEN 15 — PERSONALISED ROUTINE (WITH INTERACTIVE DAILY RITUAL CHECKBOXES) */
  if (screen === 15) {
    const adv = (latestScan?.advancedReport ??
      null) as Partial<Phase1SkinReportPayload> | null;
    const amSteps =
      adv?.recommendations?.morning_steps && adv.recommendations.morning_steps.length > 0
        ? adv.recommendations.morning_steps
        : [
            {
              step_number: 1,
              step_name: `Gentle Cleanser (${user.concerns?.skinType || "Balanced"} skin)`,
              category: "Cleanse",
              how_to_use: "Lukewarm wash",
            },
            {
              step_number: 2,
              step_name: "Calm Hydration & Barrier Lotion",
              category: "Moisturize",
              how_to_use: "Pea-sized layer",
            },
            {
              step_number: 3,
              step_name: "Broad-Spectrum SPF 30–50+",
              category: "Essential",
              how_to_use: "Daily AM protection",
            },
          ];
    const pmSteps =
      adv?.recommendations?.evening_steps && adv.recommendations.evening_steps.length > 0
        ? adv.recommendations.evening_steps
        : [
            {
              step_number: 1,
              step_name: "Evening Gentle Cleanser",
              category: "Cleanse",
              how_to_use: "Removes SPF",
            },
            {
              step_number: 2,
              step_name: "Barrier Recovery Moisturizer",
              category: "Barrier",
              how_to_use: "Daily PM seal",
            },
          ];
    const ingredients = adv?.ingredient_guidance ?? [];
    const recommendedIngs = ingredients
      .filter((i) => !i.avoid_due_to_sensitivity)
      .slice(0, 4)
      .map((i) => i.name.split(" (")[0]);
    const avoidIngs = adv?.skin_consultation?.cautious_ingredients ?? [
      "Harsh physical scrubs, unbuffered active stacking, skipping morning SPF.",
    ];

    const amCompletedCount = amSteps.filter(
      (s) => checkedSteps[`am-${s.step_number}`]
    ).length;
    const pmCompletedCount = pmSteps.filter(
      (s) => checkedSteps[`pm-${s.step_number}`]
    ).length;

    return (
      <section
        data-testid="glow-screen-15"
        className="flex flex-col min-h-full px-5 pt-6 pb-24 bg-[#FAF7F1]"
      >
        <div className="flex items-center justify-between mb-5">
          <div>
            <p className="text-[11px] font-semibold text-[#8D6E42] uppercase tracking-[0.14em]">
              Daily Ritual
            </p>
            <h1 className="font-glow-serif text-2xl font-semibold text-[#241F1A]">
              Your Routine
            </h1>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(14)}
            className="cursor-pointer px-3.5 py-1.5 rounded-full bg-white border border-[#E6DEC8] shadow-sm text-xs font-semibold text-[#8D6E42] hover:border-[#C5A477] transition"
          >
            Report
          </button>
        </div>

        <div className="bg-white rounded-3xl p-4 shadow-[0_8px_24px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8] mb-3.5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#FBF6EC] border border-[#C5A477]/45 text-[#8D6E42] flex items-center justify-center">
                <IconSun />
              </div>
              <h3 className="text-sm font-semibold text-[#241F1A]">Morning Routine</h3>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#F4EFE5] text-[10px] font-semibold text-[#8D6E42]">
              {amCompletedCount}/{amSteps.length} done
            </span>
          </div>
          <div className="space-y-2 text-xs">
            {amSteps.map((s) => {
              const key = `am-${s.step_number}`;
              const done = Boolean(checkedSteps[key]);
              return (
                <button
                  key={s.step_number}
                  type="button"
                  onClick={() => toggleRoutineStep(key)}
                  className={`cursor-pointer w-full text-left p-3 rounded-xl flex items-start gap-3 transition border ${
                    done
                      ? "bg-[#E9F3EE]/55 border-[#437C63]/35"
                      : "bg-[#FAF7F1] border-[#E6DEC8]/60 hover:border-[#C5A477]"
                  }`}
                >
                  <span
                    className={`mt-0.5 w-5 h-5 rounded-full shrink-0 flex items-center justify-center transition ${
                      done
                        ? "bg-[#437C63] text-white"
                        : "border border-[#C5A477] bg-white"
                    }`}
                  >
                    {done && <IconCheck className="w-3 h-3" />}
                  </span>
                  <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <div className="flex justify-between items-center gap-2">
                      <span
                        className={`font-semibold ${
                          done ? "line-through text-[#6E6559]" : "text-[#241F1A]"
                        }`}
                      >
                        {s.step_number}. {s.step_name}
                      </span>
                      <span className="text-[11px] text-[#8D6E42] font-semibold shrink-0">
                        {s.category}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#6E6559]">{s.how_to_use}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-3xl p-4 shadow-[0_8px_24px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8] mb-3.5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#241F1A] text-[#E6C896] flex items-center justify-center">
                <IconMoon />
              </div>
              <h3 className="text-sm font-semibold text-[#241F1A]">Evening Routine</h3>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#F4EFE5] text-[10px] font-semibold text-[#8D6E42]">
              {pmCompletedCount}/{pmSteps.length} done
            </span>
          </div>
          <div className="space-y-2 text-xs">
            {pmSteps.map((s) => {
              const key = `pm-${s.step_number}`;
              const done = Boolean(checkedSteps[key]);
              return (
                <button
                  key={s.step_number}
                  type="button"
                  onClick={() => toggleRoutineStep(key)}
                  className={`cursor-pointer w-full text-left p-3 rounded-xl flex items-start gap-3 transition border ${
                    done
                      ? "bg-[#E9F3EE]/55 border-[#437C63]/35"
                      : "bg-[#FAF7F1] border-[#E6DEC8]/60 hover:border-[#C5A477]"
                  }`}
                >
                  <span
                    className={`mt-0.5 w-5 h-5 rounded-full shrink-0 flex items-center justify-center transition ${
                      done
                        ? "bg-[#437C63] text-white"
                        : "border border-[#C5A477] bg-white"
                    }`}
                  >
                    {done && <IconCheck className="w-3 h-3" />}
                  </span>
                  <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <div className="flex justify-between items-center gap-2">
                      <span
                        className={`font-semibold ${
                          done ? "line-through text-[#6E6559]" : "text-[#241F1A]"
                        }`}
                      >
                        {s.step_number}. {s.step_name}
                      </span>
                      <span className="text-[11px] text-[#6E6559] shrink-0">
                        {s.category}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#6E6559]">{s.how_to_use}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="bg-white rounded-2xl p-3.5 shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border border-[#E6DEC8]">
            <p className="font-semibold text-[#437C63] mb-1.5">Key Ingredients</p>
            <p className="text-[#6E6559] leading-relaxed">
              {recommendedIngs.length > 0
                ? recommendedIngs.join(", ")
                : "Niacinamide, Hyaluronic Acid, Ceramides, Broad-spectrum UV filters."}
            </p>
          </div>
          <div className="bg-white rounded-2xl p-3.5 shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border border-[#E6DEC8]">
            <p className="font-semibold text-[#8E4722] mb-1.5">Precautions</p>
            <p className="text-[#6E6559] leading-relaxed">{avoidIngs[0]}</p>
          </div>
        </div>
      </section>
    );
  }

  /* SCREEN 16 — EDITH AI ASSISTANT (REAL GEMINI REPORT-AWARE CHAT) */
  if (screen === 16) {
    return (
      <section
        data-testid="glow-screen-16"
        className="flex flex-col min-h-full px-5 pt-6 pb-24 bg-[#FAF7F1]"
      >
        <div className="flex items-center gap-3 mb-4 pb-3 border-b border-[#E6DEC8]">
          <div className="w-10 h-10 rounded-full bg-[#241F1A] border border-[#C5A477] text-[#E6C896] flex items-center justify-center shadow-sm shrink-0">
            <IconSparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-glow-serif text-xl font-semibold text-[#241F1A] leading-tight">
              EDITH
            </h1>
            <p className="text-[11px] text-[#8D6E42] font-medium">
              Personal AI Skincare Coach · Powered by Gemini
            </p>
          </div>
        </div>

        <div
          data-testid="glow-chat-messages"
          className="flex-1 space-y-3 overflow-y-auto no-scrollbar mb-3"
        >
          {chatMessages.map((m) => (
            <div
              key={m.id}
              className={`rounded-2xl p-3.5 text-xs leading-relaxed ${
                m.role === "user"
                  ? "ml-auto bg-[#241F1A] text-[#FAF7F1] border border-[#C5A477]/40 rounded-tr-sm max-w-[82%] shadow-sm"
                  : "bg-white text-[#241F1A] border border-[#E6DEC8] rounded-tl-sm max-w-[88%] shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)]"
              }`}
            >
              {m.role === "edith" && (
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#8D6E42] mb-1">
                  EDITH
                </span>
              )}
              {m.text}
            </div>
          ))}
          {chatBusy && (
            <div className="bg-white border border-[#E6DEC8] rounded-2xl rounded-tl-sm p-3.5 text-xs text-[#6E6559] max-w-[65%] shadow-sm">
              EDITH is thinking…
            </div>
          )}
        </div>

        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2.5">
          {[
            "Explain my latest skin score",
            "What helps uneven tone?",
            "Is niacinamide right for my profile?",
          ].map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={chatBusy}
              onClick={() => void handleSendChat(prompt)}
              className="cursor-pointer shrink-0 px-3 py-1.5 rounded-full bg-white border border-[#E6DEC8] hover:border-[#C5A477] text-[11px] font-medium text-[#241F1A] shadow-sm transition"
            >
              {prompt}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSendChat(chatInput);
          }}
          className="flex items-center gap-2 bg-white rounded-2xl p-2 shadow-[0_8px_22px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8]"
        >
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Ask about your report or ingredients..."
            className="flex-1 px-2 text-xs outline-none bg-transparent text-[#241F1A]"
          />
          <button
            type="submit"
            disabled={chatBusy || !chatInput.trim()}
            aria-label="Send question"
            className="cursor-pointer w-9 h-9 rounded-xl bg-[#241F1A] text-[#E6C896] border border-[#C5A477]/45 flex items-center justify-center shrink-0 disabled:opacity-50"
          >
            <IconSend />
          </button>
        </form>
      </section>
    );
  }

  /* SCREEN 17 — SKIN PROGRESS & HISTORY */
  if (screen === 17) {
    return (
      <section
        data-testid="glow-screen-17"
        className="flex flex-col min-h-full px-5 pt-6 pb-24 bg-[#FAF7F1]"
      >
        <div className="flex items-center justify-between mb-5">
          <div>
            <p className="text-[11px] font-semibold text-[#8D6E42] uppercase tracking-[0.14em]">
              History
            </p>
            <h1 className="font-glow-serif text-2xl font-semibold text-[#241F1A]">
              Skin Progress
            </h1>
          </div>
          {comparison && comparison.overallDelta !== null && (
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold ${
                comparison.overallDelta >= 0
                  ? "bg-[#E9F3EE] text-[#437C63]"
                  : "bg-[#FBF6EC] border border-[#C5A477]/50 text-[#8D6E42]"
              }`}
            >
              {comparison.overallDelta >= 0
                ? `+${comparison.overallDelta}`
                : comparison.overallDelta}{" "}
              pts
            </span>
          )}
        </div>

        {/* SVG Trend Chart */}
        <div className="bg-white rounded-3xl p-4 shadow-[0_10px_28px_-14px_rgba(36,31,26,0.08)] border border-[#E6DEC8] mb-4">
          <div className="flex justify-between items-center mb-3">
            <span className="text-xs font-semibold text-[#241F1A]">Score Trend</span>
            <span className="text-[11px] text-[#6E6559]">
              {scoredChronological.length} scored scan
              {scoredChronological.length === 1 ? "" : "s"}
            </span>
          </div>
          {scoredChronological.length >= 2 ? (
            <svg viewBox="0 0 280 110" className="w-full h-28 overflow-visible">
              <line x1="20" y1="20" x2="260" y2="20" stroke="#E6DEC8" strokeDasharray="3 3" />
              <line x1="20" y1="55" x2="260" y2="55" stroke="#E6DEC8" strokeDasharray="3 3" />
              <line x1="20" y1="90" x2="260" y2="90" stroke="#E6DEC8" />
              {(() => {
                const pts = scoredChronological.map((s, idx, arr) => {
                  const x = 30 + (idx / Math.max(1, arr.length - 1)) * 220;
                  const val = Math.max(0, Math.min(100, s.overallScore ?? 0));
                  const y = 90 - (val / 100) * 70;
                  return { x, y, val: Math.round(val), id: s.id };
                });
                return (
                  <>
                    <polyline
                      points={pts.map((p) => `${p.x},${p.y}`).join(" ")}
                      fill="none"
                      stroke="#9E7B42"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {pts.map((p, idx) => (
                      <g key={p.id}>
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={idx === pts.length - 1 ? 5 : 4}
                          fill={idx === pts.length - 1 ? "#241F1A" : "#FFFFFF"}
                          stroke="#9E7B42"
                          strokeWidth="2"
                        />
                        <text
                          x={p.x}
                          y={p.y - 8}
                          textAnchor="middle"
                          fontSize="9"
                          fill="#241F1A"
                        >
                          {p.val}
                        </text>
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
          ) : (
            <p className="text-xs text-[#6E6559] py-3">
              Complete at least 2 scored skin scans to chart your real score progression.
            </p>
          )}
        </div>

        {/* Comparison Card */}
        {skinAnalyses.length >= 2 && (
          <div className="bg-white rounded-2xl p-4 shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border border-[#E6DEC8] mb-4 space-y-3">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-[#241F1A]">Previous vs Current</span>
              <span className="text-[#8D6E42] font-semibold">Compare</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <select
                aria-label="Baseline scan"
                value={effectiveBaselineId}
                onChange={(e) => setBaselineId(e.target.value)}
                className="rounded-xl bg-[#FAF7F1] border border-[#E6DEC8] px-2.5 py-2 text-[11px] font-medium text-[#241F1A]"
              >
                {skinAnalyses.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatShortDate(s.createdAt)} ·{" "}
                    {typeof s.overallScore === "number"
                      ? Math.round(s.overallScore)
                      : s.tier}
                  </option>
                ))}
              </select>
              <select
                aria-label="Current scan"
                value={effectiveCurrentId}
                onChange={(e) => setCurrentCompareId(e.target.value)}
                className="rounded-xl bg-[#FBF6EC] border border-[#C5A477]/55 px-2.5 py-2 text-[11px] font-medium text-[#8D6E42]"
              >
                {skinAnalyses.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatShortDate(s.createdAt)} ·{" "}
                    {typeof s.overallScore === "number"
                      ? Math.round(s.overallScore)
                      : s.tier}
                  </option>
                ))}
              </select>
            </div>
            {comparison && (
              <p className="text-[11px] text-[#6E6559]">
                {comparison.comparabilityNote}
              </p>
            )}
          </div>
        )}

        {/* Saved Scan List */}
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-[#8D6E42] uppercase tracking-wider px-1">
            Saved Scans ({skinAnalyses.length})
          </p>
          {skinAnalyses.length === 0 ? (
            <div className="bg-white rounded-2xl p-4 border border-[#E6DEC8] text-xs text-[#6E6559]">
              No scans saved yet. Tap the center Analyse button below to run your
              first scan.
            </div>
          ) : (
            skinAnalyses.map((item) => (
              <div
                key={item.id}
                className="bg-white rounded-2xl p-3.5 shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border border-[#E6DEC8] flex items-center justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectReport(item.id);
                    onNavigate(14);
                  }}
                  className="cursor-pointer flex-1 text-left min-w-0"
                >
                  <p className="text-xs font-semibold text-[#241F1A]">
                    {formatShortDate(item.createdAt)} · {item.tier.toUpperCase()}
                  </p>
                  <p className="text-[11px] text-[#6E6559] truncate">
                    {item.summary}
                  </p>
                </button>
                <span className="font-glow-serif text-lg font-bold text-[#8D6E42] shrink-0">
                  {typeof item.overallScore === "number"
                    ? Math.round(item.overallScore)
                    : "View"}
                </span>
                <button
                  type="button"
                  disabled={deletingId === item.id}
                  aria-label="Delete scan"
                  onClick={() => void handleDeleteScan(item.id)}
                  className="cursor-pointer p-1.5 rounded-lg text-[#6E6559] hover:text-[#8E4722] disabled:opacity-40"
                >
                  <IconTrash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>
    );
  }

  /* SCREEN 18 — SUBSCRIPTION SELECTION (DYNAMIC PRICING FROM SERVER CATALOG) */
  const paidOrUpgradePlans = activePlans.filter((p) => p.priceAmount > 0);
  const displayedPlans: SubscriptionPlan[] = (
    paidOrUpgradePlans.length > 0 ? paidOrUpgradePlans : activePlans
  ).map((p) => {
    const useYearly =
      billingCycle === "yearly" &&
      p.yearlyPriceInr !== null &&
      p.yearlyPriceInr !== undefined;
    const priceAmt = useYearly
      ? Number(p.yearlyPriceInr)
      : p.monthlyPriceInr ?? p.priceAmount;
    const period = priceAmt === 0 ? null : useYearly ? "/yr" : "/mo";
    return {
      ...p,
      priceAmount: priceAmt,
      pricePeriod: period,
      price: period ? `₹${priceAmt}${period}` : `₹${priceAmt}`,
    };
  });
  const selectedPlan =
    displayedPlans.find((p) => p.id === selectedPlanId) ?? displayedPlans[0];
  const supportsYearly = activePlans.some((p) => p.yearlyPriceInr != null);
  const agreedSub = dashboard.agreedSubscription;

  return (
    <section
      data-testid="glow-screen-18"
      className="flex flex-col min-h-full px-5 pt-6 pb-10 bg-gradient-to-b from-[#F4EDE0]/75 via-[#FAF7F1] to-[#FAF7F1]"
    >
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={() => onNavigate(13)}
          aria-label="Close plans"
          className="cursor-pointer w-9 h-9 rounded-full bg-white border border-[#E6DEC8] shadow-sm flex items-center justify-center text-[#241F1A]"
        >
          <IconX />
        </button>
        <span className="px-3.5 py-1 rounded-full bg-[#241F1A] text-[#E6C896] border border-[#C5A477]/50 text-[10px] font-bold uppercase tracking-[0.14em]">
          GlowAi4U Pro
        </span>
        <div className="w-9" />
      </div>

      <div className="text-center mb-4">
        <h2 className="font-glow-serif text-2xl font-semibold text-[#241F1A]">
          Choose your plan
        </h2>
        <p className="text-xs text-[#6E6559] mt-1">
          Live plans &amp; entitlements loaded securely from the database catalog.
        </p>
      </div>

      {supportsYearly && (
        <div className="flex justify-center mb-3">
          <div className="inline-flex rounded-full bg-white p-1 border border-[#E6DEC8]">
            {(["monthly", "yearly"] as const).map((cycle) => (
              <button
                key={cycle}
                type="button"
                onClick={() => setBillingCycle(cycle)}
                className={`cursor-pointer rounded-full px-3.5 py-1 text-[11px] font-semibold capitalize transition ${
                  billingCycle === cycle
                    ? "bg-[#241F1A] text-[#FAF7F1]"
                    : "text-[#6E6559]"
                }`}
              >
                {cycle}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-3 flex-1">
        {displayedPlans.map((plan) => {
          const isSelected = selectedPlan?.id === plan.id;
          return (
            <div
              key={plan.id}
              onClick={() => setSelectedPlanId(plan.id)}
              className={`cursor-pointer rounded-2xl p-4 border-2 transition relative ${
                isSelected
                  ? "bg-[#FBF6EC] border-[#B69156] shadow-[0_12px_28px_-12px_rgba(36,31,26,0.12)]"
                  : "bg-white border-[#E6DEC8] shadow-[0_6px_18px_-10px_rgba(36,31,26,0.06)] hover:border-[#C5A477]"
              }`}
            >
              {plan.highlighted && (
                <span className="absolute -top-2.5 right-4 px-2.5 py-0.5 rounded-full bg-[#241F1A] text-[#E6C896] border border-[#C5A477]/55 text-[10px] font-bold">
                  {plan.badge || "Popular"}
                </span>
              )}
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#241F1A]">{plan.name}</p>
                  <p className="text-[11px] text-[#6E6559] mt-0.5">
                    {plan.description}
                  </p>
                </div>
                <p
                  className={`font-glow-serif text-2xl font-bold shrink-0 ${
                    isSelected ? "text-[#8D6E42]" : "text-[#241F1A]"
                  }`}
                >
                  ₹{plan.priceAmount}
                </p>
              </div>
              {plan.features.length > 0 && (
                <p className="text-[11px] text-[#6E6559] mt-2 pt-2 border-t border-[#E6DEC8]/70">
                  {plan.features.slice(0, 3).join(" · ")}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {agreedSub && (
        <div className="mt-4 bg-white rounded-2xl p-3.5 text-xs border border-[#E6DEC8] flex flex-col gap-2">
          <div className="flex justify-between">
            <span className="font-semibold text-[#241F1A]">
              Current Subscription: {agreedSub.planId.toUpperCase()} ({agreedSub.status})
            </span>
            <button
              type="button"
              disabled={subActionBusy}
              onClick={() =>
                void handleSubscriptionAction(
                  agreedSub.cancelAtPeriodEnd ? "reactivate" : "cancel"
                )
              }
              className="cursor-pointer font-semibold text-[#8D6E42] hover:underline disabled:opacity-50"
            >
              {agreedSub.cancelAtPeriodEnd ? "Reactivate Renewal" : "Cancel Renewal"}
            </button>
          </div>
          {agreedSub.currentPeriodEnd && (
            <p className="text-[11px] text-[#6E6559]">
              Period end: {formatShortDate(agreedSub.currentPeriodEnd)}
            </p>
          )}
        </div>
      )}

      <div className="pt-5 space-y-2.5">
        {selectedPlan && (
          <button
            type="button"
            onClick={() =>
              setGlowDialog({ type: "plan", plan: selectedPlan, billingCycle })
            }
            className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition"
          >
            Continue with {selectedPlan.price}
          </button>
        )}

        <div className="flex items-center justify-center gap-3 text-[11px] text-[#6E6559]">
          <button
            type="button"
            disabled={subActionBusy}
            onClick={() => void handleSubscriptionAction("restore")}
            className="cursor-pointer hover:text-[#8D6E42]"
          >
            Restore Purchase
          </button>
          <span>•</span>
          <span>Server-validated INR pricing</span>
        </div>
      </div>

      {glowDialog && (
        <GlowModal
          dialog={glowDialog}
          onClose={() => {
            setGlowDialog(null);
            void onRefreshDashboard();
          }}
        />
      )}
    </section>
  );
}
