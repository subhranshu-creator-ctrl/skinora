import type { AnalysisFocusId, SubscriptionPlan } from "@/data/alba";
import { getFastApiBaseUrl, getForwardedAuthHeaders } from "@/lib/backendProxy";
import { listSupabaseAnalysesForUser } from "@/lib/credits/service";
import {
  getPublishedPricingPlans,
  getUserAgreedSubscription,
} from "@/lib/pricing/service";
import {
  resolveDashboardReviewState,
  type DashboardReviewState,
} from "@/lib/reviews/invitations";
import {
  listAnalysesForUser,
  listUserPaymentRecordsLocal,
  type PublicUser,
  type StoredAnalysis,
  type StoredSubscriptionRecord,
} from "@/lib/serverStore";
import { createClient } from "@/lib/supabase/server";
import {
  getWhatsAppDeliveryStatus,
  type WhatsAppIntegrationStatus,
} from "@/lib/whatsapp/service";

export interface DashboardAnalysisItem {
  id: string;
  domain: "skin" | "hair";
  focus: AnalysisFocusId;
  tier: "basic" | "advanced";
  source: "nextjs" | "fastapi";
  title: string;
  summary: string;
  createdAt: string;
  overallScore: number | null;
  confidencePct: number | null;
  detectedConcerns: string[];
  markers: { index: string; label: string; value: string }[];
  recommendations: string[];
  suggestedRoutine: { phase: string; steps: string[] }[];
  recommendedProductsNote: string;
  hasPdfAccess: boolean;
  advancedReport: Record<string, unknown> | null;
  storedAnalysis: StoredAnalysis | null;
}

export interface DashboardSupportEnquiry {
  id: string;
  category: string;
  message: string;
  status: string;
  createdAt: string;
}

export interface DashboardPaymentRecord {
  id: string;
  description: string;
  amountInr: number;
  status: string;
  createdAt: string;
  reference: string | null;
}

export interface DashboardStats {
  totalSkinAnalyses: number;
  totalHairAnalyses: number;
  totalAnalyses: number;
  availableBasicCredits: number | null;
  availableAdvancedCredits: number | null;
  totalAvailableCredits: number | null;
  unlimitedAccess: boolean;
}

export interface DashboardPayload {
  user: PublicUser;
  stats: DashboardStats;
  history: DashboardAnalysisItem[];
  supportEnquiries: DashboardSupportEnquiry[];
  paymentHistory: DashboardPaymentRecord[];
  availablePlans: SubscriptionPlan[];
  agreedSubscription: StoredSubscriptionRecord | null;
  whatsappIntegration: WhatsAppIntegrationStatus;
  backendStatus: "online" | "unavailable";
  consultancyOffer: {
    title: string;
    priceInr: number;
    description: string;
  };
  reviewState: DashboardReviewState;
}

interface FastApiHistoryRow {
  id: string;
  domain: "skin" | "hair";
  analysis_record_id?: string | null;
  image_id?: string | null;
  tier: "basic" | "advanced";
  title: string;
  summary: string;
  created_at: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readNumericScore(
  report: Record<string, unknown> | null | undefined,
  domain: "skin" | "hair"
): { overallScore: number | null; confidencePct: number | null } {
  const rep = asRecord(report);
  if (!rep) return { overallScore: null, confidencePct: null };

  // Handle skin report shape: scores.skinAppearanceScore.score or scoringEngine.overallIndex
  const scores = asRecord(rep.scores);
  const scoringEngine = asRecord(rep.scoringEngine);
  const confidenceBreakdown = asRecord(rep.confidenceBreakdown);

  let overallScore: number | null = null;
  if (domain === "skin") {
    const skinCard = asRecord(scores?.skinAppearanceScore);
    if (typeof skinCard?.score === "number") {
      overallScore = skinCard.score;
    } else if (typeof scoringEngine?.overallIndex === "number") {
      overallScore = scoringEngine.overallIndex;
    }
  } else {
    const hairCard = asRecord(scores?.visibleHairAppearanceScore);
    if (typeof hairCard?.score === "number") {
      overallScore = hairCard.score;
    } else if (typeof rep.overallHairScore === "number") {
      overallScore = rep.overallHairScore;
    }
  }

  let confidencePct: number | null = null;
  const analysisConfidence = asRecord(scores?.analysisConfidence);
  if (typeof analysisConfidence?.score === "number") {
    confidencePct = analysisConfidence.score;
  } else if (typeof confidenceBreakdown?.overall === "number") {
    confidencePct =
      confidenceBreakdown.overall <= 1
        ? Math.round(confidenceBreakdown.overall * 100)
        : Math.round(confidenceBreakdown.overall);
  } else if (typeof rep.confidencePct === "number") {
    confidencePct = rep.confidencePct;
  }

  return { overallScore, confidencePct };
}

function canDownloadPdf(
  tier: "basic" | "advanced",
  user: PublicUser
): boolean {
  return (
    tier === "advanced" ||
    user.unlimitedAccess ||
    user.plan === "founder" ||
    user.plan === "premium"
  );
}

function mapStoredAnalysisToItem(
  stored: StoredAnalysis,
  user: PublicUser
): DashboardAnalysisItem {
  const domain: "skin" | "hair" =
    stored.analysisType === "hair" || stored.focus === "hair-and-scalp"
      ? "hair"
      : "skin";
  const { overallScore, confidencePct } = readNumericScore(
    stored.advancedReport ?? null,
    domain
  );

  return {
    id: stored.id,
    domain,
    focus: stored.focus,
    tier: stored.tier,
    source: "nextjs",
    title: `${stored.tier === "advanced" ? "Advanced" : "Basic"} AI ${
      domain === "hair" ? "Hair & Scalp" : "Skin"
    } Assessment`,
    summary: stored.summary,
    createdAt: stored.createdAt,
    overallScore,
    confidencePct,
    detectedConcerns: stored.detectedConcerns ?? [],
    markers: stored.markers ?? [],
    recommendations: stored.recommendations ?? [],
    suggestedRoutine: stored.suggestedRoutine ?? [],
    recommendedProductsNote: stored.recommendedProductsNote ?? "",
    hasPdfAccess: canDownloadPdf(stored.tier, user),
    advancedReport: stored.advancedReport ?? null,
    storedAnalysis: stored,
  };
}

export async function getDashboardDataForUser(
  user: PublicUser
): Promise<DashboardPayload> {
  const [localAnalyses, supabaseAnalyses, fastApiOutcome, supabaseEnquiries] =
    await Promise.all([
      listAnalysesForUser(user.id),
      listSupabaseAnalysesForUser(user.id),
      fetchFastApiHistorySafe(),
      fetchUserSupportEnquiriesSafe(user.id),
    ]);

  const byId = new Map<string, DashboardAnalysisItem>();
  for (const stored of [...supabaseAnalyses, ...localAnalyses]) {
    if (!byId.has(stored.id)) {
      byId.set(stored.id, mapStoredAnalysisToItem(stored, user));
    }
  }

  for (const row of fastApiOutcome.rows) {
    const canonicalId = row.analysis_record_id || row.id;
    if (!canonicalId || byId.has(canonicalId)) {
      continue;
    }
    const domain: "skin" | "hair" = row.domain === "hair" ? "hair" : "skin";
    const tier: "basic" | "advanced" =
      row.tier === "advanced" ? "advanced" : "basic";
    byId.set(canonicalId, {
      id: canonicalId,
      domain,
      focus: domain === "hair" ? "hair-and-scalp" : "facial-skin",
      tier,
      source: "fastapi",
      title: row.title || `${tier === "advanced" ? "Advanced" : "Basic"} AI ${domain === "hair" ? "Hair" : "Skin"} Analysis`,
      summary: row.summary || "",
      createdAt: row.created_at,
      overallScore: null,
      confidencePct: null,
      detectedConcerns: [],
      markers: [],
      recommendations: [],
      suggestedRoutine: [],
      recommendedProductsNote: "",
      hasPdfAccess: canDownloadPdf(tier, user),
      advancedReport: null,
      storedAnalysis: null,
    });
  }

  const history = Array.from(byId.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );

  const [
    totalSkinAnalyses,
    totalHairAnalyses,
    pricingRes,
    agreedSubscription,
    paymentHistory,
  ] = await Promise.all([
    Promise.resolve(history.filter((item) => item.domain === "skin").length),
    Promise.resolve(history.filter((item) => item.domain === "hair").length),
    getPublishedPricingPlans({ includeInactive: false }),
    getUserAgreedSubscription(user.id).catch(() => null),
    fetchUserPaymentHistorySafe(user.id),
  ]);
  const skinAnalysisIds = history
    .filter((item) => item.domain === "skin")
    .map((item) => item.id);
  const reviewState = await resolveDashboardReviewState(
    user.id,
    totalSkinAnalyses > 0,
    skinAnalysisIds
  );

  return {
    user,
    stats: {
      totalSkinAnalyses,
      totalHairAnalyses,
      totalAnalyses: history.length,
      availableBasicCredits: user.unlimitedAccess ? null : user.basicCredits,
      availableAdvancedCredits: user.unlimitedAccess
        ? null
        : user.advancedCredits,
      totalAvailableCredits: user.unlimitedAccess
        ? null
        : user.basicCredits + user.advancedCredits,
      unlimitedAccess: user.unlimitedAccess,
    },
    history,
    supportEnquiries: supabaseEnquiries,
    paymentHistory,
    availablePlans: pricingRes.plans,
    agreedSubscription,
    whatsappIntegration: getWhatsAppDeliveryStatus(),
    backendStatus: fastApiOutcome.reachable ? "online" : "unavailable",
    consultancyOffer: {
      title: "1-on-1 Personalised Skin Consultancy Report",
      priceInr: 129,
      description:
        "One-time personalised dermatological-grade cosmetic consultation report and custom care routine preparation.",
    },
    reviewState,
  };
}

async function fetchFastApiHistorySafe(): Promise<{
  reachable: boolean;
  rows: FastApiHistoryRow[];
}> {
  try {
    const headers = await getForwardedAuthHeaders();
    const res = await fetch(`${getFastApiBaseUrl()}/api/analysis/history`, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return { reachable: false, rows: [] };
    }
    const parsed = (await res.json()) as unknown;
    return {
      reachable: true,
      rows: Array.isArray(parsed) ? (parsed as FastApiHistoryRow[]) : [],
    };
  } catch {
    return { reachable: false, rows: [] };
  }
}

async function fetchUserSupportEnquiriesSafe(
  userId: string
): Promise<DashboardSupportEnquiry[]> {
  try {
    const supabase = await createClient();
    if (!supabase) return [];

    const { data, error } = await supabase
      .from("contact_enquiries")
      .select("id, category, message, status, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error || !Array.isArray(data)) {
      return [];
    }

    return data.map((row) => ({
      id: String(row.id ?? ""),
      category: String(row.category ?? "General Enquiry"),
      message: String(row.message ?? ""),
      status: String(row.status ?? "received"),
      createdAt: String(row.created_at ?? ""),
    }));
  } catch {
    return [];
  }
}

async function fetchUserPaymentHistorySafe(
  userId: string
): Promise<DashboardPaymentRecord[]> {
  try {
    const supabase = await createClient();
    if (supabase) {
      const { data, error } = await supabase
        .from("payment_records")
        .select("id, plan_id, payment_type, amount_inr, verification_status, reference_code, billing_cycle, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(30);
      if (!error && Array.isArray(data) && data.length > 0) {
        return data.map((r) => ({
          id: String(r.id),
          description: `${String(r.plan_id).toUpperCase()} (${String(r.billing_cycle ?? "monthly")})`,
          amountInr: Number(r.amount_inr ?? 0),
          status: String(r.verification_status ?? "pending_manual_verification"),
          createdAt: String(r.created_at ?? ""),
          reference: r.reference_code ? String(r.reference_code) : null,
        }));
      }
    }
  } catch {
    // Fall back cleanly
  }

  const local = await listUserPaymentRecordsLocal(userId).catch(() => []);
  return local.map((r) => ({
    id: r.id,
    description: `${String(r.planId).toUpperCase()} (${r.billingCycle ?? "monthly"})`,
    amountInr: r.amountInr,
    status: r.verificationStatus,
    createdAt: r.createdAt,
    reference: r.referenceCode,
  }));
}
