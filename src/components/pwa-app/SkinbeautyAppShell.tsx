"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AlbaModal } from "@/components/AlbaModal";
import { DigitalMemberIdCard } from "@/components/DigitalMemberIdCard";
import { DownloadPdfButton } from "@/components/DownloadPdfButton";
import { PushNotificationsSettingsCard } from "@/components/PushNotificationsSettingsCard";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import { usePwa } from "@/components/PwaRuntimeProvider";
import {
  SkinIntelligenceReport,
  type Phase1SkinReportPayload,
} from "@/components/SkinIntelligenceReport";
import { AppAuthView } from "@/components/pwa-app/AppAuthView";
import { AppSkinScanner } from "@/components/pwa-app/AppSkinScanner";
import { SUBSCRIPTION_PLANS, type AlbaDialogState, type SubscriptionPlan } from "@/data/alba";
import {
  APP_TABS,
  buildClientSkinComparison,
  sanitizeAppTab,
  type AppTabId,
} from "@/lib/appSections";
import type { DashboardAnalysisItem, DashboardPayload } from "@/lib/dashboardData";
import { downloadOfficialReportPdf } from "@/lib/pdfDownload";
import type { PublicUser, StoredAnalysis } from "@/lib/serverStore";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";

interface SkinbeautyAppShellProps {
  initialData: DashboardPayload | null;
  initialTab: AppTabId;
  forceOnboarding?: boolean;
}

const ROUTINE_STORAGE_EVENT = "sb4u:routine-checklist-updated";
const EMPTY_CHECKED_RECORD: Record<string, boolean> = {};

function getLocalDayStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getChecklistStorageKey(userId: string): string {
  return `sb4u-app-routine-${userId}-${getLocalDayStamp()}`;
}

let cachedChecklistKey = "";
let cachedChecklistRaw = "";
let cachedChecklistValue: Record<string, boolean> = EMPTY_CHECKED_RECORD;

function readChecklistSnapshot(userId: string): Record<string, boolean> {
  if (typeof window === "undefined" || !userId) {
    return EMPTY_CHECKED_RECORD;
  }
  const key = getChecklistStorageKey(userId);
  try {
    const raw = window.localStorage.getItem(key) ?? "";
    if (key === cachedChecklistKey && raw === cachedChecklistRaw) {
      return cachedChecklistValue;
    }
    cachedChecklistKey = key;
    cachedChecklistRaw = raw;
    if (!raw) {
      cachedChecklistValue = EMPTY_CHECKED_RECORD;
      return cachedChecklistValue;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      cachedChecklistValue = parsed as Record<string, boolean>;
      return cachedChecklistValue;
    }
  } catch {
    // Ignore invalid storage data
  }
  cachedChecklistValue = EMPTY_CHECKED_RECORD;
  return cachedChecklistValue;
}

function toggleChecklistItem(userId: string, itemKey: string) {
  if (typeof window === "undefined" || !userId) return;
  const key = getChecklistStorageKey(userId);
  const prev = readChecklistSnapshot(userId);
  const next = {
    ...prev,
    [itemKey]: !prev[itemKey],
  };
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new Event(ROUTINE_STORAGE_EVENT));
}

function subscribeRoutineStore(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(ROUTINE_STORAGE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(ROUTINE_STORAGE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function TabIcon({ id, active }: { id: AppTabId; active: boolean }) {
  const stroke = active ? "2.1" : "1.65";
  switch (id) {
    case "home":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} className="h-5 w-5" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5.5v-6h-5v6H4a1 1 0 01-1-1v-9.5z" />
        </svg>
      );
    case "analysis":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} className="h-5 w-5" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M4 16v2a2 2 0 002 2h2M16 20h2a2 2 0 002-2v-2" />
          <circle cx="12" cy="12" r="3.5" />
        </svg>
      );
    case "progress":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} className="h-5 w-5" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 19h16M6 15l4-4 3 3 5-6" />
          <circle cx="18" cy="8" r="1.5" fill="currentColor" />
        </svg>
      );
    case "routine":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} className="h-5 w-5" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
        </svg>
      );
    case "profile":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} className="h-5 w-5" aria-hidden="true">
          <circle cx="12" cy="8" r="3.5" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 19.5a7 7 0 0114 0" />
        </svg>
      );
  }
}

function formatDateLabel(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function formatDeltaBadge(delta: number | null): string {
  if (delta === null || !Number.isFinite(delta)) return "—";
  if (delta > 0) return `+${delta}`;
  return `${delta}`;
}

function getUserPlanLabel(user: PublicUser): string {
  if (user.isFounder) return "Founder Access";
  if (user.isCeo) return "CEO Premium Access";
  if (user.plan === "starter") return "Starter Plan";
  if (user.plan === "progress") return "Progress Plan";
  if (user.plan === "premium") return "Premium Plan";
  return "Free Plan";
}

function flattenRoutineSteps(
  suggestedRoutine: DashboardAnalysisItem["suggestedRoutine"]
): { am: string[]; pm: string[] } {
  const am: string[] = [];
  const pm: string[] = [];
  for (const group of suggestedRoutine) {
    const phase = (group.phase || "").toLowerCase();
    const steps = Array.isArray(group.steps) ? group.steps : [];
    if (phase.includes("evening") || phase.includes("night") || phase.includes("pm")) {
      pm.push(...steps);
    } else if (phase.includes("morning") || phase.includes("am")) {
      am.push(...steps);
    } else if (am.length <= pm.length) {
      am.push(...steps);
    } else {
      pm.push(...steps);
    }
  }
  return { am, pm };
}

function buildReportPayloadFromItem(
  item: DashboardAnalysisItem,
  user: PublicUser
): Phase1SkinReportPayload {
  const adv = (item.advancedReport ?? {}) as Partial<Phase1SkinReportPayload>;
  const routineBuckets = flattenRoutineSteps(item.suggestedRoutine);
  const defaultRecommendations: Phase1SkinReportPayload["recommendations"] = {
    morning_routine: routineBuckets.am,
    evening_routine: routineBuckets.pm,
    weekly_routine: [],
    type_specific: item.recommendations.slice(0, 3),
    concern_specific: item.recommendations.slice(3, 6),
    disclaimer:
      "Cosmetic visual skin guidance only — not a medical diagnosis.",
  };

  return {
    ...adv,
    analysis_id: adv.analysis_id || item.id,
    tier: adv.tier || item.tier,
    created_at: adv.created_at || item.createdAt,
    summary: typeof adv.summary === "string" ? adv.summary : item.summary,
    quality_metrics: adv.quality_metrics ?? {
      width: 0,
      height: 0,
      blur_score: 0,
      blur_status: "Not recorded",
      lighting_status: "Not recorded",
      white_balance_status: "Not recorded",
    },
    skin_index:
      adv.skin_index ??
      (typeof item.overallScore === "number"
        ? {
            score: item.overallScore,
            available: true,
            scoring_version: "1.0",
            confidence: item.confidencePct ?? 65,
            methodology_summary: "Composite skin appearance index.",
            available_dimensions: 0,
            total_dimensions: 10,
            unavailable_dimensions: [],
            notice: "Visual appearance assessment from single photograph.",
          }
        : null),
    recommendations: adv.recommendations ?? defaultRecommendations,
    report_verification_meta: adv.report_verification_meta ?? {
      reportId: item.id,
      analysisId: item.id,
      customerName: user.name,
      engineName: "Skinbeauty4u Vision Engine",
    },
  };
}

function getPhotoPreviewFromItem(item: DashboardAnalysisItem): string | null {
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

export function SkinbeautyAppShell({
  initialData,
  initialTab,
  forceOnboarding = false,
}: SkinbeautyAppShellProps) {
  const router = useRouter();
  const { isOnline } = usePwa();

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(initialData);
  const [activeTab, setActiveTab] = useState<AppTabId>(initialTab);
  const [onboardingMode, setOnboardingMode] = useState<"none" | "onboarding" | "edit-profile">(() => {
    if (!initialData) return "none";
    const needsSetup =
      forceOnboarding ||
      (!initialData.user.concerns?.primaryGoal && initialData.stats.totalSkinAnalyses === 0);
    return needsSetup ? "onboarding" : "none";
  });
  const [selectedBaselineId, setSelectedBaselineId] = useState<string>("");
  const [selectedCurrentId, setSelectedCurrentId] = useState<string>("");
  const [viewingReport, setViewingReport] = useState<DashboardAnalysisItem | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [livePlans, setLivePlans] = useState<SubscriptionPlan[]>(SUBSCRIPTION_PLANS);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");
  const [albaDialog, setAlbaDialog] = useState<AlbaDialogState>(null);
  const [signingOut, setSigningOut] = useState(false);

  const user = dashboard?.user ?? null;

  const skinAnalyses = useMemo(() => {
    if (!dashboard) return [];
    return [...dashboard.history]
      .filter((a) => a.domain === "skin")
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [dashboard]);

  const scoredSkinAnalysesChronological = useMemo(() => {
    return [...skinAnalyses]
      .filter((a) => typeof a.overallScore === "number")
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }, [skinAnalyses]);

  const latestSkinScan = skinAnalyses[0] ?? null;
  const previousSkinScan = skinAnalyses[1] ?? null;

  const activeCurrentId =
    selectedCurrentId && skinAnalyses.some((s) => s.id === selectedCurrentId)
      ? selectedCurrentId
      : latestSkinScan?.id ?? "";
  const activeBaselineId =
    selectedBaselineId && skinAnalyses.some((s) => s.id === selectedBaselineId)
      ? selectedBaselineId
      : previousSkinScan?.id ?? latestSkinScan?.id ?? "";

  const comparison = useMemo(() => {
    const baseline = skinAnalyses.find((s) => s.id === activeBaselineId);
    const current = skinAnalyses.find((s) => s.id === activeCurrentId);
    if (!baseline || !current || baseline.id === current.id) {
      return null;
    }
    return buildClientSkinComparison(baseline, current);
  }, [activeBaselineId, activeCurrentId, skinAnalyses]);

  const checklistUserId = user?.id ?? "";
  const checkedItems = useSyncExternalStore(
    subscribeRoutineStore,
    () => readChecklistSnapshot(checklistUserId),
    () => EMPTY_CHECKED_RECORD
  );

  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      setActiveTab(sanitizeAppTab(params.get("tab")));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/pricing", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { plans?: SubscriptionPlan[] } | null) => {
        if (active && Array.isArray(data?.plans) && data.plans.length > 0) {
          setLivePlans(data.plans);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const refreshDashboard = useCallback(async (): Promise<DashboardPayload | null> => {
    try {
      const res = await fetch("/api/dashboard", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return null;
      const payload = (await res.json()) as DashboardPayload;
      setDashboard(payload);
      return payload;
    } catch {
      return null;
    }
  }, []);

  const navigateTab = useCallback((tab: AppTabId) => {
    setActiveTab(tab);
    setActionFeedback(null);
    if (typeof window !== "undefined") {
      const url = tab === "home" ? "/app" : `/app?tab=${tab}`;
      window.history.pushState({ tab }, "", url);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  const handleAuthenticated = useCallback(
    async (isNewRegistration: boolean) => {
      const fresh = await refreshDashboard();
      if (!fresh) {
        router.refresh();
        return;
      }
      const needsOnboarding =
        isNewRegistration ||
        (!fresh.user.concerns?.primaryGoal && fresh.stats.totalSkinAnalyses === 0);
      setOnboardingMode(needsOnboarding ? "onboarding" : "none");
      setActiveTab("home");
    },
    [refreshDashboard, router]
  );

  const handleProfileUpdated = useCallback((updatedUser: PublicUser) => {
    setDashboard((prev) => (prev ? { ...prev, user: updatedUser } : prev));
  }, []);

  const handleAnalysisCompleted = useCallback(
    async (saved: StoredAnalysis, updatedUser: PublicUser) => {
      setDashboard((prev) => (prev ? { ...prev, user: updatedUser } : prev));
      await refreshDashboard();
      if (saved?.id) {
        setSelectedCurrentId(saved.id);
      }
    },
    [refreshDashboard]
  );

  const handleDownloadPdf = useCallback(async (item: DashboardAnalysisItem) => {
    setDownloadingId(item.id);
    setActionFeedback(null);
    try {
      await downloadOfficialReportPdf({
        reportId: item.id,
        domain: "skin",
        recoverySnapshot: item.storedAnalysis,
      });
      setActionFeedback({
        type: "success",
        text: "Official PDF skin report downloaded.",
      });
    } catch (err) {
      setActionFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Unable to download PDF report right now.",
      });
    } finally {
      setDownloadingId(null);
    }
  }, []);

  const handleDeleteScan = useCallback(
    async (id: string) => {
      if (
        typeof window !== "undefined" &&
        !window.confirm(
          "Delete this scan record permanently from your Skinbeauty4u history?"
        )
      ) {
        return;
      }
      setDeletingId(id);
      setActionFeedback(null);
      try {
        const res = await fetch(`/api/analysis/${encodeURIComponent(id)}`, {
          method: "DELETE",
          credentials: "same-origin",
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          setActionFeedback({
            type: "error",
            text: payload.error || "Unable to delete this analysis record.",
          });
          return;
        }
        setViewingReport((prev) => (prev?.id === id ? null : prev));
        await refreshDashboard();
        setActionFeedback({
          type: "success",
          text: "Analysis record removed.",
        });
      } catch {
        setActionFeedback({
          type: "error",
          text: "Network error while removing analysis record.",
        });
      } finally {
        setDeletingId(null);
      }
    },
    [refreshDashboard]
  );

  const handleSignOut = useCallback(async () => {
    setSigningOut(true);
    try {
      const cfg = getSupabaseConfig();
      if (cfg.configured) {
        const supabase = createClient();
        await supabase.auth.signOut().catch(() => undefined);
      }
      await fetch("/api/auth/signout", {
        method: "POST",
        credentials: "same-origin",
      });
      setDashboard(null);
      setOnboardingMode("none");
      setViewingReport(null);
      if (typeof window !== "undefined") {
        window.history.replaceState({}, "", "/app");
      }
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }, [router]);

  // Step 1 / Step 2: Unauthenticated Experience inside Dedicated App
  if (!user) {
    return (
      <div className="min-h-dvh w-full bg-[#FAF8F2] text-[#27211C] flex flex-col items-center">
        <div className="w-full max-w-[560px] flex-1 flex flex-col px-4 py-6 sm:px-6 sm:py-8">
          <AppAuthView onAuthenticated={handleAuthenticated} />
        </div>
      </div>
    );
  }

  const firstName = user.name.split(" ")[0] || user.name;
  const planDisplayLabel = getUserPlanLabel(user);
  const supportsYearly = livePlans.some(
    (p) => p.yearlyPriceInr !== null && p.yearlyPriceInr !== undefined
  );

  // Derive Morning & Evening routine items cleanly from latest scan or user preferences
  const latestReportTyped = (latestSkinScan?.advancedReport ??
    null) as Partial<Phase1SkinReportPayload> | null;
  const latestFlatRoutine = latestSkinScan
    ? flattenRoutineSteps(latestSkinScan.suggestedRoutine)
    : { am: [], pm: [] };

  const amSteps: string[] =
    latestReportTyped?.recommendations?.morning_routine &&
    latestReportTyped.recommendations.morning_routine.length > 0
      ? latestReportTyped.recommendations.morning_routine
      : latestFlatRoutine.am.length > 0
        ? latestFlatRoutine.am
        : [
            `Gentle non-stripping cleanser suited for ${user.concerns?.skinType || "balanced"} skin`,
            "Hydrating barrier serum (panthenol or glycerin base)",
            "Broad-spectrum SPF 30+ daily UV shield",
          ];

  const pmSteps: string[] =
    latestReportTyped?.recommendations?.evening_routine &&
    latestReportTyped.recommendations.evening_routine.length > 0
      ? latestReportTyped.recommendations.evening_routine
      : latestFlatRoutine.pm.length > 0
        ? latestFlatRoutine.pm
        : [
            "Evening gentle cleanse to remove sunscreen & surface buildup",
            user.concerns?.primaryGoal
              ? `Targeted evening treatment aligned with ${user.concerns.primaryGoal}`
              : "Soothing barrier-support evening cream",
            "Ceramide-rich moisturizer lock",
          ];

  const routineIngredients: string[] =
    latestReportTyped?.skin_consultation?.recommended_ingredients &&
    latestReportTyped.skin_consultation.recommended_ingredients.length > 0
      ? latestReportTyped.skin_consultation.recommended_ingredients
      : latestSkinScan?.recommendations ?? [];

  // Guided Onboarding Flow or Edit-Profile Questionnaire Flow
  if (onboardingMode !== "none") {
    return (
      <div className="min-h-dvh w-full bg-[#FAF8F2] text-[#27211C] flex flex-col items-center">
        <header className="w-full sticky top-0 z-30 border-b border-[#C5A477]/30 bg-[#FAF8F2]/95 backdrop-blur-md">
          <div className="max-w-[680px] mx-auto px-4 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Image
                src="/images/skinbeauty-logo.png"
                alt="Skinbeauty4u"
                width={32}
                height={32}
                className="h-8 w-8 rounded-full border border-[#C5A477]/45 shrink-0"
              />
              <span className="font-brand-italic text-[19px] text-[#27211C] truncate">
                Skinbeauty4u
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setOnboardingMode("none");
                navigateTab(onboardingMode === "edit-profile" ? "profile" : "home");
              }}
              className="cursor-pointer rounded-full border border-[#D8CBB8] bg-white px-3.5 py-1.5 font-label text-[10px] uppercase tracking-[0.12em] text-[#5B5349] hover:border-[#8D6E42]"
            >
              {onboardingMode === "edit-profile" ? "Back to Profile" : "Skip to Home"}
            </button>
          </div>
        </header>

        <main className="w-full max-w-[680px] flex-1 px-4 py-5 pb-12">
          <AppSkinScanner
            user={user}
            mode={onboardingMode}
            onProfileUpdated={handleProfileUpdated}
            onAnalysisCompleted={handleAnalysisCompleted}
            onFinishJourney={() => {
              const targetTab = onboardingMode === "edit-profile" ? "profile" : "home";
              setOnboardingMode("none");
              navigateTab(targetTab);
            }}
          />
        </main>
      </div>
    );
  }

  return (
    <div
      data-testid="skinbeauty-app-shell"
      className="min-h-dvh w-full bg-[#FAF8F2] text-[#27211C] flex flex-col items-center"
    >
      {/* Top App Bar */}
      <header className="w-full sticky top-0 z-30 border-b border-[#C5A477]/30 bg-[#FAF8F2]/95 backdrop-blur-md">
        <div className="max-w-[680px] mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Image
              src="/images/skinbeauty-logo.png"
              alt="Skinbeauty4u"
              width={32}
              height={32}
              className="h-8 w-8 rounded-full border border-[#C5A477]/45 shrink-0"
            />
            <div className="min-w-0">
              <p className="font-brand-italic text-[18px] leading-none text-[#27211C] truncate">
                Skinbeauty4u
              </p>
              <p className="font-label text-[9px] uppercase tracking-[0.16em] text-[#8D6E42] truncate mt-0.5">
                {APP_TABS.find((t) => t.id === activeTab)?.label ?? "App"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && (
              <span className="rounded-full bg-[#27211C] px-2.5 py-1 font-label text-[9.5px] uppercase tracking-[0.1em] text-[#D7BA89]">
                Offline
              </span>
            )}
            <span className="rounded-full border border-[#C5A477]/60 bg-[#F3ECE0] px-2.5 py-1 font-label text-[9.5px] uppercase tracking-[0.1em] text-[#5C492B]">
              {user.unlimitedAccess
                ? "Unlimited"
                : `B:${user.basicCredits} · A:${user.advancedCredits}`}
            </span>
          </div>
        </div>
      </header>

      {/* Main Scrollable App Body */}
      <main className="w-full max-w-[680px] flex-1 px-4 pt-5 pb-28 flex flex-col gap-5">
        {actionFeedback && (
          <div
            role="status"
            className={`rounded-2xl border px-4 py-3 font-body text-[13px] flex items-center justify-between gap-3 ${
              actionFeedback.type === "error"
                ? "border-[#D7A29C] bg-[#FBF2F1] text-[#8E2F26]"
                : "border-[#B9CDBF] bg-[#EFF6F1] text-[#1D5C3C]"
            }`}
          >
            <span>{actionFeedback.text}</span>
            <button
              type="button"
              onClick={() => setActionFeedback(null)}
              aria-label="Dismiss status message"
              className="cursor-pointer text-xs opacity-70 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        )}

        {/* TAB 1: HOME */}
        {activeTab === "home" && (
          <div className="flex flex-col gap-5" data-testid="app-tab-home">
            <section className="rounded-[24px] border border-[#C5A477]/45 bg-[#27211C] p-5 sm:p-6 text-[#FAF8F2] shadow-[0_18px_42px_-16px_rgba(39,33,28,0.45)] flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="font-label text-[10px] uppercase tracking-[0.18em] text-[#D7BA89]">
                    Welcome back, {firstName}
                  </span>
                  <h1 className="font-display text-[26px] sm:text-[30px] leading-[1.12] text-[#FAF8F2] mt-1">
                    {latestSkinScan
                      ? "Your Skin Snapshot"
                      : "Begin Your First AI Scan"}
                  </h1>
                </div>
                <span className="rounded-full border border-[#D7BA89]/45 bg-[#352E28] px-3 py-1 font-label text-[10px] uppercase tracking-[0.12em] text-[#D7BA89] shrink-0">
                  {planDisplayLabel}
                </span>
              </div>

              {latestSkinScan ? (
                <div className="rounded-2xl border border-[#FAF8F2]/12 bg-[#332C25] p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-label text-[10px] uppercase tracking-[0.14em] text-[#D7BA89]">
                      Latest Skin Appearance Score
                    </p>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="font-display text-[36px] leading-none text-[#FAF8F2]">
                        {typeof latestSkinScan.overallScore === "number"
                          ? Math.round(latestSkinScan.overallScore)
                          : "—"}
                      </span>
                      <span className="font-body text-[12.5px] text-[#FAF8F2]/70">
                        {typeof latestSkinScan.overallScore === "number"
                          ? "/ 100"
                          : "Summary ready"}
                      </span>
                    </div>
                    <p className="font-body text-[12px] text-[#FAF8F2]/72 mt-1">
                      {formatDateLabel(latestSkinScan.createdAt)} ·{" "}
                      {latestSkinScan.tier === "advanced" ? "Advanced" : "Basic"}
                      {typeof latestSkinScan.confidencePct === "number"
                        ? ` · ${Math.round(latestSkinScan.confidencePct)}% confidence`
                        : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewingReport(latestSkinScan)}
                    className="cursor-pointer rounded-full border border-[#D7BA89]/60 bg-transparent px-4 py-2 font-body text-[12.5px] font-medium text-[#FAF8F2] hover:bg-[#413931] shrink-0"
                  >
                    Open Report
                  </button>
                </div>
              ) : (
                <p className="font-body text-[13.5px] leading-relaxed text-[#FAF8F2]/80">
                  Capture a well-lit photo of your face to unlock visible skin
                  appearance metrics, 8-region insights, and your personalized AM/PM
                  routine.
                </p>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => navigateTab("analysis")}
                  className="cursor-pointer rounded-full bg-[#C5A477] py-3 px-4 font-body text-[13.5px] font-semibold text-[#1E1A16] hover:bg-[#D5B58B] transition-colors"
                >
                  New Skin Scan
                </button>
                <button
                  type="button"
                  onClick={() => navigateTab("progress")}
                  className="cursor-pointer rounded-full border border-[#FAF8F2]/25 bg-transparent py-3 px-4 font-body text-[13.5px] font-medium text-[#FAF8F2] hover:bg-[#352E28] transition-colors"
                >
                  My Progress
                </button>
              </div>
            </section>

            {/* Quick Credits & Stats */}
            <section className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl border border-[#E2D8C7] bg-white p-3.5 text-center">
                <p className="font-label text-[9.5px] uppercase tracking-[0.14em] text-[#8D6E42]">
                  Skin Scans
                </p>
                <p className="font-display text-[24px] text-[#27211C] mt-1">
                  {skinAnalyses.length}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E2D8C7] bg-white p-3.5 text-center">
                <p className="font-label text-[9.5px] uppercase tracking-[0.14em] text-[#8D6E42]">
                  Basic Credits
                </p>
                <p className="font-display text-[24px] text-[#27211C] mt-1">
                  {user.unlimitedAccess ? "∞" : user.basicCredits}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E2D8C7] bg-white p-3.5 text-center">
                <p className="font-label text-[9.5px] uppercase tracking-[0.14em] text-[#8D6E42]">
                  Adv. Credits
                </p>
                <p className="font-display text-[24px] text-[#27211C] mt-1">
                  {user.unlimitedAccess ? "∞" : user.advancedCredits}
                </p>
              </div>
            </section>

            {/* Today's Routine Focus */}
            <section className="rounded-[22px] border border-[#E2D8C7] bg-white p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="font-label text-[10px] uppercase tracking-[0.16em] text-[#8D6E42]">
                    Daily Care Plan
                  </span>
                  <h2 className="font-display text-[21px] text-[#27211C]">
                    Today&apos;s Routine Focus
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigateTab("routine")}
                  className="cursor-pointer font-body text-[12.5px] font-medium text-[#0F3D2E] hover:underline"
                >
                  Open checklist →
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-[#EFE6D6] bg-[#FAF8F2] p-3">
                  <p className="font-label text-[10px] uppercase tracking-[0.12em] text-[#8D6E42]">
                    Morning First Step
                  </p>
                  <p className="font-body text-[13px] text-[#27211C] mt-1">
                    {amSteps[0]}
                  </p>
                </div>
                <div className="rounded-xl border border-[#EFE6D6] bg-[#FAF8F2] p-3">
                  <p className="font-label text-[10px] uppercase tracking-[0.12em] text-[#8D6E42]">
                    Evening Focus
                  </p>
                  <p className="font-body text-[13px] text-[#27211C] mt-1">
                    {pmSteps[0]}
                  </p>
                </div>
              </div>
            </section>

            {/* Recent Scan History Preview */}
            {skinAnalyses.length > 0 && (
              <section className="rounded-[22px] border border-[#E2D8C7] bg-white p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-[20px] text-[#27211C]">
                    Recent Scans
                  </h2>
                  <button
                    type="button"
                    onClick={() => navigateTab("progress")}
                    className="cursor-pointer font-body text-[12.5px] font-medium text-[#8D6E42] hover:text-[#27211C]"
                  >
                    See all ({skinAnalyses.length})
                  </button>
                </div>
                <div className="flex flex-col gap-2.5">
                  {skinAnalyses.slice(0, 2).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setViewingReport(item)}
                      className="cursor-pointer text-left rounded-xl border border-[#E5DAC8] bg-[#FAF8F2] px-4 py-3 flex items-center justify-between gap-3 hover:border-[#C5A477] transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="font-body text-[13.5px] font-medium text-[#27211C] truncate">
                          {item.title}
                        </p>
                        <p className="font-body text-[12px] text-[#6E655A] truncate">
                          {formatDateLabel(item.createdAt)} ·{" "}
                          {item.detectedConcerns.slice(0, 2).join(", ") || "Completed"}
                        </p>
                      </div>
                      <span className="font-display text-[20px] text-[#0F3D2E] shrink-0">
                        {typeof item.overallScore === "number"
                          ? Math.round(item.overallScore)
                          : "View"}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 2: SKIN ANALYSIS */}
        {activeTab === "analysis" && (
          <div className="flex flex-col gap-4" data-testid="app-tab-analysis">
            <AppSkinScanner
              user={user}
              mode="scan"
              onProfileUpdated={handleProfileUpdated}
              onAnalysisCompleted={handleAnalysisCompleted}
              onFinishJourney={() => navigateTab("progress")}
            />
          </div>
        )}

        {/* TAB 3: MY PROGRESS & REPORT HISTORY */}
        {activeTab === "progress" && (
          <div className="flex flex-col gap-5" data-testid="app-tab-progress">
            <section className="rounded-[22px] border border-[#E2D8C7] bg-white p-5 flex flex-col gap-4">
              <div>
                <span className="font-label text-[10px] uppercase tracking-[0.16em] text-[#8D6E42]">
                  Longitudinal Tracking
                </span>
                <h1 className="font-display text-[24px] text-[#27211C]">
                  My Skin Progress
                </h1>
              </div>

              {scoredSkinAnalysesChronological.length >= 2 ? (
                <div className="rounded-2xl border border-[#EFE6D6] bg-[#FAF8F2] p-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs text-[#6B6156]">
                    <span>Skin Appearance Score Trend (0–100)</span>
                    <span>
                      {scoredSkinAnalysesChronological.length} scored scans
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 320 110"
                    className="w-full h-28 overflow-visible"
                    role="img"
                    aria-label="Skin Appearance Score progression chart"
                  >
                    <line x1="16" y1="20" x2="304" y2="20" stroke="#E5DAC8" strokeDasharray="3 3" />
                    <line x1="16" y1="55" x2="304" y2="55" stroke="#E5DAC8" strokeDasharray="3 3" />
                    <line x1="16" y1="90" x2="304" y2="90" stroke="#E5DAC8" />
                    {(() => {
                      const pts = scoredSkinAnalysesChronological.map((item, idx, arr) => {
                        const x =
                          arr.length === 1
                            ? 160
                            : 24 + (idx / (arr.length - 1)) * 272;
                        const clamped = Math.max(
                          0,
                          Math.min(100, item.overallScore ?? 0)
                        );
                        const y = 90 - (clamped / 100) * 70;
                        return { x, y, score: Math.round(clamped), id: item.id };
                      });
                      const polyline = pts.map((p) => `${p.x},${p.y}`).join(" ");
                      return (
                        <>
                          <polyline
                            fill="none"
                            stroke="#0F3D2E"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={polyline}
                          />
                          {pts.map((pt) => (
                            <g key={pt.id}>
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r="4.5"
                                fill="#C5A477"
                                stroke="#0F3D2E"
                                strokeWidth="1.8"
                              />
                              <text
                                x={pt.x}
                                y={pt.y - 9}
                                textAnchor="middle"
                                fontSize="10"
                                fill="#27211C"
                              >
                                {pt.score}
                              </text>
                            </g>
                          ))}
                        </>
                      );
                    })()}
                  </svg>
                </div>
              ) : (
                <p className="rounded-xl border border-[#EFE6D6] bg-[#FAF8F2] p-3.5 font-body text-[13px] text-[#5B5349]">
                  Complete at least two skin scans with numeric scores to unlock
                  your longitudinal score trend chart.
                </p>
              )}

              {/* Scan-vs-Scan Comparison */}
              {skinAnalyses.length >= 2 && (
                <div className="rounded-2xl border border-[#DFD2BE] bg-[#FAF8F2] p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-[19px] text-[#27211C]">
                      Scan Comparison
                    </h2>
                    {comparison && (
                      <span
                        className={`rounded-full px-3 py-1 font-label text-[10.5px] uppercase tracking-[0.12em] ${
                          comparison.overallDelta !== null && comparison.overallDelta >= 0
                            ? "bg-[#E6F3EB] text-[#175B3A]"
                            : "bg-[#FBEAE8] text-[#8E2F26]"
                        }`}
                      >
                        Overall: {formatDeltaBadge(comparison.overallDelta)} pts
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                        Baseline Scan
                      </span>
                      <select
                        value={activeBaselineId}
                        onChange={(e) => setSelectedBaselineId(e.target.value)}
                        className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 font-body text-[12.5px] text-[#27211C]"
                      >
                        {skinAnalyses.map((scan) => (
                          <option key={scan.id} value={scan.id}>
                            {formatDateLabel(scan.createdAt)} ·{" "}
                            {typeof scan.overallScore === "number"
                              ? `${Math.round(scan.overallScore)}/100`
                              : scan.tier}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                        Current Scan
                      </span>
                      <select
                        value={activeCurrentId}
                        onChange={(e) => setSelectedCurrentId(e.target.value)}
                        className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 font-body text-[12.5px] text-[#27211C]"
                      >
                        {skinAnalyses.map((scan) => (
                          <option key={scan.id} value={scan.id}>
                            {formatDateLabel(scan.createdAt)} ·{" "}
                            {typeof scan.overallScore === "number"
                              ? `${Math.round(scan.overallScore)}/100`
                              : scan.tier}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {comparison ? (
                    <>
                      <p
                        className={`font-body text-[12px] ${
                          comparison.comparableConditions
                            ? "text-[#4E463D]"
                            : "text-[#925824]"
                        }`}
                      >
                        {comparison.comparabilityNote}
                      </p>
                      {comparison.dimensionDeltas.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {comparison.dimensionDeltas.map((dim) => (
                            <div
                              key={dim.dimension_id}
                              className="rounded-xl border border-[#E5DAC8] bg-white px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="font-body text-[12.5px] font-medium text-[#27211C] truncate">
                                  {dim.label}
                                </p>
                                <p className="font-body text-[11px] text-[#73695D]">
                                  {dim.baselineScore ?? "—"} → {dim.currentScore ?? "—"}
                                </p>
                              </div>
                              <span
                                className={`font-label text-[11px] font-semibold shrink-0 ${
                                  dim.delta === null
                                    ? "text-[#7A7165]"
                                    : dim.delta >= 0
                                      ? "text-[#175B3A]"
                                      : "text-[#8E2F26]"
                                }`}
                              >
                                {formatDeltaBadge(dim.delta)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="font-body text-[12px] text-[#6E655A]">
                      Select two different scans above to compare metric changes.
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Full Saved Report History */}
            <section className="rounded-[22px] border border-[#E2D8C7] bg-white p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[20px] text-[#27211C]">
                  Saved Skin Assessments
                </h2>
                <button
                  type="button"
                  onClick={() => navigateTab("analysis")}
                  className="cursor-pointer rounded-full bg-[#27211C] px-3.5 py-1.5 font-body text-[12px] font-medium text-[#FAF8F2]"
                >
                  + New Scan
                </button>
              </div>

              {skinAnalyses.length === 0 ? (
                <p className="font-body text-[13.5px] text-[#6E655A]">
                  No skin analyses saved yet. Start a scan to generate your first
                  personalized Skinbeauty4u report.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {skinAnalyses.map((item) => (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-[#E5DAC8] bg-[#FAF8F2] p-4 flex flex-col gap-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-[#EDE3D2] px-2.5 py-0.5 font-label text-[9.5px] uppercase tracking-[0.12em] text-[#6E5634]">
                              {item.tier}
                            </span>
                            <span className="font-body text-[12px] text-[#6E655A]">
                              {formatDateLabel(item.createdAt)}
                            </span>
                          </div>
                          <h3 className="font-display text-[18px] text-[#27211C] mt-1">
                            {item.title}
                          </h3>
                          {item.summary && (
                            <p className="font-body text-[12.5px] text-[#585046] line-clamp-2 mt-1">
                              {item.summary}
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-display text-[26px] leading-none text-[#0F3D2E]">
                            {typeof item.overallScore === "number"
                              ? Math.round(item.overallScore)
                              : "—"}
                          </p>
                          <p className="font-label text-[9.5px] uppercase tracking-[0.1em] text-[#7A6448]">
                            Score
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setViewingReport(item)}
                          className="cursor-pointer rounded-full border border-[#C5A477] bg-white px-4 py-2 font-body text-[12.5px] font-medium text-[#27211C] hover:bg-[#F3ECE0]"
                        >
                          View Report
                        </button>
                        {item.hasPdfAccess && (
                          <DownloadPdfButton
                            loading={downloadingId === item.id}
                            onClick={() => void handleDownloadPdf(item)}
                            label="PDF Report"
                            className="min-w-[140px] h-[36px] text-[12.5px] px-4"
                          />
                        )}
                        <button
                          type="button"
                          disabled={deletingId === item.id}
                          onClick={() => void handleDeleteScan(item.id)}
                          className="cursor-pointer ml-auto rounded-full px-3 py-1.5 font-body text-[12px] text-[#8E2F26] hover:bg-[#FBEAE8] disabled:opacity-50"
                        >
                          {deletingId === item.id ? "Deleting..." : "Delete"}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 4: MY ROUTINE */}
        {activeTab === "routine" && (
          <div className="flex flex-col gap-5" data-testid="app-tab-routine">
            <section className="rounded-[22px] border border-[#E2D8C7] bg-white p-5 flex flex-col gap-2">
              <span className="font-label text-[10px] uppercase tracking-[0.16em] text-[#8D6E42]">
                Personalized Daily Care
              </span>
              <h1 className="font-display text-[24px] text-[#27211C]">
                My Skincare Routine
              </h1>
              <p className="font-body text-[13px] text-[#5B5349]">
                {latestSkinScan
                  ? `Tailored from your ${formatDateLabel(latestSkinScan.createdAt)} skin assessment.`
                  : "Initial gentle routine aligned to your profile preferences. Run a scan to tailor steps to your skin metrics."}
              </p>
            </section>

            {/* Morning Checklist */}
            <section className="rounded-[22px] border border-[#E2D8C7] bg-white p-5 flex flex-col gap-3">
              <h2 className="font-display text-[20px] text-[#27211C]">
                Morning Routine (AM)
              </h2>
              <div className="flex flex-col gap-2">
                {amSteps.map((step, idx) => {
                  const key = `am-${idx}`;
                  const checked = Boolean(checkedItems[key]);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleChecklistItem(user.id, key)}
                      className={`cursor-pointer text-left rounded-xl border px-4 py-3 flex items-start gap-3 transition-colors ${
                        checked
                          ? "border-[#2D6E4E]/45 bg-[#EFF7F2]"
                          : "border-[#E5DAC8] bg-[#FAF8F2]"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 h-5 w-5 rounded-full border flex items-center justify-center text-[11px] shrink-0 ${
                          checked
                            ? "border-[#0F3D2E] bg-[#0F3D2E] text-white"
                            : "border-[#B9AA96] bg-white"
                        }`}
                      >
                        {checked ? "✓" : idx + 1}
                      </span>
                      <span
                        className={`font-body text-[13.5px] leading-snug ${
                          checked ? "line-through text-[#5A6E61]" : "text-[#27211C]"
                        }`}
                      >
                        {step}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Evening Checklist */}
            <section className="rounded-[22px] border border-[#E2D8C7] bg-white p-5 flex flex-col gap-3">
              <h2 className="font-display text-[20px] text-[#27211C]">
                Evening Routine (PM)
              </h2>
              <div className="flex flex-col gap-2">
                {pmSteps.map((step, idx) => {
                  const key = `pm-${idx}`;
                  const checked = Boolean(checkedItems[key]);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleChecklistItem(user.id, key)}
                      className={`cursor-pointer text-left rounded-xl border px-4 py-3 flex items-start gap-3 transition-colors ${
                        checked
                          ? "border-[#2D6E4E]/45 bg-[#EFF7F2]"
                          : "border-[#E5DAC8] bg-[#FAF8F2]"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 h-5 w-5 rounded-full border flex items-center justify-center text-[11px] shrink-0 ${
                          checked
                            ? "border-[#0F3D2E] bg-[#0F3D2E] text-white"
                            : "border-[#B9AA96] bg-white"
                        }`}
                      >
                        {checked ? "✓" : idx + 1}
                      </span>
                      <span
                        className={`font-body text-[13.5px] leading-snug ${
                          checked ? "line-through text-[#5A6E61]" : "text-[#27211C]"
                        }`}
                      >
                        {step}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Beneficial Ingredients & Warnings */}
            <section className="rounded-[22px] border border-[#E2D8C7] bg-white p-5 flex flex-col gap-3">
              <h2 className="font-display text-[20px] text-[#27211C]">
                Ingredient Notes
              </h2>
              {routineIngredients.length > 0 ? (
                <ul className="space-y-1.5 font-body text-[13px] text-[#4C443B]">
                  {routineIngredients.slice(0, 5).map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-[#C5A477]">•</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="font-body text-[13px] text-[#6B6156]">
                  Complete a skin scan to populate targeted ingredient highlights.
                </p>
              )}

              {latestReportTyped?.product_compatibility && (
                <div className="rounded-xl border border-[#DFD2BE] bg-[#FAF8F2] p-3.5 flex flex-col gap-1.5">
                  <p className="font-label text-[10px] uppercase tracking-[0.12em] text-[#8D6E42]">
                    Product Compatibility ({latestReportTyped.product_compatibility.overall_status.replace(/_/g, " ")})
                  </p>
                  <p className="font-body text-[12.5px] text-[#4C443B]">
                    {latestReportTyped.product_compatibility.compatibility_summary}
                  </p>
                  {latestReportTyped.product_compatibility.conflicts.map((c) => (
                    <p key={c} className="font-body text-[12px] text-[#8E2F26]">
                      • {c}
                    </p>
                  ))}
                  {latestReportTyped.product_compatibility.sensitivity_overlaps.map((s) => (
                    <p key={s} className="font-body text-[12px] text-[#8E2F26]">
                      • {s}
                    </p>
                  ))}
                </div>
              )}

              {user.concerns?.ingredientSensitivities &&
                user.concerns.ingredientSensitivities.length > 0 && (
                  <div className="rounded-xl border border-[#DFC7A1] bg-[#FAF4EA] p-3">
                    <p className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A5D36]">
                      Marked Sensitivities
                    </p>
                    <p className="font-body text-[12.5px] text-[#4E4235] mt-1">
                      Introduce slowly or patch-test:{" "}
                      {user.concerns.ingredientSensitivities.join(", ")}
                    </p>
                  </div>
                )}
            </section>
          </div>
        )}

        {/* TAB 5: PROFILE, MEMBERSHIP, ID CARD & SETTINGS */}
        {activeTab === "profile" && (
          <div className="flex flex-col gap-5" data-testid="app-tab-profile">
            {/* Profile Summary */}
            <section className="rounded-[22px] border border-[#E2D8C7] bg-white p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="font-label text-[10px] uppercase tracking-[0.16em] text-[#8D6E42]">
                    Member Profile
                  </span>
                  <h1 className="font-display text-[24px] text-[#27211C]">
                    {user.name}
                  </h1>
                  <p className="font-body text-[13px] text-[#6E655A]">
                    {user.email}
                  </p>
                  {user.memberId && (
                    <p className="font-label text-[11px] uppercase tracking-[0.14em] text-[#8D6E42] mt-1">
                      Member ID: {user.memberId}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setOnboardingMode("edit-profile")}
                  className="cursor-pointer rounded-full border border-[#C5A477] bg-[#FAF8F2] px-3.5 py-1.5 font-body text-[12px] font-medium text-[#27211C] hover:bg-[#EFE7D8] shrink-0"
                >
                  Edit Skin Profile
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-[12.5px]">
                <div className="rounded-xl bg-[#FAF8F2] p-3 border border-[#EDE3D2]">
                  <span className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#8D6E42]">
                    Skin Type
                  </span>
                  <p className="font-body font-medium text-[#27211C] mt-0.5">
                    {user.concerns?.skinType || "Not set"}
                  </p>
                </div>
                <div className="rounded-xl bg-[#FAF8F2] p-3 border border-[#EDE3D2]">
                  <span className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#8D6E42]">
                    Primary Goal
                  </span>
                  <p className="font-body font-medium text-[#27211C] mt-0.5 truncate">
                    {user.concerns?.primaryGoal || "Not set"}
                  </p>
                </div>
              </div>
            </section>

            {/* Digital Member ID Card */}
            <section className="rounded-[22px] border border-[#E2D8C7] bg-white p-5 flex flex-col gap-3">
              <span className="font-label text-[10px] uppercase tracking-[0.16em] text-[#8D6E42]">
                Digital Member Pass
              </span>
              <DigitalMemberIdCard user={user} />
            </section>

            {/* Membership & Plans */}
            <section className="rounded-[22px] border border-[#E2D8C7] bg-white p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-label text-[10px] uppercase tracking-[0.16em] text-[#8D6E42]">
                    Membership &amp; Credits
                  </span>
                  <h2 className="font-display text-[21px] text-[#27211C]">
                    {planDisplayLabel}
                  </h2>
                </div>
                {supportsYearly && (
                  <div className="inline-flex rounded-full border border-[#C5A477]/70 bg-[#FAF8F2] p-1">
                    {(["monthly", "yearly"] as const).map((cycle) => (
                      <button
                        key={cycle}
                        type="button"
                        onClick={() => setBillingCycle(cycle)}
                        className={`cursor-pointer rounded-full px-3 py-1 font-label text-[10px] uppercase tracking-[0.1em] ${
                          billingCycle === cycle
                            ? "bg-[#27211C] text-[#FAF8F2]"
                            : "text-[#6E655A]"
                        }`}
                      >
                        {cycle}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {livePlans
                  .filter((p) => p.isActive !== false)
                  .map((plan) => {
                    const useYearly =
                      billingCycle === "yearly" &&
                      plan.yearlyPriceInr !== null &&
                      plan.yearlyPriceInr !== undefined;
                    const priceAmount = useYearly
                      ? Number(plan.yearlyPriceInr)
                      : plan.monthlyPriceInr ?? plan.priceAmount;
                    const pricePeriod =
                      priceAmount === 0 ? null : useYearly ? "/year" : "/month";
                    const formattedPlan: SubscriptionPlan = {
                      ...plan,
                      priceAmount,
                      pricePeriod,
                      price: pricePeriod
                        ? `₹${priceAmount}${pricePeriod}`
                        : `₹${priceAmount}`,
                    };
                    const isCurrent = user.plan === plan.id;

                    return (
                      <div
                        key={plan.id}
                        className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                          isCurrent
                            ? "border-[#0F3D2E] bg-[#EFF7F2]"
                            : "border-[#E5DAC8] bg-[#FAF8F2]"
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-display text-[19px] text-[#27211C]">
                              {plan.name}
                            </p>
                            <span className="font-body text-[13px] font-semibold text-[#0F3D2E]">
                              {formattedPlan.price}
                            </span>
                          </div>
                          <p className="font-body text-[12px] text-[#5B5349] mt-1">
                            {plan.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setAlbaDialog({
                              type: "plan",
                              plan: formattedPlan,
                              billingCycle,
                            })
                          }
                          className="cursor-pointer rounded-full border border-[#27211C] bg-white px-4 py-2 font-body text-[12px] font-medium text-[#27211C] hover:bg-[#27211C] hover:text-[#FAF8F2] transition-colors"
                        >
                          {isCurrent ? "Current Plan" : plan.ctaLabel}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </section>

            {/* Install App & Push Notifications */}
            <PwaInstallButton variant="settings" />
            <PushNotificationsSettingsCard />

            {/* Navigation & Sign Out */}
            <section className="rounded-[22px] border border-[#E2D8C7] bg-white p-5 flex flex-col gap-2.5">
              <Link
                href="/dashboard"
                className="rounded-xl border border-[#E5DAC8] bg-[#FAF8F2] px-4 py-3 font-body text-[13.5px] font-medium text-[#27211C] hover:border-[#C5A477] flex items-center justify-between"
              >
                <span>Open Full Web Dashboard</span>
                <span>→</span>
              </Link>
              <Link
                href="/"
                className="rounded-xl border border-[#E5DAC8] bg-[#FAF8F2] px-4 py-3 font-body text-[13.5px] font-medium text-[#27211C] hover:border-[#C5A477] flex items-center justify-between"
              >
                <span>Visit Skinbeauty4u Website</span>
                <span>→</span>
              </Link>
              {user.isCeo && (
                <Link
                  href="/ceo"
                  className="rounded-xl border border-[#C5A477] bg-[#F5EDE0] px-4 py-3 font-body text-[13.5px] font-semibold text-[#27211C] flex items-center justify-between"
                >
                  <span>CEO Control Center</span>
                  <span>→</span>
                </Link>
              )}
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
                className="cursor-pointer mt-2 rounded-full border border-[#D7A29C] bg-[#FBF2F1] py-3 font-body text-[13.5px] font-medium text-[#8E2F26] hover:bg-[#F7E3E1] disabled:opacity-60"
              >
                {signingOut ? "Signing out..." : "Sign Out"}
              </button>
            </section>
          </div>
        )}
      </main>

      {/* Fixed Bottom Navigation (5 Tabs) */}
      <nav
        aria-label="Skinbeauty4u App Navigation"
        data-testid="app-bottom-nav"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#C5A477]/35 bg-[#FAF8F2]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-[680px] mx-auto grid grid-cols-5 h-16 px-1">
          {APP_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateTab(tab.id)}
                aria-current={active ? "page" : undefined}
                data-testid={`app-nav-${tab.id}`}
                className={`cursor-pointer flex flex-col items-center justify-center gap-0.5 rounded-xl my-1 transition-colors ${
                  active
                    ? "text-[#0F3D2E] bg-[#EFE8DA]/80 font-semibold"
                    : "text-[#6E655A] hover:text-[#27211C]"
                }`}
              >
                <TabIcon id={tab.id} active={active} />
                <span className="font-body text-[10.5px] leading-none">
                  {tab.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Report Detail Modal Drawer */}
      {viewingReport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Skin Assessment Report Details"
          className="fixed inset-0 z-50 bg-[#1B1916]/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
        >
          <div className="w-full max-w-[680px] max-h-[92dvh] overflow-y-auto rounded-t-[26px] sm:rounded-[26px] bg-[#FAF8F2] border border-[#C5A477]/50 p-4 sm:p-6 flex flex-col gap-4 shadow-2xl">
            <div className="flex items-center justify-between gap-3 sticky top-0 bg-[#FAF8F2]/95 py-2 z-10 border-b border-[#E5DAC8]">
              <div>
                <p className="font-label text-[10px] uppercase tracking-[0.14em] text-[#8D6E42]">
                  {formatDateLabel(viewingReport.createdAt)} ·{" "}
                  {viewingReport.tier.toUpperCase()}
                </p>
                <h2 className="font-display text-[20px] text-[#27211C]">
                  {viewingReport.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setViewingReport(null)}
                aria-label="Close report"
                className="cursor-pointer rounded-full border border-[#D8CBB8] bg-white h-9 w-9 flex items-center justify-center text-sm text-[#27211C]"
              >
                ✕
              </button>
            </div>

            <SkinIntelligenceReport
              report={buildReportPayloadFromItem(viewingReport, user)}
              isFounder={Boolean(user.unlimitedAccess)}
              hideHeaderPdfButton
              photoPreviewUrl={getPhotoPreviewFromItem(viewingReport)}
            />

            {viewingReport.hasPdfAccess && (
              <div className="flex justify-center pt-2">
                <DownloadPdfButton
                  loading={downloadingId === viewingReport.id}
                  onClick={() => void handleDownloadPdf(viewingReport)}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Existing Plan Purchase Modal */}
      {albaDialog && (
        <AlbaModal
          dialog={albaDialog}
          onClose={() => {
            setAlbaDialog(null);
            void refreshDashboard();
          }}
        />
      )}
    </div>
  );
}
