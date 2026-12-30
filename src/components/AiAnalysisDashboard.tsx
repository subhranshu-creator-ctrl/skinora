"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlbaModal } from "@/components/AlbaModal";
import { DigitalVerificationCard } from "@/components/DigitalVerificationCard";
import { DownloadPdfButton } from "@/components/DownloadPdfButton";
import { Footer } from "@/components/Footer";
import { ArrowForwardIcon } from "@/components/Icons";
import { Interactive3DCard } from "@/components/Interactive3DCard";
import { LandingNavbar } from "@/components/LandingNavbar";
import { downloadOfficialReportPdf } from "@/lib/pdfDownload";
import {
  HairIntelligenceReport,
  type HairAssessmentScoreItem,
  type HairConsultationData,
  type HairIntelligenceReportPayload,
} from "@/components/HairIntelligenceReport";
import {
  SkinIntelligenceReport,
  type Phase1SkinReportPayload,
} from "@/components/SkinIntelligenceReport";
import {
  AI_ANALYSIS_MODES,
  AI_PHOTO_GUIDELINES,
  ANALYSIS_CATEGORIES,
  type AlbaDialogState,
  type AnalysisCategoryId,
  type AnalysisFocusId,
  type AnalysisTierId,
} from "@/data/alba";
import {
  prepareImageForUpload,
  runBrowserQualityCheck,
  type BrowserQualityCheck,
} from "@/lib/browserVision";
import { normalizeUserGender, type UserGender } from "@/lib/memberId/gender";
import type { PublicUser, StoredAnalysis } from "@/lib/serverStore";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";

interface AiAnalysisDashboardProps {
  initialUser: PublicUser;
  initialAnalyses: StoredAnalysis[];
  initialFocus?: "skin" | "hair";
  embedded?: boolean;
  onModeChange?: (mode: "skin" | "hair") => void;
  onAnalysisCompleted?: (updatedUser?: PublicUser) => void;
  onBackToOverview?: () => void;
}

type ScanStatus = "idle" | "camera" | "ready" | "scanning";
type WorkspaceMode = "skin" | "hair";
type HairFeatureId = "texture" | "density" | "scalp" | "hairline";
type HairCaptureModeId = "general_hair" | "scalp_closeup" | "hairline";

interface BackendModuleOutput {
  module_id: string;
  task: string;
  architecture: string;
  model_status: string;
  executed_mode: "trained_model" | "cv_telemetry_only" | "awaiting_trained_weights";
  measurable_signals: Record<string, unknown>;
  confidence: number | null;
  note: string;
}

interface BackendDetailedReport extends Phase1SkinReportPayload {
  analysis_id: string;
  image_id: string;
  domain: "skin" | "hair";
  capture_mode?: HairCaptureModeId;
  density_allowed?: boolean;
  hair_scores?: HairAssessmentScoreItem[];
  overall_hair_score?: number | null;
  hair_scoring_version?: string;
  hair_consultation?: HairConsultationData | null;
  summary: string;
  quality_metrics: Phase1SkinReportPayload["quality_metrics"] & {
    brisque_score?: number | null;
    brisque_status?: string;
    face_detected?: boolean | null;
  };
  face_regions?: {
    detected?: boolean;
    regions?: Record<string, unknown>;
  };
  colorimetry_cielab?: Record<string, unknown>;
  module_outputs: BackendModuleOutput[];
  detected_concerns: string[];
  confidence_summary: Record<string, unknown>;
  recommendations: Phase1SkinReportPayload["recommendations"];
}

interface BackendHistoryRow {
  id: string;
  domain: "skin" | "hair";
  analysis_record_id: string;
  tier: string;
  title: string;
  summary: string;
  created_at: string;
}

const SENSITIVITY_OPTIONS = ["Low", "Moderate", "High / Reactive"] as const;
const AGE_RANGE_OPTIONS = [
  "Not specified",
  "18-24",
  "25-34",
  "35-44",
  "45-54",
  "55+",
] as const;
const ROUTINE_LEVEL_OPTIONS = [
  "None",
  "Minimal (cleanser + moisturizer)",
  "Moderate (includes sunscreen)",
  "Active treatments (acids / retinoids)",
] as const;
const KNOWN_INGREDIENT_SENSITIVITIES = [
  "Retinoids",
  "Salicylic Acid / BHAs",
  "Vitamin C",
  "Niacinamide",
  "Azelaic Acid",
  "Fragrance",
] as const;

const HAIR_CAPTURE_MODES: {
  id: HairCaptureModeId;
  label: string;
  instruction: string;
}[] = [
  {
    id: "general_hair",
    label: "General Hair",
    instruction: "Natural daylight showing hair lengths & crown (density withheld on general shots).",
  },
  {
    id: "scalp_closeup",
    label: "Scalp Close-up",
    instruction: "Part hair cleanly, 15-20 cm macro distance (>=480px) for scalp & density gating.",
  },
  {
    id: "hairline",
    label: "Hairline",
    instruction: "Pull hair back in even front lighting showing temples & frontal contour.",
  },
];

const HAIR_FEATURE_OPTIONS: {
  id: HairFeatureId;
  title: string;
  description: string;
}[] = [
  {
    id: "texture",
    title: "Hair Texture",
    description: "Visible dryness, frizz, roughness and damage.",
  },
  {
    id: "density",
    title: "Hair Density",
    description: "Visible density and thinning patterns.",
  },
  {
    id: "scalp",
    title: "Scalp Condition",
    description: "Visible flakes and scalp characteristics.",
  },
  {
    id: "hairline",
    title: "Hairline",
    description: "Visible hairline shape and coverage patterns.",
  },
];

const HAIR_PROCESS_STEPS = [
  {
    step: "01",
    text: "Upload a clear photograph.",
  },
  {
    step: "02",
    text: "AI examines visible hair and scalp characteristics.",
  },
  {
    step: "03",
    text: "Display the actual analysis results when processing succeeds.",
  },
] as const;

const HAIR_PHOTO_GUIDELINES = [
  "Even natural light",
  "Hairline or scalp clear",
  "No filters",
] as const;

function HairFeatureIcon({ id }: { id: HairFeatureId }) {
  const props = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "h-4 w-4 text-[#7A6448] shrink-0",
  };

  switch (id) {
    case "texture":
      return (
        <svg {...props}>
          <path d="M5 4c2.5 3.5 2.5 6.5 0 10s-2.5 4.5 0 6" />
          <path d="M12 4c2.5 3.5 2.5 6.5 0 10s-2.5 4.5 0 6" />
          <path d="M19 4c2.5 3.5 2.5 6.5 0 10s-2.5 4.5 0 6" />
        </svg>
      );
    case "density":
      return (
        <svg {...props}>
          <circle cx="7" cy="18" r="1.5" />
          <circle cx="12" cy="18" r="1.5" />
          <circle cx="17" cy="18" r="1.5" />
          <path d="M7 16.5V5" />
          <path d="M12 16.5V3.5" />
          <path d="M17 16.5V6.5" />
        </svg>
      );
    case "scalp":
      return (
        <svg {...props}>
          <path d="M4 16c2.5-3.5 5.2-5 8-5s5.5 1.5 8 5" />
          <path d="M12 11V4" />
          <circle cx="8.5" cy="16.5" r="0.8" fill="currentColor" />
          <circle cx="15.5" cy="16.5" r="0.8" fill="currentColor" />
        </svg>
      );
    case "hairline":
      return (
        <svg {...props}>
          <path d="M4.5 15.5C6.5 9.5 9.2 6.5 12 6.5s5.5 3 7.5 9" />
          <path
            d="M7.5 17.5c1.6-2.5 3-3.5 4.5-3.5s2.9 1 4.5 3.5"
            strokeDasharray="2 2.5"
          />
        </svg>
      );
  }
}

const GOAL_OPTIONS = [
  "Overall skin & hair care",
  "Acne / breakouts",
  "Pigmentation / dark spots",
  "Dryness / barrier sensitivity",
  "Oily skin / pore balance",
  "Hair fall / thinning",
  "Dandruff / scalp comfort",
] as const;

const SKIN_TYPE_OPTIONS = [
  "Balanced",
  "Dry",
  "Oily",
  "Combination",
  "Sensitive",
  "Not sure",
] as const;

const HAIR_TYPE_OPTIONS = [
  "Balanced scalp",
  "Dry or flaky scalp",
  "Oily scalp",
  "Thinning / low density",
  "Textured / curly strands",
  "Not sure",
] as const;

function CameraIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M4 8.5A2.5 2.5 0 016.5 6h2l1.4-2h4.2l1.4 2h2A2.5 2.5 0 0120 8.5v9A2.5 2.5 0 0117.5 20h-11A2.5 2.5 0 014 17.5v-9z" />
      <circle cx="12" cy="13" r="3.2" />
    </svg>
  );
}

function UploadIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 15V4" />
      <path d="M7.5 8.5L12 4l4.5 4.5" />
      <path d="M4 16v2.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V16" />
    </svg>
  );
}

function ArrowBackIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M19 12H5" />
      <path d="M11 6l-6 6 6 6" />
    </svg>
  );
}

function formatDisplayDate(iso?: string): string {
  if (!iso) return "Recent";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Recent";
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function AiAnalysisDashboard({
  initialUser,
  initialAnalyses,
  initialFocus = "skin",
  embedded = false,
  onModeChange,
  onAnalysisCompleted,
  onBackToOverview,
}: AiAnalysisDashboardProps) {
  const router = useRouter();
  const [dialog, setDialog] = useState<AlbaDialogState>(null);

  const [user, setUser] = useState<PublicUser>(initialUser);
  const [creditsSyncing, setCreditsSyncing] = useState(true);
  const [creditServiceError, setCreditServiceError] = useState("");
  const [analyses, setAnalyses] = useState<StoredAnalysis[]>(initialAnalyses);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(
    initialFocus === "hair" ? "hair" : "skin"
  );
  const [activeResult, setActiveResult] = useState<StoredAnalysis | null>(() => {
    const initialMode: WorkspaceMode =
      initialFocus === "hair" ? "hair" : "skin";
    return (
      initialAnalyses.find((entry) =>
        initialMode === "hair"
          ? entry.focus === "hair-and-scalp" || entry.focus === "skin-and-hair"
          : entry.focus !== "hair-and-scalp"
      ) ?? null
    );
  });

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(
            errPayload?.error ||
              "Account credit service is temporarily unavailable."
          );
        }
        return (await res.json()) as {
          authenticated?: boolean;
          user?: PublicUser | null;
          analyses?: StoredAnalysis[];
        };
      })
      .then((data) => {
        if (!active) return;
        setCreditServiceError("");
        setCreditsSyncing(false);
        if (!data?.authenticated || !data.user) return;
        setUser(data.user);
        if (Array.isArray(data.analyses)) {
          setAnalyses(data.analyses);
          setActiveResult((prev) => {
            if (prev) {
              return data.analyses!.find((a) => a.id === prev.id) ?? prev;
            }
            const targetHair = initialFocus === "hair";
            return (
              data.analyses!.find((entry) =>
                targetHair
                  ? entry.focus === "hair-and-scalp" || entry.focus === "skin-and-hair"
                  : entry.focus !== "hair-and-scalp"
              ) ?? null
            );
          });
        }
      })
      .catch((err) => {
        if (!active) return;
        setCreditsSyncing(false);
        setCreditServiceError(
          err instanceof Error
            ? err.message
            : "Unable to verify live credit balance right now."
        );
      });
    return () => {
      active = false;
    };
  }, [initialFocus]);

  // Account profile / concerns drawer
  const [profileOpen, setProfileOpen] = useState(false);
  const [primaryGoal, setPrimaryGoal] = useState(
    initialUser.concerns?.primaryGoal ?? GOAL_OPTIONS[0]
  );
  const [skinType, setSkinType] = useState(
    initialUser.concerns?.skinType ?? SKIN_TYPE_OPTIONS[0]
  );
  const [hairType, setHairType] = useState(
    initialUser.concerns?.hairType ?? HAIR_TYPE_OPTIONS[0]
  );
  const [concernNotes, setConcernNotes] = useState(
    initialUser.concerns?.notes ?? ""
  );
  const [skinSensitivity, setSkinSensitivity] = useState(
    initialUser.concerns?.sensitivity ?? "Low"
  );
  const [currentRoutine, setCurrentRoutine] = useState(
    initialUser.concerns?.currentRoutine ?? "Moderate (includes sunscreen)"
  );
  const [currentProducts, setCurrentProducts] = useState(
    initialUser.concerns?.currentProducts ?? ""
  );
  const [ingredientSensitivities, setIngredientSensitivities] = useState<string[]>(
    initialUser.concerns?.ingredientSensitivities ?? []
  );
  const [productReactions, setProductReactions] = useState(
    initialUser.concerns?.productReactions ?? ""
  );
  const [ageRange, setAgeRange] = useState<string>("Not specified");
  const [hairGoals, setHairGoals] = useState("");
  const [concernStatus, setConcernStatus] = useState("");
  const [savingConcerns, setSavingConcerns] = useState(false);

  const [inlineGenderChoice, setInlineGenderChoice] = useState<
    UserGender | ""
  >(normalizeUserGender(initialUser.gender) ?? "");
  const [savingInlineGender, setSavingInlineGender] = useState(false);
  const [inlineGenderError, setInlineGenderError] = useState("");
  const effectiveUserGender =
    normalizeUserGender(user.gender) ?? normalizeUserGender(initialUser.gender);

  // Per-analysis automatic customer review submission state
  const [analysisReviewRating, setAnalysisReviewRating] = useState(5);
  const [analysisReviewText, setAnalysisReviewText] = useState("");
  const [analysisReviewSubmitting, setAnalysisReviewSubmitting] =
    useState(false);
  const [analysisReviewError, setAnalysisReviewError] = useState("");
  const [submittedReviewByAnalysis, setSubmittedReviewByAnalysis] = useState<
    Record<string, { rating: number; reviewText: string }>
  >({});

  // Photo Upload & Camera State
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const sessionReportArtifactsRef = useRef<
    Map<string, { file: File; analysis: StoredAnalysis }>
  >(new Map());

  const [analysisTier, setAnalysisTier] = useState<AnalysisTierId>(
    initialUser.basicCredits > 0
      ? "basic"
      : initialUser.advancedCredits > 0
        ? "advanced"
        : "basic"
  );
  const [selectedCategories, setSelectedCategories] = useState<
    AnalysisCategoryId[]
  >(
    initialFocus === "hair"
      ? ["hair-and-scalp"]
      : ["skin-condition", "skin-texture"]
  );
  const [selectedHairFeatures, setSelectedHairFeatures] = useState<
    HairFeatureId[]
  >(["texture", "density", "scalp", "hairline"]);

  const [status, setStatus] = useState<ScanStatus>("idle");
  const [scanStageText, setScanStageText] = useState(
    "Preparing and validating photograph..."
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [analysisError, setAnalysisError] = useState("");
  const [creditNotice, setCreditNotice] = useState("");
  const [retryableError, setRetryableError] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const inFlightSubmitRef = useRef(false);
  const pdfDownloadLockRef = useRef(false);
  const attemptIdempotencyKeyRef = useRef<string | null>(null);

  // Hybrid Browser Pre-flight, Hair Capture Mode, Consent & FastAPI CV Report State
  const [hairCaptureMode, setHairCaptureMode] =
    useState<HairCaptureModeId>("general_hair");
  const [browserQuality, setBrowserQuality] =
    useState<BrowserQualityCheck | null>(null);
  const [imageConsent, setImageConsent] = useState(true);
  const [retainImage, setRetainImage] = useState(true);
  const [backendReport, setBackendReport] =
    useState<BackendDetailedReport | null>(null);
  const [modelSummary, setModelSummary] = useState<{
    ready: number;
    total: number;
  } | null>(null);
  const [deletingReport, setDeletingReport] = useState(false);
  const [downloadingOfficialPdf, setDownloadingOfficialPdf] = useState(false);
  const [officialPdfError, setOfficialPdfError] = useState("");
  const [officialPdfSuccess, setOfficialPdfSuccess] = useState("");
  const [backendSkinHistory, setBackendSkinHistory] = useState<BackendHistoryRow[]>([]);
  const [backendHairHistory, setBackendHairHistory] = useState<BackendHistoryRow[]>([]);
  const [loadingBackendDetail, setLoadingBackendDetail] = useState(false);
  const [sessionPhotoPreviews, setSessionPhotoPreviews] = useState<
    Record<string, string>
  >({});

  const refreshBackendSkinHistory = useCallback(async () => {
    try {
      const [skinRes, hairRes] = await Promise.all([
        fetch("/api/analysis/history?domain=skin", { credentials: "same-origin" }),
        fetch("/api/analysis/history?domain=hair", { credentials: "same-origin" }),
      ]);
      if (skinRes.ok) {
        const skinRows = (await skinRes.json()) as BackendHistoryRow[];
        if (Array.isArray(skinRows)) {
          setBackendSkinHistory(skinRows);
        }
      }
      if (hairRes.ok) {
        const hairRows = (await hairRes.json()) as BackendHistoryRow[];
        if (Array.isArray(hairRows)) {
          setBackendHairHistory(hairRows);
        }
      }
    } catch {
      // Backend optional offline fallback
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/models/status", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { production_ready_count?: number; total_models?: number } | null) => {
        if (active && data && typeof data.total_models === "number") {
          setModelSummary({
            ready: data.production_ready_count ?? 0,
            total: data.total_models,
          });
        }
      })
      .catch(() => {});
    fetch("/api/analysis/history?domain=skin", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((rows: BackendHistoryRow[] | null) => {
        if (!active || !Array.isArray(rows)) return;
        setBackendSkinHistory(rows);
        if (initialFocus !== "hair" && rows.length > 0) {
          fetch(`/api/analysis/${encodeURIComponent(rows[0].analysis_record_id)}`, {
            credentials: "same-origin",
          })
            .then((detRes) => (detRes.ok ? detRes.json() : null))
            .then((det: (BackendDetailedReport & { id?: string }) | null) => {
              if (active && det) {
                setBackendReport((prev) =>
                  prev ?? {
                    ...det,
                    analysis_id: det.analysis_id || det.id || rows[0].analysis_record_id,
                  }
                );
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
    fetch("/api/analysis/history?domain=hair", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((rows: BackendHistoryRow[] | null) => {
        if (!active || !Array.isArray(rows)) return;
        setBackendHairHistory(rows);
        if (initialFocus === "hair" && rows.length > 0) {
          fetch(`/api/analysis/${encodeURIComponent(rows[0].analysis_record_id)}`, {
            credentials: "same-origin",
          })
            .then((detRes) => (detRes.ok ? detRes.json() : null))
            .then((det: (BackendDetailedReport & { id?: string }) | null) => {
              if (active && det) {
                setBackendReport((prev) =>
                  prev ?? {
                    ...det,
                    analysis_id: det.analysis_id || det.id || rows[0].analysis_record_id,
                  }
                );
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialFocus]);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const revokeObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopCameraStream();
      revokeObjectUrl();
    };
  }, [stopCameraStream, revokeObjectUrl]);

  useEffect(() => {
    if (status === "camera" && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [status]);

  const handleSignOut = async () => {
    if (getSupabaseConfig().configured) {
      try {
        const supabase = createClient();
        await supabase.auth.signOut();
      } catch {
        // Fallback to server cookie clear
      }
    }
    await fetch("/api/auth/signout", {
      method: "POST",
      credentials: "same-origin",
    });
    router.push("/ai-analysis");
    router.refresh();
  };

  const handleSaveConcerns = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    setSavingConcerns(true);
    setConcernStatus("");
    try {
      const res = await fetch("/api/auth/concerns", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          primaryGoal,
          skinType,
          hairType,
          notes: concernNotes,
          sensitivity: skinSensitivity,
          currentRoutine,
          currentProducts,
          ingredientSensitivities,
          productReactions,
        }),
      });
      const data = (await res.json()) as {
        user?: PublicUser;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setConcernStatus(data.error ?? "Unable to save profile context.");
      } else {
        setUser(data.user);
        setConcernStatus("Skin & hair profile saved.");
      }
    } catch {
      setConcernStatus("Network error while saving profile.");
    } finally {
      setSavingConcerns(false);
    }
  };

  const toggleCategory = (categoryId: AnalysisCategoryId) => {
    setSelectedCategories((prev) => {
      if (prev.includes(categoryId)) {
        return prev.length > 1 ? prev.filter((id) => id !== categoryId) : prev;
      }
      return [...prev, categoryId];
    });
  };

  const toggleHairFeature = (featureId: HairFeatureId) => {
    setSelectedHairFeatures((prev) => {
      if (prev.includes(featureId)) {
        return prev.length > 1 ? prev.filter((id) => id !== featureId) : prev;
      }
      return [...prev, featureId];
    });
  };

  const handleSwitchMode = (mode: WorkspaceMode) => {
    if (mode === workspaceMode) return;
    setWorkspaceMode(mode);
    setAnalysisError("");
    const matchingHistory =
      analyses.find((entry) =>
        mode === "hair"
          ? entry.focus === "hair-and-scalp" || entry.focus === "skin-and-hair"
          : entry.focus !== "hair-and-scalp"
      ) ?? null;
    setActiveResult(matchingHistory);
    onModeChange?.(mode);
    if (!embedded && typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        mode === "hair"
          ? "/ai-analysis/dashboard?focus=hair"
          : "/ai-analysis/dashboard?focus=skin"
      );
    }
  };

  const normalizeUploadedPhotoFile = async (file: File): Promise<File> => {
    if (typeof document === "undefined") {
      return file;
    }
    const maxEdge = 1600;
    try {
      // Decode with browser EXIF orientation awareness where supported
      let width = 0;
      let height = 0;
      let drawSource: CanvasImageSource | null = null;
      let cleanupBitmap: (() => void) | null = null;

      if (typeof createImageBitmap === "function") {
        try {
          const bitmap = await createImageBitmap(file, {
            imageOrientation: "from-image",
          });
          width = bitmap.width;
          height = bitmap.height;
          drawSource = bitmap;
          cleanupBitmap = () => bitmap.close();
        } catch {
          drawSource = null;
        }
      }

      if (!drawSource) {
        const objectUrl = URL.createObjectURL(file);
        try {
          const img = new window.Image();
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error("Failed to load image"));
            img.src = objectUrl;
          });
          width = img.naturalWidth || 960;
          height = img.naturalHeight || 720;
          drawSource = img;
          cleanupBitmap = () => URL.revokeObjectURL(objectUrl);
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          throw err;
        }
      }

      try {
        const needsResize = Math.max(width, height) > maxEdge;
        const needsFormatNormalization =
          file.type === "image/webp" || file.type === "image/png" || file.size > 2_500_000;

        if (!needsResize && !needsFormatNormalization && file.type === "image/jpeg") {
          return file;
        }

        const scale = needsResize ? maxEdge / Math.max(width, height) : 1;
        const targetW = Math.max(1, Math.round(width * scale));
        const targetH = Math.max(1, Math.round(height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) return file;
        // Composite onto warm ivory background so transparent PNGs become clean RGB JPEGs
        ctx.fillStyle = "#FAF8F2";
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(drawSource, 0, 0, targetW, targetH);
        const jpegBlob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", 0.92)
        );
        if (!jpegBlob) return file;
        const baseName = file.name.replace(/\.[^.]+$/, "") || "uploaded-photo";
        return new File([jpegBlob], `${baseName}.jpg`, { type: "image/jpeg" });
      } finally {
        cleanupBitmap?.();
      }
    } catch {
      return file;
    }
  };

  const stagePhotoFile = async (rawFile: File) => {
    const extAllowed = /\.(jpe?g|png|webp)$/i.test(rawFile.name);
    if (!rawFile.type.startsWith("image/") && !extAllowed) {
      setAnalysisError("Please choose a valid image file (JPG, JPEG, PNG, or WebP).");
      setRetryableError(false);
      return;
    }
    const file = await normalizeUploadedPhotoFile(rawFile);
    attemptIdempotencyKeyRef.current = null;
    stopCameraStream();
    revokeObjectUrl();
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setPreviewUrl(url);
    setSelectedFile(file);
    setAnalysisError("");
    setRetryableError(false);
    setBrowserQuality(null);
    setStatus("ready");

    void runBrowserQualityCheck(file, {
      domain: workspaceMode,
      captureMode: hairCaptureMode,
    })
      .then((report) => {
        setBrowserQuality(report);
      })
      .catch(() => {});
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void stagePhotoFile(file);
    }
    event.target.value = "";
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void stagePhotoFile(file);
    }
  };

  const handleOpenCamera = async () => {
    setAnalysisError("");
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setAnalysisError(
        "Camera access is not supported in this browser. Please upload a photo from your device."
      );
      return;
    }

    stopCameraStream();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setStatus("camera");
    } catch {
      setAnalysisError(
        "Camera permission was blocked or no camera was detected. You can upload a photo from your device instead."
      );
    }
  };

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video) return;

    const width = video.videoWidth || 960;
    const height = video.videoHeight || 720;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, width, height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const capturedFile = new File([blob], "camera-capture.jpg", {
          type: "image/jpeg",
        });
        void stagePhotoFile(capturedFile);
      },
      "image/jpeg",
      0.92
    );
  };

  const handleRemovePhoto = () => {
    stopCameraStream();
    revokeObjectUrl();
    setPreviewUrl(null);
    setSelectedFile(null);
    setBrowserQuality(null);
    setAnalysisError("");
    setStatus("idle");
  };

  const handleDeleteBackendReport = async (analysisId: string) => {
    setDeletingReport(true);
    try {
      const res = await fetch(`/api/analysis/${encodeURIComponent(analysisId)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (res.ok) {
        setBackendReport(null);
        void refreshBackendSkinHistory();
      }
    } finally {
      setDeletingReport(false);
    }
  };

  const deriveFocusFromCategories = (): AnalysisFocusId => {
    const hasHair = selectedCategories.includes("hair-and-scalp");
    if (hasHair && selectedCategories.length === 1) return "hair-and-scalp";
    if (hasHair) return "skin-and-hair";
    return "facial-skin";
  };

  const toggleSensitivityFlag = (label: string) => {
    setIngredientSensitivities((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  };

  const handleDownloadOfficialPdf = async (reportId: string) => {
    if (!reportId || pdfDownloadLockRef.current) return;
    pdfDownloadLockRef.current = true;
    setDownloadingOfficialPdf(true);
    setOfficialPdfError("");
    setOfficialPdfSuccess("");
    try {
      const cachedArtifact = sessionReportArtifactsRef.current.get(reportId);
      const result = await downloadOfficialReportPdf({
        reportId,
        domain: isHairMode ? "hair" : "skin",
        recoveryFile: retainImage ? cachedArtifact?.file ?? null : null,
        recoverySnapshot: cachedArtifact?.analysis ?? null,
      });
      setOfficialPdfSuccess(`Official PDF Report downloaded (${result.filename}).`);
    } catch (err) {
      setOfficialPdfError(
        err instanceof Error
          ? err.message
          : "Unable to download Official PDF Report right now. Please try again."
      );
    } finally {
      pdfDownloadLockRef.current = false;
      setDownloadingOfficialPdf(false);
    }
  };

  const handleLoadHistoricalSkinReport = async (recordId: string) => {
    setLoadingBackendDetail(true);
    setAnalysisError("");
    setOfficialPdfError("");
    setOfficialPdfSuccess("");
    try {
      const res = await fetch(`/api/analysis/${encodeURIComponent(recordId)}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) {
        setAnalysisError("Unable to retrieve this saved analysis report right now. Please try again.");
        return;
      }
      const detail = (await res.json()) as BackendDetailedReport & {
        id?: string;
        storedAnalysis?: StoredAnalysis;
      };
      if (detail.storedAnalysis) {
        setActiveResult(detail.storedAnalysis);
        setAnalyses((prev) =>
          prev.some((a) => a.id === detail.storedAnalysis!.id)
            ? prev
            : [detail.storedAnalysis!, ...prev]
        );
      }
      if (
        (detail.domain === "skin" && detail.skin_index && Array.isArray(detail.module_outputs)) ||
        (detail.domain === "hair" && Array.isArray(detail.hair_scores))
      ) {
        setBackendReport({
          ...detail,
          analysis_id: detail.analysis_id || detail.id || recordId,
        });
      } else {
        setBackendReport(null);
      }
    } catch {
      setAnalysisError("Network error while retrieving your saved analysis report.");
    } finally {
      setLoadingBackendDetail(false);
    }
  };

  const handleSaveInlineGender = async () => {
    if (savingInlineGender) return;
    if (!inlineGenderChoice) {
      setInlineGenderError("Please select Male or Female to continue.");
      return;
    }
    setSavingInlineGender(true);
    setInlineGenderError("");

    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gender: inlineGenderChoice }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        user?: PublicUser;
      };
      if (!res.ok || !data.user) {
        setInlineGenderError(
          data.error ?? "Unable to save your gender right now."
        );
        return;
      }
      setUser(data.user);
      setAnalysisError("");
      onAnalysisCompleted?.(data.user);
    } catch {
      setInlineGenderError("Network error while updating your gender.");
    } finally {
      setSavingInlineGender(false);
    }
  };

  const handleAnalyseSkin = async () => {
    if (inFlightSubmitRef.current || status === "scanning") {
      return;
    }
    setAnalysisError("");
    setRetryableError(false);

    if (!effectiveUserGender) {
      setAnalysisError(
        "Please select your gender (Male or Female) below before running AI Skin Analysis."
      );
      return;
    }
    if (!selectedFile) {
      setAnalysisError("Please upload or take a photo before running analysis.");
      return;
    }
    if (!imageConsent) {
      setAnalysisError(
        "Please confirm image processing consent before running AI analysis."
      );
      return;
    }
    if (browserQuality && !browserQuality.passed) {
      setAnalysisError(
        `Photo quality check failed: ${browserQuality.warnings[0] ?? "Please upload a clearer, well-lit photograph."}`
      );
      return;
    }

    const hasUnlimited = Boolean(user.unlimitedAccess || user.isFounder || user.isCeo);
    const tierCredits =
      analysisTier === "advanced" ? user.advancedCredits : user.basicCredits;
    if (!hasUnlimited && tierCredits <= 0) {
      setAnalysisError(
        `Your ${user.plan === "free" ? "Free plan" : `${user.plan} plan`} ${analysisTier === "advanced" ? "Advanced AI Analysis" : "Basic AI Analysis"} credit is exhausted. Please upgrade on Pricing.`
      );
      return;
    }

    const isHairMode = workspaceMode === "hair";
    const focusToSend: AnalysisFocusId = isHairMode
      ? "hair-and-scalp"
      : deriveFocusFromCategories();
    const categoryLabels = isHairMode
      ? HAIR_FEATURE_OPTIONS.filter((f) =>
          selectedHairFeatures.includes(f.id)
        ).map((f) => f.title)
      : ANALYSIS_CATEGORIES.filter((c) =>
          selectedCategories.includes(c.id)
        ).map((c) => c.label);

    if (!attemptIdempotencyKeyRef.current) {
      attemptIdempotencyKeyRef.current =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    const idempotencyKey = attemptIdempotencyKeyRef.current;

    inFlightSubmitRef.current = true;
    setAnalysisError("");
    setCreditNotice("");
    setRetryableError(false);
    setStatus("scanning");
    setScanStageText(
      isHairMode
        ? "Reserving credit & analysing visible hair characteristics..."
        : "Analysing your photo safely — automatic retries enabled if AI is busy..."
    );
    try {
      const uploadFile = await prepareImageForUpload(selectedFile);

      // 1. Run authoritative Next.js /api/analysis (DB credit reserve -> Gemini Vision -> ledger commit / release on failure)
      const formData = new FormData();
      formData.append("image", uploadFile);
      formData.append("tier", analysisTier);
      formData.append("focus", focusToSend);
      formData.append("idempotency_key", idempotencyKey);
      if (isHairMode) {
        formData.append("capture_mode", hairCaptureMode);
      }
      formData.append("retain_image", String(retainImage));
      formData.append("categories", JSON.stringify(categoryLabels));
      if (browserQuality) {
        formData.append("quality_report_json", JSON.stringify(browserQuality));
      }
      formData.append(
        "skin_profile_json",
        JSON.stringify({
          ...(ageRange !== "Not specified" ? { age_range: ageRange } : {}),
          skin_type: skinType,
          sensitivity: skinSensitivity,
          primary_goal: primaryGoal,
          hair_type: hairType,
          ...(hairGoals.trim() ? { hair_goals: hairGoals.trim() } : {}),
          current_routine: currentRoutine,
          current_products: currentProducts,
        })
      );

      const clientAbortSignal =
        typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(58_000)
          : undefined;

      const res = await fetch("/api/analysis", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "x-idempotency-key": idempotencyKey,
        },
        body: formData,
        signal: clientAbortSignal,
      });

      const rawText = await res.text();
      let data: {
        error?: string;
        code?: string;
        retryable?: boolean;
        idempotentReplay?: boolean;
        analysis?: StoredAnalysis;
        user?: PublicUser;
        quota?: { basicCredits: number; advancedCredits: number };
        transaction?: {
          id: string;
          transactionType: string;
          creditAmount: number;
          previousBalance: number;
          newBalance: number;
          status: string;
        } | null;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {
          error:
            res.status === 413
              ? "The uploaded image is too large for the server. Please upload a photo under 4 MB. No credit was deducted."
              : res.status === 504
                ? "The AI analysis timed out while inspecting your photograph. Your photo is preserved and no credit was deducted — please tap Retry Analysis."
                : res.status >= 500
                  ? "Our AI skin analysis server is temporarily busy right now. Your photo is preserved and no credit was deducted — please tap Retry Analysis."
                  : "The analysis service returned an unexpected response. No credit was deducted.",
          retryable: res.status >= 500 || res.status === 429,
        };
      }

      if (res.status === 401) {
        const dest = embedded
          ? workspaceMode === "hair"
            ? "/dashboard?tab=hair-analysis"
            : "/dashboard?tab=skin-analysis"
          : workspaceMode === "hair"
            ? "/ai-analysis/dashboard?focus=hair"
            : "/ai-analysis/dashboard";
        router.push(`/signin?next=${encodeURIComponent(dest)}`);
        return;
      }

      if (data.quota) {
        const syncedUser: PublicUser = {
          ...user,
          basicCredits: data.quota.basicCredits,
          advancedCredits: data.quota.advancedCredits,
        };
        setUser(syncedUser);
        if (!res.ok) {
          onAnalysisCompleted?.(syncedUser);
        }
      }

      if (!res.ok || !data.analysis) {
        if (res.status === 400 || res.status === 403 || res.status === 422) {
          attemptIdempotencyKeyRef.current = null;
        }
        setAnalysisError(
          data.error ??
            "The AI analysis engine could not process your photo right now. No analysis credit was deducted."
        );
        setRetryableError(
          typeof data.retryable === "boolean"
            ? data.retryable
            : res.status >= 500 || res.status === 429 || res.status === 409
        );
        setStatus("ready");
        return;
      }

      setScanStageText("Saving consultancy report & synchronizing credits...");
      attemptIdempotencyKeyRef.current = null;

      const confirmedUser: PublicUser = data.user ?? {
        ...user,
        basicCredits: data.quota?.basicCredits ?? user.basicCredits,
        advancedCredits: data.quota?.advancedCredits ?? user.advancedCredits,
      };
      setUser(confirmedUser);

      if (!hasUnlimited) {
        const updatedRemaining =
          analysisTier === "advanced"
            ? confirmedUser.advancedCredits
            : confirmedUser.basicCredits;
        if (data.idempotentReplay) {
          setCreditNotice(
            "Duplicate request matched your saved analysis — no extra credit was deducted."
          );
        } else {
          setCreditNotice(
            `Analysis complete — 1 ${analysisTier} credit deducted (${updatedRemaining} ${analysisTier} remaining).`
          );
        }
      }

      sessionReportArtifactsRef.current.set(data.analysis.id, {
        file: selectedFile,
        analysis: data.analysis,
      });
      if (previewUrl) {
        const analysisKey = data.analysis.id;
        setSessionPhotoPreviews((prev) => ({
          ...prev,
          [analysisKey]: previewUrl,
        }));
      }
      setAnalyses((prev) => {
        const exists = prev.some((item) => item.id === data.analysis!.id);
        return exists ? prev : [data.analysis!, ...prev];
      });
      setActiveResult(data.analysis);

      // 2. Enrich with optional FastAPI CV telemetry after authoritative ledger finalization
      try {
        const fastApiForm = new FormData();
        fastApiForm.append("image", selectedFile);
        fastApiForm.append("tier", analysisTier);
        fastApiForm.append("retain_image", String(retainImage));
        fastApiForm.append("image_consent", String(imageConsent));
        if (isHairMode) {
          fastApiForm.append("capture_mode", hairCaptureMode);
          fastApiForm.append("hair_type", hairType);
          if (hairGoals.trim()) {
            fastApiForm.append("hair_goals", hairGoals.trim());
          }
        } else {
          fastApiForm.append("skin_type", skinType);
          fastApiForm.append(
            "skin_profile_json",
            JSON.stringify({
              ...(ageRange !== "Not specified" ? { age_range: ageRange } : {}),
              skin_type: skinType,
              sensitivity: skinSensitivity,
              primary_goal: primaryGoal,
              secondary_goals: categoryLabels,
              hair_type: hairType,
              ...(hairGoals.trim() ? { hair_goals: hairGoals.trim() } : {}),
              current_routine: currentRoutine,
              current_products: currentProducts,
              ingredient_sensitivities: ingredientSensitivities,
              product_reactions: productReactions,
            })
          );
        }
        const fastApiEndpoint = isHairMode
          ? "/api/hair/analyze"
          : "/api/skin/analyze";
        const cvRes = await fetch(fastApiEndpoint, {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "x-verified-analysis-id": data.analysis.id,
          },
          body: fastApiForm,
        });
        if (cvRes.ok) {
          const loadedCvReport = (await cvRes.json()) as BackendDetailedReport;
          setBackendReport(loadedCvReport);
          void refreshBackendSkinHistory();
        } else {
          setBackendReport(null);
        }
      } catch {
        setBackendReport(null);
      }

      setStatus("ready");
      onAnalysisCompleted?.(confirmedUser);
    } catch (caughtErr) {
      const errName = caughtErr instanceof Error ? caughtErr.name : "";
      const isTimeout = errName === "TimeoutError" || errName === "AbortError";
      setAnalysisError(
        isTimeout
          ? "The AI skin analysis took longer than expected to respond. Your photo is preserved and no credit was deducted — please tap Retry Analysis."
          : "Temporary network interruption while contacting the AI analysis service. Your photo is preserved and no credit was deducted — please tap Retry Analysis."
      );
      setRetryableError(true);
      setStatus("ready");
    } finally {
      inFlightSubmitRef.current = false;
    }
  };

  const isFounder = Boolean(user.isFounder);
  const isCeo = Boolean(user.isCeo);
  const hasUnlimited = Boolean(user.unlimitedAccess || isFounder || isCeo);
  const selectedTierCredits = hasUnlimited
    ? Number.MAX_SAFE_INTEGER
    : analysisTier === "advanced"
      ? user.advancedCredits
      : user.basicCredits;
  const allQuotaExhausted =
    !hasUnlimited && user.basicCredits <= 0 && user.advancedCredits <= 0;
  const planLabel = isFounder
    ? "Founder Access"
    : user.plan === "starter"
      ? "Starter Plan"
      : user.plan === "progress"
        ? "Progress Plan"
        : user.plan === "premium" || isCeo
          ? "Premium Plan"
          : "Free Plan";
  const activeModeMeta =
    AI_ANALYSIS_MODES.find((m) => m.id === analysisTier) ??
    AI_ANALYSIS_MODES[0];
  const isHairMode = workspaceMode === "hair";
  const visibleHistory = analyses.filter((entry) =>
    isHairMode
      ? entry.focus === "hair-and-scalp" || entry.focus === "skin-and-hair"
      : entry.focus !== "hair-and-scalp"
  );

  const content = (
    <section
      aria-label={isHairMode ? "Hair Analysis Workspace" : "Skin Analysis Workspace"}
      className={
        embedded
          ? "w-full text-on-surface"
          : "w-full bg-surface text-on-surface py-10 sm:py-14 lg:py-16"
      }
    >
      <div
        className={
          embedded
            ? "w-full flex flex-col gap-6"
            : "w-full max-w-[1360px] mx-auto px-4 sm:px-6 md:px-10 lg:px-14 flex flex-col gap-8"
        }
      >
        {/* A. HEADER */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-outline-variant/60">
          <div className="flex flex-col gap-3">
            {embedded ? (
              onBackToOverview && (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onBackToOverview}
                    className="cursor-pointer inline-flex items-center gap-1.5 font-body text-label-md text-[#0F3D2E] hover:underline"
                  >
                    <ArrowBackIcon className="h-3.5 w-3.5" />
                    <span>Back to Dashboard Overview</span>
                  </button>
                </div>
              )
            ) : (
              <div className="flex flex-wrap items-center gap-3.5">
                <Link
                  href="/#skin"
                  className="inline-flex items-center gap-1.5 font-body text-label-md text-[#7A6448] hover:text-on-surface transition-colors"
                >
                  <ArrowBackIcon className="h-3.5 w-3.5" />
                  <span>Back to AI Analysis</span>
                </Link>
                <span
                  aria-hidden="true"
                  className="text-outline-variant text-xs"
                >
                  /
                </span>
                <Link
                  href="/ai-analysis"
                  className="font-body text-label-md text-on-surface-variant hover:text-on-surface transition-colors"
                >
                  How AI Analysis Works
                </Link>
                <span
                  aria-hidden="true"
                  className="text-outline-variant text-xs"
                >
                  /
                </span>
                <Link
                  href="/#space"
                  className="font-body text-label-md text-on-surface-variant hover:text-on-surface transition-colors"
                >
                  Personal Space
                </Link>
              </div>
            )}

                {/* Skin / Hair Mode Switcher */}
                <div
                  role="tablist"
                  aria-label="Analysis Type Switcher"
                  className="inline-flex self-start items-center rounded-full border border-[#C5A477]/65 bg-[#EDE5D8]/65 p-1 gap-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!isHairMode}
                    onClick={() => handleSwitchMode("skin")}
                    className={`cursor-pointer rounded-full px-4 py-1.5 font-body text-label-md transition-all motion-reduce:transition-none ${
                      !isHairMode
                        ? "bg-[#292721] text-[#F5F1E8] shadow-sm"
                        : "text-[#5D5F58] hover:text-[#292721]"
                    }`}
                  >
                    Skin Analysis
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isHairMode}
                    onClick={() => handleSwitchMode("hair")}
                    className={`cursor-pointer rounded-full px-4 py-1.5 font-body text-label-md transition-all motion-reduce:transition-none ${
                      isHairMode
                        ? "bg-[#292721] text-[#F5F1E8] shadow-sm"
                        : "text-[#5D5F58] hover:text-[#292721]"
                    }`}
                  >
                    Hair Analysis
                  </button>
                </div>

                <h1 className="font-display text-headline-lg lg:text-[46px] lg:leading-[1.1] text-on-surface">
                  {isHairMode ? "Every Strand Has a Story." : "Skin Analysis"}
                </h1>
                <p className="font-body text-body-lg text-on-surface-variant max-w-[58ch]">
                  {isHairMode
                    ? "Understand your hair and scalp better with personalized insights into visible hair characteristics and concerns."
                    : "Get personalized insights about your skin."}
                </p>
              </div>

              {/* Small User Profile / Account Access & Remaining Credits */}
              <div className="flex flex-wrap items-center gap-3 [perspective:1200px]">
                <Interactive3DCard
                  tone="light"
                  intensity="subtle"
                  className="rounded-xl border border-[#C5A477]/55 bg-[#EDE5D8]/75 px-4 py-2.5 flex items-center gap-4"
                >
                  <div className="relative z-20 flex flex-col">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-body text-label-md font-medium text-on-surface">
                        {user.name}
                      </span>
                      {isFounder && (
                        <span className="inline-flex items-center rounded-full bg-[#27211C] text-[#D8C2A0] border border-[#C5A477] px-2.5 py-0.5 font-label text-[9.5px] uppercase tracking-[0.12em]">
                          Founder Access
                        </span>
                      )}
                      {!isFounder && isCeo && (
                        <span className="inline-flex items-center rounded-full bg-[#27211C] text-[#D8C2A0] border border-[#C5A477] px-2.5 py-0.5 font-label text-[9.5px] uppercase tracking-[0.12em]">
                          Premium Membership
                        </span>
                      )}
                    </div>
                    <span className="font-label text-mono-xs text-on-surface-variant">
                      {creditsSyncing
                        ? "Syncing live credits..."
                        : isFounder
                          ? "Unlimited Basic & Premium Skin + Hair Analysis"
                          : isCeo
                            ? "Unlimited Premium Skin & Hair Analysis"
                            : user.plan === "free"
                              ? `Free Plan · Basic ${user.basicCredits}/2 · Advanced ${user.advancedCredits}/2`
                              : `${planLabel} · ${user.basicCredits} Basic · ${user.advancedCredits} Advanced left`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setProfileOpen((prev) => !prev)}
                    aria-expanded={profileOpen}
                    className="relative z-20 cursor-pointer rounded-full border border-[#C5A477] bg-surface px-3.5 py-1.5 font-label text-mono-xs uppercase text-on-surface hover:bg-surface-container transition-colors"
                  >
                    {profileOpen ? "Close Profile" : "Skin Profile"}
                  </button>
                </Interactive3DCard>

                {!embedded && (
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="btn-3d-tactile cursor-pointer rounded-full border border-outline-variant px-4 py-2.5 font-body text-label-md text-on-surface hover:bg-surface-container hover:border-primary"
                  >
                    Sign Out
                  </button>
                )}
              </div>
            </header>

            {isFounder && (
              <section
                aria-label="Founder Access Overview"
                className="rounded-2xl border border-[#C5A477] bg-[#27211C] text-[#F5F1E8] p-6 sm:p-7 shadow-[0_20px_48px_-18px_rgba(41,39,33,0.35)] flex flex-col gap-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#C5A477]/30">
                  <div className="flex flex-col gap-1">
                    <span className="font-label text-mono-xs uppercase tracking-[0.16em] text-[#D8C2A0]">
                      Verified Founder Account
                    </span>
                    <h2 className="font-display text-headline-md text-[#F5F1E8]">
                      Founder Access &amp; Privileges
                    </h2>
                  </div>
                  <span className="inline-flex items-center rounded-full border border-[#C5A477] bg-[#D8C2A0]/15 px-3.5 py-1 font-label text-mono-xs uppercase tracking-[0.12em] text-[#D8C2A0]">
                    No Limits · No Payment Required
                  </span>
                </div>

                <dl className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                  {[
                    { label: "Account type", value: "Founder" },
                    { label: "Access status", value: "Unlimited" },
                    { label: "Basic analyses", value: "Unlimited" },
                    { label: "Advanced analyses", value: "Unlimited" },
                    { label: "Hair analyses", value: "Unlimited" },
                    { label: "Consultancy reports", value: "Unlimited" },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-[#C5A477]/30 bg-[#F5F1E8]/5 px-4 py-3 flex flex-col gap-1"
                    >
                      <dt className="font-label text-mono-xs uppercase tracking-[0.1em] text-[#D8C2A0]/85">
                        {item.label}
                      </dt>
                      <dd className="font-body text-label-md font-medium text-[#F5F1E8]">
                        {item.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {/* Optional Collapsible User Concern Profile */}
            {profileOpen && (
              <Interactive3DCard
                tone="light"
                intensity="subtle"
                className="rounded-2xl bg-surface-container-lowest border border-[#C5A477]/60 shadow-[0_16px_40px_-16px_rgba(145,121,88,0.20)] p-6 sm:p-7 flex flex-col gap-5"
              >
                <div className="relative z-20 flex items-center justify-between gap-4 pb-3 border-b border-outline-variant/60">
                  <div>
                    <span className="font-label text-mono-xs uppercase text-[#7A6448] block">
                      Account Context
                    </span>
                    <h2 className="font-display text-headline-md text-on-surface">
                      Your Skin &amp; Hair Profile
                    </h2>
                  </div>
                  <span className="font-label text-mono-xs text-on-surface-variant">
                    {user.email}
                  </span>
                </div>

                <form
                  onSubmit={handleSaveConcerns}
                  className="relative z-20 grid grid-cols-1 md:grid-cols-3 gap-4"
                >
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="concern-goal"
                      className="font-label text-mono-xs uppercase text-on-surface-variant"
                    >
                      Primary Focus
                    </label>
                    <select
                      id="concern-goal"
                      value={primaryGoal}
                      onChange={(e) => setPrimaryGoal(e.target.value)}
                      className="rounded-lg border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                    >
                      {GOAL_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="concern-skin"
                      className="font-label text-mono-xs uppercase text-on-surface-variant"
                    >
                      Skin Type
                    </label>
                    <select
                      id="concern-skin"
                      value={skinType}
                      onChange={(e) => setSkinType(e.target.value)}
                      className="rounded-lg border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                    >
                      {SKIN_TYPE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="concern-hair"
                      className="font-label text-mono-xs uppercase text-on-surface-variant"
                    >
                      Hair &amp; Scalp Type
                    </label>
                    <select
                      id="concern-hair"
                      value={hairType}
                      onChange={(e) => setHairType(e.target.value)}
                      className="rounded-lg border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                    >
                      {HAIR_TYPE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="concern-sensitivity"
                      className="font-label text-mono-xs uppercase text-on-surface-variant"
                    >
                      Skin Sensitivity
                    </label>
                    <select
                      id="concern-sensitivity"
                      value={skinSensitivity}
                      onChange={(e) => setSkinSensitivity(e.target.value)}
                      className="rounded-lg border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                    >
                      {SENSITIVITY_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="concern-routine-level"
                      className="font-label text-mono-xs uppercase text-on-surface-variant"
                    >
                      Current Routine Level
                    </label>
                    <select
                      id="concern-routine-level"
                      value={currentRoutine}
                      onChange={(e) => setCurrentRoutine(e.target.value)}
                      className="rounded-lg border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                    >
                      {ROUTINE_LEVEL_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="concern-products"
                      className="font-label text-mono-xs uppercase text-on-surface-variant"
                    >
                      Current Products (Optional)
                    </label>
                    <input
                      id="concern-products"
                      type="text"
                      value={currentProducts}
                      onChange={(e) => setCurrentProducts(e.target.value)}
                      placeholder="e.g., Gentle cleanser, SPF 50"
                      className="rounded-lg border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-3 flex flex-col gap-2">
                    <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                      Known Ingredient Sensitivities
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {KNOWN_INGREDIENT_SENSITIVITIES.map((item) => {
                        const checked = ingredientSensitivities.includes(item);
                        return (
                          <button
                            key={item}
                            type="button"
                            onClick={() => toggleSensitivityFlag(item)}
                            className={`cursor-pointer rounded-full border px-3 py-1 font-body text-xs transition-colors ${
                              checked
                                ? "border-[#8E2A2A] bg-[#8E2A2A]/10 text-[#8E2A2A]"
                                : "border-outline-variant bg-surface text-on-surface-variant hover:border-[#C5A477]"
                            }`}
                          >
                            {item}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="md:col-span-1 flex flex-col gap-1.5">
                    <label
                      htmlFor="concern-reactions"
                      className="font-label text-mono-xs uppercase text-on-surface-variant"
                    >
                      Past Product Reactions
                    </label>
                    <input
                      id="concern-reactions"
                      type="text"
                      value={productReactions}
                      onChange={(e) => setProductReactions(e.target.value)}
                      placeholder="e.g., Stinging with strong AHAs"
                      className="rounded-lg border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-1 flex flex-col gap-1.5">
                    <label
                      htmlFor="concern-age-range"
                      className="font-label text-mono-xs uppercase text-on-surface-variant"
                    >
                      Age Range (Optional)
                    </label>
                    <select
                      id="concern-age-range"
                      value={ageRange}
                      onChange={(e) => setAgeRange(e.target.value)}
                      className="rounded-lg border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                    >
                      {AGE_RANGE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-1 flex flex-col gap-1.5">
                    <label
                      htmlFor="concern-hair-goals"
                      className="font-label text-mono-xs uppercase text-on-surface-variant"
                    >
                      Hair-Care Goal (Optional)
                    </label>
                    <input
                      id="concern-hair-goals"
                      type="text"
                      value={hairGoals}
                      onChange={(e) => setHairGoals(e.target.value)}
                      placeholder="e.g., Reduce frizz, scalp hydration"
                      className="rounded-lg border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-1 flex flex-col gap-1.5">
                    <label
                      htmlFor="concern-notes"
                      className="font-label text-mono-xs uppercase text-on-surface-variant"
                    >
                      Notes (Optional)
                    </label>
                    <input
                      id="concern-notes"
                      type="text"
                      value={concernNotes}
                      onChange={(e) => setConcernNotes(e.target.value)}
                      placeholder="e.g., Occasional cheek tightness or mild crown flaking"
                      className="rounded-lg border border-outline-variant bg-surface px-3.5 py-2.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={savingConcerns}
                      className="btn-3d-tactile w-full cursor-pointer rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md hover:bg-secondary disabled:opacity-60"
                    >
                      {savingConcerns ? "Saving..." : "Save Profile"}
                    </button>
                  </div>

                  {concernStatus && (
                    <p
                      role="status"
                      className="md:col-span-3 font-body text-body-md text-[#7A6448]"
                    >
                      {concernStatus}
                    </p>
                  )}
                </form>
              </Interactive3DCard>
            )}

            {/* Credit Service Error Banner (Shown cleanly if authoritative balance could not be verified) */}
            {creditServiceError && (
              <div
                role="alert"
                className="rounded-2xl border border-[#8E2A2A]/40 bg-[#FDF3F2] text-[#7D2B2B] px-5 py-4 font-body text-body-md"
              >
                {creditServiceError}
              </div>
            )}

            {/* Quota Exhausted Upgrade Banner (Never shown for Founder, CEO Unlimited Access, or while syncing/errored) */}
            {!hasUnlimited &&
              !creditServiceError &&
              !creditsSyncing &&
              (selectedTierCredits <= 0 || allQuotaExhausted) && (
              <div
                role="status"
                className="rounded-2xl border border-[#C5A477] bg-[#D8C2A0]/65 text-[#292721] p-6 flex flex-col md:flex-row md:items-center justify-between gap-5"
              >
                <div className="flex flex-col gap-1 max-w-[58ch]">
                  <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#6E5634]">
                    {allQuotaExhausted
                      ? "Free Plan Credits Used"
                      : `${activeModeMeta.label} Credits Used`}
                  </span>
                  <p className="font-body text-body-md text-[#292721]">
                    {allQuotaExhausted
                      ? "You have used all 4 free analyses (2 Basic & 2 Advanced). Upgrade your plan for additional monthly scans."
                      : `All 2 free ${activeModeMeta.label} credits are used (${user.basicCredits}/2 Basic · ${user.advancedCredits}/2 Advanced remaining). Switch tiers if you have credits left, or upgrade your plan.`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <Link
                    href="/#pricing"
                    className="btn-3d-tactile inline-flex items-center gap-2 rounded-full bg-[#292721] text-[#F5F1E8] px-6 py-2.5 font-body text-label-md font-medium hover:bg-[#3B382F]"
                  >
                    <span>Upgrade Plan</span>
                    <ArrowForwardIcon className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/#consult"
                    className="btn-3d-tactile inline-flex items-center rounded-full border border-[#292721]/40 px-5 py-2.5 font-body text-label-md text-[#292721] hover:bg-[#F5F1E8]/60"
                  >
                    Consultancy — ₹129
                  </Link>
                </div>
              </div>
            )}

            {/* MAIN FOCUSED ANALYSIS WORKSPACE (B. Photo Upload + C. Options + D. Action) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start [perspective:1500px]">
              {/* B. PHOTO UPLOAD SECTION (Left / Primary Stage) */}
              <div className="lg:col-span-6 flex flex-col gap-4">
                <Interactive3DCard
                  tone="light"
                  intensity="subtle"
                  className="rounded-2xl bg-surface-container-lowest border border-[#C5A477]/65 shadow-[0_20px_48px_-18px_rgba(145,121,88,0.20)] p-6 sm:p-7 flex flex-col gap-5"
                >
                  <div className="relative z-20 flex items-center justify-between gap-3">
                    <div>
                    <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448] block">
                        Photo Upload
                      </span>
                      <h2 className="font-display text-headline-md text-on-surface">
                        {isHairMode ? "Your Hair & Scalp Photo" : "Your Photo"}
                      </h2>
                    </div>

                    {/* Photo Guidelines */}
                    <div className="flex flex-wrap items-center gap-2">
                      {(isHairMode ? HAIR_PHOTO_GUIDELINES : AI_PHOTO_GUIDELINES).map(
                        (guideline) => (
                          <span
                            key={guideline}
                            className="font-label text-mono-xs px-2.5 py-1 rounded-full bg-[#EDE5D8]/80 border border-[#C5A477]/45 text-[#292721]/85"
                          >
                            {guideline}
                          </span>
                        )
                      )}
                    </div>
                  </div>

                  {/* Hidden File Input */}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    aria-label="Upload photo from device"
                    className="sr-only"
                  />

                  {/* Dropzone / User Photo Preview / Live Camera */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={handleDrop}
                    className={`relative z-20 w-full h-[260px] sm:h-[340px] lg:h-[380px] rounded-xl overflow-hidden border-2 border-dashed transition-colors flex items-center justify-center ${
                      dragActive
                        ? "border-[#B89566] bg-[#EDE5D8]/70"
                        : previewUrl
                          ? "border-[#C5A477]/50 border-solid bg-[#F3EFE6] p-2.5 sm:p-3"
                          : status === "camera"
                            ? "border-[#C5A477]/50 border-solid bg-[#27211C]"
                            : "border-[#C5A477]/60 bg-surface"
                    }`}
                  >
                    {status === "camera" ? (
                      <>
                        <video
                          ref={videoRef}
                          autoPlay
                          playsInline
                          muted
                          className="w-full h-full object-contain object-center scale-x-[-1]"
                        />
                        <div className="absolute bottom-4 inset-x-4 z-20 flex flex-wrap items-center justify-center gap-3">
                          <button
                            type="button"
                            onClick={handleCaptureFrame}
                            className="btn-3d-tactile cursor-pointer inline-flex items-center gap-2 rounded-full bg-[#CBB9A9] text-[#27211C] px-6 py-2.5 font-body text-label-md font-medium shadow-md hover:bg-[#F5F3ED]"
                          >
                            <CameraIcon className="h-4 w-4" />
                            <span>Capture Photo</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleRemovePhoto}
                            className="cursor-pointer rounded-full border border-[#F5F3ED]/45 bg-[#27211C]/85 px-5 py-2.5 font-body text-label-md text-[#F5F3ED]"
                          >
                            Cancel
                          </button>
                        </div>
                      </>
                    ) : previewUrl ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={previewUrl}
                          alt="Your uploaded photo for skin and hair analysis"
                          className="w-full h-full object-contain object-center select-none"
                        />

                        {status === "scanning" && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 z-10 bg-[#27211C]/30"
                          >
                            <div className="animate-ai-scan-beam absolute inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#D7B19D] to-transparent shadow-[0_0_18px_2px_rgba(215,177,157,0.75)]" />
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="px-6 py-8 text-center flex flex-col items-center gap-4 max-w-[36ch]">
                        <div className="w-12 h-12 rounded-full border border-[#C5A477] bg-[#EDE5D8]/80 flex items-center justify-center text-[#7A6448]">
                          <UploadIcon className="h-5 w-5" />
                        </div>
                        <div className="flex flex-col gap-1">
                          <p className="font-display text-[24px] leading-tight text-on-surface">
                            Drop your photo here
                          </p>
                          <p className="font-body text-body-md text-on-surface-variant">
                            {isHairMode
                              ? "Upload a clear, well-lit hair, crown, or hairline photo from your device or capture one with your camera."
                              : "Upload a clear front-facing photo from your device or capture one with your camera."}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Browser Pre-flight Quality Telemetry */}
                  {browserQuality && (
                    <div
                      className={`relative z-20 rounded-xl border px-4 py-3 flex flex-col gap-1.5 ${
                        browserQuality.passed
                          ? "border-[#C5A477]/55 bg-[#EDE5D8]/55"
                          : "border-[#8E2A2A]/35 bg-[#8E2A2A]/8"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-label text-mono-xs uppercase">
                        <span className="text-[#7A6448]">
                          Pre-flight Quality: {browserQuality.passed ? "Ready" : "Retake Suggested"}
                        </span>
                        <span className="text-on-surface-variant tabular-nums">
                          {browserQuality.width}x{browserQuality.height} · Blur {browserQuality.blurStatus} · Light {browserQuality.lightingStatus}
                        </span>
                      </div>
                      {browserQuality.warnings.length > 0 && (
                        <p className="font-body text-[12.5px] text-[#8E2A2A]">
                          {browserQuality.warnings[0]}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Hair Capture Mode & Specific Photo Guidelines */}
                  {isHairMode && (
                    <div className="relative z-20 flex flex-col gap-2 pt-1">
                      <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant">
                        Photo Capture Mode
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {HAIR_CAPTURE_MODES.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setHairCaptureMode(m.id)}
                            className={`cursor-pointer rounded-lg border px-2.5 py-2 text-center font-body text-[12px] transition-colors ${
                              hairCaptureMode === m.id
                                ? "border-[#292721] bg-[#292721] text-[#F5F1E8]"
                                : "border-[#C5A477]/55 bg-surface text-on-surface hover:bg-[#EDE5D8]/60"
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <p className="font-body text-[12px] text-on-surface-variant">
                        {HAIR_CAPTURE_MODES.find((m) => m.id === hairCaptureMode)?.instruction}
                      </p>
                    </div>
                  )}

                  {/* Upload / Camera / Replace / Remove Action Controls */}
                  <div className="relative z-20 flex flex-wrap items-center gap-3">
                    {previewUrl ? (
                      <>
                        <button
                          type="button"
                          disabled={status === "scanning"}
                          onClick={() => fileInputRef.current?.click()}
                          className="btn-3d-tactile flex-1 min-w-[140px] cursor-pointer inline-flex items-center justify-center gap-2 rounded-full border border-[#C5A477] bg-[#EDE5D8]/65 text-on-surface px-5 py-3 font-body text-label-md hover:bg-[#EDE5D8] disabled:opacity-50"
                        >
                          <UploadIcon className="h-4 w-4" />
                          <span>Replace Photo</span>
                        </button>
                        <button
                          type="button"
                          disabled={status === "scanning"}
                          onClick={handleRemovePhoto}
                          className="btn-3d-tactile flex-1 min-w-[140px] cursor-pointer inline-flex items-center justify-center rounded-full border border-outline-variant bg-transparent text-on-surface px-5 py-3 font-body text-label-md hover:bg-surface-container disabled:opacity-50"
                        >
                          Remove Photo
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="btn-3d-tactile flex-1 min-w-[160px] cursor-pointer inline-flex items-center justify-center gap-2 rounded-full bg-primary text-on-primary px-5 py-3 font-body text-label-md hover:bg-secondary"
                        >
                          <UploadIcon className="h-4 w-4" />
                          <span>Upload from Device</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleOpenCamera()}
                          className="btn-3d-tactile flex-1 min-w-[160px] cursor-pointer inline-flex items-center justify-center gap-2 rounded-full border border-[#C5A477] bg-[#EDE5D8]/60 text-on-surface px-5 py-3 font-body text-label-md hover:bg-[#EDE5D8]"
                        >
                          <CameraIcon className="h-4 w-4" />
                          <span>Take a Photo</span>
                        </button>
                      </>
                    )}
                  </div>
                </Interactive3DCard>
              </div>

              {/* C. ANALYSIS OPTIONS + D. ANALYSIS ACTION (Right Column) */}
              <div className="lg:col-span-6 flex flex-col gap-6">
                <Interactive3DCard
                  tone="light"
                  intensity="subtle"
                  className="rounded-2xl bg-surface-container-lowest border border-[#C5A477]/65 shadow-[0_20px_48px_-18px_rgba(145,121,88,0.20)] p-6 sm:p-7 flex flex-col gap-6"
                >
                  <div className="relative z-20 flex flex-col gap-2">
                    <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                      Analysis Options
                    </span>
                    <h2 className="font-display text-headline-md text-on-surface">
                      Select What to Analyse
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-label text-mono-xs text-on-surface-variant">
                      <span>
                        Basic analyses remaining:{" "}
                        <strong className="font-medium text-on-surface">
                          {hasUnlimited
                            ? "Unlimited"
                            : user.plan === "free"
                              ? `${user.basicCredits}/2`
                              : user.basicCredits}
                        </strong>
                      </span>
                      <span>
                        Advanced analyses remaining:{" "}
                        <strong className="font-medium text-on-surface">
                          {hasUnlimited
                            ? "Unlimited"
                            : user.plan === "free"
                              ? `${user.advancedCredits}/2`
                              : user.advancedCredits}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Tier Toggle */}
                  <div className="relative z-20 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {AI_ANALYSIS_MODES.map((mode) => {
                      const isSelected = analysisTier === mode.id;
                      const credits =
                        mode.id === "advanced"
                          ? user.advancedCredits
                          : user.basicCredits;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setAnalysisTier(mode.id)}
                          className={`text-left cursor-pointer rounded-xl border p-4 transition-all ${
                            isSelected
                              ? "border-[#292721] bg-[#D8C2A0]/65 shadow-sm"
                              : "border-[#C5A477]/50 bg-surface hover:bg-[#EDE5D8]/60"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 pb-1">
                            <span className="font-body text-label-md font-medium text-on-surface">
                              {mode.label}
                            </span>
                            <span className="font-label text-mono-xs text-[#6E5634] tabular-nums">
                              {hasUnlimited
                                ? "Unlimited"
                                : user.plan === "free"
                                  ? `${credits}/2 left`
                                  : `${credits} left`}
                            </span>
                          </div>
                          <p className="font-body text-[13px] leading-snug text-on-surface-variant">
                            {mode.summary}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {/* Category Selection: Skin vs Hair Focus */}
                  {isHairMode ? (
                    <div className="relative z-20 flex flex-col gap-4">
                      <div className="flex flex-col gap-2.5">
                        <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant">
                          Hair Analysis Features (Select areas to evaluate)
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {HAIR_FEATURE_OPTIONS.map((feature) => {
                            const checked = selectedHairFeatures.includes(
                              feature.id
                            );
                            return (
                              <button
                                key={feature.id}
                                type="button"
                                aria-pressed={checked}
                                onClick={() => toggleHairFeature(feature.id)}
                                className={`text-left cursor-pointer rounded-xl border px-4 py-3 transition-all flex items-start justify-between gap-3 ${
                                  checked
                                    ? "border-[#C5A477] bg-[#EDE5D8]/85 shadow-sm"
                                    : "border-outline-variant/65 bg-surface/70 hover:bg-[#EDE5D8]/40"
                                }`}
                              >
                                <div className="flex items-start gap-2.5">
                                  <span className="mt-0.5">
                                    <HairFeatureIcon id={feature.id} />
                                  </span>
                                  <div className="flex flex-col gap-0.5">
                                    <span className="font-body text-label-md font-medium text-on-surface">
                                      {feature.title}
                                    </span>
                                    <span className="font-body text-[12.5px] leading-snug text-on-surface-variant">
                                      {feature.description}
                                    </span>
                                  </div>
                                </div>
                                <span
                                  aria-hidden="true"
                                  className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 border ${
                                    checked
                                      ? "bg-[#292721] border-[#292721]"
                                      : "bg-transparent border-[#C5A477]"
                                  }`}
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Three-Step Hair Analysis Process */}
                      <div className="rounded-xl bg-[#EDE5D8]/55 border border-[#C5A477]/45 p-3.5 flex flex-col gap-2">
                        <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
                          Analysis Process
                        </span>
                        <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {HAIR_PROCESS_STEPS.map((item) => (
                            <li
                              key={item.step}
                              className="flex items-start gap-2 font-body text-[12.5px] leading-snug text-on-surface-variant"
                            >
                              <span className="font-label text-mono-xs text-[#7A6448] shrink-0 pt-0.5">
                                {item.step}.
                              </span>
                              <span>{item.text}</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  ) : (
                    <div className="relative z-20 flex flex-col gap-3">
                      <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-on-surface-variant">
                        Categories (Select one or more)
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {ANALYSIS_CATEGORIES.map((category) => {
                          const checked = selectedCategories.includes(
                            category.id
                          );
                          return (
                            <button
                              key={category.id}
                              type="button"
                              aria-pressed={checked}
                              onClick={() => toggleCategory(category.id)}
                              className={`text-left cursor-pointer rounded-xl border px-4 py-3 transition-all flex items-start justify-between gap-3 ${
                                checked
                                  ? "border-[#C5A477] bg-[#EDE5D8]/85 shadow-sm"
                                  : "border-outline-variant/65 bg-surface/70 hover:bg-[#EDE5D8]/40"
                              }`}
                            >
                              <div className="flex flex-col gap-0.5">
                                <span className="font-body text-label-md font-medium text-on-surface">
                                  {category.label}
                                </span>
                                <span className="font-body text-[12.5px] leading-snug text-on-surface-variant">
                                  {category.description}
                                </span>
                              </div>
                              <span
                                aria-hidden="true"
                                className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 border ${
                                  checked
                                    ? "bg-[#292721] border-[#292721]"
                                    : "bg-transparent border-[#C5A477]"
                                }`}
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* D. CONSENT & ANALYSIS ACTION */}
                  <div className="relative z-20 pt-2 flex flex-col gap-3">
                    {!effectiveUserGender && (
                      <div
                        data-testid="analysis-gender-gate"
                        className="rounded-xl border border-[#C5A477] bg-[#FBF8EF] p-4 flex flex-col gap-2.5"
                      >
                        <div className="flex flex-col gap-1">
                          <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                            Profile Completion Required
                          </span>
                          <p className="font-body text-[13px] font-medium text-[#27211C]">
                            Please select your gender (Male or Female) to unlock AI Skin Analysis and contextualise observations cleanly.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {(["male", "female"] as const).map((option) => {
                            const active = inlineGenderChoice === option;
                            return (
                              <button
                                key={option}
                                type="button"
                                data-testid={`analysis-gender-${option}`}
                                aria-pressed={active}
                                onClick={() => {
                                  setInlineGenderChoice(option);
                                  if (inlineGenderError) {
                                    setInlineGenderError("");
                                  }
                                }}
                                className={`cursor-pointer rounded-full border px-4 py-1.5 font-body text-[12.5px] font-medium transition-colors ${
                                  active
                                    ? "border-[#292721] bg-[#292721] text-[#FFFFFF]"
                                    : "border-[#C5A477] bg-[#FFFFFF] text-[#27211C] hover:bg-[#FAF5E6]"
                                }`}
                              >
                                {option === "male" ? "Male" : "Female"}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            data-testid="analysis-gender-save"
                            disabled={savingInlineGender || !inlineGenderChoice}
                            onClick={() => void handleSaveInlineGender()}
                            className="cursor-pointer rounded-full bg-[#0F3D2E] px-4 py-1.5 font-body text-[12.5px] font-medium text-[#FFFFFF] hover:bg-[#195340] disabled:opacity-50"
                          >
                            {savingInlineGender
                              ? "Saving..."
                              : "Save Gender & Continue"}
                          </button>
                        </div>
                        {inlineGenderError && (
                          <p
                            role="alert"
                            className="font-body text-[12px] text-[#8E2A2A]"
                          >
                            {inlineGenderError}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="rounded-xl border border-[#C5A477]/45 bg-surface/75 px-3.5 py-2.5 flex flex-col gap-2">
                      <label className="flex items-start gap-2.5 cursor-pointer font-body text-[12.5px] text-on-surface">
                        <input
                          type="checkbox"
                          checked={imageConsent}
                          onChange={(e) => setImageConsent(e.target.checked)}
                          className="mt-0.5 accent-[#292721]"
                        />
                        <span>
                          I consent to private, non-diagnostic image processing for skin/hair analysis.
                        </span>
                      </label>
                      <label className="flex items-start gap-2.5 cursor-pointer font-body text-[12px] text-on-surface-variant">
                        <input
                          type="checkbox"
                          checked={retainImage}
                          onChange={(e) => setRetainImage(e.target.checked)}
                          className="mt-0.5 accent-[#292721]"
                        />
                        <span>
                          Retain photograph privately for up to 30 days (deletable anytime).
                        </span>
                      </label>
                    </div>

                    <button
                      type="button"
                      disabled={
                        status === "scanning" ||
                        !selectedFile ||
                        !effectiveUserGender ||
                        (!hasUnlimited && selectedTierCredits <= 0)
                      }
                      onClick={() => void handleAnalyseSkin()}
                      className="btn-3d-tactile w-full cursor-pointer inline-flex items-center justify-center gap-2.5 rounded-full bg-primary text-on-primary px-8 py-4 font-body text-label-md font-medium hover:bg-secondary disabled:opacity-45 disabled:cursor-not-allowed group"
                    >
                      <span>
                        {status === "scanning"
                          ? "Analysing Your Photo..."
                          : !hasUnlimited && selectedTierCredits <= 0
                            ? "Free Quota Exhausted — Upgrade Plan"
                            : isHairMode
                              ? "Analyse My Hair"
                              : "Analyse My Skin"}
                      </span>
                      <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] group-hover:translate-x-0.5" />
                    </button>

                    {!selectedFile && status !== "scanning" && (
                      <p className="font-label text-mono-xs text-on-surface-variant text-center">
                        Upload or capture a photo on the left to enable analysis.
                      </p>
                    )}

                    {status === "scanning" && (
                      <p
                        role="status"
                        className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448] text-center"
                      >
                        {scanStageText}
                      </p>
                    )}

                    {creditNotice && !analysisError && (
                      <div
                        role="status"
                        className="rounded-xl border border-[#B8D0C3] bg-[#EAF2EE] px-4 py-3 font-body text-[13.5px] text-[#0F3D2E]"
                      >
                        {creditNotice}
                      </div>
                    )}

                    {analysisError && (
                      <div
                        role="alert"
                        className="rounded-xl border border-[#8E2A2A]/30 bg-[#8E2A2A]/8 px-4 py-3 font-body text-body-md text-[#8E2A2A] flex flex-col gap-2.5"
                      >
                        <p>{analysisError}</p>
                        {retryableError && selectedFile && status !== "scanning" && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleAnalyseSkin()}
                              className="cursor-pointer rounded-full border border-[#8E2A2A]/45 bg-[#FFFFFF] px-4 py-1.5 font-body text-[12.5px] font-medium text-[#8E2A2A] hover:bg-[#FAF8F2]"
                            >
                              Retry Analysis
                            </button>
                            <span className="font-label text-[10.5px] text-[#7A4A4A]">
                              Your uploaded photo is preserved
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </Interactive3DCard>
              </div>
            </div>

            {/* E. ANALYSIS RESULTS (Static card wrapper prevents 3D tilt jitter over buttons/slides) */}
            <div
              className="rounded-2xl bg-surface-container-lowest border border-[#C5A477]/65 shadow-[0_20px_48px_-18px_rgba(145,121,88,0.16)] p-6 sm:p-8 lg:p-10"
            >
              <div
                aria-live="polite"
                className="relative flex flex-col gap-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-outline-variant/60">
                  <div className="flex flex-col gap-1">
                    <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                      {isHairMode ? "Hair & Scalp Analysis Results" : "Analysis Results"}
                    </span>
                    <h2 className="font-display text-headline-md text-on-surface">
                      {!isHairMode && backendReport?.domain === "skin"
                        ? `${backendReport.tier === "advanced" ? "Advanced" : "Basic"} Skin Intelligence Report`
                        : isHairMode && backendReport?.domain === "hair"
                          ? `${backendReport.tier === "advanced" ? "Advanced" : "Basic"} Hair & Scalp Intelligence Report`
                          : activeResult
                            ? `${activeResult.tier === "advanced" ? "Advanced" : "Basic"} ${isHairMode ? "Hair & Scalp Visual Estimate" : "Skin & Hair Assessment"}`
                            : isHairMode
                              ? "Your Hair Results Will Appear Here"
                              : "Your Results Will Appear Here"}
                    </h2>
                  </div>

                  {(() => {
                    const matchedBackend =
                      (!isHairMode && backendReport?.domain === "skin") ||
                      (isHairMode && backendReport?.domain === "hair")
                        ? backendReport
                        : null;
                    const activeReportId = matchedBackend?.analysis_id ?? activeResult?.id ?? null;
                    const activeReportTier = matchedBackend?.tier ?? activeResult?.tier ?? null;
                    const canDownloadPdf = Boolean(
                      activeReportId && (activeReportTier === "advanced" || hasUnlimited)
                    );
                    if (!activeReportId) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-2.5">
                        {canDownloadPdf ? (
                          <DownloadPdfButton
                            loading={downloadingOfficialPdf}
                            onClick={() => void handleDownloadOfficialPdf(activeReportId)}
                          />
                        ) : (
                          <span className="font-label text-[10.5px] uppercase px-3 py-1 rounded-full bg-surface border border-[#C5A477]/55 text-[#7A6448]">
                            PDF Report Included in Advanced Tier
                          </span>
                        )}
                        {isHairMode && (
                          <span className="font-label text-mono-xs uppercase px-3 py-1 rounded-full bg-surface border border-[#C5A477]/55 text-[#7A6448]">
                            Visual Estimate · Not a Diagnosis
                          </span>
                        )}
                        <span className="font-label text-mono-xs uppercase px-3.5 py-1 rounded-full bg-[#EDE5D8] border border-[#C5A477]/60 text-on-surface">
                          {formatDisplayDate(
                            matchedBackend?.created_at || activeResult?.createdAt
                          )}
                        </span>
                      </div>
                    );
                  })()}
                </div>

                {officialPdfError && (
                  <p
                    role="alert"
                    className="rounded-xl border border-[#8E2A2A]/30 bg-[#8E2A2A]/8 px-4 py-2.5 font-body text-body-md text-[#8E2A2A]"
                  >
                    {officialPdfError}
                  </p>
                )}

                {officialPdfSuccess && !officialPdfError && (
                  <p
                    role="status"
                    className="rounded-xl border border-[#0F3D2E]/30 bg-[#EEF4F1] px-4 py-2.5 font-body text-body-md text-[#0F3D2E]"
                  >
                    {officialPdfSuccess}
                  </p>
                )}

                {(() => {
                  const inlinePhotoUrl =
                    activeResult?.imageDataBase64 && activeResult?.imageMimeType
                      ? `data:${activeResult.imageMimeType};base64,${activeResult.imageDataBase64}`
                      : activeResult?.id
                        ? sessionPhotoPreviews[activeResult.id] ?? null
                        : null;

                  if (!isHairMode && backendReport && backendReport.domain === "skin") {
                    return (
                      <SkinIntelligenceReport
                        report={backendReport}
                        isFounder={hasUnlimited}
                        hideHeaderPdfButton
                        photoPreviewUrl={inlinePhotoUrl}
                      />
                    );
                  }
                  if (isHairMode && backendReport && backendReport.domain === "hair") {
                    return (
                      <HairIntelligenceReport
                        report={backendReport as unknown as HairIntelligenceReportPayload}
                      />
                    );
                  }
                  if (
                    !isHairMode &&
                    activeResult?.focus !== "hair-and-scalp" &&
                    activeResult?.advancedReport &&
                    "skin_index" in activeResult.advancedReport
                  ) {
                    return (
                      <SkinIntelligenceReport
                        report={{
                          ...(activeResult.advancedReport as unknown as Phase1SkinReportPayload),
                          analysis_id: activeResult.id,
                          created_at: activeResult.createdAt,
                          ceo_verification: {
                            report_title: "Official AI Report Verification",
                            issued_by: "Skinbeauty4u AI analysis system",
                            verified_by: "Subhranshu Sekhar",
                            designation: "Chief Executive Officer",
                            organization: "Skinbeauty4u",
                            report_id:
                              activeResult.reportVerification?.reportId ??
                              activeResult.id,
                            verification_date:
                              activeResult.reportVerification?.generatedAt ??
                              activeResult.createdAt,
                            verification_code:
                              activeResult.reportVerification?.digitalVerificationRef ??
                              "Server-Verified on Download",
                            verification_endpoint: `/api/reports/verify/${activeResult.id}`,
                            signature_asset_available: true,
                            signature_placeholder_notice:
                              "Official CEO signature image active.",
                            verification_statement:
                              "This report has been automatically generated by the Skinbeauty4u AI analysis system using the information and images submitted by the user. It provides general skincare observations and recommendations and does not constitute a medical diagnosis or professional medical approval.",
                          },
                          report_verification_meta: activeResult.reportVerification
                            ? {
                                reportId: activeResult.reportVerification.reportId,
                                analysisId: activeResult.reportVerification.analysisId,
                                customerName:
                                  activeResult.reportVerification.customerName,
                                engineName: activeResult.reportVerification.engineName,
                              }
                            : {
                                reportId: activeResult.id,
                                analysisId: activeResult.id,
                                customerName: user.name || user.email,
                                engineName: "Skinbeauty4u AI Vision Engine",
                              },
                        }}
                        isFounder={hasUnlimited}
                        hideHeaderPdfButton
                        photoPreviewUrl={inlinePhotoUrl}
                      />
                    );
                  }
                  return null;
                })() ?? (activeResult ? (
                  <div className="flex flex-col gap-7">
                    {/* 1. Overall Assessment */}
                    <div className="flex flex-col gap-2">
                      <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
                        {isHairMode
                          ? "Estimated Overall Hair & Scalp Assessment"
                          : "Overall Skin Assessment"}
                      </span>
                      <p className="font-body text-body-lg text-on-surface text-pretty max-w-[74ch]">
                        {activeResult.summary}
                      </p>
                    </div>

                    {/* 2. Detected Visible Concerns */}
                    {activeResult.detectedConcerns &&
                      activeResult.detectedConcerns.length > 0 && (
                        <div className="flex flex-col gap-2.5">
                          <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
                            {isHairMode
                              ? "Visible Hair & Scalp Concerns (Observed)"
                              : "Detected Visible Concerns"}
                          </span>
                          <div className="flex flex-wrap gap-2.5">
                            {activeResult.detectedConcerns.map((concern) => (
                              <span
                                key={concern}
                                className="rounded-full bg-[#EDE5D8]/80 border border-[#C5A477]/55 px-4 py-1.5 font-body text-body-md text-on-surface"
                              >
                                {concern}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                    {/* 3. Condition Insights */}
                    <div className="flex flex-col gap-3">
                      <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
                        {isHairMode
                          ? "Estimated Hair Type, Texture & Condition Insights"
                          : "Skin Condition Insights"}
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {activeResult.markers.map((marker) => (
                          <div
                            key={marker.index}
                            className="rounded-xl bg-surface p-4 border border-[#C5A477]/45 flex flex-col gap-1"
                          >
                            <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                              {marker.index}
                            </span>
                            <span className="font-body text-label-md font-medium text-on-surface">
                              {marker.label}
                            </span>
                            <span className="font-body text-body-md text-on-surface-variant">
                              {marker.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 4. Personalized Recommendations & 5. Suggested Routine */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4 border-t border-outline-variant/60">
                      <div className="lg:col-span-6 flex flex-col gap-3">
                        <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
                          {isHairMode
                            ? "Personalized Hair-Care Recommendations"
                            : "Personalized Skincare Recommendations"}
                        </span>
                        <ul className="flex flex-col gap-2.5">
                          {activeResult.recommendations.map((rec) => (
                            <li
                              key={rec}
                              className="flex items-start gap-2.5 font-body text-body-md text-on-surface-variant"
                            >
                              <span
                                aria-hidden="true"
                                className="mt-2 w-1.5 h-1.5 rounded-full bg-[#B89566] shrink-0"
                              />
                              <span>{rec}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="lg:col-span-6 flex flex-col gap-3">
                        <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
                          {isHairMode
                            ? "Suggested Hair-Care Routine"
                            : "Suggested Skincare Routine"}
                        </span>
                        {activeResult.suggestedRoutine &&
                        activeResult.suggestedRoutine.length > 0 ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {activeResult.suggestedRoutine.map((block) => (
                              <div
                                key={block.phase}
                                className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-2"
                              >
                                <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                                  {block.phase}
                                </span>
                                <ol className="flex flex-col gap-1.5">
                                  {block.steps.map((step, i) => (
                                    <li
                                      key={step}
                                      className="font-body text-body-md text-on-surface-variant"
                                    >
                                      {i + 1}. {step}
                                    </li>
                                  ))}
                                </ol>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="font-body text-body-md text-on-surface-variant">
                            {activeResult.recommendedProductsNote}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#EDE5D8]/60 border border-[#C5A477]/45 p-4 flex flex-wrap items-center justify-between gap-3">
                      <p className="font-body text-body-md text-on-surface-variant max-w-[54ch]">
                        {activeResult.recommendedProductsNote}
                      </p>
                      <div className="flex items-center gap-4">
                        <Link
                          href="/#products"
                          className="font-body text-label-md font-medium text-[#7A6448] hover:text-on-surface underline underline-offset-4"
                        >
                          Products
                        </Link>
                        <Link
                          href="/#pricing"
                          className="font-body text-label-md font-medium text-on-surface underline underline-offset-4"
                        >
                          Plans
                        </Link>
                      </div>
                    </div>

                    <DigitalVerificationCard
                      reportId={
                        activeResult.reportVerification?.reportId ??
                        activeResult.id
                      }
                      analysisId={activeResult.id}
                      customerName={
                        activeResult.reportVerification?.customerName ??
                        (user.name || user.email)
                      }
                      generationDate={
                        activeResult.reportVerification?.generatedAt ??
                        activeResult.createdAt
                      }
                      engineName={activeResult.reportVerification?.engineName}
                      verificationCode={
                        activeResult.reportVerification?.digitalVerificationRef
                      }
                    />

                    <p className="font-label text-mono-xs text-on-surface-variant/85">
                      {isHairMode
                        ? "Visual estimates based solely on your submitted photograph. Photographs cannot diagnose hair loss, scalp diseases, or accurately measure internal follicle health."
                        : "Informational assessment of visible skin, hair, and scalp characteristics only — not a medical diagnosis."}
                    </p>
                  </div>
                ) : (
                  <p className="font-body text-body-md text-on-surface-variant text-pretty max-w-[60ch]">
                    {isHairMode
                      ? 'Upload or capture a clear hair or scalp photo, select your Hair Analysis features, and click "Analyse My Hair" to view your real visual estimates.'
                      : 'Upload or capture your photo, select the analysis categories you want to focus on, and click "Analyse My Skin" to receive your personalised reading.'}
                  </p>
                ))}
              </div>
            </div>

            {/* E1b. AUTOMATIC CUSTOMER REVIEW SUBMISSION AFTER SKIN ANALYSIS */}
            {!isHairMode && activeResult && activeResult.id && (
              <div className="rounded-2xl border border-[#C5A477]/70 bg-gradient-to-br from-[#FBF9F3] via-[#FFFFFF] to-[#F7F1E3] p-6 sm:p-7 flex flex-col gap-4 shadow-[0_14px_34px_-18px_rgba(145,121,88,0.22)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-label text-[10px] uppercase tracking-[0.16em] text-[#7A6448]">
                      Real Member Experiences · Skinbeauty4u
                    </span>
                    <h3 className="font-display text-[22px] sm:text-[25px] text-[#27211C] mt-0.5">
                      Rate Your Skin Analysis Experience
                    </h3>
                  </div>
                  {submittedReviewByAnalysis[activeResult.id] && (
                    <span className="rounded-full bg-[#EAF2EE] border border-[#B8D0C3] px-3 py-1 font-label text-[10px] uppercase tracking-[0.1em] text-[#0F3D2E]">
                      Published Automatically
                    </span>
                  )}
                </div>

                {submittedReviewByAnalysis[activeResult.id] ? (
                  <div
                    role="status"
                    className="rounded-xl border border-[#B8D0C3] bg-[#EAF2EE] px-4 py-3 font-body text-[13.5px] text-[#0F3D2E] flex flex-col gap-1"
                  >
                    <p className="font-medium">
                      Thank you for sharing your {submittedReviewByAnalysis[activeResult.id].rating}/5 star review! Your feedback is now live on the homepage.
                    </p>
                    {submittedReviewByAnalysis[activeResult.id].reviewText && (
                      <p className="text-[#27211C]/85 text-[13px]">
                        &ldquo;{submittedReviewByAnalysis[activeResult.id].reviewText}&rdquo;
                      </p>
                    )}
                  </div>
                ) : (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      setAnalysisReviewError("");
                      const trimmed = analysisReviewText.trim();
                      if (trimmed.length > 1500) {
                        setAnalysisReviewError(
                          "Review feedback must be 1500 characters or fewer."
                        );
                        return;
                      }
                      setAnalysisReviewSubmitting(true);
                      void fetch("/api/reviews", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        credentials: "same-origin",
                        body: JSON.stringify({
                          analysisId: activeResult.id,
                          rating: analysisReviewRating,
                          reviewText: trimmed,
                        }),
                      })
                        .then(async (res) => {
                          const payload = (await res.json()) as {
                            error?: string;
                            code?: string;
                            review?: { rating: number; reviewText: string };
                          };
                          if (!res.ok) {
                            if (payload.code === "DUPLICATE_ANALYSIS_REVIEW") {
                              setSubmittedReviewByAnalysis((prev) => ({
                                ...prev,
                                [activeResult.id]: {
                                  rating: analysisReviewRating,
                                  reviewText: trimmed,
                                },
                              }));
                              return;
                            }
                            throw new Error(
                              payload.error ||
                                "Unable to publish your review right now."
                            );
                          }
                          setSubmittedReviewByAnalysis((prev) => ({
                            ...prev,
                            [activeResult.id]: {
                              rating: payload.review?.rating ?? analysisReviewRating,
                              reviewText: payload.review?.reviewText ?? trimmed,
                            },
                          }));
                          setAnalysisReviewText("");
                          if (typeof window !== "undefined") {
                            window.dispatchEvent(
                              new CustomEvent("skinbeauty:reviews-updated")
                            );
                          }
                        })
                        .catch((err) =>
                          setAnalysisReviewError(
                            err instanceof Error
                              ? err.message
                              : "Unable to publish your review right now."
                          )
                        )
                        .finally(() => setAnalysisReviewSubmitting(false));
                    }}
                    className="flex flex-col gap-3.5"
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#5D584F]">
                        Your Rating
                      </span>
                      <div className="inline-flex items-center gap-1 rounded-full bg-[#FFFFFF] border border-[#DFD5BE] px-3 py-1.5">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            aria-label={`Rate ${star} out of 5 stars`}
                            onClick={() => setAnalysisReviewRating(star)}
                            className={`cursor-pointer p-0.5 transition-transform hover:scale-110 ${
                              star <= analysisReviewRating
                                ? "text-[#B69A69]"
                                : "text-[#D4CCB9]"
                            }`}
                          >
                            <svg
                              viewBox="0 0 24 24"
                              fill={
                                star <= analysisReviewRating ? "currentColor" : "none"
                              }
                              stroke="currentColor"
                              strokeWidth="1.4"
                              className="h-5 w-5"
                            >
                              <path d="M12 2.75l2.74 5.55 6.13.89-4.43 4.32 1.05 6.1L12 16.73 6.51 19.61l1.05-6.1-4.43-4.32 6.13-.89L12 2.75z" />
                            </svg>
                          </button>
                        ))}
                      </div>
                      <span className="font-body text-[12.5px] text-[#5D584F]">
                        {analysisReviewRating} / 5 Stars
                      </span>
                    </div>

                    <textarea
                      rows={3}
                      maxLength={1500}
                      value={analysisReviewText}
                      onChange={(e) => setAnalysisReviewText(e.target.value)}
                      placeholder="Optional feedback: How helpful was your AI skin analysis?"
                      className="w-full rounded-xl border border-[#D8D0BE] bg-[#FFFFFF] px-4 py-2.5 font-body text-[13.5px] text-[#27211C] placeholder:text-[#8E867B] focus:border-[#8D6E42] focus:outline-none"
                    />

                    {analysisReviewError && (
                      <p
                        role="alert"
                        className="rounded-xl border border-[#8E2A2A]/30 bg-[#FDF3F2] px-3.5 py-2 font-body text-[12.5px] text-[#8E2A2A]"
                      >
                        {analysisReviewError}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-body text-[12px] text-[#6B655D]">
                        One review per completed skin analysis · Published automatically.
                      </span>
                      <button
                        type="submit"
                        disabled={analysisReviewSubmitting}
                        className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] border border-[#C5A477]/65 px-5 py-2 font-label text-[11px] uppercase tracking-[0.12em] font-medium hover:bg-[#3A312A] disabled:opacity-60"
                      >
                        {analysisReviewSubmitting ? "Publishing..." : "Submit Review"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* E2. FASTAPI COMPUTER VISION TELEMETRY & MODEL REGISTRY REPORT (when FastAPI ran) */}
            {backendReport && (
              <div className="rounded-2xl bg-surface-container-lowest border border-[#C5A477]/65 p-6 sm:p-8 flex flex-col gap-6">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-outline-variant/60">
                  <div className="flex flex-col gap-1">
                    <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                      FastAPI Computer Vision Pipeline ·{" "}
                      {modelSummary
                        ? `${modelSummary.ready}/${modelSummary.total} Modules Active`
                        : "Model Registry Checked"}
                    </span>
                    <h2 className="font-display text-headline-md text-on-surface">
                      Validated Quality, Colorimetry &amp; Module Readiness
                    </h2>
                  </div>

                  <button
                    type="button"
                    disabled={deletingReport}
                    onClick={() => void handleDeleteBackendReport(backendReport.analysis_id)}
                    className="cursor-pointer rounded-full border border-[#8E2A2A]/40 px-4 py-1.5 font-label text-mono-xs uppercase text-[#8E2A2A] hover:bg-[#8E2A2A]/8 disabled:opacity-50"
                  >
                    {deletingReport ? "Deleting..." : "Delete Report & Photo"}
                  </button>
                </div>

                <p className="font-body text-body-md text-on-surface text-pretty">
                  {backendReport.summary}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-surface border border-[#C5A477]/45 p-3.5">
                    <span className="font-label text-mono-xs uppercase text-[#7A6448] block">
                      Resolution &amp; Blur
                    </span>
                    <span className="font-body text-label-md text-on-surface">
                      {backendReport.quality_metrics.width}x{backendReport.quality_metrics.height} · {backendReport.quality_metrics.blur_status} ({backendReport.quality_metrics.blur_score})
                      {typeof backendReport.quality_metrics.brisque_score === "number"
                        ? ` · BRISQUE ${backendReport.quality_metrics.brisque_score}`
                        : ""}
                    </span>
                  </div>
                  <div className="rounded-xl bg-surface border border-[#C5A477]/45 p-3.5">
                    <span className="font-label text-mono-xs uppercase text-[#7A6448] block">
                      Lighting &amp; White Balance
                    </span>
                    <span className="font-body text-label-md text-on-surface">
                      {backendReport.quality_metrics.lighting_status} · {backendReport.quality_metrics.white_balance_status}
                    </span>
                  </div>
                  {backendReport.colorimetry_cielab &&
                    typeof backendReport.colorimetry_cielab.ita_tone_band === "string" && (
                      <div className="rounded-xl bg-surface border border-[#C5A477]/45 p-3.5">
                        <span className="font-label text-mono-xs uppercase text-[#7A6448] block">
                          CIELAB Skin Tone Telemetry
                        </span>
                        <span className="font-body text-label-md text-on-surface">
                          {backendReport.colorimetry_cielab.ita_tone_band} (ITA {String(backendReport.colorimetry_cielab.ita_angle_deg)}°)
                        </span>
                      </div>
                    )}
                  <div className="rounded-xl bg-surface border border-[#C5A477]/45 p-3.5">
                    <span className="font-label text-mono-xs uppercase text-[#7A6448] block">
                      {backendReport.domain === "hair" ? "Density Eligibility" : "Facial Regions"}
                    </span>
                    <span className="font-body text-label-md text-on-surface">
                      {backendReport.domain === "hair"
                        ? backendReport.density_allowed
                          ? "Macro scalp eligible"
                          : "Disabled (non-closeup)"
                        : backendReport.face_regions?.detected
                          ? "Anatomical zones mapped"
                          : "Unmapped"}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {backendReport.module_outputs.map((mod) => (
                    <div
                      key={mod.module_id}
                      className="rounded-xl bg-surface p-3.5 border border-[#C5A477]/40 flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-body text-[13px] font-medium text-on-surface">
                          {mod.architecture}
                        </span>
                        <span className="font-label text-[9.5px] uppercase px-2 py-0.5 rounded-full bg-[#EDE5D8] text-[#6E5634]">
                          {mod.model_status === "production_ready" ? "Ready" : "Training Req."}
                        </span>
                      </div>
                      <span className="font-body text-[12px] text-on-surface-variant">
                        {mod.note}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 6. Previous Analysis / History */}
            {(() => {
              const rawBackendRows = isHairMode ? backendHairHistory : backendSkinHistory;
              const extraBackendRows = rawBackendRows.filter(
                (row) => !visibleHistory.some((entry) => entry.id === row.analysis_record_id)
              );
              if (extraBackendRows.length === 0 && visibleHistory.length === 0) {
                return null;
              }
              return (
              <div className="rounded-2xl bg-surface-container-lowest border border-[#C5A477]/55 p-6 sm:p-8 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                    {isHairMode
                      ? "Previous Hair Analysis & Progress History"
                      : "Previous Skin Analysis History & Progress"}
                  </span>
                  {loadingBackendDetail && (
                    <span className="font-body text-xs text-on-surface-variant">
                      Loading report...
                    </span>
                  )}
                </div>

                {extraBackendRows.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {extraBackendRows.map((row) => {
                      const isCurrent = backendReport?.analysis_id === row.analysis_record_id;
                      return (
                        <button
                          key={row.id}
                          type="button"
                          onClick={() => void handleLoadHistoricalSkinReport(row.analysis_record_id)}
                          className={`rounded-xl border p-4 text-left cursor-pointer transition-colors ${
                            isCurrent
                              ? "border-primary bg-[#EDE5D8]/75"
                              : "border-[#C5A477]/50 bg-surface hover:border-[#C5A477]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 pb-1">
                            <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                              {row.title}
                            </span>
                            <span className="font-label text-mono-xs text-on-surface-variant">
                              {formatDisplayDate(row.created_at)}
                            </span>
                          </div>
                          <p className="font-body text-body-md text-on-surface line-clamp-2">
                            {row.summary}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}

                {visibleHistory.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 [perspective:1400px]">
                    {visibleHistory.map((entry) => (
                      <Interactive3DCard
                        key={entry.id}
                        tone="light"
                        intensity="standard"
                        className={`rounded-xl border shadow-[0_14px_32px_-14px_rgba(145,121,88,0.20)] ${
                          activeResult?.id === entry.id
                            ? "border-primary bg-[#EDE5D8]/75"
                            : "border-[#C5A477]/50 bg-surface hover:border-[#C5A477]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setBackendReport(null);
                            setOfficialPdfError("");
                            setActiveResult(entry);
                          }}
                          className="relative z-20 w-full text-left cursor-pointer p-4"
                        >
                          <div className="flex items-center justify-between gap-2 pb-1">
                            <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                              {entry.tier === "advanced"
                                ? "Advanced AI Analysis"
                                : "Basic AI Analysis"}
                            </span>
                            <span className="font-label text-mono-xs text-on-surface-variant">
                              {formatDisplayDate(entry.createdAt)}
                            </span>
                          </div>
                          <p className="font-body text-body-md text-on-surface line-clamp-2">
                            {entry.summary}
                          </p>
                        </button>
                      </Interactive3DCard>
                    ))}
                  </div>
                )}
              </div>
              );
            })()}
          </div>
        </section>
  );

  if (embedded) {
    return (
      <>
        {content}
        <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <LandingNavbar />
      <main className="flex-1 w-full">{content}</main>
      <Footer onOpenDialog={setDialog} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
