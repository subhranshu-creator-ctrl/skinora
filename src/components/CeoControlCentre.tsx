"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CeoRevenueAndSuccessCharts,
  CeoTrendsChart,
  type DailyTrendPoint,
} from "@/components/CeoCharts";
import type {
  CeoAnalysisItem,
  CeoManagedUserRow,
  CeoUserManagementStats,
} from "@/lib/ceo/service";
import type { AdminReviewItem } from "@/lib/reviews/service";
import type {
  CeoAuditLogRecord,
  CreditTransactionRecord,
  PlanMigrationPolicy,
  PublicUser,
  StoredContactEnquiry,
  StoredPaymentRecord,
  StoredSubscriptionPlanRecord,
  StoredSubscriptionRecord,
  SubscriptionPlanHistoryRecord,
  SubscriptionPlanId,
  WebsiteSettingsConfig,
} from "@/lib/serverStore";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";

export type CeoSectionId =
  | "overview"
  | "users"
  | "analyses"
  | "credits"
  | "reports"
  | "reviews"
  | "payments"
  | "subscriptions"
  | "messages"
  | "models"
  | "website"
  | "audit"
  | "settings";

interface OverviewSnapshot {
  metrics: {
    totalRegisteredUsers: number;
    activeUsersLast30Days: number;
    totalAnalysesCompleted: number;
    basicAnalysesCount: number;
    advancedAnalysesCount: number;
    aiCompletedRunsObserved: number;
    aiFailedRunsObserved: number;
    totalCreditTransactions: number;
    totalReviews: number;
    approvedReviews: number;
    pendingReviews: number;
    unreadMessages: number;
    totalMessages: number;
    verifiedRevenueInr: number;
    pendingManualPaymentsCount: number;
    activePaidSubscriptionsCount: number;
  };
  paidPlansBreakdown: {
    free: number;
    starter: number;
    progress: number;
    premium: number;
  };
  dailyTrends: DailyTrendPoint[];
  recentActivity: {
    latestUsers: CeoManagedUserRow[];
    latestAnalyses: CeoAnalysisItem[];
    latestAuditLogs: CeoAuditLogRecord[];
  };
}

interface ReportRow {
  analysisId: string;
  reportId: string;
  customerName: string;
  customerEmail: string;
  userId: string;
  tier: "basic" | "advanced";
  focus: string;
  engineName: string;
  reportStatus: "System Generated";
  digitalVerificationRef: string | null;
  imageRetained: boolean;
  createdAt: string;
}

interface ModelsPayload {
  gemini: {
    configured: boolean;
    primaryModel: string;
    fallbackModels: string[];
  };
  fastApi: {
    configured: boolean;
    reachable: boolean;
    models: Array<{
      model_name?: string;
      architecture?: string;
      domain?: string;
      task?: string;
      training_status?: string;
      deployment_status?: string;
    }>;
    error: string | null;
  };
  recentInferenceStats: {
    sampledEvents: number;
    completedCount: number;
    failedCount: number;
  };
  recentDiagnostics: Array<{
    requestId: string;
    timestamp: string;
    stage: string;
    errorCategory?: string;
    errorCode?: string;
    safeMessage?: string;
    model?: string | null;
  }>;
}

interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  tone: "danger" | "primary";
  requireReason?: boolean;
  defaultReason?: string;
  onConfirm: (reason: string) => Promise<void>;
}

const SIDEBAR_ITEMS: { id: CeoSectionId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "users", label: "User Management" },
  { id: "analyses", label: "AI Analysis Management" },
  { id: "credits", label: "Credit Management" },
  { id: "reports", label: "Reports Management" },
  { id: "reviews", label: "Reviews Management" },
  { id: "payments", label: "Payment Management" },
  { id: "subscriptions", label: "Subscription Management" },
  { id: "messages", label: "Customer Messages" },
  { id: "models", label: "Dataset & AI Models" },
  { id: "website", label: "Website Management" },
  { id: "audit", label: "Audit Logs" },
  { id: "settings", label: "Account Settings" },
];

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function StatusBadge({
  tone,
  children,
}: {
  tone: "emerald" | "gold" | "rose" | "neutral";
  children: React.ReactNode;
}) {
  const styles =
    tone === "emerald"
      ? "bg-[#EAF2EE] text-[#0F3D2E] border-[#B8D0C3]"
      : tone === "gold"
        ? "bg-[#FBF4E6] text-[#7A5B2B] border-[#E4D1AA]"
        : tone === "rose"
          ? "bg-[#FBECEA] text-[#8E352B] border-[#E8C5BF]"
          : "bg-[#F3EFE6] text-[#5D584F] border-[#E4DFD4]";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-label text-[10px] uppercase tracking-[0.08em] ${styles}`}
    >
      {children}
    </span>
  );
}

export function CeoControlCentre({
  ceoUser,
  initialOverview,
}: {
  ceoUser: PublicUser;
  initialOverview: OverviewSnapshot;
}) {
  const router = useRouter();
  const [activeSection, setActiveSection] = useState<CeoSectionId>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [overview, setOverview] = useState<OverviewSnapshot>(initialOverview);
  const [loadingSection, setLoadingSection] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Users state
  const [users, setUsers] = useState<CeoManagedUserRow[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [userPlanFilter, setUserPlanFilter] = useState("all");
  const [userStatusFilter, setUserStatusFilter] = useState("all");
  const [userRegDateFilter, setUserRegDateFilter] = useState("all");
  const [userPage, setUserPage] = useState(1);
  const [usersTotal, setUsersTotal] = useState(0);
  const [userStats, setUserStats] = useState<CeoUserManagementStats | null>(null);
  const [userSource, setUserSource] = useState<"supabase" | "local_store" | null>(null);
  const [userSyncWarning, setUserSyncWarning] = useState<string | null>(null);
  const [userRecoveredNotice, setUserRecoveredNotice] = useState<string | null>(null);
  const [selectedUserDetail, setSelectedUserDetail] = useState<CeoManagedUserRow | null>(null);
  const [copiedCeoMemberId, setCopiedCeoMemberId] = useState<string | null>(null);

  // Analyses state
  const [analyses, setAnalyses] = useState<CeoAnalysisItem[]>([]);
  const [analysisSearch, setAnalysisSearch] = useState("");
  const [analysisTierFilter, setAnalysisTierFilter] = useState("all");
  const [analysisDiagnostics, setAnalysisDiagnostics] = useState<
    ModelsPayload["recentDiagnostics"]
  >([]);

  // Credits state
  const [creditAccounts, setCreditAccounts] = useState<CeoManagedUserRow[]>([]);
  const [creditTransactions, setCreditTransactions] = useState<
    CreditTransactionRecord[]
  >([]);
  const [creditUserId, setCreditUserId] = useState("");
  const [creditTier, setCreditTier] = useState<"basic" | "advanced">("basic");
  const [creditAction, setCreditAction] = useState<"add" | "deduct" | "refund">("add");
  const [creditAmount, setCreditAmount] = useState("1");
  const [creditReason, setCreditReason] = useState("");

  // Reports state
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [reportSearch, setReportSearch] = useState("");

  // Reviews state
  const [reviews, setReviews] = useState<AdminReviewItem[]>([]);
  const [reviewStatusFilter, setReviewStatusFilter] = useState("all");
  const [reviewRatingFilter, setReviewRatingFilter] = useState("all");
  const [reviewSearch, setReviewSearch] = useState("");

  // Payments & Subscriptions state
  const [payments, setPayments] = useState<StoredPaymentRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<StoredSubscriptionRecord[]>([]);
  const [paymentTotals, setPaymentTotals] = useState({
    verifiedRevenueInr: 0,
    pendingManualVerificationCount: 0,
    failedOrRefundedCount: 0,
    activePaidSubscriptionsCount: 0,
  });
  const [subTargetUserId, setSubTargetUserId] = useState("");
  const [subPlanId, setSubPlanId] = useState<SubscriptionPlanId>("starter");
  const [subStatus, setSubStatus] = useState<
    "active" | "trialing" | "past_due" | "cancelled" | "expired"
  >("active");
  const [subReason, setSubReason] = useState("");

  // Dynamic Pricing & Plan Studio state
  const [managedPlans, setManagedPlans] = useState<StoredSubscriptionPlanRecord[]>([]);
  const [planHistory, setPlanHistory] = useState<SubscriptionPlanHistoryRecord[]>([]);
  const [subscriberCounts, setSubscriberCounts] = useState<Record<string, number>>({});
  const [creatingNewPlan, setCreatingNewPlan] = useState(false);
  const [planDraft, setPlanDraft] = useState<{
    id: string;
    name: string;
    description: string;
    monthlyPriceInr: string;
    yearlyPriceInr: string;
    badge: string;
    highlighted: boolean;
    ctaLabel: string;
    isActive: boolean;
    sortOrder: string;
    basicAnalysesLimit: string;
    advancedAnalysesLimit: string;
    features: string[];
  } | null>(null);
  const [newFeatureInput, setNewFeatureInput] = useState("");
  const [planMigrationPolicy, setPlanMigrationPolicy] =
    useState<PlanMigrationPolicy>("grandfather_existing");
  const [planChangeReason, setPlanChangeReason] = useState("");

  // Messages state
  const [messages, setMessages] = useState<StoredContactEnquiry[]>([]);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(
    initialOverview.metrics.unreadMessages
  );
  const [messageStatusFilter, setMessageStatusFilter] = useState("all");
  const [messageSearch, setMessageSearch] = useState("");
  const [messageNotes, setMessageNotes] = useState<Record<string, string>>({});

  // Models & system state
  const [modelsData, setModelsData] = useState<ModelsPayload | null>(null);

  // Website settings state
  const [siteSettings, setSiteSettings] = useState<WebsiteSettingsConfig>({
    announcementEnabled: false,
    announcementText: "",
    maintenanceNoticeEnabled: false,
    maintenanceNoticeText: "",
    homepageNoticeText: "",
    aboutTagline: "YOUR SKIN, YOUR HAIR, OUR SCIENCE",
    aboutIntroNote: "",
    contactEmail: "skinbeauty.support@gmail.com",
    supportHours: "Mon-Sat, 10:00 AM - 6:00 PM IST",
    publicReviewsVisible: true,
    updatedBy: null,
    updatedAt: "",
  });

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<CeoAuditLogRecord[]>(
    initialOverview.recentActivity.latestAuditLogs
  );
  const [auditSearch, setAuditSearch] = useState("");

  // Confirmation modal state
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmReasonInput, setConfirmReasonInput] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);

  const notifySuccess = (msg: string) => {
    setBannerError(null);
    setBannerSuccess(msg);
  };

  const notifyError = (msg: string) => {
    setBannerSuccess(null);
    setBannerError(msg);
  };

  const fetchSectionData = useCallback(
    async (section: CeoSectionId) => {
      setLoadingSection(true);
      setBannerError(null);
      try {
        if (section === "overview") {
          const res = await fetch("/api/ceo/overview", { cache: "no-store" });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Failed to load overview");
          setOverview(data);
          setUnreadMessagesCount(data.metrics?.unreadMessages ?? 0);
        } else if (section === "users") {
          const params = new URLSearchParams({
            page: String(userPage),
            pageSize: "25",
            ...(userSearch ? { q: userSearch } : {}),
            ...(userPlanFilter !== "all" ? { plan: userPlanFilter } : {}),
            ...(userStatusFilter !== "all" ? { status: userStatusFilter } : {}),
            ...(userRegDateFilter !== "all" ? { regDate: userRegDateFilter } : {}),
          });
          const res = await fetch(`/api/ceo/users?${params.toString()}`, {
            cache: "no-store",
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Failed to load users");
          const fetchedUsers = (data.users ?? []) as CeoManagedUserRow[];
          setUsers(fetchedUsers);
          setUsersTotal(data.total ?? 0);
          setUserStats(data.stats ?? null);
          setUserSource(data.source ?? null);
          setUserSyncWarning(data.syncWarning ?? null);
          setUserRecoveredNotice(
            typeof data.recoveredCount === "number" && data.recoveredCount > 0
              ? `Synchronized ${data.recoveredCount} Supabase Auth user record(s) into persistent database storage.`
              : null
          );
          setSelectedUserDetail((prev) =>
            prev ? fetchedUsers.find((u) => u.id === prev.id) ?? prev : null
          );
        } else if (section === "analyses") {
          const params = new URLSearchParams({
            ...(analysisSearch ? { q: analysisSearch } : {}),
            ...(analysisTierFilter !== "all" ? { tier: analysisTierFilter } : {}),
          });
          const res = await fetch(`/api/ceo/analyses?${params.toString()}`, {
            cache: "no-store",
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Failed to load analyses");
          setAnalyses(data.analyses ?? []);
          setAnalysisDiagnostics(data.diagnostics ?? []);
        } else if (section === "credits") {
          const res = await fetch("/api/ceo/credits", { cache: "no-store" });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Failed to load credit ledger");
          const accounts = (data.accounts ?? []) as CeoManagedUserRow[];
          setCreditAccounts(accounts);
          setCreditTransactions(data.transactions ?? []);
          setCreditUserId((prev) => prev || accounts[0]?.id || "");
        } else if (section === "reports") {
          const params = new URLSearchParams(
            reportSearch ? { q: reportSearch } : {}
          );
          const res = await fetch(`/api/ceo/reports?${params.toString()}`, {
            cache: "no-store",
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Failed to load reports");
          setReports(data.reports ?? []);
        } else if (section === "reviews") {
          const params = new URLSearchParams({
            status: reviewStatusFilter,
            rating: reviewRatingFilter,
            ...(reviewSearch ? { q: reviewSearch } : {}),
          });
          const res = await fetch(`/api/ceo/reviews?${params.toString()}`, {
            cache: "no-store",
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Failed to load reviews");
          setReviews(data.reviews ?? []);
        } else if (section === "payments" || section === "subscriptions") {
          const [payRes, usersRes, plansRes] = await Promise.all([
            fetch("/api/ceo/payments", { cache: "no-store" }),
            fetch("/api/ceo/users?page=1&pageSize=100", { cache: "no-store" }),
            fetch("/api/ceo/plans", { cache: "no-store" }),
          ]);
          const payData = await payRes.json();
          if (!payRes.ok) throw new Error(payData.error || "Failed to load payments");
          setPayments(payData.payments ?? []);
          setSubscriptions(payData.subscriptions ?? []);
          if (payData.totals) setPaymentTotals(payData.totals);
          if (usersRes.ok) {
            const uData = await usersRes.json();
            const list = (uData.users ?? []) as CeoManagedUserRow[];
            setCreditAccounts(list);
            setSubTargetUserId((prev) => prev || list[0]?.id || "");
          }
          if (plansRes.ok) {
            const pData = await plansRes.json();
            setManagedPlans(pData.plans ?? []);
            setPlanHistory(pData.history ?? []);
            setSubscriberCounts(pData.subscriberCounts ?? {});
          }
        } else if (section === "messages") {
          const params = new URLSearchParams({
            status: messageStatusFilter,
            ...(messageSearch ? { q: messageSearch } : {}),
          });
          const res = await fetch(`/api/ceo/messages?${params.toString()}`, {
            cache: "no-store",
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Failed to load messages");
          setMessages(data.messages ?? []);
          setUnreadMessagesCount(data.unreadCount ?? 0);
        } else if (section === "models") {
          const res = await fetch("/api/ceo/models", { cache: "no-store" });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Failed to inspect AI models");
          setModelsData(data);
        } else if (section === "website") {
          const res = await fetch("/api/ceo/website", { cache: "no-store" });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Failed to load website settings");
          if (data.settings) setSiteSettings(data.settings);
        } else if (section === "audit") {
          const res = await fetch("/api/ceo/audit-logs?limit=150", {
            cache: "no-store",
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Failed to load audit logs");
          setAuditLogs(data.logs ?? []);
        }
      } catch (err) {
        notifyError(err instanceof Error ? err.message : "Unable to load section data.");
      } finally {
        setLoadingSection(false);
      }
    },
    [
      analysisSearch,
      analysisTierFilter,
      messageSearch,
      messageStatusFilter,
      reportSearch,
      reviewRatingFilter,
      reviewSearch,
      reviewStatusFilter,
      userPage,
      userPlanFilter,
      userRegDateFilter,
      userSearch,
      userStatusFilter,
    ]
  );

  useEffect(() => {
    if (activeSection === "overview" || activeSection === "settings") {
      return;
    }
    const timer = window.setTimeout(() => {
      void fetchSectionData(activeSection);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeSection, fetchSectionData]);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/signout", { method: "POST" });
      if (getSupabaseConfig().configured) {
        const supabase = createClient();
        await supabase?.auth.signOut();
      }
    } finally {
      router.push("/signin");
      router.refresh();
    }
  };

  const openConfirmation = (cfg: ConfirmDialogState) => {
    setConfirmReasonInput(cfg.defaultReason ?? "");
    setConfirmDialog(cfg);
  };

  const handleToggleUserStatus = (target: CeoManagedUserRow) => {
    const nextStatus = target.accountStatus === "suspended" ? "active" : "suspended";
    openConfirmation({
      title:
        nextStatus === "suspended"
          ? `Suspend ${target.name}?`
          : `Reactivate ${target.name}?`,
      description:
        nextStatus === "suspended"
          ? `Suspending ${target.email} blocks them from running AI analyses while keeping historical records intact.`
          : `Reactivating ${target.email} restores normal access to AI Skin & Hair Analysis.`,
      confirmLabel:
        nextStatus === "suspended" ? "Confirm Suspension" : "Confirm Reactivation",
      tone: nextStatus === "suspended" ? "danger" : "primary",
      requireReason: true,
      defaultReason:
        nextStatus === "suspended"
          ? "Policy or account review hold"
          : "Account review cleared",
      onConfirm: async (reason) => {
        const res = await fetch("/api/ceo/users", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: target.id,
            accountStatus: nextStatus,
            reason,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to update user status");
        notifySuccess(
          `${target.email} is now ${nextStatus === "suspended" ? "suspended" : "active"}.`
        );
        await fetchSectionData("users");
      },
    });
  };

  const handleSubmitCreditAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    const target = creditAccounts.find((u) => u.id === creditUserId);
    const amountNum = Number.parseInt(creditAmount, 10);
    if (!target) {
      notifyError("Select a valid user account first.");
      return;
    }
    if (!Number.isInteger(amountNum) || amountNum <= 0) {
      notifyError("Enter a valid positive integer credit amount.");
      return;
    }
    if (!creditReason.trim()) {
      notifyError("Please enter a written reason before adjusting credits.");
      return;
    }

    const actionVerb =
      creditAction === "add"
        ? "Add"
        : creditAction === "deduct"
          ? "Deduct"
          : "Refund";
    openConfirmation({
      title: `${actionVerb} ${amountNum} ${creditTier} credit(s)`,
      description: `Confirm ${actionVerb.toLowerCase()}ing ${amountNum} ${creditTier} credit(s) for ${target.email}. Every CEO credit adjustment writes atomically to the financial ledger and audit log.`,
      confirmLabel: `Confirm ${actionVerb}`,
      tone: creditAction === "deduct" ? "danger" : "primary",
      requireReason: false,
      onConfirm: async () => {
        const res = await fetch("/api/ceo/credits", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetUserId: target.id,
            creditTier,
            action: creditAction,
            amount: amountNum,
            reason: creditReason.trim(),
            idempotencyKey: `ceo-${creditAction}-${target.id}-${Date.now()}`,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Credit adjustment failed");
        setCreditReason("");
        notifySuccess(
          `Credit adjustment recorded cleanly for ${target.email}.`
        );
        await fetchSectionData("credits");
      },
    });
  };

  const handleModerateReview = (
    review: AdminReviewItem,
    action: "delete"
  ) => {
    const execute = async (reason?: string) => {
      const res = await fetch("/api/ceo/reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reviewId: review.id, action, reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to delete review");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("skinbeauty:reviews-updated"));
      }
      notifySuccess("Review deleted from public homepage and audit-logged.");
      await fetchSectionData("reviews");
    };

    openConfirmation({
      title: "Delete Customer Review?",
      description: `Delete the review submitted by "${review.authorName}"? It will disappear immediately from the homepage footer and be recorded in the CEO audit log.`,
      confirmLabel: "Delete Review",
      tone: "danger",
      requireReason: true,
      defaultReason: "Inappropriate, spam, or abusive feedback",
      onConfirm: execute,
    });
  };

  const handleSaveWebsiteSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoadingSection(true);
    try {
      const res = await fetch("/api/ceo/website", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(siteSettings),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to update website settings");
      if (data.settings) setSiteSettings(data.settings);
      notifySuccess("Website governance settings saved and logged cleanly.");
    } catch (err) {
      notifyError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setLoadingSection(false);
    }
  };

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((l) =>
      `${l.actionType} ${l.targetType} ${l.targetId ?? ""} ${l.reason ?? ""} ${l.actorEmail}`
        .toLowerCase()
        .includes(q)
    );
  }, [auditLogs, auditSearch]);

  const activeTitle =
    SIDEBAR_ITEMS.find((i) => i.id === activeSection)?.label ?? "Overview";

  const renderSidebar = (mobile = false) => (
    <div className="flex flex-col h-full justify-between">
      <div className="space-y-5">
        <div className="px-2 flex items-center gap-2.5">
          <Image
            src="/images/skinbeauty-logo.png"
            alt="Skinbeauty4u"
            width={34}
            height={34}
            className="h-8 w-8 object-contain"
          />
          <div className="min-w-0">
            <p className="font-display italic text-[20px] font-medium leading-tight text-[#27211C] truncate">
              Skinbeauty4u
            </p>
            <p className="font-label text-[9.5px] uppercase tracking-[0.16em] text-[#7A6448]">
              CEO Control Centre
            </p>
          </div>
        </div>

        <nav aria-label="CEO Control Centre Navigation" className="space-y-1">
          {SIDEBAR_ITEMS.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  setActiveSection(item.id);
                  if (mobile) setMobileMenuOpen(false);
                }}
                className={`cursor-pointer w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left font-body text-[13.5px] border transition ${
                  active
                    ? "bg-[#FBF4E6] text-[#27211C] border-[#C5A477] font-medium shadow-[0_1px_3px_rgba(122,100,72,0.12)]"
                    : "bg-transparent text-[#5D584F] border-transparent hover:bg-[#F3EFE6] hover:text-[#27211C]"
                }`}
              >
                <span className="truncate">{item.label}</span>
                {item.id === "messages" && unreadMessagesCount > 0 && (
                  <span className="rounded-full bg-[#0F3D2E] px-2 py-0.5 text-[10px] font-medium text-white">
                    {unreadMessagesCount}
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={handleLogout}
            className="cursor-pointer w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left font-body text-[13.5px] text-[#8E352B] hover:bg-[#FBECEA] border border-transparent transition mt-2"
          >
            <span>Logout</span>
          </button>
        </nav>
      </div>

      <div className="pt-4 mt-4 border-t border-[#E4DFD4] space-y-2">
        <div className="rounded-xl bg-[#FAF8F2] border border-[#E4DFD4] p-3">
          <p className="font-label text-[9.5px] uppercase tracking-[0.14em] text-[#7A6448]">
            Verified CEO Session
          </p>
          <p className="font-body text-[13px] font-medium text-[#27211C] truncate mt-0.5">
            {ceoUser.name}
          </p>
          <p className="font-body text-[11.5px] text-[#6B655D] truncate">
            {ceoUser.email}
          </p>
        </div>
        <Link
          href="/dashboard"
          className="block text-center rounded-xl border border-[#D8D0BE] bg-white px-3 py-2 font-body text-[12.5px] text-[#27211C] hover:border-[#C5A477] transition"
        >
          Open Member Dashboard
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF8F2] text-[#27211C] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[276px] lg:shrink-0 border-r border-[#E4DFD4] bg-white px-4 py-5 sticky top-0 h-screen overflow-y-auto">
        {renderSidebar(false)}
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[#E4DFD4] bg-white/95 backdrop-blur px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <Image
            src="/images/skinbeauty-logo.png"
            alt="Skinbeauty4u"
            width={28}
            height={28}
            className="h-7 w-7 object-contain"
          />
          <div className="min-w-0">
            <p className="font-display italic text-[17px] leading-tight text-[#27211C] truncate">
              Skinbeauty4u CEO
            </p>
            <p className="font-label text-[9px] uppercase tracking-[0.12em] text-[#7A6448] truncate">
              {activeTitle}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="cursor-pointer rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-1.5 font-body text-[13px] text-[#27211C]"
        >
          {mobileMenuOpen ? "Close" : "Menu"}
        </button>
      </header>

      {/* Mobile Slide Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-50 w-[280px] max-w-[85vw] bg-white h-full overflow-y-auto p-4 shadow-xl">
            {renderSidebar(true)}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 px-4 sm:px-7 lg:px-9 py-6 sm:py-8 max-w-[1400px] mx-auto w-full space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4DFD4] pb-5">
          <div>
            <p className="font-label text-[10.5px] uppercase tracking-[0.2em] text-[#7A6448]">
              Executive Governance · {activeTitle}
            </p>
            <h1 className="font-display text-[26px] sm:text-[32px] font-medium text-[#27211C] mt-1 leading-tight">
              Welcome to Skinbeauty4u CEO Control Centre
            </h1>
            <p className="font-body text-[14px] text-[#5D584F] mt-1">
              Manage your business, customers, AI services and website operations from one place.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void fetchSectionData(activeSection)}
              className="cursor-pointer rounded-full border border-[#D8D0BE] bg-white px-4 py-2 font-body text-[13px] text-[#27211C] hover:border-[#C5A477] transition"
            >
              {loadingSection ? "Refreshing..." : "Refresh Data"}
            </button>
          </div>
        </div>

        {bannerError && (
          <div
            role="alert"
            className="rounded-xl border border-[#E8C5BF] bg-[#FBECEA] px-4 py-3 font-body text-[13.5px] text-[#8E352B]"
          >
            {bannerError}
          </div>
        )}
        {bannerSuccess && (
          <div
            role="status"
            className="rounded-xl border border-[#B8D0C3] bg-[#EAF2EE] px-4 py-3 font-body text-[13.5px] text-[#0F3D2E]"
          >
            {bannerSuccess}
          </div>
        )}

        {/* 1. OVERVIEW */}
        {activeSection === "overview" && (
          <section className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[
                {
                  label: "Total Registered Users",
                  value: overview.metrics.totalRegisteredUsers,
                  note: "All created accounts in database",
                },
                {
                  label: "Active Users (30d)",
                  value: overview.metrics.activeUsersLast30Days,
                  note: "Distinct users with analysis/tx/sign-in activity",
                },
                {
                  label: "AI Analyses Completed",
                  value: overview.metrics.totalAnalysesCompleted,
                  note: `${overview.metrics.basicAnalysesCount} Basic · ${overview.metrics.advancedAnalysesCount} Advanced`,
                },
                {
                  label: "Verified Revenue (INR)",
                  value: `₹${overview.metrics.verifiedRevenueInr}`,
                  note: `${overview.metrics.pendingManualPaymentsCount} pending manual checks`,
                },
                {
                  label: "Active Paid Subscriptions",
                  value: overview.metrics.activePaidSubscriptionsCount,
                  note: "Paid plan memberships active",
                },
                {
                  label: "Customer Reviews",
                  value: overview.metrics.totalReviews,
                  note: `${overview.metrics.approvedReviews} approved · ${overview.metrics.pendingReviews} pending`,
                },
                {
                  label: "Unread Enquiries",
                  value: overview.metrics.unreadMessages,
                  note: `${overview.metrics.totalMessages} total enquiries stored`,
                },
                {
                  label: "Credit Ledger Events",
                  value: overview.metrics.totalCreditTransactions,
                  note: `${overview.metrics.aiFailedRunsObserved} runtime AI failures observed`,
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="rounded-2xl border border-[#E4DFD4] bg-white p-4 sm:p-5"
                >
                  <p className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                    {card.label}
                  </p>
                  <p className="font-display text-[28px] font-medium text-[#27211C] mt-1">
                    {card.value}
                  </p>
                  <p className="font-body text-[12px] text-[#6B655D] mt-1">
                    {card.note}
                  </p>
                </div>
              ))}
            </div>

            <CeoTrendsChart data={overview.dailyTrends} />

            <CeoRevenueAndSuccessCharts
              data={overview.dailyTrends}
              completedRuns={overview.metrics.aiCompletedRunsObserved}
              failedRuns={overview.metrics.aiFailedRunsObserved}
              paidPlansBreakdown={overview.paidPlansBreakdown}
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-[#E4DFD4] bg-white p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-[19px] font-medium text-[#27211C]">
                    Latest Member Registrations
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveSection("users")}
                    className="cursor-pointer font-body text-[12.5px] text-[#0F3D2E] hover:underline"
                  >
                    Manage all
                  </button>
                </div>
                {overview.recentActivity.latestUsers.length === 0 ? (
                  <p className="font-body text-[13px] text-[#6B655D]">
                    No registered users recorded yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#EFECE4]">
                    {overview.recentActivity.latestUsers.map((u) => (
                      <li
                        key={u.id}
                        className="py-2.5 flex items-center justify-between gap-2 text-[13px] font-body"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#27211C] truncate">
                            {u.name}
                          </p>
                          <p className="text-[12px] text-[#6B655D] truncate">
                            {u.email}
                          </p>
                        </div>
                        <StatusBadge
                          tone={u.accountStatus === "suspended" ? "rose" : "emerald"}
                        >
                          {u.plan}
                        </StatusBadge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border border-[#E4DFD4] bg-white p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-[19px] font-medium text-[#27211C]">
                    Recent CEO Audit Events
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveSection("audit")}
                    className="cursor-pointer font-body text-[12.5px] text-[#0F3D2E] hover:underline"
                  >
                    View full log
                  </button>
                </div>
                {overview.recentActivity.latestAuditLogs.length === 0 ? (
                  <p className="font-body text-[13px] text-[#6B655D]">
                    Audit entries appear here whenever administrative actions run.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#EFECE4]">
                    {overview.recentActivity.latestAuditLogs.slice(0, 5).map((log) => (
                      <li key={log.id} className="py-2.5 text-[12.5px] font-body">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#27211C]">
                            {log.actionType}
                          </span>
                          <span className="text-[11px] text-[#8E877D]">
                            {formatDateTime(log.createdAt)}
                          </span>
                        </div>
                        {log.reason && (
                          <p className="text-[#5D584F] truncate mt-0.5">{log.reason}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        )}

        {/* 2. USER MANAGEMENT */}
        {activeSection === "users" && (
          <section className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[
                {
                  label: "Total Registered Users",
                  value:
                    userStats?.totalRegisteredUsers ??
                    overview.metrics.totalRegisteredUsers,
                  note: "Verified & active directory records",
                },
                {
                  label: "New Registrations Today",
                  value: userStats?.newRegistrationsToday ?? 0,
                  note: "Accounts created today (UTC)",
                },
                {
                  label: "New Registrations This Month",
                  value: userStats?.newRegistrationsThisMonth ?? 0,
                  note: "Accounts created this month (UTC)",
                },
                {
                  label: `Currently Active (${userStats?.activityWindowDays ?? 30}d)`,
                  value:
                    userStats?.currentlyActiveUsers ??
                    overview.metrics.activeUsersLast30Days,
                  note: `Successful login or activity within ${userStats?.activityWindowDays ?? 30} days`,
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="rounded-2xl border border-[#E4DFD4] bg-white p-4"
                >
                  <p className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                    {card.label}
                  </p>
                  <p className="font-display text-[28px] font-medium text-[#27211C] mt-1">
                    {card.value}
                  </p>
                  <p className="font-body text-[11.5px] text-[#6B655D] mt-1">
                    {card.note}
                  </p>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-[#E4DFD4] bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                  Permanent Registered Users · Newest First
                </p>
                <div className="flex items-center gap-2">
                  {userSource && (
                    <StatusBadge
                      tone={userSource === "supabase" ? "emerald" : "gold"}
                    >
                      {userSource === "supabase"
                        ? "Live Supabase Database"
                        : "Local Store Fallback"}
                    </StatusBadge>
                  )}
                  <button
                    type="button"
                    onClick={() => void fetchSectionData("users")}
                    className="cursor-pointer rounded-lg border border-[#D8D0BE] bg-[#FAF8F2] px-2.5 py-1 font-body text-[12px] text-[#27211C] hover:border-[#C5A477]"
                  >
                    Sync &amp; Refresh
                  </button>
                </div>
              </div>

              {userSyncWarning && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#DFC08D] bg-[#FBF6EA] px-3.5 py-2.5 font-body text-[12.5px] text-[#6D4C1E]"
                >
                  {userSyncWarning}
                </div>
              )}

              {userRecoveredNotice && (
                <div
                  role="status"
                  className="rounded-xl border border-[#B8D0C3] bg-[#EAF2EE] px-3.5 py-2.5 font-body text-[12.5px] text-[#0F3D2E]"
                >
                  {userRecoveredNotice}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => {
                    setUserSearch(e.target.value);
                    setUserPage(1);
                  }}
                  placeholder="Search by real name, email, Member ID (SB4U-...), or ID..."
                  className="flex-1 min-w-[210px] rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2 font-body text-[13.5px]"
                />
                <select
                  aria-label="Filter by registration date"
                  value={userRegDateFilter}
                  onChange={(e) => {
                    setUserRegDateFilter(e.target.value);
                    setUserPage(1);
                  }}
                  className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                >
                  <option value="all">All Registration Dates</option>
                  <option value="today">Registered Today</option>
                  <option value="last_7_days">Last 7 Days</option>
                  <option value="this_month">This Month</option>
                </select>
                <select
                  aria-label="Filter by subscription"
                  value={userPlanFilter}
                  onChange={(e) => {
                    setUserPlanFilter(e.target.value);
                    setUserPage(1);
                  }}
                  className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                >
                  <option value="all">All Subscriptions</option>
                  <option value="free">Free</option>
                  <option value="starter">Starter</option>
                  <option value="progress">Progress</option>
                  <option value="premium">Premium</option>
                  <option value="founder">Founder</option>
                </select>
                <select
                  aria-label="Filter by account status"
                  value={userStatusFilter}
                  onChange={(e) => {
                    setUserStatusFilter(e.target.value);
                    setUserPage(1);
                  }}
                  className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E4DFD4] bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse font-body text-[13px]">
                <thead>
                  <tr className="border-b border-[#E4DFD4] bg-[#FAF8F2] text-[#7A6448] font-label text-[10px] uppercase tracking-[0.12em]">
                    <th className="py-3 px-4">Member ID</th>
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Gender</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Registration Date</th>
                    <th className="py-3 px-4">Last Login</th>
                    <th className="py-3 px-4">Subscription &amp; Credits</th>
                    <th className="py-3 px-4">Account Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-[#6B655D]">
                        No users match the current filter criteria.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u.id} className="hover:bg-[#FAF8F2]/60">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[12px] font-semibold text-[#27211C]">
                              {u.memberId || "Pending"}
                            </span>
                            {u.memberId && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!u.memberId) return;
                                  void navigator.clipboard
                                    ?.writeText(u.memberId)
                                    .then(() => {
                                      setCopiedCeoMemberId(u.id);
                                      window.setTimeout(
                                        () => setCopiedCeoMemberId(null),
                                        1800
                                      );
                                    })
                                    .catch(() => undefined);
                                }}
                                title="Copy Member ID"
                                className="cursor-pointer rounded border border-[#D8D0BE] bg-[#FAF8F2] px-1.5 py-0.5 font-label text-[9px] uppercase text-[#5D584F] hover:border-[#C5A477]"
                              >
                                {copiedCeoMemberId === u.id ? "Copied" : "Copy"}
                              </button>
                            )}
                          </div>
                          <p
                            className="font-mono text-[10px] text-[#8E877D] max-w-[140px] truncate mt-0.5"
                            title={u.id}
                          >
                            {u.id}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-medium text-[#27211C]">
                              {u.name}
                            </span>
                            {u.role === "ceo" && (
                              <StatusBadge tone="gold">CEO</StatusBadge>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 capitalize text-[#433E37]">
                          {u.gender ? u.gender : "Not set"}
                        </td>
                        <td className="py-3 px-4 text-[#433E37]">{u.email}</td>
                        <td className="py-3 px-4 text-[12px] text-[#5D584F]">
                          {formatDateTime(u.registeredAt || u.createdAt)}
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-[12px] text-[#27211C]">
                            {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never logged in"}
                          </p>
                          <p className="text-[11px] text-[#8E877D]">
                            {u.loginCount ?? 0}{" "}
                            {u.loginCount === 1 ? "login" : "logins"}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="capitalize font-medium text-[#27211C]">
                            {u.plan}
                          </p>
                          <p className="text-[11px] text-[#6B655D]">
                            {u.basicCredits >= 999999
                              ? "Unlimited credits"
                              : `${u.basicCredits} Basic · ${u.advancedCredits} Adv`}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-col items-start gap-1">
                            <StatusBadge
                              tone={
                                u.accountStatus === "suspended"
                                  ? "rose"
                                  : "emerald"
                              }
                            >
                              {u.accountStatus === "suspended"
                                ? "Suspended"
                                : "Active"}
                            </StatusBadge>
                            {u.accountStatus === "active" && (
                              <span className="text-[11px] text-[#6B655D]">
                                {u.activityStatus === "active_recent"
                                  ? "Active (30d)"
                                  : "Idle"}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedUserDetail(u)}
                              className="cursor-pointer rounded-lg px-2.5 py-1.5 text-[12px] font-medium border border-[#D8D0BE] bg-white text-[#27211C] hover:border-[#C5A477] transition"
                            >
                              Details
                            </button>
                            {u.role !== "ceo" && (
                              <button
                                type="button"
                                onClick={() => handleToggleUserStatus(u)}
                                className={`cursor-pointer rounded-lg px-3 py-1.5 text-[12px] font-medium border transition ${
                                  u.accountStatus === "suspended"
                                    ? "border-[#B8D0C3] bg-[#EAF2EE] text-[#0F3D2E]"
                                    : "border-[#E8C5BF] bg-[#FBECEA] text-[#8E352B]"
                                }`}
                              >
                                {u.accountStatus === "suspended"
                                  ? "Reactivate"
                                  : "Suspend"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {usersTotal > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] font-body text-[#5D584F]">
                <span>
                  Page {userPage} of {Math.max(1, Math.ceil(usersTotal / 25))} ({usersTotal} matching{" "}
                  {usersTotal === 1 ? "user" : "users"})
                </span>
                {usersTotal > 25 && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={userPage <= 1}
                      onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                      className="cursor-pointer rounded-lg border border-[#D8D0BE] bg-white px-3 py-1 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={userPage * 25 >= usersTotal}
                      onClick={() => setUserPage((p) => p + 1)}
                      className="cursor-pointer rounded-lg border border-[#D8D0BE] bg-white px-3 py-1 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* 3. AI ANALYSIS MANAGEMENT */}
        {activeSection === "analyses" && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-[#E4DFD4] bg-white p-4 flex flex-wrap gap-3">
              <input
                type="search"
                value={analysisSearch}
                onChange={(e) => setAnalysisSearch(e.target.value)}
                placeholder="Search analysis ID, user email, or summary..."
                className="flex-1 min-w-[220px] rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2 font-body text-[13.5px]"
              />
              <select
                value={analysisTierFilter}
                onChange={(e) => setAnalysisTierFilter(e.target.value)}
                className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
              >
                <option value="all">All Tiers</option>
                <option value="basic">Basic</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>

            <div className="rounded-2xl border border-[#E4DFD4] bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse font-body text-[13px]">
                <thead>
                  <tr className="border-b border-[#E4DFD4] bg-[#FAF8F2] text-[#7A6448] font-label text-[10px] uppercase tracking-[0.12em]">
                    <th className="py-3 px-4">Analysis / Report</th>
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Tier &amp; Focus</th>
                    <th className="py-3 px-4">Summary Metadata</th>
                    <th className="py-3 px-4">Completed At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {analyses.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[#6B655D]">
                        No completed AI analysis records matched.
                      </td>
                    </tr>
                  ) : (
                    analyses.map((a) => (
                      <tr key={a.id} className="hover:bg-[#FAF8F2]/60">
                        <td className="py-3 px-4">
                          <p className="font-mono text-[11.5px] text-[#27211C]">
                            {a.reportId ?? a.id.slice(0, 12)}
                          </p>
                          <p className="text-[11px] text-[#6B655D]">
                            {a.detectedConcernsCount} concerns observed
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium">{a.userName}</p>
                          <p className="text-[12px] text-[#6B655D]">{a.userEmail}</p>
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge tone={a.tier === "advanced" ? "gold" : "emerald"}>
                            {a.tier}
                          </StatusBadge>
                          <p className="text-[11.5px] text-[#6B655D] mt-1">{a.focus}</p>
                        </td>
                        <td className="py-3 px-4 max-w-md">
                          <p className="line-clamp-2 text-[#4D4840]">{a.summary}</p>
                        </td>
                        <td className="py-3 px-4 text-[12px] text-[#6B655D]">
                          {formatDateTime(a.createdAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {analysisDiagnostics.length > 0 && (
              <div className="rounded-2xl border border-[#E4DFD4] bg-white p-5 space-y-2">
                <h2 className="font-display text-[18px] font-medium text-[#27211C]">
                  Recent Runtime AI Events (Privacy-Sanitized)
                </h2>
                <div className="space-y-1.5 font-body text-[12.5px]">
                  {analysisDiagnostics.slice(0, 8).map((d) => (
                    <div
                      key={d.requestId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#FAF8F2] px-3 py-2"
                    >
                      <span>
                        <strong>{d.stage}</strong> · {d.model ?? "vision"} ·{" "}
                        {d.safeMessage ?? d.errorCode ?? "Recorded"}
                      </span>
                      <span className="text-[#8E877D]">
                        {formatDateTime(d.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 4. CREDIT MANAGEMENT */}
        {activeSection === "credits" && (
          <section className="space-y-6">
            <form
              onSubmit={handleSubmitCreditAdjustment}
              className="rounded-2xl border border-[#E4DFD4] bg-white p-5 space-y-4"
            >
              <div>
                <h2 className="font-display text-[20px] font-medium text-[#27211C]">
                  Manual Credit Adjustment &amp; Refund Ledger
                </h2>
                <p className="font-body text-[13px] text-[#6B655D]">
                  All adjustments use atomic transaction locking, require a reason, and write permanently to credit transactions and audit logs.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                <select
                  value={creditUserId}
                  onChange={(e) => setCreditUserId(e.target.value)}
                  className="lg:col-span-2 rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                >
                  {creditAccounts.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.email} (B:{u.basicCredits >= 999999 ? "∞" : u.basicCredits} / A:{u.advancedCredits >= 999999 ? "∞" : u.advancedCredits})
                    </option>
                  ))}
                </select>
                <select
                  value={creditAction}
                  onChange={(e) =>
                    setCreditAction(e.target.value as "add" | "deduct" | "refund")
                  }
                  className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                >
                  <option value="add">Add Credits</option>
                  <option value="deduct">Deduct Credits</option>
                  <option value="refund">Issue Refund</option>
                </select>
                <select
                  value={creditTier}
                  onChange={(e) =>
                    setCreditTier(e.target.value as "basic" | "advanced")
                  }
                  className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                >
                  <option value="basic">Basic Credit</option>
                  <option value="advanced">Advanced Credit</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={creditAmount}
                  onChange={(e) => setCreditAmount(e.target.value)}
                  className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                  placeholder="Qty"
                />
              </div>
              <div className="flex flex-wrap gap-3">
                <input
                  type="text"
                  value={creditReason}
                  onChange={(e) => setCreditReason(e.target.value)}
                  placeholder="Mandatory reason (e.g., Refund for failed analysis or complimentary consultation grant)"
                  className="flex-1 min-w-[240px] rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2 font-body text-[13.5px]"
                />
                <button
                  type="submit"
                  className="cursor-pointer rounded-full bg-[#27211C] px-5 py-2 font-body text-[13.5px] font-medium text-[#FAF8F2] hover:bg-[#3E352D] transition"
                >
                  Review &amp; Apply
                </button>
              </div>
            </form>

            <div className="rounded-2xl border border-[#E4DFD4] bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse font-body text-[13px]">
                <thead>
                  <tr className="border-b border-[#E4DFD4] bg-[#FAF8F2] text-[#7A6448] font-label text-[10px] uppercase tracking-[0.12em]">
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Tier &amp; Delta</th>
                    <th className="py-3 px-4">Balance</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {creditTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#6B655D]">
                        No credit transactions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    creditTransactions.slice(0, 60).map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-3 px-4 capitalize font-medium">
                          {tx.transactionType}
                        </td>
                        <td className="py-3 px-4">
                          <span className="capitalize">{tx.creditTier}</span> (
                          {tx.creditAmount >= 0 ? `+${tx.creditAmount}` : tx.creditAmount})
                        </td>
                        <td className="py-3 px-4">
                          {tx.previousBalance} → {tx.newBalance}
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge
                            tone={
                              tx.status === "completed" || tx.status === "refunded"
                                ? "emerald"
                                : tx.status === "failed"
                                  ? "rose"
                                  : "gold"
                            }
                          >
                            {tx.status}
                          </StatusBadge>
                        </td>
                        <td className="py-3 px-4 max-w-md">{tx.reason}</td>
                        <td className="py-3 px-4 text-[12px] text-[#6B655D]">
                          {formatDateTime(tx.createdAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 5. REPORTS MANAGEMENT */}
        {activeSection === "reports" && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-[#E4DFD4] bg-white p-4 flex flex-wrap items-center justify-between gap-3">
              <input
                type="search"
                value={reportSearch}
                onChange={(e) => setReportSearch(e.target.value)}
                placeholder="Search by Report ID, Analysis ID, or customer email..."
                className="flex-1 min-w-[230px] rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2 font-body text-[13.5px]"
              />
              <span className="font-body text-[12px] text-[#6B655D]">
                Reports are strictly marked System Generated — CEO never approves clinical findings
              </span>
            </div>

            <div className="rounded-2xl border border-[#E4DFD4] bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse font-body text-[13px]">
                <thead>
                  <tr className="border-b border-[#E4DFD4] bg-[#FAF8F2] text-[#7A6448] font-label text-[10px] uppercase tracking-[0.12em]">
                    <th className="py-3 px-4">Report ID</th>
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Tier</th>
                    <th className="py-3 px-4">Verification Status</th>
                    <th className="py-3 px-4">Verification Ref</th>
                    <th className="py-3 px-4 text-right">Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {reports.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#6B655D]">
                        No generated PDF report records found.
                      </td>
                    </tr>
                  ) : (
                    reports.map((r) => (
                      <tr key={r.analysisId}>
                        <td className="py-3 px-4 font-mono text-[12px]">
                          {r.reportId}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium">{r.customerName}</p>
                          <p className="text-[12px] text-[#6B655D]">
                            {r.customerEmail}
                          </p>
                        </td>
                        <td className="py-3 px-4 capitalize">{r.tier}</td>
                        <td className="py-3 px-4">
                          <StatusBadge tone="neutral">{r.reportStatus}</StatusBadge>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11.5px] text-[#5D584F]">
                          {r.digitalVerificationRef ?? "Pending generation"}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await fetch("/api/ceo/reports", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    reportId: r.analysisId,
                                    note: "CEO verified report metadata & ownership record",
                                  }),
                                });
                                const data = await res.json();
                                if (!res.ok) throw new Error(data.error || "Failed");
                                notifySuccess(
                                  `Verified report ${r.reportId} and recorded audit entry.`
                                );
                              } catch (err) {
                                notifyError(
                                  err instanceof Error ? err.message : "Failed to verify"
                                );
                              }
                            }}
                            className="cursor-pointer rounded-lg border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-1 text-[12px] hover:border-[#C5A477]"
                          >
                            Verify &amp; Log
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 6. REVIEWS MANAGEMENT */}
        {activeSection === "reviews" && (
          <section className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-[#E4DFD4] bg-white p-4">
                <p className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                  Published Reviews Shown
                </p>
                <p className="font-display text-[26px] font-medium text-[#27211C] mt-1">
                  {reviews.filter((r) => r.status !== "deleted").length}
                </p>
                <p className="font-body text-[11.5px] text-[#6B655D] mt-0.5">
                  Auto-published without approval delay
                </p>
              </div>
              <div className="rounded-2xl border border-[#E4DFD4] bg-white p-4">
                <p className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                  Average Rating
                </p>
                <p className="font-display text-[26px] font-medium text-[#27211C] mt-1">
                  {reviews.length > 0
                    ? `${(
                        reviews.reduce((sum, r) => sum + r.rating, 0) /
                        reviews.length
                      ).toFixed(1)} / 5`
                    : "—"}
                </p>
                <p className="font-body text-[11.5px] text-[#6B655D] mt-0.5">
                  Across matching reviews
                </p>
              </div>
              <div className="rounded-2xl border border-[#E4DFD4] bg-white p-4">
                <p className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                  5-Star Reviews
                </p>
                <p className="font-display text-[26px] font-medium text-[#27211C] mt-1">
                  {reviews.filter((r) => r.rating === 5).length}
                </p>
                <p className="font-body text-[11.5px] text-[#6B655D] mt-0.5">
                  Verified member ratings
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E4DFD4] bg-white p-4 flex flex-wrap items-center gap-3">
              <input
                type="search"
                value={reviewSearch}
                onChange={(e) => setReviewSearch(e.target.value)}
                placeholder="Search reviewer name, feedback, review ID, or analysis ID..."
                className="flex-1 min-w-[210px] rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2 font-body text-[13.5px]"
              />
              <select
                aria-label="Filter by star rating"
                value={reviewRatingFilter}
                onChange={(e) => setReviewRatingFilter(e.target.value)}
                className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
              >
                <option value="all">All Star Ratings</option>
                <option value="5">5 Stars</option>
                <option value="4">4 Stars</option>
                <option value="3">3 Stars</option>
                <option value="2">2 Stars</option>
                <option value="1">1 Star</option>
              </select>
              <select
                aria-label="Filter by review state"
                value={reviewStatusFilter}
                onChange={(e) => setReviewStatusFilter(e.target.value)}
                className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
              >
                <option value="all">Published Reviews</option>
                <option value="deleted">Deleted Archive</option>
              </select>
            </div>

            {reviews.length === 0 ? (
              <div className="rounded-2xl border border-[#E4DFD4] bg-white p-8 text-center font-body text-[14px] text-[#6B655D]">
                No customer reviews found for this filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-2xl border border-[#E4DFD4] bg-white p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium font-body text-[14.5px]">
                          {rev.authorName}
                        </span>
                        <StatusBadge
                          tone={rev.status === "deleted" ? "rose" : "emerald"}
                        >
                          {rev.status === "deleted" ? "Deleted" : "Published"}
                        </StatusBadge>
                      </div>
                      <p className="text-[#C5A477] text-[14px]">
                        {"★".repeat(rev.rating)}
                        {"☆".repeat(Math.max(0, 5 - rev.rating))} ({rev.rating}/5)
                      </p>
                      <p className="font-body text-[13.5px] text-[#4D4840] leading-relaxed">
                        {rev.reviewText || "Rating only (no written comment)."}
                      </p>
                      <p className="font-body text-[11.5px] text-[#8E877D]">
                        {formatDateTime(rev.createdAt)} ·{" "}
                        {rev.isVerifiedUser ? "Verified account" : "Member"}
                        {rev.analysisId ? ` · Analysis ${rev.analysisId.slice(0, 8)}` : ""}
                      </p>
                      {rev.status === "deleted" && rev.deletionReason && (
                        <p className="font-body text-[11.5px] text-[#8E352B]">
                          Deleted: {rev.deletionReason}
                        </p>
                      )}
                    </div>

                    {rev.status !== "deleted" && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFECE4]">
                        <span className="font-mono text-[10.5px] text-[#8E877D]">
                          ID: {rev.id.slice(0, 8)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleModerateReview(rev, "delete")}
                          className="cursor-pointer rounded-lg border border-[#E8C5BF] bg-[#FBECEA] px-3 py-1 text-[12px] font-medium text-[#8E352B]"
                        >
                          Delete Review
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 7. PAYMENT MANAGEMENT */}
        {activeSection === "payments" && (
          <section className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-[#E4DFD4] bg-white p-5">
                <p className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                  Verified Revenue
                </p>
                <p className="font-display text-[28px] font-medium mt-1">
                  ₹{paymentTotals.verifiedRevenueInr}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E4DFD4] bg-white p-5">
                <p className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                  Pending Manual UPI Verification
                </p>
                <p className="font-display text-[28px] font-medium mt-1">
                  {paymentTotals.pendingManualVerificationCount}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E4DFD4] bg-white p-5">
                <p className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                  Failed / Refunded Records
                </p>
                <p className="font-display text-[28px] font-medium mt-1">
                  {paymentTotals.failedOrRefundedCount}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E4DFD4] bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse font-body text-[13px]">
                <thead>
                  <tr className="border-b border-[#E4DFD4] bg-[#FAF8F2] text-[#7A6448] font-label text-[10px] uppercase tracking-[0.12em]">
                    <th className="py-3 px-4">Reference</th>
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Plan / Type</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Verification</th>
                    <th className="py-3 px-4 text-right">CEO Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#6B655D]">
                        No payment transactions stored yet. Manual UPI &amp; consultancy payment records appear here once submitted.
                      </td>
                    </tr>
                  ) : (
                    payments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-4 font-mono text-[12px]">
                          {p.referenceCode}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium">{p.userName}</p>
                          <p className="text-[12px] text-[#6B655D]">{p.userEmail}</p>
                        </td>
                        <td className="py-3 px-4 capitalize">
                          {p.planId.replace("_", " ")} · {p.paymentMethod}
                        </td>
                        <td className="py-3 px-4 font-medium">₹{p.amountInr}</td>
                        <td className="py-3 px-4">
                          <StatusBadge
                            tone={
                              p.verificationStatus === "verified"
                                ? "emerald"
                                : p.verificationStatus === "pending_manual_verification"
                                  ? "gold"
                                  : "rose"
                            }
                          >
                            {p.verificationStatus.replaceAll("_", " ")}
                          </StatusBadge>
                        </td>
                        <td className="py-3 px-4 text-right space-x-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await fetch("/api/ceo/payments", {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    type: "payment",
                                    paymentId: p.id,
                                    verificationStatus: "verified",
                                  }),
                                });
                                const d = await res.json();
                                if (!res.ok) throw new Error(d.error || "Failed");
                                notifySuccess(`Marked ${p.referenceCode} verified.`);
                                await fetchSectionData("payments");
                              } catch (e) {
                                notifyError(
                                  e instanceof Error ? e.message : "Failed"
                                );
                              }
                            }}
                            className="cursor-pointer rounded-lg border border-[#B8D0C3] bg-[#EAF2EE] px-2.5 py-1 text-[11.5px] text-[#0F3D2E]"
                          >
                            Verify
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await fetch("/api/ceo/payments", {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    type: "payment",
                                    paymentId: p.id,
                                    verificationStatus: "refunded",
                                  }),
                                });
                                const d = await res.json();
                                if (!res.ok) throw new Error(d.error || "Failed");
                                notifySuccess(`Marked ${p.referenceCode} refunded.`);
                                await fetchSectionData("payments");
                              } catch (e) {
                                notifyError(
                                  e instanceof Error ? e.message : "Failed"
                                );
                              }
                            }}
                            className="cursor-pointer rounded-lg border border-[#E8C5BF] bg-[#FBECEA] px-2.5 py-1 text-[11.5px] text-[#8E352B]"
                          >
                            Refund
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 8. SUBSCRIPTION & DYNAMIC PRICING MANAGEMENT */}
        {activeSection === "subscriptions" && (
          <section className="space-y-6">
            <div className="rounded-2xl border border-[#E4DFD4] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-[21px] font-medium text-[#27211C]">
                    Published Plans &amp; Dynamic Pricing Control
                  </h2>
                  <p className="font-body text-[13px] text-[#6B655D]">
                    Changes publish globally to Supabase and update homepage, checkout, ARIA, and dashboards. Existing subscribers retain agreed pricing unless migrated.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCreatingNewPlan(true);
                    setPlanDraft({
                      id: "",
                      name: "",
                      description: "",
                      monthlyPriceInr: "499",
                      yearlyPriceInr: "4999",
                      badge: "",
                      highlighted: false,
                      ctaLabel: "Choose Plan",
                      isActive: true,
                      sortOrder: String(managedPlans.length + 1),
                      basicAnalysesLimit: "20",
                      advancedAnalysesLimit: "10",
                      features: [
                        "20 Basic AI analyses per month",
                        "10 Advanced AI analyses per month",
                      ],
                    });
                    setPlanMigrationPolicy("grandfather_existing");
                    setPlanChangeReason("");
                  }}
                  className="cursor-pointer rounded-full bg-[#27211C] px-4 py-2 font-body text-[13px] font-medium text-[#FAF8F2] hover:bg-[#3E352D]"
                >
                  + Introduce New Plan
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
                {managedPlans.map((plan) => (
                  <div
                    key={plan.id}
                    className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                      plan.isActive
                        ? "border-[#D8D0BE] bg-[#FAF8F2]"
                        : "border-dashed border-[#D8D0BE] bg-[#F5F2EC] opacity-80"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-[20px] font-medium text-[#27211C]">
                          {plan.name}
                        </span>
                        <StatusBadge tone={plan.isActive ? "emerald" : "rose"}>
                          {plan.isActive ? `Active · v${plan.version}` : "Inactive"}
                        </StatusBadge>
                      </div>
                      <p className="font-display text-[22px] text-[#0F3D2E]">
                        ₹{plan.monthlyPriceInr}
                        <span className="text-[12px] font-body text-[#6B655D]">/mo</span>
                        {plan.yearlyPriceInr != null && (
                          <span className="text-[12px] font-body text-[#7A6448] ml-2">
                            · ₹{plan.yearlyPriceInr}/yr
                          </span>
                        )}
                      </p>
                      <p className="font-label text-[10px] uppercase tracking-[0.1em] text-[#7A6448]">
                        {plan.basicAnalysesLimit} Basic · {plan.advancedAnalysesLimit} Adv · {subscriberCounts[plan.id] ?? 0} Subscribers
                      </p>
                      <p className="font-body text-[12px] text-[#5D584F] line-clamp-2">
                        {plan.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E4DFD4]">
                      <button
                        type="button"
                        onClick={() => {
                          setCreatingNewPlan(false);
                          setPlanDraft({
                            id: plan.id,
                            name: plan.name,
                            description: plan.description,
                            monthlyPriceInr: String(plan.monthlyPriceInr),
                            yearlyPriceInr:
                              plan.yearlyPriceInr !== null &&
                              plan.yearlyPriceInr !== undefined
                                ? String(plan.yearlyPriceInr)
                                : "",
                            badge: plan.badge ?? "",
                            highlighted: plan.highlighted,
                            ctaLabel: plan.ctaLabel,
                            isActive: plan.isActive,
                            sortOrder: String(plan.sortOrder),
                            basicAnalysesLimit: String(plan.basicAnalysesLimit),
                            advancedAnalysesLimit: String(plan.advancedAnalysesLimit),
                            features: [...plan.features],
                          });
                          setPlanMigrationPolicy("grandfather_existing");
                          setPlanChangeReason("");
                        }}
                        className="cursor-pointer rounded-lg border border-[#D8D0BE] bg-white px-3 py-1.5 font-body text-[12px] font-medium hover:border-[#C5A477]"
                      >
                        Edit Plan &amp; Pricing
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {planDraft && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const monthlyNum = Number.parseInt(planDraft.monthlyPriceInr, 10);
                  const yearlyNum =
                    planDraft.yearlyPriceInr.trim() === ""
                      ? null
                      : Number.parseInt(planDraft.yearlyPriceInr, 10);
                  const basicLimit = Number.parseInt(planDraft.basicAnalysesLimit, 10);
                  const advLimit = Number.parseInt(planDraft.advancedAnalysesLimit, 10);
                  const sortOrd = Number.parseInt(planDraft.sortOrder, 10) || 10;

                  if (!planDraft.id.trim() || !planDraft.name.trim()) {
                    notifyError("Plan ID slug and Plan Name are required.");
                    return;
                  }
                  if (!Number.isInteger(monthlyNum) || monthlyNum < 0) {
                    notifyError("Monthly price must be a non-negative integer.");
                    return;
                  }
                  if (
                    yearlyNum !== null &&
                    (!Number.isInteger(yearlyNum) || yearlyNum < 0)
                  ) {
                    notifyError("Yearly price must be blank or a non-negative integer.");
                    return;
                  }
                  if (!planChangeReason.trim()) {
                    notifyError(
                      "Enter a change reason before publishing pricing updates."
                    );
                    return;
                  }

                  openConfirmation({
                    title: creatingNewPlan
                      ? `Publish New Plan "${planDraft.name}"?`
                      : `Publish Changes to "${planDraft.name}"?`,
                    description: `Monthly: ₹${monthlyNum}${yearlyNum !== null ? ` · Yearly: ₹${yearlyNum}` : ""} · Status: ${planDraft.isActive ? "Active" : "Inactive"} · Policy: ${planMigrationPolicy.replaceAll("_", " ")}. Previous configuration will be archived cleanly in history.`,
                    confirmLabel: "Confirm & Publish Globally",
                    tone: "primary",
                    requireReason: false,
                    onConfirm: async () => {
                      const method = creatingNewPlan ? "POST" : "PATCH";
                      const res = await fetch("/api/ceo/plans", {
                        method,
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          id: planDraft.id.trim().toLowerCase(),
                          name: planDraft.name.trim(),
                          description: planDraft.description.trim(),
                          monthlyPriceInr: monthlyNum,
                          yearlyPriceInr: yearlyNum,
                          badge: planDraft.badge.trim() || null,
                          highlighted: planDraft.highlighted,
                          ctaLabel: planDraft.ctaLabel.trim(),
                          isActive: planDraft.isActive,
                          sortOrder: sortOrd,
                          basicAnalysesLimit: basicLimit,
                          advancedAnalysesLimit: advLimit,
                          features: planDraft.features,
                          migrationPolicy: planMigrationPolicy,
                          changeReason: planChangeReason.trim(),
                        }),
                      });
                      const data = await res.json();
                      if (!res.ok) {
                        throw new Error(data.error || "Unable to publish plan.");
                      }
                      setPlanDraft(null);
                      setPlanChangeReason("");
                      notifySuccess(
                        `Published plan "${planDraft.name}" globally across homepage, checkout, ARIA & dashboards.`
                      );
                      await fetchSectionData("subscriptions");
                    },
                  });
                }}
                className="rounded-2xl border border-[#C5A477] bg-white p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-[20px] font-medium text-[#27211C]">
                    {creatingNewPlan
                      ? "Introduce New Subscription Plan"
                      : `Edit Plan: ${planDraft.name} (${planDraft.id})`}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setPlanDraft(null)}
                    className="cursor-pointer rounded-lg border border-[#D8D0BE] px-3 py-1 font-body text-[12px]"
                  >
                    Close Editor
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                      Plan ID Slug
                    </label>
                    <input
                      type="text"
                      disabled={!creatingNewPlan}
                      value={planDraft.id}
                      onChange={(e) =>
                        setPlanDraft({ ...planDraft, id: e.target.value })
                      }
                      placeholder="e.g., glow-elite"
                      className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px] disabled:opacity-65"
                    />
                  </div>
                  <div>
                    <label className="block font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                      Plan Name
                    </label>
                    <input
                      type="text"
                      value={planDraft.name}
                      onChange={(e) =>
                        setPlanDraft({ ...planDraft, name: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                    />
                  </div>
                  <div>
                    <label className="block font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                      Badge Label (Optional)
                    </label>
                    <input
                      type="text"
                      value={planDraft.badge}
                      onChange={(e) =>
                        setPlanDraft({ ...planDraft, badge: e.target.value })
                      }
                      placeholder="MOST POPULAR"
                      className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                    />
                  </div>
                  <div>
                    <label className="block font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                      Monthly Price (₹ INR)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={planDraft.monthlyPriceInr}
                      onChange={(e) =>
                        setPlanDraft({
                          ...planDraft,
                          monthlyPriceInr: e.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                    />
                  </div>
                  <div>
                    <label className="block font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                      Yearly Price (₹ INR, Optional)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={planDraft.yearlyPriceInr}
                      onChange={(e) =>
                        setPlanDraft({
                          ...planDraft,
                          yearlyPriceInr: e.target.value,
                        })
                      }
                      placeholder="Leave empty for monthly-only"
                      className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                        Basic AI Limit
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={planDraft.basicAnalysesLimit}
                        onChange={(e) =>
                          setPlanDraft({
                            ...planDraft,
                            basicAnalysesLimit: e.target.value,
                          })
                        }
                        className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                      />
                    </div>
                    <div>
                      <label className="block font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                        Adv AI Limit
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={planDraft.advancedAnalysesLimit}
                        onChange={(e) =>
                          setPlanDraft({
                            ...planDraft,
                            advancedAnalysesLimit: e.target.value,
                          })
                        }
                        className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2">
                    <label className="block font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                      Plan Description
                    </label>
                    <input
                      type="text"
                      value={planDraft.description}
                      onChange={(e) =>
                        setPlanDraft({ ...planDraft, description: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                    />
                  </div>
                  <div>
                    <label className="block font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                      Button Label
                    </label>
                    <input
                      type="text"
                      value={planDraft.ctaLabel}
                      onChange={(e) =>
                        setPlanDraft({ ...planDraft, ctaLabel: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                    Included Services &amp; Features
                  </label>
                  <div className="space-y-2">
                    {planDraft.features.map((feat, idx) => (
                      <div key={idx} className="flex gap-2">
                        <input
                          type="text"
                          value={feat}
                          onChange={(e) => {
                            const updated = [...planDraft.features];
                            updated[idx] = e.target.value;
                            setPlanDraft({ ...planDraft, features: updated });
                          }}
                          className="flex-1 rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-1.5 font-body text-[13px]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPlanDraft({
                              ...planDraft,
                              features: planDraft.features.filter(
                                (_, i) => i !== idx
                              ),
                            })
                          }
                          className="cursor-pointer rounded-lg border border-[#E8C5BF] bg-[#FBECEA] px-3 py-1 font-body text-[12px] text-[#8E352B]"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={newFeatureInput}
                      onChange={(e) => setNewFeatureInput(e.target.value)}
                      placeholder="Add new service or benefit..."
                      className="flex-1 rounded-xl border border-[#D8D0BE] bg-white px-3 py-1.5 font-body text-[13px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = newFeatureInput.trim();
                        if (!clean) return;
                        setPlanDraft({
                          ...planDraft,
                          features: [...planDraft.features, clean],
                        });
                        setNewFeatureInput("");
                      }}
                      className="cursor-pointer rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-4 py-1.5 font-body text-[12.5px] font-medium"
                    >
                      + Add Feature
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#EFECE4]">
                  <div>
                    <label className="block font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                      Existing Subscribers Policy
                    </label>
                    <select
                      value={planMigrationPolicy}
                      onChange={(e) =>
                        setPlanMigrationPolicy(
                          e.target.value as PlanMigrationPolicy
                        )
                      }
                      className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                    >
                      <option value="grandfather_existing">
                        Preserve existing agreed pricing &amp; benefits (Recommended)
                      </option>
                      <option value="apply_on_renewal">
                        Apply new pricing on future new terms / renewals
                      </option>
                      <option value="immediate_migration">
                        Migrate active subscribers to new terms immediately
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                      Mandatory Change Reason (Audited)
                    </label>
                    <input
                      type="text"
                      value={planChangeReason}
                      onChange={(e) => setPlanChangeReason(e.target.value)}
                      placeholder="e.g., Added yearly tier & updated quarterly pricing"
                      className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-4 font-body text-[13px]">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={planDraft.isActive}
                        onChange={(e) =>
                          setPlanDraft({ ...planDraft, isActive: e.target.checked })
                        }
                      />
                      Active &amp; Published Publicly
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={planDraft.highlighted}
                        onChange={(e) =>
                          setPlanDraft({
                            ...planDraft,
                            highlighted: e.target.checked,
                          })
                        }
                      />
                      Highlight Tier Card
                    </label>
                  </div>
                  <button
                    type="submit"
                    className="cursor-pointer rounded-full bg-[#27211C] px-6 py-2.5 font-body text-[13.5px] font-medium text-[#FAF8F2] hover:bg-[#3E352D]"
                  >
                    Review &amp; Publish Plan
                  </button>
                </div>
              </form>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await fetch("/api/ceo/payments", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      type: "subscription",
                      targetUserId: subTargetUserId,
                      planId: subPlanId,
                      subscriptionStatus: subStatus,
                      reason: subReason.trim() || "CEO subscription adjustment",
                    }),
                  });
                  const d = await res.json();
                  if (!res.ok) throw new Error(d.error || "Update failed");
                  setSubReason("");
                  notifySuccess("Subscription updated and logged cleanly.");
                  await fetchSectionData("subscriptions");
                } catch (err) {
                  notifyError(
                    err instanceof Error ? err.message : "Unable to update subscription"
                  );
                }
              }}
              className="rounded-2xl border border-[#E4DFD4] bg-white p-5 space-y-3"
            >
              <h2 className="font-display text-[19px] font-medium text-[#27211C]">
                Assign or Update Member Subscription
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <select
                  value={subTargetUserId}
                  onChange={(e) => setSubTargetUserId(e.target.value)}
                  className="md:col-span-2 rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                >
                  {creditAccounts.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.email} (Current: {u.plan})
                    </option>
                  ))}
                </select>
                <select
                  value={subPlanId}
                  onChange={(e) =>
                    setSubPlanId(e.target.value as SubscriptionPlanId)
                  }
                  className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                >
                  {managedPlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (₹{p.monthlyPriceInr}/mo)
                    </option>
                  ))}
                </select>
                <select
                  value={subStatus}
                  onChange={(e) =>
                    setSubStatus(
                      e.target.value as
                        | "active"
                        | "trialing"
                        | "past_due"
                        | "cancelled"
                        | "expired"
                    )
                  }
                  className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                >
                  <option value="active">Active</option>
                  <option value="trialing">Trialing</option>
                  <option value="past_due">Past Due</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="expired">Expired</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-3">
                <input
                  type="text"
                  value={subReason}
                  onChange={(e) => setSubReason(e.target.value)}
                  placeholder="Reason / manual payment reference"
                  className="flex-1 min-w-[240px] rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2 font-body text-[13px]"
                />
                <button
                  type="submit"
                  className="cursor-pointer rounded-full bg-[#27211C] px-5 py-2 font-body text-[13px] font-medium text-[#FAF8F2]"
                >
                  Update Plan
                </button>
              </div>
            </form>

            <div className="rounded-2xl border border-[#E4DFD4] bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse font-body text-[13px]">
                <thead>
                  <tr className="border-b border-[#E4DFD4] bg-[#FAF8F2] text-[#7A6448] font-label text-[10px] uppercase tracking-[0.12em]">
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Cycle</th>
                    <th className="py-3 px-4">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {subscriptions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[#6B655D]">
                        No managed paid subscription records yet. Free members remain active on default free allowances.
                      </td>
                    </tr>
                  ) : (
                    subscriptions.map((s) => (
                      <tr key={s.id}>
                        <td className="py-3 px-4">
                          <p className="font-medium">{s.userName}</p>
                          <p className="text-[12px] text-[#6B655D]">{s.userEmail}</p>
                        </td>
                        <td className="py-3 px-4 capitalize font-medium">{s.planId}</td>
                        <td className="py-3 px-4">
                          <StatusBadge
                            tone={s.status === "active" ? "emerald" : "rose"}
                          >
                            {s.status}
                          </StatusBadge>
                        </td>
                        <td className="py-3 px-4 capitalize">{s.billingCycle}</td>
                        <td className="py-3 px-4 text-[12px] text-[#6B655D]">
                          {formatDateTime(s.updatedAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="rounded-2xl border border-[#E4DFD4] bg-white overflow-x-auto">
              <div className="px-4 py-3 border-b border-[#EFECE4] bg-[#FAF8F2]">
                <h3 className="font-display text-[17px] font-medium text-[#27211C]">
                  Plan &amp; Price Configuration History
                </h3>
              </div>
              <table className="w-full text-left border-collapse font-body text-[12.5px]">
                <thead>
                  <tr className="border-b border-[#E4DFD4] bg-[#FAF8F2] text-[#7A6448] font-label text-[10px] uppercase tracking-[0.12em]">
                    <th className="py-2.5 px-4">Plan &amp; Version</th>
                    <th className="py-2.5 px-4">Snapshot Pricing</th>
                    <th className="py-2.5 px-4">Policy</th>
                    <th className="py-2.5 px-4">Reason &amp; Actor</th>
                    <th className="py-2.5 px-4">Recorded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {planHistory.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[#6B655D]">
                        Historical price &amp; feature snapshots appear here automatically whenever a plan is published or updated.
                      </td>
                    </tr>
                  ) : (
                    planHistory.slice(0, 40).map((h) => (
                      <tr key={h.id}>
                        <td className="py-2.5 px-4 font-medium">
                          {h.snapshot.name} ({h.planId}) · v{h.version}
                        </td>
                        <td className="py-2.5 px-4">
                          ₹{h.snapshot.monthlyPriceInr}/mo
                          {h.snapshot.yearlyPriceInr != null
                            ? ` · ₹${h.snapshot.yearlyPriceInr}/yr`
                            : ""}
                        </td>
                        <td className="py-2.5 px-4 capitalize">
                          {h.migrationPolicy.replaceAll("_", " ")}
                        </td>
                        <td className="py-2.5 px-4">
                          <p>{h.changeReason}</p>
                          <p className="text-[11px] text-[#6B655D]">
                            {h.changedByEmail ?? "CEO"}
                          </p>
                        </td>
                        <td className="py-2.5 px-4 text-[#6B655D]">
                          {formatDateTime(h.createdAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 9. CUSTOMER MESSAGES */}
        {activeSection === "messages" && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-[#E4DFD4] bg-white p-4 flex flex-wrap gap-3">
              <input
                type="search"
                value={messageSearch}
                onChange={(e) => setMessageSearch(e.target.value)}
                placeholder="Search sender name, email, category, or message..."
                className="flex-1 min-w-[220px] rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2 font-body text-[13.5px]"
              />
              <select
                value={messageStatusFilter}
                onChange={(e) => setMessageStatusFilter(e.target.value)}
                className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
              >
                <option value="all">All Messages</option>
                <option value="unread">Unread Only</option>
                <option value="new">New</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
                <option value="archived">Archived</option>
              </select>
            </div>

            {messages.length === 0 ? (
              <div className="rounded-2xl border border-[#E4DFD4] bg-white p-8 text-center font-body text-[14px] text-[#6B655D]">
                No customer enquiries stored for this filter.
              </div>
            ) : (
              <div className="space-y-3">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-2xl border bg-white p-5 space-y-3 ${
                      m.isRead ? "border-[#E4DFD4]" : "border-[#C5A477]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-body text-[15px] font-medium text-[#27211C]">
                          {m.name}{" "}
                          <span className="text-[13px] font-normal text-[#6B655D]">
                            ({m.email})
                          </span>
                        </p>
                        <p className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                          {m.category} · {formatDateTime(m.createdAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {!m.isRead && <StatusBadge tone="gold">Unread</StatusBadge>}
                        <StatusBadge
                          tone={
                            m.responseStatus === "resolved" ? "emerald" : "neutral"
                          }
                        >
                          {m.responseStatus.replace("_", " ")}
                        </StatusBadge>
                      </div>
                    </div>

                    <p className="font-body text-[13.5px] text-[#4D4840] bg-[#FAF8F2] rounded-xl p-3">
                      {m.message}
                    </p>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        type="text"
                        value={
                          messageNotes[m.id] ?? m.adminResponseNote ?? ""
                        }
                        onChange={(e) =>
                          setMessageNotes((prev) => ({
                            ...prev,
                            [m.id]: e.target.value,
                          }))
                        }
                        placeholder="Internal CEO resolution note (saved to database)..."
                        className="flex-1 min-w-[220px] rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-1.5 font-body text-[13px]"
                      />
                      {(["in_progress", "resolved", "archived"] as const).map(
                        (st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await fetch("/api/ceo/messages", {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    id: m.id,
                                    isRead: true,
                                    responseStatus: st,
                                    adminResponseNote:
                                      messageNotes[m.id] ??
                                      m.adminResponseNote ??
                                      "",
                                  }),
                                });
                                const d = await res.json();
                                if (!res.ok) throw new Error(d.error || "Failed");
                                notifySuccess(
                                  `Enquiry marked ${st.replace("_", " ")}.`
                                );
                                await fetchSectionData("messages");
                              } catch (err) {
                                notifyError(
                                  err instanceof Error ? err.message : "Failed"
                                );
                              }
                            }}
                            className="cursor-pointer rounded-lg border border-[#D8D0BE] bg-white px-3 py-1.5 font-body text-[12px] hover:border-[#C5A477] capitalize"
                          >
                            {st.replace("_", " ")}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 10. DATASET & AI MODELS */}
        {activeSection === "models" && (
          <section className="space-y-4">
            {!modelsData ? (
              <div className="rounded-2xl border border-[#E4DFD4] bg-white p-6 font-body text-[14px] text-[#6B655D]">
                Inspecting configured AI model endpoints...
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="rounded-2xl border border-[#E4DFD4] bg-white p-5">
                    <p className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                      Gemini Vision SDK
                    </p>
                    <p className="font-display text-[22px] font-medium mt-1">
                      {modelsData.gemini.configured ? "Key Configured" : "Missing Key"}
                    </p>
                    <p className="font-body text-[12.5px] text-[#6B655D] mt-1">
                      Primary: {modelsData.gemini.primaryModel}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#E4DFD4] bg-white p-5">
                    <p className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                      FastAPI ML Service
                    </p>
                    <p className="font-display text-[22px] font-medium mt-1">
                      {modelsData.fastApi.reachable
                        ? "Online & Reachable"
                        : modelsData.fastApi.configured
                          ? "Offline / Unreachable"
                          : "Not Configured"}
                    </p>
                    <p className="font-body text-[12.5px] text-[#6B655D] mt-1">
                      {modelsData.fastApi.error ??
                        `${modelsData.fastApi.models.length} registered CV models`}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#E4DFD4] bg-white p-5">
                    <p className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                      Observed Runtime Inference
                    </p>
                    <p className="font-display text-[22px] font-medium mt-1">
                      {modelsData.recentInferenceStats.completedCount} OK /{" "}
                      {modelsData.recentInferenceStats.failedCount} Failed
                    </p>
                    <p className="font-body text-[12.5px] text-[#6B655D] mt-1">
                      {modelsData.recentInferenceStats.sampledEvents} events in buffer
                    </p>
                  </div>
                </div>

                {modelsData.fastApi.models.length > 0 && (
                  <div className="rounded-2xl border border-[#E4DFD4] bg-white overflow-x-auto">
                    <table className="w-full text-left border-collapse font-body text-[13px]">
                      <thead>
                        <tr className="border-b border-[#E4DFD4] bg-[#FAF8F2] text-[#7A6448] font-label text-[10px] uppercase tracking-[0.12em]">
                          <th className="py-3 px-4">Model</th>
                          <th className="py-3 px-4">Domain &amp; Task</th>
                          <th className="py-3 px-4">Training Status</th>
                          <th className="py-3 px-4">Deployment Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE4]">
                        {modelsData.fastApi.models.map((m, idx) => (
                          <tr key={m.model_name ?? idx}>
                            <td className="py-3 px-4 font-medium">
                              {m.model_name} ({m.architecture})
                            </td>
                            <td className="py-3 px-4">
                              {m.domain} · {m.task}
                            </td>
                            <td className="py-3 px-4">{m.training_status}</td>
                            <td className="py-3 px-4">{m.deployment_status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* 11. WEBSITE MANAGEMENT */}
        {activeSection === "website" && (
          <form
            onSubmit={handleSaveWebsiteSettings}
            className="rounded-2xl border border-[#E4DFD4] bg-white p-6 space-y-5"
          >
            <div>
              <h2 className="font-display text-[21px] font-medium text-[#27211C]">
                Public Website Governance &amp; Banners
              </h2>
              <p className="font-body text-[13px] text-[#6B655D]">
                Publish announcements, maintenance notices, support details, and control public footer review visibility.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[#EFECE4] bg-[#FAF8F2] p-4 space-y-2.5">
                <label className="flex items-center gap-2 font-body text-[13.5px] font-medium">
                  <input
                    type="checkbox"
                    checked={siteSettings.announcementEnabled}
                    onChange={(e) =>
                      setSiteSettings((s) => ({
                        ...s,
                        announcementEnabled: e.target.checked,
                      }))
                    }
                  />
                  Show Top Announcement Banner
                </label>
                <input
                  type="text"
                  value={siteSettings.announcementText}
                  onChange={(e) =>
                    setSiteSettings((s) => ({
                      ...s,
                      announcementText: e.target.value,
                    }))
                  }
                  placeholder="Announcement message shown across the top of public pages"
                  className="w-full rounded-xl border border-[#D8D0BE] bg-white px-3 py-2 font-body text-[13px]"
                />
              </div>

              <div className="rounded-xl border border-[#EFECE4] bg-[#FAF8F2] p-4 space-y-2.5">
                <label className="flex items-center gap-2 font-body text-[13.5px] font-medium">
                  <input
                    type="checkbox"
                    checked={siteSettings.maintenanceNoticeEnabled}
                    onChange={(e) =>
                      setSiteSettings((s) => ({
                        ...s,
                        maintenanceNoticeEnabled: e.target.checked,
                      }))
                    }
                  />
                  Show Maintenance / Service Notice
                </label>
                <input
                  type="text"
                  value={siteSettings.maintenanceNoticeText}
                  onChange={(e) =>
                    setSiteSettings((s) => ({
                      ...s,
                      maintenanceNoticeText: e.target.value,
                    }))
                  }
                  placeholder="Service schedule notice when applicable"
                  className="w-full rounded-xl border border-[#D8D0BE] bg-white px-3 py-2 font-body text-[13px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                  About Us Official Tagline
                </label>
                <input
                  type="text"
                  value={siteSettings.aboutTagline}
                  onChange={(e) =>
                    setSiteSettings((s) => ({ ...s, aboutTagline: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                />
              </div>
              <div>
                <label className="block font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                  Homepage Notice Subtext
                </label>
                <input
                  type="text"
                  value={siteSettings.homepageNoticeText}
                  onChange={(e) =>
                    setSiteSettings((s) => ({
                      ...s,
                      homepageNoticeText: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                />
              </div>
              <div>
                <label className="block font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                  Public Support Email
                </label>
                <input
                  type="email"
                  value={siteSettings.contactEmail}
                  onChange={(e) =>
                    setSiteSettings((s) => ({ ...s, contactEmail: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                />
              </div>
              <div>
                <label className="block font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448] mb-1">
                  Support Hours
                </label>
                <input
                  type="text"
                  value={siteSettings.supportHours}
                  onChange={(e) =>
                    setSiteSettings((s) => ({ ...s, supportHours: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-2 font-body text-[13px]"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 font-body text-[13.5px]">
              <input
                type="checkbox"
                checked={siteSettings.publicReviewsVisible}
                onChange={(e) =>
                  setSiteSettings((s) => ({
                    ...s,
                    publicReviewsVisible: e.target.checked,
                  }))
                }
              />
              Display approved customer reviews carousel publicly in website footer
            </label>

            <button
              type="submit"
              disabled={loadingSection}
              className="cursor-pointer rounded-full bg-[#27211C] px-6 py-2.5 font-body text-[13.5px] font-medium text-[#FAF8F2] hover:bg-[#3E352D] transition"
            >
              {loadingSection ? "Saving..." : "Save Website Controls"}
            </button>
          </form>
        )}

        {/* 12. AUDIT LOGS */}
        {activeSection === "audit" && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-[#E4DFD4] bg-white p-4">
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter immutable CEO audit events by action, target, or reason..."
                className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2 font-body text-[13.5px]"
              />
            </div>

            <div className="rounded-2xl border border-[#E4DFD4] bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse font-body text-[13px]">
                <thead>
                  <tr className="border-b border-[#E4DFD4] bg-[#FAF8F2] text-[#7A6448] font-label text-[10px] uppercase tracking-[0.12em]">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Target</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4">Actor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {filteredAuditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[#6B655D]">
                        No audit events recorded yet.
                      </td>
                    </tr>
                  ) : (
                    filteredAuditLogs.map((l) => (
                      <tr key={l.id}>
                        <td className="py-3 px-4 text-[12px] text-[#6B655D]">
                          {formatDateTime(l.createdAt)}
                        </td>
                        <td className="py-3 px-4 font-medium">{l.actionType}</td>
                        <td className="py-3 px-4 font-mono text-[11.5px]">
                          {l.targetType}:{l.targetId ?? "—"}
                        </td>
                        <td className="py-3 px-4">{l.reason ?? "—"}</td>
                        <td className="py-3 px-4 text-[12px] text-[#6B655D]">
                          {l.actorEmail}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 13. ACCOUNT SETTINGS */}
        {activeSection === "settings" && (
          <section className="rounded-2xl border border-[#E4DFD4] bg-white p-6 space-y-4">
            <h2 className="font-display text-[21px] font-medium text-[#27211C]">
              CEO Account &amp; Security Controls
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-body text-[13.5px]">
              <div className="rounded-xl bg-[#FAF8F2] border border-[#EFECE4] p-4 space-y-1">
                <p className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                  Executive Identity
                </p>
                <p className="font-medium text-[#27211C]">{ceoUser.name}</p>
                <p className="text-[#5D584F]">{ceoUser.email}</p>
                <p className="text-[12px] text-[#0F3D2E] mt-1">
                  Server-verified role: CEO · Active Session
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF8F2] border border-[#EFECE4] p-4 space-y-2">
                <p className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                  Session &amp; Credential Security
                </p>
                <p className="text-[#5D584F] text-[13px]">
                  Supabase server-role checks &amp; RLS enforce access on every API request. Service keys are never exposed to the browser.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link
                    href="/forgot-password"
                    className="rounded-lg border border-[#D8D0BE] bg-white px-3 py-1.5 text-[12.5px] font-medium hover:border-[#C5A477]"
                  >
                    Reset Password
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="cursor-pointer rounded-lg border border-[#E8C5BF] bg-[#FBECEA] px-3 py-1.5 text-[12.5px] font-medium text-[#8E352B]"
                  >
                    Sign Out Securely
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* User Details Modal */}
      {selectedUserDetail && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="max-w-xl w-full rounded-2xl border border-[#E4DFD4] bg-white p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-[#EFECE4] pb-4">
              <div className="min-w-0">
                <p className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                  Registered User Profile
                </p>
                <h2 className="font-display text-[22px] font-medium text-[#27211C] truncate mt-0.5">
                  {selectedUserDetail.name}
                </h2>
                <p className="font-body text-[13px] text-[#5D584F] truncate">
                  {selectedUserDetail.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserDetail(null)}
                className="cursor-pointer rounded-lg border border-[#D8D0BE] bg-[#FAF8F2] px-3 py-1.5 font-body text-[12px] text-[#27211C]"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] font-body">
              <div className="rounded-xl bg-[#FBF8F0] border border-[#C5A477]/60 p-3">
                <p className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                  Skinbeauty4u Member ID
                </p>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <p className="font-mono text-[14px] font-bold text-[#27211C]">
                    {selectedUserDetail.memberId || "Pending Sync"}
                  </p>
                  {selectedUserDetail.memberId && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!selectedUserDetail.memberId) return;
                        void navigator.clipboard
                          ?.writeText(selectedUserDetail.memberId)
                          .then(() => {
                            setCopiedCeoMemberId(selectedUserDetail.id);
                            window.setTimeout(
                              () => setCopiedCeoMemberId(null),
                              1800
                            );
                          })
                          .catch(() => undefined);
                      }}
                      className="cursor-pointer rounded-full border border-[#C5A477] bg-white px-2.5 py-0.5 font-label text-[9.5px] uppercase text-[#27211C]"
                    >
                      {copiedCeoMemberId === selectedUserDetail.id
                        ? "Copied"
                        : "Copy"}
                    </button>
                  )}
                </div>
                <p className="font-mono text-[10.5px] text-[#6B655D] break-all mt-1">
                  UUID: {selectedUserDetail.id}
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF8F2] border border-[#EFECE4] p-3">
                <p className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                  Account Status &amp; Activity
                </p>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <StatusBadge
                    tone={
                      selectedUserDetail.accountStatus === "suspended"
                        ? "rose"
                        : "emerald"
                    }
                  >
                    {selectedUserDetail.accountStatus}
                  </StatusBadge>
                  <StatusBadge
                    tone={
                      selectedUserDetail.activityStatus === "active_recent"
                        ? "emerald"
                        : "neutral"
                    }
                  >
                    {selectedUserDetail.activityStatus === "active_recent"
                      ? "Active (30d)"
                      : selectedUserDetail.activityStatus}
                  </StatusBadge>
                </div>
              </div>
              <div className="rounded-xl bg-[#FAF8F2] border border-[#EFECE4] p-3">
                <p className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                  Subscription, Role &amp; Gender
                </p>
                <p className="text-[#27211C] capitalize font-medium mt-1">
                  {selectedUserDetail.plan} · {selectedUserDetail.role} ·{" "}
                  {selectedUserDetail.gender ? selectedUserDetail.gender : "Gender not set"}
                </p>
                <p className="text-[11.5px] text-[#6B655D] mt-0.5">
                  Email {selectedUserDetail.emailVerified ? "Verified" : "Unverified"}
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF8F2] border border-[#EFECE4] p-3">
                <p className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                  Available Credits (Basic / Advanced)
                </p>
                <p className="text-[#27211C] font-medium mt-1">
                  {selectedUserDetail.basicCredits >= 999999
                    ? "Unlimited CEO Access"
                    : `${selectedUserDetail.basicCredits} Basic / ${selectedUserDetail.advancedCredits} Advanced`}
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF8F2] border border-[#EFECE4] p-3">
                <p className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                  Registration Date &amp; Time
                </p>
                <p className="text-[#27211C] mt-1">
                  {formatDateTime(
                    selectedUserDetail.registeredAt || selectedUserDetail.createdAt
                  )}
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF8F2] border border-[#EFECE4] p-3">
                <p className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                  Last Successful Login
                </p>
                <p className="text-[#27211C] mt-1">
                  {selectedUserDetail.lastLoginAt
                    ? formatDateTime(selectedUserDetail.lastLoginAt)
                    : "Never logged in"}
                </p>
                <p className="text-[11.5px] text-[#6B655D] mt-0.5">
                  Total recorded logins: {selectedUserDetail.loginCount ?? 0}
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF8F2] border border-[#EFECE4] p-3">
                <p className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                  AI Analysis History
                </p>
                <p className="text-[#27211C] mt-1">
                  {selectedUserDetail.totalAnalyses} completed{" "}
                  {selectedUserDetail.totalAnalyses === 1 ? "analysis" : "analyses"}
                </p>
                <p className="text-[11.5px] text-[#6B655D] mt-0.5">
                  Last analysis:{" "}
                  {selectedUserDetail.lastAnalysisAt
                    ? formatDateTime(selectedUserDetail.lastAnalysisAt)
                    : "None yet"}
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF8F2] border border-[#EFECE4] p-3">
                <p className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                  Report Delivery Preference
                </p>
                <p className="text-[#27211C] capitalize mt-1">
                  {selectedUserDetail.preferredReportDelivery || "email"}
                </p>
                <p className="text-[11.5px] text-[#6B655D] mt-0.5">
                  WhatsApp: {selectedUserDetail.whatsappNumber || "Not added"}
                </p>
              </div>
            </div>

            {selectedUserDetail.role !== "ceo" && (
              <div className="flex justify-end gap-2 pt-2 border-t border-[#EFECE4]">
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedUserDetail;
                    setSelectedUserDetail(null);
                    handleToggleUserStatus(target);
                  }}
                  className={`cursor-pointer rounded-full px-4 py-2 font-body text-[13px] font-medium border transition ${
                    selectedUserDetail.accountStatus === "suspended"
                      ? "border-[#B8D0C3] bg-[#EAF2EE] text-[#0F3D2E]"
                      : "border-[#E8C5BF] bg-[#FBECEA] text-[#8E352B]"
                  }`}
                >
                  {selectedUserDetail.accountStatus === "suspended"
                    ? "Reactivate Account"
                    : "Suspend Account"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmDialog && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="max-w-md w-full rounded-2xl border border-[#E4DFD4] bg-white p-6 shadow-xl space-y-4">
            <h2 className="font-display text-[22px] font-medium text-[#27211C]">
              {confirmDialog.title}
            </h2>
            <p className="font-body text-[13.5px] text-[#5D584F] leading-relaxed">
              {confirmDialog.description}
            </p>
            {confirmDialog.requireReason && (
              <input
                type="text"
                value={confirmReasonInput}
                onChange={(e) => setConfirmReasonInput(e.target.value)}
                placeholder="Enter reason (required for audit log)"
                className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2 font-body text-[13.5px]"
              />
            )}
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmDialog(null)}
                className="cursor-pointer rounded-full border border-[#D8D0BE] bg-white px-4 py-2 font-body text-[13px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  confirmBusy ||
                  (confirmDialog.requireReason && !confirmReasonInput.trim())
                }
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    await confirmDialog.onConfirm(confirmReasonInput.trim());
                    setConfirmDialog(null);
                  } catch (err) {
                    notifyError(
                      err instanceof Error ? err.message : "Action failed"
                    );
                    setConfirmDialog(null);
                  } finally {
                    setConfirmBusy(false);
                  }
                }}
                className={`cursor-pointer rounded-full px-5 py-2 font-body text-[13px] font-medium text-white disabled:opacity-50 ${
                  confirmDialog.tone === "danger"
                    ? "bg-[#8E352B] hover:bg-[#752920]"
                    : "bg-[#27211C] hover:bg-[#3E352D]"
                }`}
              >
                {confirmBusy ? "Processing..." : confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
