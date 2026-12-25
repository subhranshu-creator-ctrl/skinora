"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { AiAnalysisDashboard } from "@/components/AiAnalysisDashboard";
import { AlbaModal } from "@/components/AlbaModal";
import { ConsultSection } from "@/components/ConsultSection";
import { DigitalMemberIdCard } from "@/components/DigitalMemberIdCard";
import { DigitalVerificationCard } from "@/components/DigitalVerificationCard";
import { PasswordInput } from "@/components/PasswordInput";
import { SupportEnquiryForm } from "@/components/SupportEnquiryForm";
import type { AlbaDialogState, SubscriptionPlan } from "@/data/alba";
import type {
  DashboardAnalysisItem,
  DashboardPayload,
} from "@/lib/dashboardData";
import type { DashboardSectionId } from "@/lib/dashboardSections";
import {
  formatGenderLabel,
  normalizeUserGender,
  type UserGender,
} from "@/lib/memberId/gender";
import type { StoredAnalysis } from "@/lib/serverStore";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { COMMON_COUNTRY_CODES } from "@/lib/whatsapp/service";

export type { DashboardSectionId };

interface NavItem {
  id: DashboardSectionId;
  label: string;
  shortLabel: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: "overview", label: "Dashboard Overview", shortLabel: "Overview" },
  { id: "skin-analysis", label: "AI Skin Analysis", shortLabel: "Skin AI" },
  { id: "hair-analysis", label: "AI Hair Analysis", shortLabel: "Hair AI" },
  { id: "history", label: "My Analysis History", shortLabel: "History" },
  { id: "reports", label: "My PDF Reports", shortLabel: "Reports" },
  { id: "payments", label: "Payments & Plans", shortLabel: "Plans" },
  { id: "profile", label: "My Profile", shortLabel: "Profile" },
  { id: "settings", label: "Settings", shortLabel: "Settings" },
  { id: "support", label: "Help & Support", shortLabel: "Support" },
];

const PROFILE_GOAL_OPTIONS = [
  "Overall skin & hair care",
  "Acne / breakouts",
  "Pigmentation / dark spots",
  "Dryness / barrier sensitivity",
  "Oily skin / pore balance",
  "Hair fall / thinning",
  "Dandruff / scalp comfort",
] as const;

const PROFILE_SKIN_OPTIONS = [
  "Balanced",
  "Dry",
  "Oily",
  "Combination",
  "Sensitive",
  "Not sure",
] as const;

const PROFILE_HAIR_OPTIONS = [
  "Balanced scalp",
  "Dry or flaky scalp",
  "Oily scalp",
  "Thinning / low density",
  "Textured / curly strands",
  "Not sure",
] as const;

const PROFILE_SENSITIVITY_OPTIONS = ["Low", "Moderate", "High / Reactive"] as const;

const PROFILE_ROUTINE_OPTIONS = [
  "None",
  "Minimal (cleanser + moisturizer)",
  "Moderate (includes sunscreen)",
  "Active treatments (acids / retinoids)",
] as const;

function NavIcon({ id, active }: { id: DashboardSectionId; active: boolean }) {
  const cls = `h-4 w-4 shrink-0 transition-colors ${
    active ? "text-[#0F3D2E]" : "text-[#6B655D]"
  }`;
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: cls,
  };

  switch (id) {
    case "overview":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
        </svg>
      );
    case "skin-analysis":
      return (
        <svg {...common}>
          <circle cx="12" cy="11" r="5.5" />
          <path d="M5 20a7 7 0 0114 0" />
          <path d="M17.5 4.5l1.5 1.5" />
        </svg>
      );
    case "hair-analysis":
      return (
        <svg {...common}>
          <path d="M7 4c2.5 3.5 2.5 6.5 0 10s-2.5 4.5 0 6" />
          <path d="M12 4c2.5 3.5 2.5 6.5 0 10s-2.5 4.5 0 6" />
          <path d="M17 4c2.5 3.5 2.5 6.5 0 10s-2.5 4.5 0 6" />
        </svg>
      );
    case "history":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5V12l3 2" />
        </svg>
      );
    case "reports":
      return (
        <svg {...common}>
          <path d="M14 3.5H7.5A2 2 0 005.5 5.5v13a2 2 0 002 2h9a2 2 0 002-2V8L14 3.5z" />
          <path d="M14 3.5V8h4.5" />
          <path d="M9 13h6M9 16.5h4" />
        </svg>
      );
    case "payments":
      return (
        <svg {...common}>
          <rect x="3" y="5.5" width="18" height="13" rx="2" />
          <path d="M3 10h18" />
          <path d="M7 14.5h4" />
        </svg>
      );
    case "profile":
      return (
        <svg {...common}>
          <circle cx="12" cy="8.5" r="3.5" />
          <path d="M5 19.5a7 7 0 0114 0" />
        </svg>
      );
    case "settings":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.6 1.6 0 00.3 1.7l.1.1a2 2 0 01-2.8 2.8l-.1-.1a1.6 1.6 0 00-1.7-.3 1.6 1.6 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.6 1.6 0 00-1-1.5 1.6 1.6 0 00-1.7.3l-.1.1a2 2 0 01-2.8-2.8l.1-.1a1.6 1.6 0 00.3-1.7 1.6 1.6 0 00-1.5-1H3a2 2 0 010-4h.1a1.6 1.6 0 001.5-1 1.6 1.6 0 00-.3-1.7l-.1-.1a2 2 0 012.8-2.8l.1.1a1.6 1.6 0 001.7.3H9a1.6 1.6 0 001-1.5V3a2 2 0 014 0v.1a1.6 1.6 0 001 1.5 1.6 1.6 0 001.7-.3l.1-.1a2 2 0 012.8 2.8l-.1.1a1.6 1.6 0 00-.3 1.7V9a1.6 1.6 0 001.5 1H21a2 2 0 010 4h-.1a1.6 1.6 0 00-1.5 1z" />
        </svg>
      );
    case "support":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M9.6 9.5a2.6 2.6 0 014.9.8c0 1.7-2.5 2.2-2.5 3.7" />
          <circle cx="12" cy="17.2" r="0.6" fill="currentColor" />
        </svg>
      );
  }
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

interface UserDashboardShellProps {
  initialData: DashboardPayload;
  initialSection?: DashboardSectionId;
}

export function UserDashboardShell({
  initialData,
  initialSection = "overview",
}: UserDashboardShellProps) {
  const router = useRouter();
  const [dashboard, setDashboard] = useState<DashboardPayload>(initialData);
  const [activeSection, setActiveSection] =
    useState<DashboardSectionId>(initialSection);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
  const [globalError, setGlobalError] = useState("");
  const [historyFilter, setHistoryFilter] = useState<"all" | "skin" | "hair">(
    "all"
  );
  const [historyVisibleCount, setHistoryVisibleCount] = useState(10);
  const [selectedItem, setSelectedItem] = useState<DashboardAnalysisItem | null>(
    null
  );
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null);
  const [diagnosticsData, setDiagnosticsData] = useState<{
    readiness: {
      geminiConfigured: boolean;
      primaryVisionModel: string | null;
      fallbackModels: string[];
      supabaseConfigured: boolean;
      fastApiReachable: boolean;
      fastApiStatus: string;
      fastApiDatabaseBackend: string | null;
    };
    summary: { totalBufferedEvents: number; recentFailures: number };
    events: Array<{
      requestId: string;
      timestamp: string;
      stage: string;
      durationMs: number;
      ok: boolean;
      httpStatus: number;
      errorCode: string;
      safeMessage: string;
      model: string | null;
      creditTxStatus: string;
    }>;
  } | null>(null);
  const [diagnosticsLoading, setDiagnosticsLoading] = useState(false);
  const [diagnosticsError, setDiagnosticsError] = useState("");
  const [adminReviews, setAdminReviews] = useState<
    Array<{
      id: string;
      analysisId?: string | null;
      authorName: string;
      rating: number;
      reviewText: string;
      isVerifiedUser: boolean;
      status: string;
      createdAt: string;
    }> | null
  >(null);
  const [adminReviewFilter, setAdminReviewFilter] = useState<"all" | "deleted">(
    "all"
  );
  const [adminReviewsLoading, setAdminReviewsLoading] = useState(false);
  const [adminReviewsNotice, setAdminReviewsNotice] = useState("");
  const [adminReviewsError, setAdminReviewsError] = useState("");
  const [moderatingReviewId, setModeratingReviewId] = useState<string | null>(
    null
  );

  // Dashboard review invitation & submission state
  const [reviewState, setReviewState] = useState(initialData.reviewState);
  const [inviteStarHover, setInviteStarHover] = useState<number>(0);
  const [inviteSelectedRating, setInviteSelectedRating] = useState<number>(
    initialData.reviewState.ownReview?.rating ?? 5
  );
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewTargetAnalysisId, setReviewTargetAnalysisId] = useState<
    string | null
  >(initialData.reviewState.triggeredByAnalysisId ?? null);
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [reviewDraftText, setReviewDraftText] = useState(
    initialData.reviewState.ownReview?.reviewText ?? ""
  );
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewDismissing, setReviewDismissing] = useState(false);
  const [reviewFormError, setReviewFormError] = useState("");
  const [reviewFormNotice, setReviewFormNotice] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null);
  const [pdfActionMessage, setPdfActionMessage] = useState("");
  const [pdfActionError, setPdfActionError] = useState("");
  const [deliveringReportId, setDeliveringReportId] = useState<string | null>(
    null
  );
  const [reportDeliveryNotice, setReportDeliveryNotice] = useState("");
  const [reportDeliveryError, setReportDeliveryError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [copiedProfileMemberId, setCopiedProfileMemberId] = useState(false);
  const [showMemberIdCard, setShowMemberIdCard] = useState(false);

  // Edit Profile (name, email, optional WhatsApp, delivery preference) state
  const [editFullName, setEditFullName] = useState(initialData.user.name);
  const [editEmail, setEditEmail] = useState(initialData.user.email);
  const [editCountryCode, setEditCountryCode] = useState<string>(() => {
    const existing = initialData.user.whatsappNumber ?? "";
    const matched = COMMON_COUNTRY_CODES.find((c) =>
      existing.startsWith(c.code)
    );
    return matched ? matched.code : "+91";
  });
  const [editWhatsappInput, setEditWhatsappInput] = useState(() => {
    const existing = initialData.user.whatsappNumber ?? "";
    if (!existing) return "";
    const matched = COMMON_COUNTRY_CODES.find((c) =>
      existing.startsWith(c.code)
    );
    return matched ? existing.slice(matched.code.length) : existing;
  });
  const [editPreferredDelivery, setEditPreferredDelivery] = useState<
    "email" | "whatsapp"
  >(initialData.user.preferredReportDelivery ?? "email");
  const [editGender, setEditGender] = useState<UserGender | "">(
    normalizeUserGender(initialData.user.gender) ?? ""
  );
  const [quickGenderChoice, setQuickGenderChoice] = useState<UserGender | "">(
    normalizeUserGender(initialData.user.gender) ?? ""
  );
  const [savingQuickGender, setSavingQuickGender] = useState(false);
  const [quickGenderError, setQuickGenderError] = useState("");
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [identityError, setIdentityError] = useState("");
  const [identityNotice, setIdentityNotice] = useState("");

  // Change Password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");

  // Plan & consultancy dialog
  const [albaDialog, setAlbaDialog] = useState<AlbaDialogState>(null);
  const [showConsultancyFlow, setShowConsultancyFlow] = useState(false);

  // Profile form state
  const [primaryGoal, setPrimaryGoal] = useState(
    initialData.user.concerns?.primaryGoal || PROFILE_GOAL_OPTIONS[0]
  );
  const [skinType, setSkinType] = useState(
    initialData.user.concerns?.skinType || PROFILE_SKIN_OPTIONS[0]
  );
  const [hairType, setHairType] = useState(
    initialData.user.concerns?.hairType || PROFILE_HAIR_OPTIONS[0]
  );
  const [sensitivity, setSensitivity] = useState(
    initialData.user.concerns?.sensitivity || PROFILE_SENSITIVITY_OPTIONS[1]
  );
  const [currentRoutine, setCurrentRoutine] = useState(
    initialData.user.concerns?.currentRoutine || PROFILE_ROUTINE_OPTIONS[1]
  );
  const [notes, setNotes] = useState(initialData.user.concerns?.notes || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState("");
  const [profileError, setProfileError] = useState("");

  const user = dashboard.user;
  const stats = dashboard.stats;
  const hasUnlimited = Boolean(
    user.unlimitedAccess || user.isFounder || user.isCeo
  );

  const membershipLabel = user.isFounder
    ? "Founder Access"
    : user.isCeo
      ? "CEO Premium Access"
      : user.plan === "starter"
        ? "Starter Plan"
        : user.plan === "progress"
          ? "Progress Plan"
          : user.plan === "premium"
            ? "Premium Plan"
            : "Free Plan";

  const storedAnalyses: StoredAnalysis[] = useMemo(
    () =>
      dashboard.history
        .map((item) => item.storedAnalysis)
        .filter((item): item is StoredAnalysis => item !== null),
    [dashboard.history]
  );

  const latestAnalysis = dashboard.history[0] ?? null;

  const filteredHistory = useMemo(() => {
    if (historyFilter === "all") return dashboard.history;
    return dashboard.history.filter((item) => item.domain === historyFilter);
  }, [dashboard.history, historyFilter]);

  const syncLatestUserProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", {
        method: "GET",
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        authenticated?: boolean;
        user?: DashboardPayload["user"] | null;
      };
      if (data.authenticated && data.user) {
        const latestUser = data.user;
        setDashboard((prev) => ({
          ...prev,
          user: latestUser,
          stats: {
            ...prev.stats,
            availableBasicCredits: latestUser.unlimitedAccess
              ? null
              : latestUser.basicCredits,
            availableAdvancedCredits: latestUser.unlimitedAccess
              ? null
              : latestUser.advancedCredits,
            totalAvailableCredits: latestUser.unlimitedAccess
              ? null
              : latestUser.basicCredits + latestUser.advancedCredits,
            unlimitedAccess: latestUser.unlimitedAccess,
          },
        }));
      }
    } catch {
      // Preserve current verified user snapshot if offline
    }
  }, []);

  const navigateToSection = useCallback((section: DashboardSectionId) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
    setPdfActionError("");
    setPdfActionMessage("");
    if (section === "profile") {
      void syncLatestUserProfile();
    }
    if (typeof window !== "undefined") {
      const nextUrl =
        section === "overview" ? "/dashboard" : `/dashboard?tab=${section}`;
      window.history.replaceState(null, "", nextUrl);
    }
  }, [syncLatestUserProfile]);

  const refreshDashboard = useCallback(async () => {
    setRefreshing(true);
    setGlobalError("");
    try {
      const res = await fetch("/api/dashboard", {
        method: "GET",
        cache: "no-store",
      });
      if (res.status === 401) {
        router.push("/signin?next=%2Fdashboard");
        return;
      }
      if (!res.ok) {
        setGlobalError("Unable to refresh your dashboard data right now.");
        return;
      }
      const nextData = (await res.json()) as DashboardPayload;
      setDashboard(nextData);
      if (nextData.reviewState) {
        setReviewState(nextData.reviewState);
      }
    } catch {
      setGlobalError("Network error while loading dashboard records.");
    } finally {
      setRefreshing(false);
    }
  }, [router]);

  const handleDownloadPdf = async (reportId: string) => {
    if (downloadingPdfId) return;
    setDownloadingPdfId(reportId);
    setPdfActionError("");
    setPdfActionMessage("");

    try {
      const res = await fetch(`/api/analysis/${encodeURIComponent(reportId)}/pdf`, {
        method: "GET",
        cache: "no-store",
      });
      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as {
          error?: string;
          detail?: string;
        };
        setPdfActionError(
          errPayload.error ||
            errPayload.detail ||
            "Unable to download this PDF report."
        );
        return;
      }

      const blob = await res.blob();
      const disposition = res.headers.get("content-disposition") || "";
      const filenameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const filename =
        filenameMatch?.[1] ||
        `skinbeauty-assessment-report-${reportId.slice(0, 8)}.pdf`;

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      setPdfActionMessage("Official PDF report downloaded.");
    } catch {
      setPdfActionError(
        "Network error while fetching your PDF report. Please try again."
      );
    } finally {
      setDownloadingPdfId(null);
    }
  };

  const handleInspectItem = async (item: DashboardAnalysisItem) => {
    if (
      item.recommendations.length > 0 &&
      (item.markers.length > 0 || item.source === "nextjs")
    ) {
      setSelectedItem(item);
      return;
    }

    setDetailLoadingId(item.id);
    setGlobalError("");
    try {
      const res = await fetch(`/api/analysis/${encodeURIComponent(item.id)}`, {
        method: "GET",
        cache: "no-store",
      });
      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as {
          error?: string;
          detail?: string;
        };
        setGlobalError(
          errPayload.error ||
            errPayload.detail ||
            "Unable to retrieve this saved analysis report right now."
        );
        return;
      }
      const detail = (await res.json()) as {
        summary?: string;
        result?: {
          summary?: string;
          detected_concerns?: string[];
          markers?: { index: string; label: string; value: string }[];
          recommendations?: string[];
          suggested_routine?: { phase: string; steps: string[] }[];
          advancedReport?: Record<string, unknown> | null;
        };
      };
      setSelectedItem({
        ...item,
        summary: detail.result?.summary || detail.summary || item.summary,
        detectedConcerns:
          detail.result?.detected_concerns ?? item.detectedConcerns,
        markers: detail.result?.markers ?? item.markers,
        recommendations:
          detail.result?.recommendations ?? item.recommendations,
        suggestedRoutine:
          detail.result?.suggested_routine ?? item.suggestedRoutine,
        advancedReport: detail.result?.advancedReport ?? item.advancedReport,
      });
    } catch {
      setGlobalError("Network error while retrieving this saved report.");
    } finally {
      setDetailLoadingId(null);
    }
  };

  const handleDeleteAnalysis = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    setGlobalError("");
    try {
      const res = await fetch(`/api/analysis/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setGlobalError(err.error || "Could not delete the selected analysis.");
        return;
      }
      if (selectedItem?.id === id) {
        setSelectedItem(null);
      }
      await refreshDashboard();
    } catch {
      setGlobalError("Network error while deleting this analysis record.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    setProfileNotice("");
    setProfileError("");

    try {
      const res = await fetch("/api/auth/concerns", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          primaryGoal,
          skinType,
          hairType,
          sensitivity,
          currentRoutine,
          notes,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        user?: DashboardPayload["user"];
      };
      if (!res.ok) {
        setProfileError(data.error || "Unable to save your profile updates.");
        return;
      }
      if (data.user) {
        setDashboard((prev) => ({ ...prev, user: data.user! }));
      }
      setProfileNotice("Your Skin & Hair profile has been saved.");
    } catch {
      setProfileError("Network error while updating your profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleQuickGenderSave = async () => {
    if (savingQuickGender) return;
    if (!quickGenderChoice) {
      setQuickGenderError("Please select Male or Female before saving.");
      return;
    }
    setSavingQuickGender(true);
    setQuickGenderError("");

    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gender: quickGenderChoice,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        user?: DashboardPayload["user"];
      };
      if (!res.ok || !data.user) {
        setQuickGenderError(
          data.error || "Unable to save gender selection right now."
        );
        return;
      }
      setDashboard((prev) => ({ ...prev, user: data.user! }));
      const syncedGender = normalizeUserGender(data.user.gender) ?? "";
      setEditGender(syncedGender);
      setQuickGenderChoice(syncedGender);
      router.refresh();
    } catch {
      setQuickGenderError("Network error while saving your gender selection.");
    } finally {
      setSavingQuickGender(false);
    }
  };

  const handleSaveIdentityProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingIdentity) return;
    setSavingIdentity(true);
    setIdentityError("");
    setIdentityNotice("");

    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: editFullName.trim(),
          email: editEmail.trim(),
          ...(editGender ? { gender: editGender } : {}),
          whatsappNumber: editWhatsappInput.trim() || null,
          countryCodeHint: editCountryCode,
          preferredReportDelivery: editPreferredDelivery,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        emailChanged?: boolean;
        user?: DashboardPayload["user"];
      };
      if (!res.ok) {
        setIdentityError(
          data.error || "Unable to update your profile details right now."
        );
        return;
      }
      if (data.user) {
        setDashboard((prev) => ({ ...prev, user: data.user! }));
        setEditFullName(data.user.name);
        setEditEmail(data.user.email);
        const syncedGender = normalizeUserGender(data.user.gender) ?? "";
        setEditGender(syncedGender);
        setQuickGenderChoice(syncedGender);
      }
      setIdentityNotice(
        data.emailChanged
          ? "Profile and email address updated immediately while preserving your active session."
          : "Your profile details have been updated."
      );
      router.refresh();
    } catch {
      setIdentityError("Network error while saving profile changes.");
    } finally {
      setSavingIdentity(false);
    }
  };

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingPassword) return;
    setSavingPassword(true);
    setPasswordError("");
    setPasswordNotice("");

    try {
      const res = await fetch("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword: confirmNewPassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setPasswordError(data.error || "Unable to change your password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordNotice(
        data.message ||
          "Password updated securely. Your active session remains signed in."
      );
    } catch {
      setPasswordError("Network error while changing password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleDeliverReport = async (
    analysisId: string,
    channel: "email" | "whatsapp"
  ) => {
    if (deliveringReportId) return;
    setDeliveringReportId(`${analysisId}:${channel}`);
    setReportDeliveryError("");
    setReportDeliveryNotice("");
    try {
      const res = await fetch(
        `/api/reports/${encodeURIComponent(analysisId)}/deliver`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channel }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setReportDeliveryError(
          data.error || "Unable to dispatch report via the chosen channel."
        );
        return;
      }
      setReportDeliveryNotice(data.message || "Report delivered.");
    } catch {
      setReportDeliveryError("Network error while attempting report delivery.");
    } finally {
      setDeliveringReportId(null);
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      if (getSupabaseConfig().configured) {
        const supabase = createClient();
        await supabase?.auth.signOut();
      }
      await fetch("/api/auth/signout", { method: "POST" });
    } finally {
      router.push("/signin");
      router.refresh();
    }
  };

  const currentNavMeta =
    NAV_ITEMS.find((n) => n.id === activeSection) ?? NAV_ITEMS[0];

  const renderSidebarLinks = (mobile = false) => (
    <nav aria-label="Dashboard Navigation" className="flex flex-col gap-1">
      {NAV_ITEMS.map((item) => {
        const active = activeSection === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={active ? "page" : undefined}
            onClick={() => navigateToSection(item.id)}
            className={`cursor-pointer w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-left font-body text-[14px] transition-all border ${
              active
                ? "bg-[#EAF2EE] text-[#0F3D2E] border-[#B8D0C3] font-medium shadow-[0_1px_2px_rgba(15,61,46,0.06)]"
                : "bg-transparent text-[#4D4840] border-transparent hover:bg-[#F3EFE6] hover:text-[#27211C]"
            } ${mobile ? "py-3" : ""}`}
          >
            <NavIcon id={item.id} active={active} />
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
      {user.isCeo && user.role === "ceo" && (
        <Link
          href="/ceo"
          className="mt-2 w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 font-body text-[13.5px] font-medium border border-[#C5A477] bg-[#FBF4E6] text-[#27211C] hover:bg-[#F5E9D0] transition"
        >
          <span>CEO Control Centre</span>
          <span className="font-label text-[9.5px] uppercase tracking-[0.1em] text-[#7A6448]">
            Private
          </span>
        </Link>
      )}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#FAF8F2] text-[#27211C] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[272px] lg:shrink-0 border-r border-[#E4DFD4] bg-[#FFFFFF]/90 px-4 py-6 justify-between sticky top-0 h-screen overflow-y-auto">
        <div className="flex flex-col gap-6">
          <div className="px-2 flex items-center justify-between gap-2">
            <Link
              href="/"
              className="flex items-center gap-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F3D2E] rounded"
            >
              <Image
                src="/images/skinbeauty-logo.png"
                alt="Skinbeauty4u"
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
              />
              <div className="flex flex-col">
                <span className="font-display italic text-[21px] font-medium leading-tight text-[#27211C] tracking-[0.02em]">
                  Skinbeauty4u
                </span>
                <span className="font-label text-[9.5px] uppercase tracking-[0.14em] text-[#0F3D2E]">
                  Member Studio
                </span>
              </div>
            </Link>
          </div>

          <div className="rounded-xl border border-[#E4DFD4] bg-[#FAF8F2] p-3.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-body text-[13.5px] font-medium text-[#27211C] truncate">
                {user.name}
              </span>
              <span className="inline-flex items-center rounded-full bg-[#EAF2EE] border border-[#B8D0C3] px-2 py-0.5 font-label text-[9.5px] uppercase tracking-[0.08em] text-[#0F3D2E] shrink-0">
                {membershipLabel}
              </span>
            </div>
            <p className="font-label text-[11px] text-[#6B655D] truncate">
              {user.email}
            </p>
            <div className="pt-1.5 mt-1 border-t border-[#E4DFD4] flex items-center justify-between font-label text-[11px] text-[#4D4840]">
              <span>Available Credits</span>
              <span className="font-medium text-[#0F3D2E]">
                {hasUnlimited
                  ? "Unlimited"
                  : `${stats.totalAvailableCredits ?? 0} total`}
              </span>
            </div>
          </div>

          {renderSidebarLinks(false)}
        </div>

        <div className="pt-5 mt-6 border-t border-[#E4DFD4] flex flex-col gap-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-xl border border-[#E4DFD4] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13px] text-[#4D4840] hover:bg-[#F1ECE0] hover:text-[#27211C] transition-colors"
          >
            Back to Public Website
          </Link>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
            className="cursor-pointer inline-flex items-center justify-center rounded-xl border border-[#D8C5B8] bg-[#FFFFFF] px-3.5 py-2.5 font-body text-[13px] text-[#7D2B2B] hover:bg-[#FDF3F2] transition-colors disabled:opacity-60"
          >
            {signingOut ? "Signing Out..." : "Sign Out"}
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar & Slide-over Drawer */}
      <div className="lg:hidden sticky top-0 z-40 border-b border-[#E4DFD4] bg-[#FAF8F2]/95 backdrop-blur-md">
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href="/" className="shrink-0">
              <Image
                src="/images/skinbeauty-logo.png"
                alt="Skinbeauty4u"
                width={28}
                height={28}
                className="h-7 w-7 object-contain"
              />
            </Link>
            <div className="min-w-0">
              <p className="font-label text-[10px] uppercase tracking-[0.12em] text-[#0F3D2E] truncate">
                {membershipLabel}
              </p>
              <p className="font-display text-[17px] leading-tight text-[#27211C] truncate">
                {currentNavMeta.label}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label="Toggle dashboard navigation"
            className="cursor-pointer rounded-full border border-[#C9C2B6] bg-[#FFFFFF] px-3.5 py-1.5 font-body text-[12.5px] font-medium text-[#27211C] shrink-0"
          >
            {mobileMenuOpen ? "Close" : "Menu"}
          </button>
        </div>

        {/* Mobile Quick Horizontal Tab Strip */}
        <div className="px-3 pb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {NAV_ITEMS.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateToSection(item.id)}
                className={`cursor-pointer whitespace-nowrap rounded-full px-3 py-1.5 font-body text-[12px] border transition-colors ${
                  active
                    ? "bg-[#0F3D2E] text-[#FAF8F2] border-[#0F3D2E]"
                    : "bg-[#FFFFFF] text-[#4D4840] border-[#E4DFD4]"
                }`}
              >
                {item.shortLabel}
              </button>
            );
          })}
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-[#E4DFD4] bg-[#FFFFFF] px-4 py-4 flex flex-col gap-4 max-h-[75vh] overflow-y-auto shadow-lg">
            <div className="rounded-xl border border-[#E4DFD4] bg-[#FAF8F2] p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-body text-[13.5px] font-medium text-[#27211C] truncate">
                  {user.name}
                </p>
                <p className="font-label text-[11px] text-[#6B655D] truncate">
                  {user.email}
                </p>
              </div>
              <span className="font-label text-[11px] text-[#0F3D2E] font-medium shrink-0">
                {hasUnlimited
                  ? "Unlimited"
                  : `${stats.totalAvailableCredits ?? 0} credits`}
              </span>
            </div>

            {renderSidebarLinks(true)}

            <div className="pt-2 border-t border-[#E4DFD4] flex items-center gap-2.5">
              <Link
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                className="flex-1 text-center rounded-xl border border-[#E4DFD4] bg-[#FAF8F2] px-3 py-2.5 font-body text-[13px] text-[#27211C]"
              >
                Public Homepage
              </Link>
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
                className="cursor-pointer flex-1 rounded-xl border border-[#D8C5B8] bg-[#FFFFFF] px-3 py-2.5 font-body text-[13px] text-[#7D2B2B]"
              >
                {signingOut ? "Signing Out..." : "Sign Out"}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 lg:py-10 flex flex-col gap-6">
          {/* Top Contextual Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-[#E4DFD4]">
            <div>
              <p className="font-label text-[10.5px] uppercase tracking-[0.14em] text-[#0F3D2E]">
                <span className="font-display italic text-[14px] normal-case tracking-[0.02em]">
                  Skinbeauty4u
                </span>{" "}
                · Personal Care Dashboard
              </p>
              <h1 className="font-display text-[28px] sm:text-[34px] leading-tight text-[#27211C] mt-0.5">
                {currentNavMeta.label}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void refreshDashboard()}
                disabled={refreshing}
                className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FFFFFF] px-4 py-2 font-body text-[12.5px] text-[#4D4840] hover:border-[#0F3D2E] hover:text-[#0F3D2E] transition-colors disabled:opacity-60"
              >
                {refreshing ? "Refreshing..." : "Refresh Data"}
              </button>
              <button
                type="button"
                onClick={() => navigateToSection("skin-analysis")}
                className="cursor-pointer rounded-full bg-[#0F3D2E] text-[#FAF8F2] px-4 py-2 font-body text-[12.5px] font-medium hover:bg-[#174F3D] transition-colors"
              >
                New Skin Scan
              </button>
            </div>
          </div>

          {globalError && (
            <div
              role="alert"
              className="rounded-xl border border-[#C67B7B] bg-[#FBF2F2] px-4 py-3 font-body text-[13.5px] text-[#8E2A2A]"
            >
              {globalError}
            </div>
          )}

          {pdfActionError && (
            <div
              role="alert"
              className="rounded-xl border border-[#C67B7B] bg-[#FBF2F2] px-4 py-3 font-body text-[13.5px] text-[#8E2A2A]"
            >
              {pdfActionError}
            </div>
          )}

          {pdfActionMessage && (
            <div
              aria-live="polite"
              className="rounded-xl border border-[#B8D0C3] bg-[#EAF2EE] px-4 py-3 font-body text-[13.5px] text-[#0F3D2E]"
            >
              {pdfActionMessage}
            </div>
          )}

          {/* 1. DASHBOARD OVERVIEW */}
          {activeSection === "overview" && (
            <div className="flex flex-col gap-6">
              {!normalizeUserGender(user.gender) && (
                <section
                  data-testid="dashboard-gender-completion-card"
                  aria-labelledby="complete-gender-heading"
                  className="rounded-2xl border border-[#C5A477] bg-gradient-to-br from-[#FBF8EF] via-[#FFFFFF] to-[#F6EFE0] p-5 sm:p-6 shadow-[0_14px_34px_-18px_rgba(145,121,88,0.28)] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex flex-col gap-1.5 max-w-[60ch]">
                    <span className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                      Action Required · Profile Completion
                    </span>
                    <h2
                      id="complete-gender-heading"
                      className="font-display text-[22px] sm:text-[24px] leading-tight text-[#27211C]"
                    >
                      Select your gender to complete your Skinbeauty4u profile
                    </h2>
                    <p className="font-body text-[13.5px] text-[#5D584F] leading-relaxed">
                      Older accounts do not have a saved gender. Choose Male or Female below to display the matching illustrated avatar on your Digital Member ID card and enable tailored non-diagnostic AI skin analysis.
                    </p>
                    {quickGenderError && (
                      <p
                        role="alert"
                        className="font-body text-[12.5px] text-[#8E2A2A]"
                      >
                        {quickGenderError}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {(["male", "female"] as const).map((option) => {
                      const active = quickGenderChoice === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          data-testid={`quick-gender-${option}`}
                          aria-pressed={active}
                          onClick={() => {
                            setQuickGenderChoice(option);
                            if (quickGenderError) setQuickGenderError("");
                          }}
                          className={`cursor-pointer rounded-full border px-4 py-2 font-body text-[13px] font-medium transition-colors ${
                            active
                              ? "border-[#292721] bg-[#292721] text-[#FFFFFF]"
                              : "border-[#C5A477] bg-[#FFFFFF] text-[#27211C] hover:bg-[#FAF6EA]"
                          }`}
                        >
                          {option === "male" ? "Male" : "Female"}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      data-testid="quick-gender-save"
                      disabled={savingQuickGender || !quickGenderChoice}
                      onClick={() => void handleQuickGenderSave()}
                      className="cursor-pointer rounded-full bg-[#0F3D2E] px-5 py-2 font-body text-[13px] font-medium text-[#FFFFFF] hover:bg-[#195340] disabled:opacity-50"
                    >
                      {savingQuickGender ? "Saving..." : "Save Gender"}
                    </button>
                  </div>
                </section>
              )}

              {/* Review Invitation Card — triggered after completing a skin analysis */}
              {reviewState.status === "pending" && (
                <section
                  aria-labelledby="dashboard-review-invite-heading"
                  className="animate-gentle-float rounded-2xl border border-[#C5A477]/80 bg-gradient-to-br from-[#FBF9F3] via-[#FFFFFF] to-[#F7F1E3] p-6 sm:p-7 shadow-[0_18px_40px_-18px_rgba(145,121,88,0.28)] flex flex-col lg:flex-row lg:items-center justify-between gap-5 transition-all"
                >
                  <div className="flex flex-col gap-2 max-w-[58ch]">
                    <span className="font-label text-[10px] uppercase tracking-[0.16em] text-[#7A6448]">
                      Your Feedback Matters ·{" "}
                      <em className="font-display italic normal-case text-[13px] tracking-normal text-[#27211C]">
                        Skinbeauty4u
                      </em>
                    </span>
                    <h2
                      id="dashboard-review-invite-heading"
                      className="font-display text-[25px] sm:text-[29px] leading-tight text-[#27211C]"
                    >
                      How was your Skinbeauty4u experience?
                    </h2>
                    <p className="font-body text-[14px] text-[#5D584F] leading-relaxed">
                      Your feedback helps us improve our AI skin analysis and personalised skincare experience.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    <div
                      role="radiogroup"
                      aria-label="Rate your Skinbeauty4u experience"
                      className="inline-flex items-center gap-1 rounded-full bg-[#FFFFFF] border border-[#DFD5BE] px-3.5 py-2"
                    >
                      {[1, 2, 3, 4, 5].map((star) => {
                        const active =
                          star <= (inviteStarHover || inviteSelectedRating);
                        return (
                          <button
                            key={star}
                            type="button"
                            role="radio"
                            aria-checked={inviteSelectedRating === star}
                            aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
                            onMouseEnter={() => setInviteStarHover(star)}
                            onMouseLeave={() => setInviteStarHover(0)}
                            onClick={() => {
                              setInviteSelectedRating(star);
                              setReviewFormError("");
                            }}
                            className={`cursor-pointer p-1 rounded-full transition-transform hover:scale-110 ${
                              active ? "text-[#B69A69]" : "text-[#D4CCB9]"
                            }`}
                          >
                            <svg
                              viewBox="0 0 24 24"
                              fill={active ? "currentColor" : "none"}
                              stroke="currentColor"
                              strokeWidth={active ? "1.2" : "1.6"}
                              aria-hidden="true"
                              className="h-5 w-5"
                            >
                              <path d="M12 2.75l2.74 5.55 6.13.89-4.43 4.32 1.05 6.1L12 16.73 6.51 19.61l1.05-6.1-4.43-4.32 6.13-.89L12 2.75z" />
                            </svg>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingReviewId(null);
                          setReviewTargetAnalysisId(
                            reviewState.triggeredByAnalysisId ?? null
                          );
                          setReviewDraftText("");
                          setReviewFormError("");
                          setReviewFormNotice("");
                          setReviewModalOpen(true);
                        }}
                        className="btn-3d-tactile cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] border border-[#C5A477]/65 px-5 py-2.5 font-label text-[11px] uppercase tracking-[0.12em] font-medium hover:bg-[#3A312A] transition-colors whitespace-nowrap"
                      >
                        Write a Review
                      </button>
                      <button
                        type="button"
                        disabled={reviewDismissing}
                        onClick={() => {
                          setReviewDismissing(true);
                          void fetch("/api/reviews/invitation", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            credentials: "same-origin",
                            body: JSON.stringify({ action: "dismiss" }),
                          })
                            .then((res) => {
                              if (res.ok) {
                                setReviewState((prev) => ({
                                  ...prev,
                                  status: "dismissed",
                                }));
                              }
                            })
                            .finally(() => setReviewDismissing(false));
                        }}
                        className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FFFFFF] px-4 py-2.5 font-body text-[12.5px] text-[#5D584F] hover:border-[#8D6E42] hover:text-[#27211C] transition-colors disabled:opacity-60 whitespace-nowrap"
                      >
                        {reviewDismissing ? "Saving..." : "Maybe Later"}
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {reviewFormNotice && (
                <div
                  role="status"
                  className="rounded-xl border border-[#B8D0C3] bg-[#EAF2EE] px-4 py-3 font-body text-[13.5px] text-[#0F3D2E] flex flex-wrap items-center justify-between gap-2"
                >
                  <span>{reviewFormNotice}</span>
                  <Link
                    href="/#footer-customer-reviews-heading"
                    className="font-medium underline underline-offset-4 hover:text-[#27211C]"
                  >
                    View on Homepage
                  </Link>
                </div>
              )}

              {/* Subtle access to review submission/editing after dismissal or prior submission */}
              {(reviewState.status === "dismissed" ||
                (reviewState.myReviews?.length ?? 0) > 0 ||
                reviewState.ownReview !== null) && (
                <div className="rounded-xl border border-[#E5DEC9] bg-[#FBF9F3] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-body text-[13px] text-[#5D584F]">
                    {reviewState.ownReview
                      ? `Latest review published (${reviewState.ownReview.rating}/5 stars${
                          (reviewState.myReviews?.length ?? 0) > 1
                            ? ` · ${reviewState.myReviews.length} total reviews`
                            : ""
                        })`
                      : "Want to share feedback about your AI skin analysis later?"}
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    {(() => {
                      const reviewedSet = new Set(
                        reviewState.reviewedAnalysisIds ?? []
                      );
                      const unreviewedSkin = dashboard.history.find(
                        (h) => h.domain === "skin" && !reviewedSet.has(h.id)
                      );
                      if (unreviewedSkin) {
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingReviewId(null);
                              setReviewTargetAnalysisId(unreviewedSkin.id);
                              setInviteSelectedRating(5);
                              setReviewDraftText("");
                              setReviewFormError("");
                              setReviewFormNotice("");
                              setReviewModalOpen(true);
                            }}
                            className="cursor-pointer font-body text-[12.5px] font-medium text-[#7A6448] hover:text-[#27211C] underline underline-offset-4"
                          >
                            Review Latest Analysis
                          </button>
                        );
                      }
                      if (reviewState.ownReview) {
                        const latestRev = reviewState.ownReview;
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingReviewId(latestRev.id);
                              setReviewTargetAnalysisId(
                                latestRev.analysisId ?? null
                              );
                              setInviteSelectedRating(latestRev.rating);
                              setReviewDraftText(latestRev.reviewText);
                              setReviewFormError("");
                              setReviewFormNotice("");
                              setReviewModalOpen(true);
                            }}
                            className="cursor-pointer font-body text-[12.5px] font-medium text-[#7A6448] hover:text-[#27211C] underline underline-offset-4"
                          >
                            Edit Latest Review
                          </button>
                        );
                      }
                      return null;
                    })()}
                  </div>
                </div>
              )}

              {/* Personalized Welcome Banner */}
              <section className="rounded-2xl border border-[#D9E2DC] bg-gradient-to-br from-[#FFFFFF] via-[#FAF8F2] to-[#EEF4F1] p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-[0_10px_28px_-18px_rgba(15,61,46,0.18)]">
                <div className="flex flex-col gap-2 max-w-[60ch]">
                  <span className="inline-flex self-start items-center rounded-full bg-[#EAF2EE] border border-[#B8D0C3] px-3 py-1 font-label text-[10px] uppercase tracking-[0.12em] text-[#0F3D2E]">
                    {membershipLabel}
                  </span>
                  <h2 className="font-display text-[26px] sm:text-[30px] leading-tight text-[#27211C]">
                    Welcome back, {user.name}
                  </h2>
                  <p className="font-body text-[14.5px] text-[#5D584F] leading-relaxed">
                    Your private beauty-tech workspace tracks completed AI skin and hair assessments, downloadable PDF consultancy reports, and personalized care preferences.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigateToSection("skin-analysis")}
                    className="cursor-pointer rounded-full bg-[#0F3D2E] text-[#FAF8F2] px-5 py-2.5 font-body text-[13.5px] font-medium hover:bg-[#174F3D] transition-colors"
                  >
                    Start Skin Analysis
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSection("hair-analysis")}
                    className="cursor-pointer rounded-full border border-[#C5A477] bg-[#FFFFFF] text-[#27211C] px-5 py-2.5 font-body text-[13.5px] font-medium hover:bg-[#F5EFE4] transition-colors"
                  >
                    Start Hair Analysis
                  </button>
                </div>
              </section>

              {/* Real Statistics Row */}
              <section
                aria-label="Account Analysis Summary"
                className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
              >
                <div className="rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-5 flex flex-col gap-1.5">
                  <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#6B655D]">
                    Completed Skin Analyses
                  </span>
                  <span className="font-display text-[32px] text-[#27211C]">
                    {stats.totalSkinAnalyses}
                  </span>
                  <span className="font-body text-[12.5px] text-[#6B655D]">
                    Recorded in your account
                  </span>
                </div>

                <div className="rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-5 flex flex-col gap-1.5">
                  <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#6B655D]">
                    Completed Hair Analyses
                  </span>
                  <span className="font-display text-[32px] text-[#27211C]">
                    {stats.totalHairAnalyses}
                  </span>
                  <span className="font-body text-[12.5px] text-[#6B655D]">
                    Recorded in your account
                  </span>
                </div>

                <div className="rounded-2xl border border-[#D9E2DC] bg-[#FFFFFF] p-5 flex flex-col gap-1.5">
                  <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#0F3D2E]">
                    Basic Credits Left
                  </span>
                  <span className="font-display text-[32px] text-[#0F3D2E]">
                    {hasUnlimited
                      ? "Unlimited"
                      : user.plan === "free"
                        ? `${user.basicCredits}/2`
                        : user.basicCredits}
                  </span>
                  <span className="font-body text-[12.5px] text-[#6B655D]">
                    {hasUnlimited ? "Complimentary access" : "For Basic AI Skin/Hair"}
                  </span>
                </div>

                <div className="rounded-2xl border border-[#D9E2DC] bg-[#FFFFFF] p-5 flex flex-col gap-1.5">
                  <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#0F3D2E]">
                    Advanced Credits Left
                  </span>
                  <span className="font-display text-[32px] text-[#0F3D2E]">
                    {hasUnlimited
                      ? "Unlimited"
                      : user.plan === "free"
                        ? `${user.advancedCredits}/2`
                        : user.advancedCredits}
                  </span>
                  <span className="font-body text-[12.5px] text-[#6B655D]">
                    {hasUnlimited
                      ? "Full PDF report privilege"
                      : "Includes PDF report download"}
                  </span>
                </div>
              </section>

              {/* Latest Assessment Summary + Recent Reports */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <section className="lg:col-span-7 rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-6 flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EFECE4]">
                    <div>
                      <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#0F3D2E]">
                        Latest Assessment Summary
                      </span>
                      <h3 className="font-display text-[22px] text-[#27211C]">
                        {latestAnalysis
                          ? latestAnalysis.title
                          : "No Completed Assessments Yet"}
                      </h3>
                    </div>
                    {latestAnalysis && (
                      <span className="rounded-full bg-[#FAF8F2] border border-[#E4DFD4] px-3 py-1 font-label text-[10.5px] text-[#5D584F]">
                        {formatShortDate(latestAnalysis.createdAt)}
                      </span>
                    )}
                  </div>

                  {latestAnalysis ? (
                    <div className="flex flex-col gap-4">
                      <p className="font-body text-[14.5px] leading-relaxed text-[#4D4840]">
                        {latestAnalysis.summary ||
                          "Assessment completed and saved to your private account."}
                      </p>

                      {latestAnalysis.overallScore !== null && (
                        <div className="inline-flex self-start items-center gap-3 rounded-xl bg-[#EAF2EE] border border-[#B8D0C3] px-4 py-2.5">
                          <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#0F3D2E]">
                            {latestAnalysis.domain === "hair"
                              ? "Visible Hair Score"
                              : "Skin Index"}
                          </span>
                          <span className="font-display text-[22px] text-[#0F3D2E]">
                            {latestAnalysis.overallScore}/100
                          </span>
                        </div>
                      )}

                      {latestAnalysis.detectedConcerns.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {latestAnalysis.detectedConcerns.slice(0, 5).map((c) => (
                            <span
                              key={c}
                              className="rounded-full border border-[#E4DFD4] bg-[#FAF8F2] px-3 py-1 font-body text-[12px] text-[#4D4840]"
                            >
                              {c}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="pt-2 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => void handleInspectItem(latestAnalysis)}
                          className="cursor-pointer rounded-full border border-[#27211C] bg-[#FFFFFF] px-4 py-2 font-body text-[13px] font-medium text-[#27211C] hover:bg-[#FAF8F2]"
                        >
                          Inspect Full Details
                        </button>
                        {latestAnalysis.hasPdfAccess && (
                          <button
                            type="button"
                            disabled={downloadingPdfId === latestAnalysis.id}
                            onClick={() => void handleDownloadPdf(latestAnalysis.id)}
                            className="cursor-pointer rounded-full bg-[#0F3D2E] text-[#FAF8F2] px-4 py-2 font-body text-[13px] font-medium hover:bg-[#174F3D] disabled:opacity-60"
                          >
                            {downloadingPdfId === latestAnalysis.id
                              ? "Preparing PDF..."
                              : "Download Official PDF Report"}
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-[#D7D1C5] bg-[#FAF8F2] p-6 flex flex-col gap-3 items-start">
                      <p className="font-body text-[14px] text-[#5D584F]">
                        You have not completed an AI skin or hair analysis yet. Upload a clear natural-light photo to generate your personalized observations and PDF report.
                      </p>
                      <button
                        type="button"
                        onClick={() => navigateToSection("skin-analysis")}
                        className="cursor-pointer rounded-full bg-[#0F3D2E] text-[#FAF8F2] px-4 py-2 font-body text-[13px] font-medium"
                      >
                        Run Your First Skin Analysis
                      </button>
                    </div>
                  )}
                </section>

                {/* Recent Activity & Downloadable Reports */}
                <section className="lg:col-span-5 rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-6 flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EFECE4]">
                    <div>
                      <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                        Recent Activity &amp; Reports
                      </span>
                      <h3 className="font-display text-[22px] text-[#27211C]">
                        Recent Assessments
                      </h3>
                    </div>
                    {dashboard.history.length > 0 && (
                      <button
                        type="button"
                        onClick={() => navigateToSection("history")}
                        className="cursor-pointer font-body text-[12.5px] font-medium text-[#0F3D2E] hover:underline"
                      >
                        View All
                      </button>
                    )}
                  </div>

                  {dashboard.history.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#D7D1C5] bg-[#FAF8F2] p-5">
                      <p className="font-body text-[13.5px] text-[#5D584F]">
                        Your recent AI analyses and downloadable PDF consultancy reports will appear here as soon as you complete a scan.
                      </p>
                    </div>
                  ) : (
                    <ul className="flex flex-col gap-3">
                      {dashboard.history.slice(0, 4).map((entry) => (
                        <li
                          key={entry.id}
                          className="rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] p-3.5 flex flex-col gap-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#0F3D2E]">
                              {entry.domain === "hair" ? "Hair AI" : "Skin AI"} ·{" "}
                              {entry.tier}
                            </span>
                            <span className="font-label text-[10.5px] text-[#6B655D]">
                              {formatShortDate(entry.createdAt)}
                            </span>
                          </div>
                          <p className="font-body text-[13px] text-[#27211C] line-clamp-2">
                            {entry.summary || entry.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => void handleInspectItem(entry)}
                              className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FFFFFF] px-3 py-1 font-body text-[11.5px] text-[#27211C] hover:border-[#0F3D2E]"
                            >
                              View
                            </button>
                            {entry.hasPdfAccess && (
                              <button
                                type="button"
                                disabled={downloadingPdfId === entry.id}
                                onClick={() => void handleDownloadPdf(entry.id)}
                                className="cursor-pointer rounded-full bg-[#EAF2EE] border border-[#B8D0C3] px-3 py-1 font-body text-[11.5px] font-medium text-[#0F3D2E] hover:bg-[#DCE9E2] disabled:opacity-60"
                              >
                                {downloadingPdfId === entry.id
                                  ? "Downloading..."
                                  : "PDF Report"}
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              {(user.isFounder || user.isCeo) && (
                <section className="rounded-2xl border border-[#C5A477]/65 bg-[#FFFFFF] p-6 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EFECE4]">
                    <div>
                      <span className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                        Restricted Internal Telemetry · Founder &amp; CEO Only
                      </span>
                      <h3 className="font-display text-[22px] text-[#27211C] mt-0.5">
                        AI Engine Diagnostics &amp; Health Monitor
                      </h3>
                    </div>
                    <button
                      type="button"
                      disabled={diagnosticsLoading}
                      onClick={() => {
                        setDiagnosticsLoading(true);
                        setDiagnosticsError("");
                        void fetch("/api/admin/diagnostics", {
                          credentials: "same-origin",
                        })
                          .then(async (res) => {
                            if (!res.ok) {
                              throw new Error("Unable to load AI diagnostics.");
                            }
                            return res.json();
                          })
                          .then((payload) => setDiagnosticsData(payload))
                          .catch((err) =>
                            setDiagnosticsError(
                              err instanceof Error ? err.message : "Failed to load diagnostics."
                            )
                          )
                          .finally(() => setDiagnosticsLoading(false));
                      }}
                      className="cursor-pointer rounded-full border border-[#0F3D2E]/35 bg-[#FAF8F2] px-4 py-1.5 font-body text-[12.5px] font-medium text-[#0F3D2E] hover:bg-[#EAF2EE] disabled:opacity-60"
                    >
                      {diagnosticsLoading ? "Refreshing..." : diagnosticsData ? "Refresh Telemetry" : "Load Live Diagnostics"}
                    </button>
                  </div>

                  {diagnosticsError && (
                    <p className="font-body text-[13px] text-[#8E2A2A]">
                      {diagnosticsError}
                    </p>
                  )}

                  {diagnosticsData ? (
                    <div className="flex flex-col gap-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] p-3">
                          <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#6B655D]">
                            Gemini Provider
                          </span>
                          <p className="font-body text-[13px] font-medium text-[#27211C] mt-1">
                            {diagnosticsData.readiness.geminiConfigured ? "Configured" : "Missing Key"}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] p-3">
                          <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#6B655D]">
                            Primary Model
                          </span>
                          <p className="font-body text-[13px] font-medium text-[#27211C] mt-1">
                            {diagnosticsData.readiness.primaryVisionModel || "Unset"}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] p-3">
                          <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#6B655D]">
                            FastAPI CV Service
                          </span>
                          <p className="font-body text-[13px] font-medium text-[#27211C] mt-1">
                            {diagnosticsData.readiness.fastApiReachable
                              ? `Online (${diagnosticsData.readiness.fastApiDatabaseBackend || "db"})`
                              : "Offline / Serverless Only"}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] p-3">
                          <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#6B655D]">
                            Recent Failures
                          </span>
                          <p className="font-body text-[13px] font-medium text-[#27211C] mt-1">
                            {diagnosticsData.summary.recentFailures} / {diagnosticsData.summary.totalBufferedEvents}
                          </p>
                        </div>
                      </div>

                      {diagnosticsData.events.length === 0 ? (
                        <p className="font-body text-[13px] text-[#5D584F]">
                          No analysis requests recorded in the current server worker window yet.
                        </p>
                      ) : (
                        <div className="overflow-x-auto rounded-xl border border-[#EAE5DA]">
                          <table className="w-full text-left border-collapse text-[12px] font-body">
                            <thead className="bg-[#FAF8F2] text-[#6B655D] font-label text-[10px] uppercase tracking-[0.08em]">
                              <tr>
                                <th className="py-2 px-3">Request</th>
                                <th className="py-2 px-3">Stage / Status</th>
                                <th className="py-2 px-3">Model</th>
                                <th className="py-2 px-3">Credit Tx</th>
                                <th className="py-2 px-3">Duration</th>
                              </tr>
                            </thead>
                            <tbody>
                              {diagnosticsData.events.slice(0, 8).map((ev) => (
                                <tr key={ev.requestId} className="border-t border-[#EFECE4]">
                                  <td className="py-2 px-3 font-mono text-[11px] text-[#27211C]">
                                    {ev.requestId}
                                  </td>
                                  <td className="py-2 px-3">
                                    <span
                                      className={`font-medium ${
                                        ev.ok ? "text-[#0F3D2E]" : "text-[#8E2A2A]"
                                      }`}
                                    >
                                      {ev.errorCode} ({ev.httpStatus})
                                    </span>
                                    <div className="text-[11px] text-[#6B655D] truncate max-w-[260px]">
                                      {ev.safeMessage}
                                    </div>
                                  </td>
                                  <td className="py-2 px-3 text-[#4A433D]">
                                    {ev.model || "—"}
                                  </td>
                                  <td className="py-2 px-3 text-[#4A433D]">
                                    {ev.creditTxStatus}
                                  </td>
                                  <td className="py-2 px-3 text-[#4A433D]">
                                    {ev.durationMs}ms
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="font-body text-[13px] text-[#5D584F]">
                      Click &ldquo;Load Live Diagnostics&rdquo; to inspect Gemini provider readiness, active model resolution, and sanitized recent failure events.
                    </p>
                  )}
                </section>
              )}

              {(user.isFounder || user.isCeo) && (
                <section className="rounded-2xl border border-[#C5A477]/65 bg-[#FFFFFF] p-6 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EFECE4]">
                    <div>
                      <span className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                        Published Customer Reviews · Official Controls
                      </span>
                      <h3 className="font-display text-[22px] text-[#27211C] mt-0.5">
                        Customer Review Management
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(["all", "deleted"] as const).map(
                        (tab) => (
                          <button
                            key={tab}
                            type="button"
                            onClick={() => {
                              setAdminReviewFilter(tab);
                              setAdminReviewsLoading(true);
                              setAdminReviewsError("");
                              setAdminReviewsNotice("");
                              void fetch(
                                `/api/admin/reviews?status=${encodeURIComponent(tab)}`,
                                { credentials: "same-origin", cache: "no-store" }
                              )
                                .then(async (res) => {
                                  if (!res.ok) {
                                    throw new Error(
                                      "Unable to load customer reviews."
                                    );
                                  }
                                  return res.json();
                                })
                                .then(
                                  (payload: {
                                    tableReady?: boolean;
                                    reviews?: Array<{
                                      id: string;
                                      analysisId?: string | null;
                                      authorName: string;
                                      rating: number;
                                      reviewText: string;
                                      isVerifiedUser: boolean;
                                      status: string;
                                      createdAt: string;
                                    }>;
                                    notice?: string;
                                  }) => {
                                    setAdminReviews(payload.reviews || []);
                                    setAdminReviewsNotice(payload.notice || "");
                                  }
                                )
                                .catch((err) =>
                                  setAdminReviewsError(
                                    err instanceof Error
                                      ? err.message
                                      : "Failed to load customer reviews."
                                  )
                                )
                                .finally(() => setAdminReviewsLoading(false));
                            }}
                            className={`cursor-pointer rounded-full px-3 py-1 font-label text-[10.5px] uppercase tracking-[0.1em] border ${
                              adminReviewFilter === tab
                                ? "bg-[#27211C] text-[#FAF8F2] border-[#27211C]"
                                : "bg-[#FAF8F2] text-[#4A433D] border-[#D7D1C5] hover:border-[#8D6E42]"
                            }`}
                          >
                            {tab === "all" ? "Published" : "Deleted"}
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        disabled={adminReviewsLoading}
                        onClick={() => {
                          setAdminReviewsLoading(true);
                          setAdminReviewsError("");
                          setAdminReviewsNotice("");
                          void fetch(
                            `/api/admin/reviews?status=${encodeURIComponent(adminReviewFilter)}`,
                            { credentials: "same-origin", cache: "no-store" }
                          )
                            .then(async (res) => {
                              if (!res.ok) {
                                throw new Error("Unable to load customer reviews.");
                              }
                              return res.json();
                            })
                            .then(
                              (payload: {
                                tableReady?: boolean;
                                reviews?: Array<{
                                  id: string;
                                  analysisId?: string | null;
                                  authorName: string;
                                  rating: number;
                                  reviewText: string;
                                  isVerifiedUser: boolean;
                                  status: string;
                                  createdAt: string;
                                }>;
                                notice?: string;
                              }) => {
                                setAdminReviews(payload.reviews || []);
                                setAdminReviewsNotice(payload.notice || "");
                              }
                            )
                            .catch((err) =>
                              setAdminReviewsError(
                                err instanceof Error
                                  ? err.message
                                  : "Failed to load customer reviews."
                              )
                            )
                            .finally(() => setAdminReviewsLoading(false));
                        }}
                        className="cursor-pointer rounded-full border border-[#0F3D2E]/35 bg-[#FAF8F2] px-4 py-1.5 font-body text-[12.5px] font-medium text-[#0F3D2E] hover:bg-[#EAF2EE] disabled:opacity-60"
                      >
                        {adminReviewsLoading
                          ? "Loading..."
                          : adminReviews
                            ? "Refresh"
                            : "Load Reviews"}
                      </button>
                    </div>
                  </div>

                  {adminReviewsError && (
                    <p className="font-body text-[13px] text-[#8E2A2A]">
                      {adminReviewsError}
                    </p>
                  )}

                  {adminReviewsNotice && (
                    <p className="rounded-xl border border-[#C5A477]/50 bg-[#FAF8F2] px-4 py-2.5 font-body text-[13px] text-[#5D584F]">
                      {adminReviewsNotice}
                    </p>
                  )}

                  {adminReviews ? (
                    adminReviews.length === 0 ? (
                      <p className="font-body text-[13px] text-[#5D584F]">
                        No customer reviews found.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-3">
                        {adminReviews.map((rev) => (
                          <div
                            key={rev.id}
                            className="rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] p-4 flex flex-col gap-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-display text-[17px] font-medium text-[#27211C]">
                                  {rev.authorName}
                                </span>
                                <span className="font-label text-[11px] text-[#B69A69]">
                                  {"★".repeat(rev.rating)}
                                  {"☆".repeat(Math.max(0, 5 - rev.rating))} ({rev.rating}/5)
                                </span>
                                {rev.isVerifiedUser && (
                                  <span className="rounded-full bg-[#EAF2EE] border border-[#B8D0C3] px-2 py-0.5 font-label text-[9.5px] uppercase tracking-[0.08em] text-[#0F3D2E]">
                                    Verified User
                                  </span>
                                )}
                              </div>

                              <span
                                className={`rounded-full px-2.5 py-0.5 font-label text-[10px] uppercase tracking-[0.1em] ${
                                  rev.status === "deleted"
                                    ? "bg-[#FDF3F2] text-[#8E2A2A]"
                                    : "bg-[#EAF2EE] text-[#0F3D2E]"
                                }`}
                              >
                                {rev.status === "deleted" ? "Deleted" : "Published"}
                              </span>
                            </div>

                            <p className="font-body text-[13.5px] text-[#3A332C] leading-relaxed">
                              {rev.reviewText || "Rating only (no written comment)."}
                            </p>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#E5DEC9] text-[12px]">
                              <span className="font-body text-[#6B655D]">
                                Submitted {formatShortDate(rev.createdAt)}
                              </span>
                              {rev.status !== "deleted" && (
                                <button
                                  type="button"
                                  disabled={moderatingReviewId === rev.id}
                                  onClick={() => {
                                    setModeratingReviewId(rev.id);
                                    setAdminReviewsError("");
                                    void fetch(
                                      `/api/admin/reviews/${encodeURIComponent(rev.id)}`,
                                      {
                                        method: "DELETE",
                                        credentials: "same-origin",
                                      }
                                    )
                                      .then((res) => {
                                        if (!res.ok) {
                                          throw new Error(
                                            "Unable to delete review."
                                          );
                                        }
                                        setAdminReviews((prev) =>
                                          prev
                                            ? prev.filter(
                                                (item) => item.id !== rev.id
                                              )
                                            : prev
                                        );
                                        if (typeof window !== "undefined") {
                                          window.dispatchEvent(
                                            new CustomEvent(
                                              "skinbeauty:reviews-updated"
                                            )
                                          );
                                        }
                                      })
                                      .catch((err) =>
                                        setAdminReviewsError(
                                          err instanceof Error
                                            ? err.message
                                            : "Delete failed."
                                        )
                                      )
                                      .finally(() =>
                                        setModeratingReviewId(null)
                                      );
                                  }}
                                  className="cursor-pointer rounded-full border border-[#D8C5B8] bg-[#FDF3F2] px-3.5 py-1 font-body text-[11.5px] text-[#8E2A2A] hover:bg-[#F9E3E1] disabled:opacity-60"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  ) : (
                    <p className="font-body text-[13px] text-[#5D584F]">
                      Reviews are published automatically. Click &ldquo;Load Reviews&rdquo; to inspect submitted reviews or delete inappropriate feedback.
                    </p>
                  )}
                </section>
              )}
            </div>
          )}

          {/* 2 & 3. EMBEDDED AI SKIN & HAIR ANALYSIS */}
          {(activeSection === "skin-analysis" ||
            activeSection === "hair-analysis") && (
            <div className="rounded-2xl border border-[#E4DFD4] bg-[#FAF8F2] p-4 sm:p-6">
              <AiAnalysisDashboard
                key={`${user.id}:${activeSection === "hair-analysis" ? "hair" : "skin"}`}
                initialUser={user}
                initialAnalyses={storedAnalyses}
                initialFocus={
                  activeSection === "hair-analysis" ? "hair" : "skin"
                }
                embedded
                onModeChange={(mode) =>
                  navigateToSection(
                    mode === "hair" ? "hair-analysis" : "skin-analysis"
                  )
                }
                onAnalysisCompleted={(updatedUser) => {
                  if (updatedUser) {
                    setDashboard((prev) => ({
                      ...prev,
                      user: updatedUser,
                      stats: {
                        ...prev.stats,
                        availableBasicCredits: updatedUser.unlimitedAccess
                          ? null
                          : updatedUser.basicCredits,
                        availableAdvancedCredits: updatedUser.unlimitedAccess
                          ? null
                          : updatedUser.advancedCredits,
                        totalAvailableCredits: updatedUser.unlimitedAccess
                          ? null
                          : updatedUser.basicCredits + updatedUser.advancedCredits,
                        unlimitedAccess: updatedUser.unlimitedAccess,
                      },
                    }));
                  }
                  void refreshDashboard();
                }}
                onBackToOverview={() => navigateToSection("overview")}
              />
            </div>
          )}

          {/* 4. MY ANALYSIS HISTORY */}
          {activeSection === "history" && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center rounded-full border border-[#E4DFD4] bg-[#FFFFFF] p-1 gap-1">
                  {(
                    [
                      { id: "all", label: `All (${dashboard.history.length})` },
                      {
                        id: "skin",
                        label: `Skin (${stats.totalSkinAnalyses})`,
                      },
                      {
                        id: "hair",
                        label: `Hair (${stats.totalHairAnalyses})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setHistoryFilter(tab.id);
                        setHistoryVisibleCount(10);
                      }}
                      className={`cursor-pointer rounded-full px-4 py-1.5 font-body text-[13px] transition-colors ${
                        historyFilter === tab.id
                          ? "bg-[#0F3D2E] text-[#FAF8F2]"
                          : "text-[#5D584F] hover:text-[#27211C]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredHistory.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#D7D1C5] bg-[#FFFFFF] p-8 text-center flex flex-col items-center gap-3">
                  <p className="font-display text-[22px] text-[#27211C]">
                    No analysis records found
                  </p>
                  <p className="font-body text-[14px] text-[#5D584F] max-w-[48ch]">
                    Completed AI Skin and Hair assessments are stored securely under your account so you can review observations and track changes over time.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => navigateToSection("skin-analysis")}
                      className="cursor-pointer rounded-full bg-[#0F3D2E] text-[#FAF8F2] px-5 py-2.5 font-body text-[13px] font-medium"
                    >
                      Start Skin Analysis
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateToSection("hair-analysis")}
                      className="cursor-pointer rounded-full border border-[#C5A477] bg-[#FFFFFF] px-5 py-2.5 font-body text-[13px] font-medium text-[#27211C]"
                    >
                      Start Hair Analysis
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredHistory.slice(0, historyVisibleCount).map((item) => (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="flex flex-col gap-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="inline-flex items-center rounded-full bg-[#EAF2EE] border border-[#B8D0C3] px-2.5 py-0.5 font-label text-[10px] uppercase tracking-[0.1em] text-[#0F3D2E]">
                              {item.domain === "hair" ? "Hair AI" : "Skin AI"} ·{" "}
                              {item.tier}
                            </span>
                            <span className="inline-flex items-center rounded-full bg-[#FAF8F2] border border-[#E4DFD4] px-2 py-0.5 font-label text-[10px] uppercase tracking-[0.08em] text-[#0F3D2E]">
                              Completed
                            </span>
                          </div>
                          <span className="font-label text-[11px] text-[#6B655D]">
                            {formatDateTime(item.createdAt)}
                          </span>
                        </div>

                        <h3 className="font-display text-[20px] text-[#27211C]">
                          {item.title}
                        </h3>
                        <p className="font-body text-[13.5px] leading-relaxed text-[#4D4840] line-clamp-3">
                          {item.summary || "Assessment saved to your account."}
                        </p>

                        {item.detectedConcerns.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {item.detectedConcerns.slice(0, 4).map((c) => (
                              <span
                                key={c}
                                className="rounded-full bg-[#FAF8F2] border border-[#E4DFD4] px-2.5 py-0.5 font-body text-[11.5px] text-[#5D584F]"
                              >
                                {c}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="pt-3 border-t border-[#EFECE4] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={detailLoadingId === item.id}
                            onClick={() => void handleInspectItem(item)}
                            className="cursor-pointer rounded-full border border-[#27211C] bg-[#FFFFFF] px-3.5 py-1.5 font-body text-[12.5px] font-medium text-[#27211C] hover:bg-[#FAF8F2]"
                          >
                            {detailLoadingId === item.id
                              ? "Loading..."
                              : "View Report"}
                          </button>
                          {item.hasPdfAccess && (
                            <button
                              type="button"
                              disabled={downloadingPdfId === item.id}
                              onClick={() => void handleDownloadPdf(item.id)}
                              className="cursor-pointer rounded-full bg-[#0F3D2E] text-[#FAF8F2] px-3.5 py-1.5 font-body text-[12.5px] font-medium hover:bg-[#174F3D] disabled:opacity-60"
                            >
                              {downloadingPdfId === item.id
                                ? "Preparing PDF..."
                                : "Download PDF"}
                            </button>
                          )}
                          {item.domain === "skin" && (() => {
                            const existingForAnalysis =
                              reviewState.myReviews?.find(
                                (r) => r.analysisId === item.id
                              ) ?? null;
                            if (existingForAnalysis) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingReviewId(existingForAnalysis.id);
                                    setReviewTargetAnalysisId(item.id);
                                    setInviteSelectedRating(
                                      existingForAnalysis.rating
                                    );
                                    setReviewDraftText(
                                      existingForAnalysis.reviewText
                                    );
                                    setReviewFormError("");
                                    setReviewFormNotice("");
                                    setReviewModalOpen(true);
                                  }}
                                  className="cursor-pointer rounded-full border border-[#C5A477]/70 bg-[#FBF6EA] px-3 py-1.5 font-body text-[12px] font-medium text-[#7A5B2B]"
                                >
                                  Reviewed ★ {existingForAnalysis.rating}/5
                                </button>
                              );
                            }
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingReviewId(null);
                                  setReviewTargetAnalysisId(item.id);
                                  setInviteSelectedRating(5);
                                  setReviewDraftText("");
                                  setReviewFormError("");
                                  setReviewFormNotice("");
                                  setReviewModalOpen(true);
                                }}
                                className="cursor-pointer rounded-full border border-[#C5A477] bg-[#FFFFFF] px-3 py-1.5 font-body text-[12px] font-medium text-[#7A5B2B] hover:bg-[#FBF6EA]"
                              >
                                Leave Review
                              </button>
                            );
                          })()}
                        </div>

                        <button
                          type="button"
                          disabled={deletingId === item.id}
                          onClick={() => void handleDeleteAnalysis(item.id)}
                          className="cursor-pointer rounded-full border border-[#E5C9C9] px-3 py-1.5 font-body text-[12px] text-[#8E2A2A] hover:bg-[#FBF2F2] disabled:opacity-60"
                        >
                          {deletingId === item.id ? "Deleting..." : "Delete"}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
                {filteredHistory.length > historyVisibleCount && (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      onClick={() => setHistoryVisibleCount((c) => c + 10)}
                      className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FFFFFF] px-5 py-2 font-body text-[13px] font-medium text-[#27211C] hover:border-[#0F3D2E]"
                    >
                      Load More ({filteredHistory.length - historyVisibleCount} remaining)
                    </button>
                  </div>
                )}
                </div>
              )}
            </div>
          )}

          {/* 5. MY PDF REPORTS */}
          {activeSection === "reports" && (
            <div className="flex flex-col gap-5">
              <div className="rounded-2xl border border-[#D9E2DC] bg-[#EAF2EE]/70 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#0F3D2E]">
                    Official Digitally Issued Reports
                  </p>
                  <p className="font-body text-[14px] text-[#27211C] mt-1">
                    Download your verified Advanced AI Assessment PDF reports directly from secure storage.
                  </p>
                </div>
                <span className="font-label text-[11px] uppercase tracking-[0.08em] text-[#0F3D2E] shrink-0">
                  {dashboard.history.filter((i) => i.hasPdfAccess).length} Ready
                </span>
              </div>

              {dashboard.history.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#D7D1C5] bg-[#FFFFFF] p-8 text-center flex flex-col items-center gap-3">
                  <p className="font-display text-[22px] text-[#27211C]">
                    No PDF reports available yet
                  </p>
                  <p className="font-body text-[14px] text-[#5D584F] max-w-[48ch]">
                    Complete an Advanced AI Skin or Hair Analysis to generate an official <em className="font-display italic text-[16px]">Skinbeauty4u</em> PDF consultancy report with verification ID.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigateToSection("skin-analysis")}
                    className="cursor-pointer rounded-full bg-[#0F3D2E] text-[#FAF8F2] px-5 py-2.5 font-body text-[13px] font-medium"
                  >
                    Generate Your First Report
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {dashboard.history.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="flex flex-col gap-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#0F3D2E]">
                            Report #{item.id.slice(0, 8).toUpperCase()}
                          </span>
                          <span className="text-[#D7D1C5]">·</span>
                          <span className="font-label text-[11px] text-[#6B655D]">
                            {formatDateTime(item.createdAt)}
                          </span>
                          <span className="rounded-full bg-[#FAF8F2] border border-[#E4DFD4] px-2.5 py-0.5 font-label text-[10px] uppercase text-[#5D584F]">
                            {item.tier}
                          </span>
                        </div>
                        <h3 className="font-display text-[20px] text-[#27211C]">
                          {item.title}
                        </h3>
                        <p className="font-body text-[13px] text-[#5D584F] line-clamp-2">
                          {item.summary}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleInspectItem(item)}
                          className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FAF8F2] px-4 py-2 font-body text-[12.5px] text-[#27211C] hover:border-[#0F3D2E]"
                        >
                          Preview &amp; Verify
                        </button>
                        {item.hasPdfAccess ? (
                          <>
                            <button
                              type="button"
                              disabled={downloadingPdfId === item.id}
                              onClick={() => void handleDownloadPdf(item.id)}
                              className="cursor-pointer rounded-full bg-[#0F3D2E] text-[#FAF8F2] px-5 py-2 font-body text-[12.5px] font-medium hover:bg-[#174F3D] disabled:opacity-60"
                            >
                              {downloadingPdfId === item.id
                                ? "Preparing PDF..."
                                : "Download Official PDF Report"}
                            </button>
                            <button
                              type="button"
                              disabled={
                                deliveringReportId === `${item.id}:email`
                              }
                              onClick={() =>
                                void handleDeliverReport(item.id, "email")
                              }
                              className="cursor-pointer rounded-full border border-[#D7D1C5] bg-white px-4 py-2 font-body text-[12px] text-[#27211C] hover:border-[#0F3D2E]"
                            >
                              {deliveringReportId === `${item.id}:email`
                                ? "Sending Email..."
                                : "Email Report"}
                            </button>
                            {user.whatsappNumber && (
                              <button
                                type="button"
                                disabled={
                                  deliveringReportId === `${item.id}:whatsapp`
                                }
                                onClick={() =>
                                  void handleDeliverReport(item.id, "whatsapp")
                                }
                                className="cursor-pointer rounded-full border border-[#D7D1C5] bg-white px-4 py-2 font-body text-[12px] text-[#5D584F] hover:border-[#C5A477]"
                              >
                                {dashboard.whatsappIntegration.configured
                                  ? "Send via WhatsApp"
                                  : "WhatsApp (Unavailable)"}
                              </button>
                            )}
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => navigateToSection("payments")}
                            className="cursor-pointer rounded-full border border-[#C5A477] bg-[#FFFFFF] px-4 py-2 font-body text-[12.5px] text-[#7A6448]"
                          >
                            Requires Advanced Plan / Credit
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {reportDeliveryError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[#E8C5BF] bg-[#FBECEA] px-4 py-3 font-body text-[13px] text-[#8E352B]"
                    >
                      {reportDeliveryError}
                    </div>
                  )}
                  {reportDeliveryNotice && (
                    <div
                      role="status"
                      className="rounded-xl border border-[#B8D0C3] bg-[#EAF2EE] px-4 py-3 font-body text-[13px] text-[#0F3D2E]"
                    >
                      {reportDeliveryNotice}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 6. PAYMENTS & PLANS */}
          {activeSection === "payments" && (
            <div className="flex flex-col gap-6">
              {/* Current Account Membership & Credits */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 rounded-2xl border border-[#D9E2DC] bg-[#FFFFFF] p-6 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#0F3D2E]">
                        Active Account Plan
                      </span>
                      <h2 className="font-display text-[28px] text-[#27211C]">
                        {membershipLabel}
                      </h2>
                    </div>
                    <span className="rounded-full bg-[#EAF2EE] border border-[#B8D0C3] px-3.5 py-1 font-label text-[10.5px] uppercase tracking-[0.1em] text-[#0F3D2E]">
                      Active
                    </span>
                  </div>

                  <p className="font-body text-[14px] text-[#5D584F]">
                    {hasUnlimited
                      ? "Your account holds full complimentary unlimited access to all Basic & Advanced Skin and Hair AI analyses and official PDF reports without credit deductions."
                      : "Free accounts include 2 Basic AI Skin Analyses and 2 Advanced AI Skin Analyses (4 total) with separate counters verified securely on the backend."}
                  </p>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="rounded-xl border border-[#E4DFD4] bg-[#FAF8F2] p-3.5">
                      <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#6B655D]">
                        Basic AI Credits
                      </span>
                      <p className="font-display text-[24px] text-[#27211C] mt-0.5">
                        {hasUnlimited
                          ? "Unlimited"
                          : user.plan === "free"
                            ? `${user.basicCredits}/2`
                            : user.basicCredits}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#E4DFD4] bg-[#FAF8F2] p-3.5">
                      <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#6B655D]">
                        Advanced AI Credits
                      </span>
                      <p className="font-display text-[24px] text-[#27211C] mt-0.5">
                        {hasUnlimited
                          ? "Unlimited"
                          : user.plan === "free"
                            ? `${user.advancedCredits}/2`
                            : user.advancedCredits}
                      </p>
                    </div>
                  </div>
                </div>

                {/* ₹129 One-Time Consultancy Card */}
                <div className="lg:col-span-5 rounded-2xl border border-[#C5A477]/70 bg-gradient-to-br from-[#FAF8F2] to-[#F3EBE0] p-6 flex flex-col justify-between gap-4">
                  <div className="flex flex-col gap-2">
                    <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                      Personal Consultancy
                    </span>
                    <h3 className="font-display text-[24px] text-[#27211C]">
                      {dashboard.consultancyOffer.title}
                    </h3>
                    <p className="font-body text-[13.5px] text-[#5D584F] leading-relaxed">
                      {dashboard.consultancyOffer.description}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#DFD2C0]">
                    <div>
                      <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#7A6448]">
                        One-Time Fee
                      </span>
                      <p className="font-display text-[24px] text-[#27211C]">
                        {hasUnlimited
                          ? "Complimentary"
                          : `₹${dashboard.consultancyOffer.priceInr}`}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowConsultancyFlow((prev) => !prev)}
                      className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] px-5 py-2.5 font-body text-[13px] font-medium hover:bg-[#3A352E] transition-colors"
                    >
                      {showConsultancyFlow
                        ? "Hide Request Form"
                        : hasUnlimited
                          ? "Request Report"
                          : "Book Consultancy — ₹129"}
                    </button>
                  </div>
                </div>
              </section>

              {showConsultancyFlow && (
                <section className="rounded-2xl border border-[#C5A477]/65 bg-[#FFFFFF] overflow-hidden">
                  <ConsultSection />
                </section>
              )}

              {/* Dynamic Published Plans Overview */}
              {!hasUnlimited && (
                <section className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="font-display text-[22px] text-[#27211C]">
                      Available Membership Plans
                    </h3>
                    {dashboard.agreedSubscription &&
                      dashboard.agreedSubscription.grandfathered && (
                        <span className="inline-flex items-center rounded-full border border-[#B8D0C3] bg-[#EAF2EE] px-3 py-1 font-label text-[10px] uppercase tracking-[0.1em] text-[#0F3D2E]">
                          Agreed Plan Locked: {dashboard.agreedSubscription.planId} (₹
                          {dashboard.agreedSubscription.agreedMonthlyPriceInr ?? 0}/mo · v
                          {dashboard.agreedSubscription.agreedPlanVersion ?? 1})
                        </span>
                      )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                    {(dashboard.availablePlans as SubscriptionPlan[]).map((plan) => {
                      const isCurrent = user.plan === plan.id;
                      return (
                        <div
                          key={plan.id}
                          className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 bg-[#FFFFFF] ${
                            isCurrent
                              ? "border-[#0F3D2E] ring-1 ring-[#0F3D2E]"
                              : "border-[#E4DFD4]"
                          }`}
                        >
                          <div className="flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-display text-[20px] text-[#27211C]">
                                {plan.name}
                              </span>
                              {isCurrent ? (
                                <span className="rounded-full bg-[#EAF2EE] border border-[#B8D0C3] px-2.5 py-0.5 font-label text-[9.5px] uppercase text-[#0F3D2E]">
                                  Current
                                </span>
                              ) : (
                                plan.badge && (
                                  <span className="rounded-full bg-[#F5EFE4] border border-[#C5A477] px-2.5 py-0.5 font-label text-[9.5px] uppercase text-[#7A6448]">
                                    {plan.badge}
                                  </span>
                                )
                              )}
                            </div>
                            <p className="font-display text-[26px] text-[#0F3D2E]">
                              {plan.price}
                            </p>
                            {plan.yearlyPriceInr != null && (
                              <p className="font-label text-[10.5px] text-[#7A6448]">
                                Or ₹{plan.yearlyPriceInr}/year
                              </p>
                            )}
                            <p className="font-body text-[12.5px] text-[#5D584F]">
                              {plan.description}
                            </p>
                            <ul className="flex flex-col gap-1.5 pt-2 border-t border-[#EFECE4]">
                              {plan.features.map((f) => (
                                <li
                                  key={f}
                                  className="font-body text-[12px] text-[#4D4840]"
                                >
                                  • {f}
                                </li>
                              ))}
                            </ul>
                          </div>

                          <button
                            type="button"
                            disabled={isCurrent}
                            onClick={() =>
                              setAlbaDialog({ type: "plan", plan })
                            }
                            className={`cursor-pointer w-full rounded-full px-4 py-2 font-body text-[12.5px] font-medium transition-colors ${
                              isCurrent
                                ? "bg-[#EAF2EE] text-[#0F3D2E] cursor-default"
                                : "border border-[#27211C] text-[#27211C] hover:bg-[#27211C] hover:text-[#FAF8F2]"
                            }`}
                          >
                            {isCurrent ? "Current Plan" : plan.ctaLabel}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Payment History */}
              <section className="rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-6 flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EFECE4]">
                  <div>
                    <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#6B655D]">
                      Billing Ledger
                    </span>
                    <h3 className="font-display text-[22px] text-[#27211C]">
                      Payment History
                    </h3>
                  </div>
                </div>

                {dashboard.paymentHistory.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#D7D1C5] bg-[#FAF8F2] p-5">
                    <p className="font-body text-[13.5px] text-[#5D584F]">
                      No completed payment transactions found for your account. Your current allowance ({membershipLabel}) is active with ₹0 billed.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E4DFD4] font-label text-[10.5px] uppercase tracking-[0.1em] text-[#6B655D]">
                          <th className="py-2.5 pr-4">Date</th>
                          <th className="py-2.5 pr-4">Description</th>
                          <th className="py-2.5 pr-4">Amount</th>
                          <th className="py-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard.paymentHistory.map((row) => (
                          <tr
                            key={row.id}
                            className="border-b border-[#EFECE4] font-body text-[13.5px] text-[#27211C]"
                          >
                            <td className="py-3 pr-4">
                              {formatShortDate(row.createdAt)}
                            </td>
                            <td className="py-3 pr-4">{row.description}</td>
                            <td className="py-3 pr-4">₹{row.amountInr}</td>
                            <td className="py-3 capitalize">{row.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 7. MY PROFILE */}
          {activeSection === "profile" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-4 rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-6 flex flex-col gap-4 h-fit">
                <div>
                  <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#0F3D2E]">
                    Verified Identity
                  </span>
                  <h2 className="font-display text-[24px] text-[#27211C] mt-0.5">
                    {user.name}
                  </h2>
                  <p className="font-body text-[13.5px] text-[#5D584F] break-all">
                    {user.email}
                  </p>
                </div>

                <dl className="flex flex-col gap-3 pt-3 border-t border-[#EFECE4] font-body text-[13.5px]">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#C5A477]/55 bg-[#FBF8F0] px-3 py-2">
                    <dt className="font-label text-[10px] uppercase tracking-[0.1em] text-[#7A6448]">
                      Member ID
                    </dt>
                    <dd className="flex items-center gap-2">
                      <span
                        data-testid="profile-member-id"
                        className="font-mono text-[13px] font-semibold text-[#27211C]"
                      >
                        {user.memberId || "Pending Sync"}
                      </span>
                      {user.memberId && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!user.memberId) return;
                            void navigator.clipboard
                              ?.writeText(user.memberId)
                              .then(() => {
                                setCopiedProfileMemberId(true);
                                window.setTimeout(
                                  () => setCopiedProfileMemberId(false),
                                  2000
                                );
                              })
                              .catch(() => undefined);
                          }}
                          className="cursor-pointer rounded-full border border-[#C5A477]/80 bg-[#FFFFFF] px-2.5 py-0.5 font-label text-[9.5px] uppercase tracking-[0.08em] text-[#27211C] hover:border-[#8D6E42]"
                        >
                          {copiedProfileMemberId ? "Copied" : "Copy"}
                        </button>
                      )}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#6B655D]">Account Tier</dt>
                    <dd className="font-medium text-[#0F3D2E]">
                      {membershipLabel}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#6B655D]">Gender</dt>
                    <dd
                      data-testid="profile-verified-gender"
                      className="font-medium text-[#27211C]"
                    >
                      {formatGenderLabel(user.gender)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#6B655D]">Member Since</dt>
                    <dd className="font-medium text-[#27211C]">
                      {formatShortDate(user.createdAt)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#6B655D]">Analyses Completed</dt>
                    <dd className="font-medium text-[#27211C]">
                      {stats.totalAnalyses}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#6B655D]">WhatsApp (Optional)</dt>
                    <dd className="font-medium text-[#27211C] text-right">
                      {user.whatsappNumber ? user.whatsappNumber : "Not added"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#6B655D]">Report Delivery</dt>
                    <dd className="font-medium text-[#0F3D2E] capitalize">
                      {user.preferredReportDelivery ?? "email"}
                    </dd>
                  </div>
                </dl>

                <button
                  type="button"
                  onClick={() => {
                    if (!showMemberIdCard) {
                      void syncLatestUserProfile();
                    }
                    setShowMemberIdCard(true);
                    document
                      .getElementById("profile-digital-id-card")
                      ?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  className="cursor-pointer mt-1 w-full rounded-full border border-[#C5A477] bg-[#FBF6EA] px-4 py-2 font-body text-[12.5px] font-medium text-[#27211C] hover:bg-[#F3E8CE] transition-colors"
                >
                  View Digital ID Card
                </button>
              </section>

              <div className="lg:col-span-8 flex flex-col gap-6">
                {/* Edit Profile Identity & Optional WhatsApp */}
                <section className="rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-6">
                  <div className="pb-4 border-b border-[#EFECE4]">
                    <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                      Account Details
                    </span>
                    <h3 className="font-display text-[24px] text-[#27211C] mt-0.5">
                      Edit Profile
                    </h3>
                    <p className="font-body text-[13.5px] text-[#5D584F] mt-1">
                      Update your full name, email address (no confirmation email required), optional WhatsApp number, and preferred report delivery channel. Your permanent Member ID stays unchanged.
                    </p>
                  </div>

                  <form
                    onSubmit={(e) => void handleSaveIdentityProfile(e)}
                    className="pt-5 grid grid-cols-1 md:grid-cols-2 gap-4"
                  >
                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#5D584F]">
                        Full Name
                      </span>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={100}
                        value={editFullName}
                        onChange={(e) => setEditFullName(e.target.value)}
                        className="rounded-xl border border-[#D7D1C5] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
                      />
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#5D584F]">
                        Email Address
                      </span>
                      <input
                        type="email"
                        required
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        className="rounded-xl border border-[#D7D1C5] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
                      />
                    </label>

                    <div
                      data-testid="edit-profile-gender-group"
                      className="flex flex-col gap-1.5 md:col-span-2"
                    >
                      <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#5D584F]">
                        Gender (Required for AI Analysis &amp; Member ID Avatar)
                      </span>
                      <div className="grid grid-cols-2 gap-3 max-w-md">
                        {(
                          [
                            { value: "male", label: "Male" },
                            { value: "female", label: "Female" },
                          ] as const
                        ).map((option) => {
                          const selected = editGender === option.value;
                          return (
                            <label
                              key={option.value}
                              className={`cursor-pointer flex items-center justify-between rounded-xl border px-3.5 py-2.5 font-body text-[13.5px] transition-colors ${
                                selected
                                  ? "border-[#292721] bg-[#292721]/5 font-medium text-[#27211C]"
                                  : "border-[#D7D1C5] bg-[#FAF8F2] text-[#5D584F] hover:border-[#C5A477]"
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                <input
                                  type="radio"
                                  name="editProfileGender"
                                  value={option.value}
                                  checked={selected}
                                  onChange={() => setEditGender(option.value)}
                                  className="h-4 w-4 accent-[#292721]"
                                />
                                <span>{option.label}</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#5D584F]">
                        WhatsApp Number (Optional)
                      </span>
                      <div className="flex gap-2">
                        <select
                          aria-label="WhatsApp Country Code"
                          value={editCountryCode}
                          onChange={(e) => setEditCountryCode(e.target.value)}
                          className="rounded-xl border border-[#D7D1C5] bg-[#FAF8F2] px-2.5 py-2.5 font-body text-[13px] text-[#27211C]"
                        >
                          {COMMON_COUNTRY_CODES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="tel"
                          value={editWhatsappInput}
                          onChange={(e) => setEditWhatsappInput(e.target.value)}
                          placeholder="Optional phone digits or +..."
                          className="flex-1 min-w-0 rounded-xl border border-[#D7D1C5] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
                        />
                      </div>
                    </div>

                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#5D584F]">
                        Preferred Report Delivery
                      </span>
                      <select
                        value={editPreferredDelivery}
                        onChange={(e) =>
                          setEditPreferredDelivery(
                            e.target.value === "whatsapp" ? "whatsapp" : "email"
                          )
                        }
                        className="rounded-xl border border-[#D7D1C5] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
                      >
                        <option value="email">Email (Active)</option>
                        <option value="whatsapp">
                          {dashboard.whatsappIntegration.configured
                            ? "WhatsApp"
                            : "WhatsApp (Save Preference — Gateway Pending)"}
                        </option>
                      </select>
                    </label>

                    {!dashboard.whatsappIntegration.configured && (
                      <p className="md:col-span-2 rounded-xl border border-[#E4D1AA] bg-[#FBF4E6] px-3.5 py-2.5 font-body text-[12.5px] text-[#7A5B2B]">
                        {dashboard.whatsappIntegration.reason}
                      </p>
                    )}

                    {identityError && (
                      <p
                        role="alert"
                        className="md:col-span-2 font-body text-[13px] text-[#8E2A2A]"
                      >
                        {identityError}
                      </p>
                    )}

                    {identityNotice && (
                      <p
                        aria-live="polite"
                        className="md:col-span-2 font-body text-[13px] text-[#0F3D2E]"
                      >
                        {identityNotice}
                      </p>
                    )}

                    <div className="md:col-span-2 flex items-center justify-end">
                      <button
                        type="submit"
                        disabled={savingIdentity}
                        className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] px-6 py-2.5 font-body text-[13.5px] font-medium hover:bg-[#3B352D] disabled:opacity-60"
                      >
                        {savingIdentity ? "Saving Details..." : "Save Profile Changes"}
                      </button>
                    </div>
                  </form>
                </section>

                {/* Secure Password Change */}
                <section className="rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-6">
                  <div className="pb-4 border-b border-[#EFECE4]">
                    <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#0F3D2E]">
                      Password Security
                    </span>
                    <h3 className="font-display text-[22px] text-[#27211C] mt-0.5">
                      Change Password
                    </h3>
                    <p className="font-body text-[13px] text-[#5D584F] mt-1">
                      Passwords are verified and hashed securely on the server without signing out your active session.
                    </p>
                  </div>

                  <form
                    onSubmit={(e) => void handleChangePassword(e)}
                    className="pt-5 grid grid-cols-1 md:grid-cols-3 gap-4"
                  >
                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#5D584F]">
                        Current Password
                      </span>
                      <PasswordInput
                        required
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Current password"
                        className="!rounded-xl !py-2.5 !bg-[#FAF8F2] !text-[13.5px]"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#5D584F]">
                        New Password
                      </span>
                      <PasswordInput
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Min 8 chars, letter + number"
                        className="!rounded-xl !py-2.5 !bg-[#FAF8F2] !text-[13.5px]"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#5D584F]">
                        Confirm New Password
                      </span>
                      <PasswordInput
                        required
                        minLength={8}
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        className="!rounded-xl !py-2.5 !bg-[#FAF8F2] !text-[13.5px]"
                      />
                    </label>

                    {passwordError && (
                      <p
                        role="alert"
                        className="md:col-span-3 font-body text-[13px] text-[#8E2A2A]"
                      >
                        {passwordError}
                      </p>
                    )}

                    {passwordNotice && (
                      <p
                        aria-live="polite"
                        className="md:col-span-3 font-body text-[13px] text-[#0F3D2E]"
                      >
                        {passwordNotice}
                      </p>
                    )}

                    <div className="md:col-span-3 flex items-center justify-end">
                      <button
                        type="submit"
                        disabled={savingPassword}
                        className="cursor-pointer rounded-full border border-[#27211C] bg-white text-[#27211C] px-6 py-2.5 font-body text-[13.5px] font-medium hover:bg-[#FAF8F2] disabled:opacity-60"
                      >
                        {savingPassword ? "Updating Password..." : "Update Password"}
                      </button>
                    </div>
                  </form>
                </section>

                <section className="rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-6">
                <div className="pb-4 border-b border-[#EFECE4]">
                  <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#0F3D2E]">
                    Personal Care Preferences
                  </span>
                  <h3 className="font-display text-[24px] text-[#27211C] mt-0.5">
                    Skin &amp; Hair Profile
                  </h3>
                  <p className="font-body text-[13.5px] text-[#5D584F] mt-1">
                    Save your personal baseline preferences so AI analyses can tailor routine guidance to your goals.
                  </p>
                </div>

                <form
                  onSubmit={(e) => void handleSaveProfile(e)}
                  className="pt-5 grid grid-cols-1 md:grid-cols-2 gap-4"
                >
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#5D584F]">
                      Primary Goal
                    </span>
                    <select
                      value={primaryGoal}
                      onChange={(e) => setPrimaryGoal(e.target.value)}
                      className="rounded-xl border border-[#D7D1C5] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
                    >
                      {PROFILE_GOAL_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#5D584F]">
                      Skin Type
                    </span>
                    <select
                      value={skinType}
                      onChange={(e) => setSkinType(e.target.value)}
                      className="rounded-xl border border-[#D7D1C5] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
                    >
                      {PROFILE_SKIN_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#5D584F]">
                      Hair &amp; Scalp Type
                    </span>
                    <select
                      value={hairType}
                      onChange={(e) => setHairType(e.target.value)}
                      className="rounded-xl border border-[#D7D1C5] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
                    >
                      {PROFILE_HAIR_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#5D584F]">
                      Skin Sensitivity
                    </span>
                    <select
                      value={sensitivity}
                      onChange={(e) => setSensitivity(e.target.value)}
                      className="rounded-xl border border-[#D7D1C5] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
                    >
                      {PROFILE_SENSITIVITY_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="md:col-span-2 flex flex-col gap-1.5">
                    <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#5D584F]">
                      Current Routine Level
                    </span>
                    <select
                      value={currentRoutine}
                      onChange={(e) => setCurrentRoutine(e.target.value)}
                      className="rounded-xl border border-[#D7D1C5] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
                    >
                      {PROFILE_ROUTINE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="md:col-span-2 flex flex-col gap-1.5">
                    <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#5D584F]">
                      Personal Notes &amp; Known Sensitivities
                    </span>
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Optional details about climate, sensitivities, or products you currently use..."
                      className="rounded-xl border border-[#D7D1C5] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C] resize-y"
                    />
                  </label>

                  {profileError && (
                    <p
                      role="alert"
                      className="md:col-span-2 font-body text-[13px] text-[#8E2A2A]"
                    >
                      {profileError}
                    </p>
                  )}

                  {profileNotice && (
                    <p
                      aria-live="polite"
                      className="md:col-span-2 font-body text-[13px] text-[#0F3D2E]"
                    >
                      {profileNotice}
                    </p>
                  )}

                  <div className="md:col-span-2 flex items-center justify-end">
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="cursor-pointer rounded-full bg-[#0F3D2E] text-[#FAF8F2] px-6 py-2.5 font-body text-[13.5px] font-medium hover:bg-[#174F3D] disabled:opacity-60"
                    >
                      {savingProfile ? "Saving Profile..." : "Save Profile"}
                    </button>
                  </div>
                </form>
                </section>
              </div>

              {/* Dedicated Digital Member ID Card Section inside My Profile */}
              <section
                id="profile-digital-id-card"
                data-testid="profile-digital-id-section"
                aria-labelledby="profile-digital-id-heading"
                className="lg:col-span-12 rounded-2xl border border-[#DFD1B4] bg-gradient-to-br from-[#FBF8F0] via-[#FFFFFF] to-[#F7F1E2] p-5 sm:p-6 flex flex-col gap-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex flex-col gap-1 max-w-[60ch]">
                    <span className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                      Official Membership Credential
                    </span>
                    <h3
                      id="profile-digital-id-heading"
                      className="font-display text-[24px] sm:text-[26px] text-[#27211C] leading-tight"
                    >
                      Digital Member ID Card
                    </h3>
                    <p className="font-body text-[13.5px] text-[#5D584F]">
                      View or download your personalised Skinbeauty4u digital member card featuring your permanent Member ID ({user.memberId || "Pending Sync"}), gender-based avatar, current subscription plan, and active account status.
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="view-digital-id-card-btn"
                    aria-expanded={showMemberIdCard}
                    onClick={() => {
                      const nextOpen = !showMemberIdCard;
                      setShowMemberIdCard(nextOpen);
                      if (nextOpen) {
                        void syncLatestUserProfile();
                      }
                    }}
                    className="cursor-pointer shrink-0 rounded-full bg-[#27211C] text-[#FAF8F2] border border-[#C5A477]/70 px-6 py-2.5 font-body text-[13.5px] font-medium hover:bg-[#3A312A] transition-colors"
                  >
                    {showMemberIdCard ? "Hide Digital ID Card" : "View Digital ID Card"}
                  </button>
                </div>

                {showMemberIdCard && (
                  <div className="pt-2 max-w-[780px] w-full mx-auto">
                    <DigitalMemberIdCard user={user} />
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 8. SETTINGS */}
          {activeSection === "settings" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <section className="rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-6 flex flex-col gap-4">
                <div>
                  <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#0F3D2E]">
                    Security &amp; Credentials
                  </span>
                  <h3 className="font-display text-[22px] text-[#27211C] mt-0.5">
                    Account Access &amp; Password
                  </h3>
                  <p className="font-body text-[13.5px] text-[#5D584F] mt-1">
                    Signed in securely as{" "}
                    <strong className="text-[#27211C]">{user.email}</strong>.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => navigateToSection("profile")}
                    className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] px-4 py-2 font-body text-[13px] font-medium hover:bg-[#3A352E]"
                  >
                    Edit Profile &amp; Password
                  </button>
                  <Link
                    href="/forgot-password"
                    className="rounded-full border border-[#27211C] bg-[#FFFFFF] px-4 py-2 font-body text-[13px] font-medium text-[#27211C] hover:bg-[#FAF8F2]"
                  >
                    Reset Password
                  </Link>
                  <button
                    type="button"
                    disabled={signingOut}
                    onClick={() => void handleSignOut()}
                    className="cursor-pointer rounded-full border border-[#D8C5B8] bg-[#FDF3F2] px-4 py-2 font-body text-[13px] font-medium text-[#7D2B2B] hover:bg-[#F9E3E1] disabled:opacity-60"
                  >
                    {signingOut ? "Signing Out..." : "Sign Out of Account"}
                  </button>
                </div>
              </section>

              <section className="rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-6 flex flex-col gap-4">
                <div>
                  <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                    Privacy &amp; Data Control
                  </span>
                  <h3 className="font-display text-[22px] text-[#27211C] mt-0.5">
                    Private Analysis Storage
                  </h3>
                  <p className="font-body text-[13.5px] text-[#5D584F] mt-1 leading-relaxed">
                    Uploaded face and hair images are isolated strictly to your authenticated user ID and are never shared publicly. You can permanently delete any past analysis and its stored image from My Analysis History at any time.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => navigateToSection("history")}
                    className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FAF8F2] px-4 py-2 font-body text-[13px] text-[#27211C] hover:border-[#0F3D2E]"
                  >
                    Manage Saved Analyses
                  </button>
                  <Link
                    href="/about"
                    className="font-body text-[13px] text-[#0F3D2E] hover:underline"
                  >
                    How We Use Your Data
                  </Link>
                </div>
              </section>
            </div>
          )}

          {/* 9. HELP & SUPPORT */}
          {activeSection === "support" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-7 rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-6 flex flex-col gap-4">
                <div>
                  <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#0F3D2E]">
                    Direct Assistance
                  </span>
                  <h2 className="font-display text-[24px] text-[#27211C] mt-0.5">
                    Send a Support Enquiry
                  </h2>
                  <p className="font-body text-[13.5px] text-[#5D584F] mt-1">
                    Need help with an AI report, consultancy booking, or your account? Reach our support team directly at skinbeauty.support@gmail.com.
                  </p>
                </div>

                <SupportEnquiryForm
                  defaultName={user.name}
                  defaultEmail={user.email}
                  onSubmittedSuccess={() => void refreshDashboard()}
                />
              </section>

              <section className="lg:col-span-5 rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-6 flex flex-col gap-4 h-fit">
                <div className="pb-3 border-b border-[#EFECE4]">
                  <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#6B655D]">
                    Support History
                  </span>
                  <h3 className="font-display text-[22px] text-[#27211C]">
                    Your Submitted Enquiries
                  </h3>
                </div>

                {dashboard.supportEnquiries.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#D7D1C5] bg-[#FAF8F2] p-5">
                    <p className="font-body text-[13.5px] text-[#5D584F]">
                      No support enquiries recorded under your account yet.
                    </p>
                  </div>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {dashboard.supportEnquiries.map((enquiry) => (
                      <li
                        key={enquiry.id}
                        className="rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] p-3.5 flex flex-col gap-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-label text-[10.5px] uppercase tracking-[0.08em] text-[#0F3D2E]">
                            {enquiry.category}
                          </span>
                          <span className="font-label text-[10.5px] text-[#6B655D]">
                            {formatShortDate(enquiry.createdAt)}
                          </span>
                        </div>
                        <p className="font-body text-[13px] text-[#27211C] line-clamp-3">
                          {enquiry.message}
                        </p>
                        <span className="font-label text-[10px] uppercase tracking-[0.08em] text-[#7A6448]">
                          Status: {enquiry.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </div>
      </main>

      {/* Assessment Detail & Verification Modal */}
      {selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Assessment Report Details"
          className="fixed inset-0 z-50 bg-[#1B1916]/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-[820px] max-h-[88vh] overflow-y-auto rounded-2xl border border-[#E4DFD4] bg-[#FAF8F2] p-6 sm:p-8 flex flex-col gap-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E4DFD4]">
              <div>
                <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#0F3D2E]">
                  {selectedItem.domain === "hair" ? "Hair & Scalp AI" : "Skin AI"} ·{" "}
                  {selectedItem.tier} · Report #{selectedItem.id.slice(0, 8).toUpperCase()}
                </span>
                <h2 className="font-display text-[26px] text-[#27211C] mt-1">
                  {selectedItem.title}
                </h2>
                <p className="font-label text-[11px] text-[#6B655D]">
                  Generated {formatDateTime(selectedItem.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FFFFFF] px-3.5 py-1.5 font-body text-[12.5px] text-[#27211C]"
              >
                Close
              </button>
            </div>

            <p className="font-body text-[14.5px] leading-relaxed text-[#27211C]">
              {selectedItem.summary}
            </p>

            {selectedItem.detectedConcerns.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedItem.detectedConcerns.map((concern) => (
                  <span
                    key={concern}
                    className="rounded-full border border-[#E4DFD4] bg-[#FFFFFF] px-3 py-1 font-body text-[12px] text-[#4D4840]"
                  >
                    {concern}
                  </span>
                ))}
              </div>
            )}

            {selectedItem.markers.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {selectedItem.markers.map((m) => (
                  <div
                    key={`${m.index}-${m.label}`}
                    className="rounded-xl border border-[#E4DFD4] bg-[#FFFFFF] p-3.5"
                  >
                    <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#6B655D]">
                      {m.index} · {m.label}
                    </span>
                    <p className="font-body text-[14px] font-medium text-[#27211C] mt-0.5">
                      {m.value}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {selectedItem.recommendations.length > 0 && (
              <div className="rounded-xl border border-[#D9E2DC] bg-[#FFFFFF] p-4 flex flex-col gap-2">
                <h3 className="font-display text-[19px] text-[#0F3D2E]">
                  Personalized Care Recommendations
                </h3>
                <ul className="flex flex-col gap-1.5">
                  {selectedItem.recommendations.map((rec, idx) => (
                    <li
                      key={`${idx}-${rec.slice(0, 16)}`}
                      className="font-body text-[13.5px] text-[#4D4840]"
                    >
                      • {rec}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {selectedItem.suggestedRoutine.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {selectedItem.suggestedRoutine.map((phase) => (
                  <div
                    key={phase.phase}
                    className="rounded-xl border border-[#E4DFD4] bg-[#FFFFFF] p-4 flex flex-col gap-1.5"
                  >
                    <h4 className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#0F3D2E]">
                      {phase.phase}
                    </h4>
                    <ol className="flex flex-col gap-1 font-body text-[13px] text-[#4D4840]">
                      {phase.steps.map((step, idx) => (
                        <li key={`${phase.phase}-${idx}`}>
                          {idx + 1}. {step}
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            )}

            {selectedItem.hasPdfAccess && (
              <DigitalVerificationCard
                reportId={
                  selectedItem.storedAnalysis?.reportVerification?.reportId ??
                  selectedItem.id
                }
                analysisId={selectedItem.id}
                customerName={
                  selectedItem.storedAnalysis?.reportVerification?.customerName ??
                  (user.name || user.email)
                }
                generationDate={
                  selectedItem.storedAnalysis?.reportVerification?.generatedAt ??
                  selectedItem.createdAt
                }
                engineName={
                  selectedItem.storedAnalysis?.reportVerification?.engineName
                }
                verificationCode={
                  selectedItem.storedAnalysis?.reportVerification?.digitalVerificationRef
                }
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E4DFD4]">
              <div className="flex flex-wrap items-center gap-2.5">
                {selectedItem.hasPdfAccess && (
                  <button
                    type="button"
                    disabled={downloadingPdfId === selectedItem.id}
                    onClick={() => void handleDownloadPdf(selectedItem.id)}
                    className="cursor-pointer rounded-full bg-[#0F3D2E] text-[#FAF8F2] px-5 py-2.5 font-body text-[13px] font-medium hover:bg-[#174F3D] disabled:opacity-60"
                  >
                    {downloadingPdfId === selectedItem.id
                      ? "Preparing PDF..."
                      : "Download Official PDF Report"}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FFFFFF] px-4 py-2 font-body text-[13px] text-[#27211C]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      <AlbaModal dialog={albaDialog} onClose={() => setAlbaDialog(null)} />

      {/* Dashboard Review Submission & Edit Modal */}
      {reviewModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dashboard-review-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#27211C]/45 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-[540px] rounded-2xl border border-[#C5A477]/80 bg-[#FBF9F3] p-6 sm:p-7 shadow-[0_28px_64px_-16px_rgba(39,33,28,0.42)] flex flex-col gap-5">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E5DEC9]">
              <div>
                <span className="font-label text-[10px] uppercase tracking-[0.16em] text-[#7A6448]">
                  Skinbeauty4u Feedback
                </span>
                <h3
                  id="dashboard-review-modal-title"
                  className="font-display text-[26px] leading-tight text-[#27211C] mt-0.5"
                >
                  {editingReviewId
                    ? "Edit Your Review"
                    : "Share Your Experience"}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close review modal"
                onClick={() => setReviewModalOpen(false)}
                className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FFFFFF] px-3 py-1 font-body text-[12px] text-[#4A433D] hover:border-[#27211C]"
              >
                Close
              </button>
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                setReviewFormError("");
                const trimmed = reviewDraftText.trim();
                if (trimmed.length > 1500) {
                  setReviewFormError(
                    "Review feedback must be 1500 characters or fewer."
                  );
                  return;
                }
                setReviewSubmitting(true);
                const endpoint = editingReviewId
                  ? `/api/reviews/${encodeURIComponent(editingReviewId)}`
                  : "/api/reviews";
                void fetch(endpoint, {
                  method: editingReviewId ? "PATCH" : "POST",
                  headers: { "Content-Type": "application/json" },
                  credentials: "same-origin",
                  body: JSON.stringify({
                    rating: inviteSelectedRating,
                    reviewText: trimmed,
                    ...(editingReviewId || !reviewTargetAnalysisId
                      ? {}
                      : { analysisId: reviewTargetAnalysisId }),
                  }),
                })
                  .then(async (res) => {
                    const data = (await res.json()) as {
                      error?: string;
                      message?: string;
                      review?: {
                        id: string;
                        analysisId?: string | null;
                        authorName: string;
                        isVerifiedUser: boolean;
                        rating: number;
                        reviewText: string;
                        status: "published" | "approved" | "pending" | "rejected" | "deleted";
                        createdAt: string;
                        updatedAt: string;
                      };
                    };
                    if (!res.ok || !data.review) {
                      throw new Error(
                        data.error ||
                          "Unable to save your review right now. Please try again."
                      );
                    }
                    const savedRev = {
                      ...data.review,
                      analysisId:
                        data.review.analysisId ?? reviewTargetAnalysisId ?? null,
                    };
                    setReviewState((prev) => {
                      const prevList = prev.myReviews ?? [];
                      const nextList = editingReviewId
                        ? prevList.map((r) =>
                            r.id === editingReviewId ? savedRev : r
                          )
                        : [savedRev, ...prevList];
                      const nextReviewedIds = Array.from(
                        new Set(
                          nextList
                            .map((r) => r.analysisId)
                            .filter(
                              (id): id is string =>
                                typeof id === "string" && id.length > 0
                            )
                        )
                      );
                      return {
                        status: "submitted",
                        triggeredByAnalysisId: savedRev.analysisId,
                        ownReview: savedRev,
                        myReviews: nextList,
                        reviewedAnalysisIds: nextReviewedIds,
                      };
                    });
                    setReviewFormNotice(
                      data.message ||
                        "Thank you! Your review has been published on our homepage."
                    );
                    if (typeof window !== "undefined") {
                      window.dispatchEvent(
                        new CustomEvent("skinbeauty:reviews-updated")
                      );
                    }
                    setReviewModalOpen(false);
                  })
                  .catch((err) =>
                    setReviewFormError(
                      err instanceof Error
                        ? err.message
                        : "Unable to submit review right now."
                    )
                  )
                  .finally(() => setReviewSubmitting(false));
              }}
              className="flex flex-col gap-4"
            >
              <div className="flex flex-col gap-1.5">
                <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#5D584F]">
                  Star Rating
                </span>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const filled = star <= inviteSelectedRating;
                    return (
                      <button
                        key={star}
                        type="button"
                        aria-label={`${star} stars`}
                        onClick={() => setInviteSelectedRating(star)}
                        className={`cursor-pointer p-1 rounded-full transition-transform hover:scale-110 ${
                          filled ? "text-[#B69A69]" : "text-[#D4CCB9]"
                        }`}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill={filled ? "currentColor" : "none"}
                          stroke="currentColor"
                          strokeWidth="1.4"
                          className="h-6 w-6"
                        >
                          <path d="M12 2.75l2.74 5.55 6.13.89-4.43 4.32 1.05 6.1L12 16.73 6.51 19.61l1.05-6.1-4.43-4.32 6.13-.89L12 2.75z" />
                        </svg>
                      </button>
                    );
                  })}
                  <span className="ml-2 font-body text-[13px] text-[#5D584F]">
                    {inviteSelectedRating} / 5
                  </span>
                </div>
              </div>

              <label className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#5D584F]">
                    Written Feedback (Optional, max 1500 chars)
                  </span>
                  <span className="font-mono text-[11px] text-[#7A6448]">
                    {reviewDraftText.trim().length} / 1500
                  </span>
                </div>
                <textarea
                  rows={4}
                  maxLength={1500}
                  value={reviewDraftText}
                  onChange={(e) => setReviewDraftText(e.target.value)}
                  placeholder="Share how your AI skin analysis and recommendations felt (optional)..."
                  className="w-full rounded-xl border border-[#D8D0BE] bg-[#FFFFFF] px-4 py-3 font-body text-[14px] text-[#27211C] placeholder:text-[#8E867B] focus:border-[#8D6E42] focus:outline-none"
                />
              </label>

              {reviewFormError && (
                <p
                  role="alert"
                  className="rounded-xl border border-[#8E2A2A]/30 bg-[#FDF3F2] px-4 py-2.5 font-body text-[13px] text-[#8E2A2A]"
                >
                  {reviewFormError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="font-body text-[12px] text-[#6B655D]">
                  Your review is published automatically to our homepage.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={reviewSubmitting}
                    onClick={() => setReviewModalOpen(false)}
                    className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FFFFFF] px-4 py-2 font-body text-[12.5px] text-[#4A433D] hover:border-[#8D6E42]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reviewSubmitting}
                    className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] border border-[#C5A477]/65 px-5 py-2 font-label text-[11px] uppercase tracking-[0.12em] font-medium hover:bg-[#3A312A] disabled:opacity-60"
                  >
                    {reviewSubmitting
                      ? "Saving..."
                      : editingReviewId
                        ? "Update Review"
                        : "Submit Review"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
