"use client";

import { useMemo, useRef, useState } from "react";
import { AlbaModal } from "@/components/AlbaModal";
import { DownloadPdfButton } from "@/components/DownloadPdfButton";
import {
  IconAlertTriangle,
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
import type { AlbaDialogState, SubscriptionPlan } from "@/data/alba";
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
  role: "user" | "aria";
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

  // AI Assistant state (Screen 16 — Glow Ai)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => {
    const scoreNote =
      latestScan && typeof latestScan.overallScore === "number"
        ? ` Your latest scan scored ${Math.round(latestScan.overallScore)}/100.`
        : "";
    return [
      {
        id: "welcome",
        role: "aria",
        text: `Hi! I'm Glow Ai, your personal AI skincare assistant. I can help you understand your skin analysis, explain skincare ingredients and guide you towards a personalised skincare routine.${scoreNote}`,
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
    const pop = dashboard.availablePlans.find((p) => p.highlighted) ??
      dashboard.availablePlans.find((p) => p.priceAmount > 0) ??
      dashboard.availablePlans[0];
    return pop?.id ?? "progress";
  });
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");
  const [albaDialog, setAlbaDialog] = useState<AlbaDialogState>(null);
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
      const res = await fetch("/api/aria", {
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
            "Glow Ai could not reach the AI assistant right now. Please try again in a moment.";
      setChatMessages((prev) => [
        ...prev,
        { id: `chat-${msgSeq}-a`, role: "aria", text: replyText },
      ]);
    } catch {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `chat-${msgSeq}-err`,
          role: "aria",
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

    return (
      <section
        data-testid="glow-screen-13"
        className="flex flex-col min-h-full px-5 pt-6 pb-24 bg-[#FAF6F0]"
      >
        <div className="flex items-center justify-between mb-5">
          <div>
            <p className="text-[11px] font-medium text-[#6E655F] uppercase tracking-wider">
              {latestScan ? formatShortDate(latestScan.createdAt) : "Ready to Scan"}
            </p>
            <h1 className="font-glow-serif text-2xl font-semibold text-[#1C1A17]">
              Skin Dashboard
            </h1>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(19)}
            aria-label="Open profile"
            className="cursor-pointer w-10 h-10 rounded-full bg-white shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-center border border-[#EDE5DC]"
          >
            <span className="font-glow-serif font-semibold text-sm text-[#D95D39]">
              {(user.name || user.email || "G").charAt(0).toUpperCase()}
            </span>
          </button>
        </div>

        {!latestScan ? (
          <div className="bg-white rounded-3xl p-6 shadow-[0_8px_30px_-6px_rgba(28,26,23,0.05)] border border-[#EDE5DC] flex flex-col gap-4 mb-4">
            <div className="flex items-center justify-between">
              <span className="px-3 py-1 rounded-full bg-[#FDECE5] text-[#D95D39] text-[11px] font-semibold">
                {user.concerns?.skinType || "Skin Profile Ready"}
              </span>
              <span className="text-[11px] font-medium text-[#6E655F]">
                {user.unlimitedAccess
                  ? "Unlimited Credits"
                  : `${user.basicCredits} Basic · ${user.advancedCredits} Adv.`}
              </span>
            </div>
            <div>
              <h2 className="font-glow-serif text-xl font-semibold text-[#1C1A17]">
                Take your first GlowAi4U face scan
              </h2>
              <p className="text-xs text-[#6E655F] leading-relaxed mt-1">
                No fabricated demo scores here — capture a photo in even daylight to
                unlock your real Skin Index, 10 visible metrics, and morning/evening
                routine.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(9)}
              className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#D95D39] hover:bg-[#C04B2B] text-white text-xs font-semibold shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)]"
            >
              Start Guided Skin Scan
            </button>
          </div>
        ) : (
          <>
            {/* Score Hero Card */}
            <div className="bg-white rounded-3xl p-5 shadow-[0_8px_30px_-6px_rgba(28,26,23,0.05)] mb-4">
              <div className="flex items-center gap-4">
                <div className="relative w-24 h-24 shrink-0">
                  <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      fill="none"
                      stroke="#FDECE5"
                      strokeWidth="8"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      fill="none"
                      stroke="#D95D39"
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
                    <span className="font-glow-serif text-3xl font-bold text-[#1C1A17] leading-none">
                      {latestScore ?? "—"}
                    </span>
                    <span className="text-[10px] text-[#6E655F] font-medium">
                      {latestScore !== null ? "/100" : "Rated"}
                    </span>
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FDECE5] text-[#D95D39] text-[11px] font-semibold">
                      {user.concerns?.skinType || latestScan.tier}
                    </span>
                    {scoreDelta !== null && (
                      <span
                        className={`text-[11px] font-semibold ${
                          scoreDelta >= 0 ? "text-[#4A8C6F]" : "text-[#E07A5F]"
                        }`}
                      >
                        {scoreDelta >= 0 ? `↑ +${scoreDelta}` : `↓ ${scoreDelta}`} pts
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#6E655F] leading-relaxed line-clamp-3">
                    {latestScan.summary}
                  </p>
                  <p className="text-[10px] text-[#6E655F] mt-1.5 flex items-center gap-1">
                    <IconCheckCircle className="w-3 h-3 text-[#4A8C6F]" />
                    <span>
                      Image quality:{" "}
                      {typeof iqScore === "number" ? `${iqScore}/100` : "Checked"}
                    </span>
                  </p>
                </div>
              </div>

              {latestPhoto && (
                <div className="mt-3 pt-3 border-t border-[#EDE5DC]/60 flex items-center gap-3">
                  <div className="w-14 h-16 rounded-xl overflow-hidden bg-[#FAF6F0] border border-[#EDE5DC] shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={latestPhoto}
                      alt="Submitted scan photograph"
                      className="w-full h-full object-contain object-center"
                    />
                  </div>
                  <div className="text-[11px] text-[#6E655F]">
                    <p className="font-semibold text-[#1C1A17]">Submitted Photo</p>
                    <p>
                      Cosmetic AI estimate ·{" "}
                      {typeof latestScan.confidencePct === "number"
                        ? `${Math.round(latestScan.confidencePct)}% confidence`
                        : "Validated"}
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-4 pt-3.5 border-t border-[#EDE5DC]/60 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSelectReport(latestScan.id);
                    onNavigate(14);
                  }}
                  className="cursor-pointer flex-1 py-2.5 rounded-xl bg-[#D95D39] text-white text-xs font-semibold shadow-sm"
                >
                  Full Report
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(15)}
                  className="cursor-pointer flex-1 py-2.5 rounded-xl bg-[#FDECE5] text-[#D95D39] text-xs font-semibold"
                >
                  View Routine
                </button>
              </div>
            </div>

            {/* Strongest / Focus Area */}
            {(strongestDim || focusDim) && (
              <div className="grid grid-cols-2 gap-3 mb-4">
                <div className="bg-white rounded-2xl p-3.5 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]">
                  <div className="flex items-center gap-1.5 text-[#4A8C6F] text-[11px] font-semibold mb-1.5">
                    <IconStar />
                    <span>Strongest</span>
                  </div>
                  <p className="text-sm font-semibold text-[#1C1A17] truncate">
                    {strongestDim?.label ?? "Surface clarity"}
                  </p>
                  <p className="text-[11px] text-[#6E655F] mt-0.5">
                    {strongestDim?.score !== null && strongestDim?.score !== undefined
                      ? `${strongestDim.score}/100 · ${strongestDim.status_label}`
                      : "Assessed"}
                  </p>
                </div>

                <div className="bg-white rounded-2xl p-3.5 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]">
                  <div className="flex items-center gap-1.5 text-[#E07A5F] text-[11px] font-semibold mb-1.5">
                    <IconAlertTriangle />
                    <span>Focus Area</span>
                  </div>
                  <p className="text-sm font-semibold text-[#1C1A17] truncate">
                    {focusDim?.label ?? "Daily protection"}
                  </p>
                  <p className="text-[11px] text-[#6E655F] mt-0.5">
                    {focusDim?.score !== null && focusDim?.score !== undefined
                      ? `${focusDim.score}/100 · Priority care`
                      : "Balanced baseline"}
                  </p>
                </div>
              </div>
            )}

            {/* Key Findings */}
            <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] mb-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E655F] mb-3">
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
                          ? "bg-[#4A8C6F]"
                          : idx === 1
                            ? "bg-[#D95D39]"
                            : "bg-[#E07A5F]"
                      }`}
                    />
                    <p className="text-[#1C1A17]">{item}</p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Upgrade Banner */}
        <button
          type="button"
          onClick={() => onNavigate(18)}
          className="cursor-pointer w-full text-left bg-gradient-to-r from-[#D95D39] to-[#E57A54] text-white rounded-2xl p-4 shadow-[0_8px_30px_-6px_rgba(28,26,23,0.05)] flex items-center justify-between"
        >
          <div>
            <p className="text-[11px] uppercase tracking-wider opacity-85 font-semibold">
              GlowAi4U Pro
            </p>
            <p className="text-sm font-semibold mt-0.5">
              {user.unlimitedAccess
                ? "Unlimited Access Active · View Plans"
                : `${user.basicCredits} Basic · ${user.advancedCredits} Adv. Credits Remaining`}
            </p>
          </div>
          <IconChevronRight className="w-5 h-5 opacity-90" />
        </button>
      </section>
    );
  }

  /* SCREEN 14 — DETAILED SKIN REPORT (4 PROTOTYPE TABS) */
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
        className="flex flex-col min-h-full px-5 pt-6 pb-24 bg-[#FAF6F0]"
      >
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate(13)}
              aria-label="Back to dashboard"
              className="cursor-pointer w-9 h-9 rounded-full bg-white shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-center text-[#1C1A17]"
            >
              <IconChevronLeft />
            </button>
            <h1 className="font-glow-serif text-xl font-semibold text-[#1C1A17]">
              Detailed Report
            </h1>
          </div>
          {activeReportItem?.hasPdfAccess && (
            <DownloadPdfButton
              loading={downloadingPdf}
              onClick={() => void handleDownloadPdf(activeReportItem)}
              label="PDF"
              loadingLabel="Saving..."
              className="min-w-[92px] h-[34px] text-xs px-3 bg-[#D95D39] text-white hover:bg-[#C04B2B]"
            />
          )}
        </div>

        {!activeReportItem ? (
          <div className="bg-white rounded-3xl p-6 text-center shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]">
            <p className="text-xs text-[#6E655F] mb-4">
              Complete your first scan to inspect your detailed 4-part report.
            </p>
            <button
              type="button"
              onClick={() => onNavigate(11)}
              className="cursor-pointer px-5 py-2.5 rounded-xl bg-[#D95D39] text-white text-xs font-semibold"
            >
              Start Scan
            </button>
          </div>
        ) : (
          <>
            {/* 4 Prototype Tabs: Summary | Profile | Metrics | Advice */}
            <div className="grid grid-cols-4 gap-1 bg-white p-1 rounded-2xl shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] mb-4 text-[11px] font-semibold">
              {(["summary", "profile", "metrics", "advice"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setReportTab(t)}
                  className={`cursor-pointer py-2 rounded-xl capitalize transition ${
                    reportTab === t
                      ? "bg-[#D95D39] text-white"
                      : "text-[#6E655F]"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {reportTab === "summary" && (
              <div className="space-y-3" data-testid="glow-report-summary">
                {photoUrl && (
                  <div className="bg-white rounded-2xl p-3 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center gap-3">
                    <div className="w-16 h-20 rounded-xl overflow-hidden bg-[#FAF6F0] border border-[#EDE5DC] shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photoUrl}
                        alt="Analysed photograph"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="text-xs text-[#6E655F]">
                      <p className="font-semibold text-[#1C1A17]">
                        Submitted Scan ({activeReportItem.tier.toUpperCase()})
                      </p>
                      <p>{formatShortDate(activeReportItem.createdAt)}</p>
                    </div>
                  </div>
                )}

                <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]">
                  <h3 className="text-xs font-semibold text-[#6E655F] uppercase tracking-wider mb-2">
                    Overview
                  </h3>
                  <p className="text-xs text-[#1C1A17] leading-relaxed">
                    {activeReportItem.summary}
                  </p>
                </div>

                <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-between">
                  <div>
                    <p className="text-xs text-[#6E655F]">Estimated Skin Score</p>
                    <p className="font-glow-serif text-2xl font-bold text-[#1C1A17]">
                      {typeof activeReportItem.overallScore === "number"
                        ? `${Math.round(activeReportItem.overallScore)} / 100`
                        : "Not enough visual info"}
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-[#E8F3EE] text-[#4A8C6F] text-xs font-semibold">
                    {typeof activeReportItem.confidencePct === "number"
                      ? `${Math.round(activeReportItem.confidencePct)}% Confidence`
                      : "Validated"}
                  </span>
                </div>

                <p className="text-[11px] text-[#6E655F] px-1 leading-relaxed">
                  Cosmetic AI estimate based on visible facial image features only —
                  not a medical diagnosis.
                </p>
              </div>
            )}

            {reportTab === "profile" && (
              <div className="space-y-3" data-testid="glow-report-profile">
                <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] space-y-2.5 text-xs">
                  <div className="flex justify-between py-1.5 border-b border-[#EDE5DC]/50">
                    <span className="text-[#6E655F]">Self-Reported Skin Type</span>
                    <span className="font-semibold">
                      {String(userRep.skin_type ?? user.concerns?.skinType ?? "Not set")}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#EDE5DC]/50">
                    <span className="text-[#6E655F]">Primary Goal</span>
                    <span className="font-semibold">
                      {String(
                        userRep.primary_goal ?? user.concerns?.primaryGoal ?? "Not set"
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#EDE5DC]/50">
                    <span className="text-[#6E655F]">Image Quality</span>
                    <span className="font-semibold text-[#4A8C6F]">
                      {typeof adv?.quality_metrics?.image_quality_score === "number"
                        ? `${adv.quality_metrics.image_quality_score}% (${adv.quality_metrics.quality_status || "Good"})`
                        : "Checked"}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <span className="text-[#6E655F]">Analysis Date</span>
                    <span className="font-semibold">
                      {formatShortDate(activeReportItem.createdAt)}
                    </span>
                  </div>
                </div>

                {alignmentInsights.length > 0 && (
                  <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] space-y-1.5 text-xs">
                    <p className="font-semibold text-[#D95D39]">
                      Self-Reported vs Image Reconciliation
                    </p>
                    {alignmentInsights.map((note) => (
                      <p key={note} className="text-[#6E655F] leading-relaxed">
                        • {note}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}

            {reportTab === "metrics" && (
              <div className="space-y-2.5" data-testid="glow-report-metrics">
                <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] space-y-3">
                  {dims.length === 0 ? (
                    <p className="text-xs text-[#6E655F]">
                      Metric-level telemetry was not recorded on this scan. Run a fresh
                      scan in good daylight to inspect all 10 skin metrics.
                    </p>
                  ) : (
                    dims.map((dim) => {
                      const avail = dim.available && typeof dim.score === "number";
                      const scoreVal = avail ? Math.round(dim.score!) : 0;
                      const barColor =
                        !avail
                          ? "#EDE5DC"
                          : scoreVal >= 78
                            ? "#4A8C6F"
                            : scoreVal >= 66
                              ? "#D95D39"
                              : "#E07A5F";
                      return (
                        <div key={dim.dimension_id}>
                          <div className="flex justify-between text-xs mb-1">
                            <span className="font-medium text-[#1C1A17]">
                              {dim.label}
                            </span>
                            <span
                              className="font-semibold"
                              style={{ color: avail ? barColor : "#6E655F" }}
                            >
                              {avail ? scoreVal : "Not assessable"}
                            </span>
                          </div>
                          <div className="h-2 bg-[#FAF6F0] rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${avail ? scoreVal : 0}%`, backgroundColor: barColor }}
                            />
                          </div>
                          {dim.uncertainty_note && (
                            <p className="text-[10px] text-[#6E655F] mt-0.5">
                              {dim.uncertainty_note}
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
                <p className="text-[10px] text-[#6E655F] px-1">
                  Cosmetic AI estimates from one photograph; lighting can cause slight variance.
                </p>
              </div>
            )}

            {reportTab === "advice" && (
              <div className="space-y-3" data-testid="glow-report-advice">
                {adv?.product_compatibility?.compatibility_summary && (
                  <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] text-xs">
                    <h3 className="font-semibold text-[#D95D39] mb-1">
                      Product Compatibility Check
                    </h3>
                    <p className="text-[#1C1A17]">
                      {adv.product_compatibility.compatibility_summary}
                    </p>
                    {(adv.product_compatibility.conflicts ?? []).map((c) => (
                      <p key={c} className="text-[#C04B2B] mt-1">
                        • {c}
                      </p>
                    ))}
                  </div>
                )}

                <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]">
                  <h3 className="text-xs font-semibold text-[#D95D39] mb-2">
                    Priority Next Steps
                  </h3>
                  <ul className="space-y-2 text-xs text-[#1C1A17] list-disc list-inside">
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
                  className="cursor-pointer w-full py-3 rounded-2xl bg-[#D95D39] text-white text-xs font-semibold shadow-sm"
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

  /* SCREEN 15 — PERSONALISED ROUTINE */
  if (screen === 15) {
    const adv = (latestScan?.advancedReport ??
      null) as Partial<Phase1SkinReportPayload> | null;
    const amSteps = adv?.recommendations?.morning_steps ?? [];
    const pmSteps = adv?.recommendations?.evening_steps ?? [];
    const ingredients = adv?.ingredient_guidance ?? [];
    const recommendedIngs = ingredients
      .filter((i) => !i.avoid_due_to_sensitivity)
      .slice(0, 4)
      .map((i) => i.name.split(" (")[0]);
    const avoidIngs = adv?.skin_consultation?.cautious_ingredients ?? [
      "Harsh physical scrubs, unbuffered active stacking, skipping morning SPF.",
    ];

    return (
      <section
        data-testid="glow-screen-15"
        className="flex flex-col min-h-full px-5 pt-6 pb-24 bg-[#FAF6F0]"
      >
        <div className="flex items-center justify-between mb-5">
          <div>
            <p className="text-[11px] font-medium text-[#6E655F] uppercase tracking-wider">
              Personalised
            </p>
            <h1 className="font-glow-serif text-2xl font-semibold text-[#1C1A17]">
              Your Routine
            </h1>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(14)}
            className="cursor-pointer px-3 py-1.5 rounded-full bg-white shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] text-xs font-semibold text-[#D95D39]"
          >
            Report
          </button>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] mb-3.5">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-7 h-7 rounded-lg bg-[#FDECE5] text-[#D95D39] flex items-center justify-center">
              <IconSun />
            </div>
            <h3 className="text-sm font-semibold text-[#1C1A17]">Morning Routine</h3>
          </div>
          <div className="space-y-2.5 text-xs">
            {(amSteps.length > 0
              ? amSteps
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
                ]
            ).map((s) => (
              <div
                key={s.step_number}
                className="p-2.5 rounded-xl bg-[#FAF6F0] flex flex-col gap-0.5"
              >
                <div className="flex justify-between items-center gap-2">
                  <span className="font-semibold text-[#1C1A17]">
                    {s.step_number}. {s.step_name}
                  </span>
                  <span className="text-[11px] text-[#D95D39] font-semibold shrink-0">
                    {s.category}
                  </span>
                </div>
                <span className="text-[11px] text-[#6E655F]">{s.how_to_use}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] mb-3.5">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-7 h-7 rounded-lg bg-[#EAE6F3] text-[#5B4D82] flex items-center justify-center">
              <IconMoon />
            </div>
            <h3 className="text-sm font-semibold text-[#1C1A17]">Evening Routine</h3>
          </div>
          <div className="space-y-2.5 text-xs">
            {(pmSteps.length > 0
              ? pmSteps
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
                ]
            ).map((s) => (
              <div
                key={s.step_number}
                className="p-2.5 rounded-xl bg-[#FAF6F0] flex flex-col gap-0.5"
              >
                <div className="flex justify-between items-center gap-2">
                  <span className="font-semibold text-[#1C1A17]">
                    {s.step_number}. {s.step_name}
                  </span>
                  <span className="text-[11px] text-[#6E655F] shrink-0">
                    {s.category}
                  </span>
                </div>
                <span className="text-[11px] text-[#6E655F]">{s.how_to_use}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="bg-white rounded-2xl p-3.5 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]">
            <p className="font-semibold text-[#4A8C6F] mb-1.5">Key Ingredients</p>
            <p className="text-[#6E655F] leading-relaxed">
              {recommendedIngs.length > 0
                ? recommendedIngs.join(", ")
                : "Niacinamide, Hyaluronic Acid, Ceramides, Broad-spectrum UV filters."}
            </p>
          </div>
          <div className="bg-white rounded-2xl p-3.5 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]">
            <p className="font-semibold text-[#E07A5F] mb-1.5">Precautions</p>
            <p className="text-[#6E655F] leading-relaxed">
              {avoidIngs[0]}
            </p>
          </div>
        </div>
      </section>
    );
  }

  /* SCREEN 16 — GLOW AI ASSISTANT (REAL GEMINI REPORT-AWARE CHAT) */
  if (screen === 16) {
    return (
      <section
        data-testid="glow-screen-16"
        className="flex flex-col min-h-full px-5 pt-6 pb-24 bg-[#FAF6F0]"
      >
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#D95D39] to-[#E07A5F] text-white flex items-center justify-center shadow-[0_8px_20px_-6px_rgba(217,93,57,0.45)] font-glow-serif font-bold text-sm">
            <IconSparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-glow-serif text-xl font-semibold text-[#1C1A17] leading-tight">
              Glow Ai
            </h1>
            <p className="text-[11px] text-[#6E655F]">
              Your AI skincare assistant · Powered by Gemini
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
                  ? "ml-auto bg-[#D95D39] text-white rounded-tr-sm max-w-[82%] shadow-sm"
                  : "bg-white text-[#1C1A17] rounded-tl-sm max-w-[88%] shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]"
              }`}
            >
              {m.role === "aria" && (
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#D95D39] mb-1">
                  Glow Ai
                </span>
              )}
              {m.text}
            </div>
          ))}
          {chatBusy && (
            <div className="bg-white rounded-2xl rounded-tl-sm p-3.5 text-xs text-[#6E655F] max-w-[65%] shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]">
              Glow Ai is thinking…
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
              className="cursor-pointer shrink-0 px-3 py-1.5 rounded-full bg-white border border-[#EDE5DC] text-[11px] font-medium text-[#1C1A17] shadow-sm"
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
          className="flex items-center gap-2 bg-white rounded-2xl p-2 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] border border-[#EDE5DC]"
        >
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Ask about your report or ingredients..."
            className="flex-1 px-2 text-xs outline-none bg-transparent text-[#1C1A17]"
          />
          <button
            type="submit"
            disabled={chatBusy || !chatInput.trim()}
            aria-label="Send question"
            className="cursor-pointer w-9 h-9 rounded-xl bg-[#D95D39] text-white flex items-center justify-center shrink-0 disabled:opacity-50"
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
        className="flex flex-col min-h-full px-5 pt-6 pb-24 bg-[#FAF6F0]"
      >
        <div className="flex items-center justify-between mb-5">
          <div>
            <p className="text-[11px] font-medium text-[#6E655F] uppercase tracking-wider">
              History
            </p>
            <h1 className="font-glow-serif text-2xl font-semibold text-[#1C1A17]">
              Skin Progress
            </h1>
          </div>
          {comparison && comparison.overallDelta !== null && (
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold ${
                comparison.overallDelta >= 0
                  ? "bg-[#E8F3EE] text-[#4A8C6F]"
                  : "bg-[#FDECE5] text-[#D95D39]"
              }`}
            >
              {comparison.overallDelta >= 0
                ? `+${comparison.overallDelta}`
                : comparison.overallDelta}{" "}
              pts
            </span>
          )}
        </div>

        {/* SVG Chart */}
        <div className="bg-white rounded-3xl p-4 shadow-[0_8px_30px_-6px_rgba(28,26,23,0.05)] mb-4">
          <div className="flex justify-between items-center mb-3">
            <span className="text-xs font-semibold text-[#1C1A17]">Score Trend</span>
            <span className="text-[11px] text-[#6E655F]">
              {scoredChronological.length} scored scan
              {scoredChronological.length === 1 ? "" : "s"}
            </span>
          </div>
          {scoredChronological.length >= 2 ? (
            <svg viewBox="0 0 280 110" className="w-full h-28 overflow-visible">
              <line x1="20" y1="20" x2="260" y2="20" stroke="#EDE5DC" strokeDasharray="3 3" />
              <line x1="20" y1="55" x2="260" y2="55" stroke="#EDE5DC" strokeDasharray="3 3" />
              <line x1="20" y1="90" x2="260" y2="90" stroke="#EDE5DC" />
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
                      stroke="#D95D39"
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
                          fill={idx === pts.length - 1 ? "#D95D39" : "#FFFFFF"}
                          stroke="#D95D39"
                          strokeWidth="2"
                        />
                        <text
                          x={p.x}
                          y={p.y - 8}
                          textAnchor="middle"
                          fontSize="9"
                          fill="#1C1A17"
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
            <p className="text-xs text-[#6E655F] py-3">
              Complete at least 2 scored skin scans to chart your real score progression.
            </p>
          )}
        </div>

        {/* Comparison Card */}
        {skinAnalyses.length >= 2 && (
          <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] mb-4 space-y-3">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-[#1C1A17]">Previous vs Current</span>
              <span className="text-[#D95D39] font-semibold">Compare</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <select
                aria-label="Baseline scan"
                value={effectiveBaselineId}
                onChange={(e) => setBaselineId(e.target.value)}
                className="rounded-xl bg-[#FAF6F0] px-2.5 py-2 text-[11px] font-medium text-[#1C1A17]"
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
                className="rounded-xl bg-[#FDECE5] px-2.5 py-2 text-[11px] font-medium text-[#D95D39]"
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
              <p className="text-[11px] text-[#6E655F]">
                {comparison.comparabilityNote}
              </p>
            )}
          </div>
        )}

        {/* Saved Scan List */}
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-[#6E655F] uppercase tracking-wider px-1">
            Saved Scans ({skinAnalyses.length})
          </p>
          {skinAnalyses.length === 0 ? (
            <div className="bg-white rounded-2xl p-4 text-xs text-[#6E655F]">
              No scans saved yet. Tap the center Analyse button below to run your
              first scan.
            </div>
          ) : (
            skinAnalyses.map((item) => (
              <div
                key={item.id}
                className="bg-white rounded-2xl p-3.5 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectReport(item.id);
                    onNavigate(14);
                  }}
                  className="cursor-pointer flex-1 text-left min-w-0"
                >
                  <p className="text-xs font-semibold text-[#1C1A17]">
                    {formatShortDate(item.createdAt)} · {item.tier.toUpperCase()}
                  </p>
                  <p className="text-[11px] text-[#6E655F] truncate">
                    {item.summary}
                  </p>
                </button>
                <span className="font-glow-serif text-lg font-bold text-[#D95D39] shrink-0">
                  {typeof item.overallScore === "number"
                    ? Math.round(item.overallScore)
                    : "View"}
                </span>
                <button
                  type="button"
                  disabled={deletingId === item.id}
                  aria-label="Delete scan"
                  onClick={() => void handleDeleteScan(item.id)}
                  className="cursor-pointer p-1.5 rounded-lg text-[#6E655F] hover:text-[#E07A5F] disabled:opacity-40"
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
      className="flex flex-col min-h-full px-5 pt-6 pb-10 bg-gradient-to-b from-[#FDECE5] via-[#FAF6F0] to-[#FAF6F0]"
    >
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={() => onNavigate(13)}
          aria-label="Close plans"
          className="cursor-pointer w-9 h-9 rounded-full bg-white shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] flex items-center justify-center text-[#1C1A17]"
        >
          <IconX />
        </button>
        <span className="px-3 py-1 rounded-full bg-[#D95D39] text-white text-[10px] font-bold uppercase tracking-wider">
          GlowAi4U Pro
        </span>
        <div className="w-9" />
      </div>

      <div className="text-center mb-4">
        <h2 className="font-glow-serif text-2xl font-semibold text-[#1C1A17]">
          Choose your plan
        </h2>
        <p className="text-xs text-[#6E655F] mt-1">
          Live plans &amp; entitlements loaded securely from the database catalog.
        </p>
      </div>

      {supportsYearly && (
        <div className="flex justify-center mb-3">
          <div className="inline-flex rounded-full bg-white p-1 border border-[#EDE5DC]">
            {(["monthly", "yearly"] as const).map((cycle) => (
              <button
                key={cycle}
                type="button"
                onClick={() => setBillingCycle(cycle)}
                className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold capitalize ${
                  billingCycle === cycle
                    ? "bg-[#D95D39] text-white"
                    : "text-[#6E655F]"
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
              className={`cursor-pointer bg-white rounded-2xl p-4 border-2 transition relative ${
                isSelected
                  ? "border-[#D95D39] shadow-[0_8px_30px_-6px_rgba(28,26,23,0.08)]"
                  : "border-transparent shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)]"
              }`}
            >
              {plan.highlighted && (
                <span className="absolute -top-2.5 right-4 px-2.5 py-0.5 rounded-full bg-[#D95D39] text-white text-[10px] font-bold">
                  {plan.badge || "Popular"}
                </span>
              )}
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#1C1A17]">{plan.name}</p>
                  <p className="text-[11px] text-[#6E655F] mt-0.5">
                    {plan.description}
                  </p>
                </div>
                <p
                  className={`font-glow-serif text-2xl font-bold shrink-0 ${
                    isSelected ? "text-[#D95D39]" : "text-[#1C1A17]"
                  }`}
                >
                  ₹{plan.priceAmount}
                </p>
              </div>
              {plan.features.length > 0 && (
                <p className="text-[11px] text-[#6E655F] mt-2 pt-2 border-t border-[#EDE5DC]/60">
                  {plan.features.slice(0, 3).join(" · ")}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {agreedSub && (
        <div className="mt-4 bg-white rounded-2xl p-3.5 text-xs border border-[#EDE5DC] flex flex-col gap-2">
          <div className="flex justify-between">
            <span className="font-semibold text-[#1C1A17]">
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
              className="cursor-pointer font-semibold text-[#D95D39] hover:underline disabled:opacity-50"
            >
              {agreedSub.cancelAtPeriodEnd ? "Reactivate Renewal" : "Cancel Renewal"}
            </button>
          </div>
          {agreedSub.currentPeriodEnd && (
            <p className="text-[11px] text-[#6E655F]">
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
              setAlbaDialog({ type: "plan", plan: selectedPlan, billingCycle })
            }
            className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#D95D39] hover:bg-[#C04B2B] text-white font-semibold text-sm shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)] transition"
          >
            Continue with {selectedPlan.price}
          </button>
        )}

        <div className="flex items-center justify-center gap-3 text-[11px] text-[#6E655F]">
          <button
            type="button"
            disabled={subActionBusy}
            onClick={() => void handleSubscriptionAction("restore")}
            className="cursor-pointer hover:text-[#D95D39]"
          >
            Restore Purchase
          </button>
          <span>•</span>
          <span>Server-validated INR pricing</span>
        </div>
      </div>

      {albaDialog && (
        <AlbaModal
          dialog={albaDialog}
          onClose={() => {
            setAlbaDialog(null);
            void onRefreshDashboard();
          }}
        />
      )}
    </section>
  );
}
