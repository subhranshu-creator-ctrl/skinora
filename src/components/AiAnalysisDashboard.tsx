"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlbaModal } from "@/components/AlbaModal";
import { Footer } from "@/components/Footer";
import { ArrowForwardIcon } from "@/components/Icons";
import { Interactive3DCard } from "@/components/Interactive3DCard";
import { LandingNavbar } from "@/components/LandingNavbar";
import {
  AI_ANALYSIS_MODES,
  AI_PHOTO_GUIDELINES,
  ANALYSIS_CATEGORIES,
  type AlbaDialogState,
  type AnalysisCategoryId,
  type AnalysisFocusId,
  type AnalysisTierId,
} from "@/data/alba";
import type { PublicUser, StoredAnalysis } from "@/lib/serverStore";

interface AiAnalysisDashboardProps {
  initialUser: PublicUser;
  initialAnalyses: StoredAnalysis[];
  initialFocus?: "skin" | "hair";
}

type ScanStatus = "idle" | "camera" | "ready" | "scanning";
type WorkspaceMode = "skin" | "hair";
type HairFeatureId = "texture" | "density" | "scalp" | "hairline";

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

export function AiAnalysisDashboard({
  initialUser,
  initialAnalyses,
  initialFocus = "skin",
}: AiAnalysisDashboardProps) {
  const router = useRouter();
  const [dialog, setDialog] = useState<AlbaDialogState>(null);

  const [user, setUser] = useState<PublicUser>(initialUser);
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
  const [concernStatus, setConcernStatus] = useState("");
  const [savingConcerns, setSavingConcerns] = useState(false);

  // Photo Upload & Camera State
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const objectUrlRef = useRef<string | null>(null);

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
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [analysisError, setAnalysisError] = useState("");
  const [dragActive, setDragActive] = useState(false);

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
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        mode === "hair"
          ? "/ai-analysis/dashboard?focus=hair"
          : "/ai-analysis/dashboard?focus=skin"
      );
    }
  };

  const stagePhotoFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      setAnalysisError("Please choose a valid image file (JPG, PNG, or WebP).");
      return;
    }
    stopCameraStream();
    revokeObjectUrl();
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setPreviewUrl(url);
    setSelectedFile(file);
    setAnalysisError("");
    setStatus("ready");
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      stagePhotoFile(file);
    }
    event.target.value = "";
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      stagePhotoFile(file);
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
        stagePhotoFile(capturedFile);
      },
      "image/jpeg",
      0.9
    );
  };

  const handleRemovePhoto = () => {
    stopCameraStream();
    revokeObjectUrl();
    setPreviewUrl(null);
    setSelectedFile(null);
    setAnalysisError("");
    setStatus("idle");
  };

  const deriveFocusFromCategories = (): AnalysisFocusId => {
    const hasHair = selectedCategories.includes("hair-and-scalp");
    if (hasHair && selectedCategories.length === 1) return "hair-and-scalp";
    if (hasHair) return "skin-and-hair";
    return "facial-skin";
  };

  const handleAnalyseSkin = async () => {
    setAnalysisError("");
    if (!selectedFile) {
      setAnalysisError("Please upload or take a photo before running analysis.");
      return;
    }

    const tierCredits =
      analysisTier === "advanced" ? user.advancedCredits : user.basicCredits;
    if (tierCredits <= 0) {
      setAnalysisError(
        `Your Free plan ${analysisTier === "advanced" ? "Advanced AI Analysis" : "Basic AI Analysis"} credit is exhausted. Please upgrade on Pricing.`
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

    setStatus("scanning");
    try {
      const formData = new FormData();
      formData.append("image", selectedFile);
      formData.append("tier", analysisTier);
      formData.append("focus", focusToSend);
      formData.append("categories", JSON.stringify(categoryLabels));

      const res = await fetch("/api/analysis", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });

      const data = (await res.json()) as {
        error?: string;
        analysis?: StoredAnalysis;
        user?: PublicUser;
        quota?: { basicCredits: number; advancedCredits: number };
      };

      if (res.status === 401) {
        router.push(
          `/signin?next=${encodeURIComponent(
            workspaceMode === "hair"
              ? "/ai-analysis/dashboard?focus=hair"
              : "/ai-analysis/dashboard"
          )}`
        );
        return;
      }

      if (data.quota) {
        setUser((prev) => ({
          ...prev,
          basicCredits: data.quota!.basicCredits,
          advancedCredits: data.quota!.advancedCredits,
        }));
      }

      if (!res.ok || !data.analysis) {
        setAnalysisError(
          data.error ??
            "The analysis service could not process your photo right now. No credit was used."
        );
        setStatus("ready");
        return;
      }

      if (data.user) {
        setUser(data.user);
      }
      setAnalyses((prev) => [data.analysis!, ...prev]);
      setActiveResult(data.analysis);
      setStatus("ready");
    } catch {
      setAnalysisError(
        "Network error while contacting the analysis service. No credit was deducted."
      );
      setStatus("ready");
    }
  };

  const selectedTierCredits =
    analysisTier === "advanced" ? user.advancedCredits : user.basicCredits;
  const allQuotaExhausted =
    user.basicCredits <= 0 && user.advancedCredits <= 0;
  const activeModeMeta =
    AI_ANALYSIS_MODES.find((m) => m.id === analysisTier) ??
    AI_ANALYSIS_MODES[0];
  const isHairMode = workspaceMode === "hair";
  const visibleHistory = analyses.filter((entry) =>
    isHairMode
      ? entry.focus === "hair-and-scalp" || entry.focus === "skin-and-hair"
      : entry.focus !== "hair-and-scalp"
  );

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <LandingNavbar />

      <main className="flex-1 w-full">
        <section
          aria-label={isHairMode ? "Hair Analysis Workspace" : "Skin Analysis Workspace"}
          className="w-full bg-surface text-on-surface py-10 sm:py-14 lg:py-16"
        >
          <div className="w-full max-w-[1360px] mx-auto px-4 sm:px-6 md:px-10 lg:px-14 flex flex-col gap-8">
            {/* A. HEADER */}
            <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-outline-variant/60">
              <div className="flex flex-col gap-3">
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
                    <span className="font-body text-label-md font-medium text-on-surface">
                      {user.name}
                    </span>
                    <span className="font-label text-mono-xs text-on-surface-variant">
                      Free Plan · {user.basicCredits} Basic ·{" "}
                      {user.advancedCredits} Advanced left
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

                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="btn-3d-tactile cursor-pointer rounded-full border border-outline-variant px-4 py-2.5 font-body text-label-md text-on-surface hover:bg-surface-container hover:border-primary"
                >
                  Sign Out
                </button>
              </div>
            </header>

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

                  <div className="md:col-span-2 flex flex-col gap-1.5">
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

            {/* Quota Exhausted Upgrade Banner */}
            {(selectedTierCredits <= 0 || allQuotaExhausted) && (
              <div
                role="status"
                className="rounded-2xl border border-[#C5A477] bg-[#D8C2A0]/65 text-[#292721] p-6 flex flex-col md:flex-row md:items-center justify-between gap-5"
              >
                <div className="flex flex-col gap-1 max-w-[58ch]">
                  <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#6E5634]">
                    {allQuotaExhausted
                      ? "Free Plan Credits Used"
                      : `${activeModeMeta.label} Credit Used`}
                  </span>
                  <p className="font-body text-body-md text-[#292721]">
                    {allQuotaExhausted
                      ? "You have used both free analyses (1 Basic & 1 Advanced). Upgrade your plan for additional monthly scans."
                      : `Your 1 free ${activeModeMeta.label} credit is used. Switch tiers if you have credits left, or upgrade your plan.`}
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
                    className={`relative z-20 w-full aspect-[4/3] rounded-xl overflow-hidden border-2 border-dashed transition-colors flex items-center justify-center ${
                      dragActive
                        ? "border-[#B89566] bg-[#EDE5D8]/70"
                        : previewUrl || status === "camera"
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
                          className="w-full h-full object-cover scale-x-[-1]"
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
                          className="w-full h-full object-cover"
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
                  <div className="relative z-20 flex flex-col gap-1">
                    <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                      Analysis Options
                    </span>
                    <h2 className="font-display text-headline-md text-on-surface">
                      Select What to Analyse
                    </h2>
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
                              {credits} left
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

                  {/* D. ANALYSIS ACTION */}
                  <div className="relative z-20 pt-2 flex flex-col gap-3">
                    <button
                      type="button"
                      disabled={
                        status === "scanning" ||
                        !selectedFile ||
                        selectedTierCredits <= 0
                      }
                      onClick={() => void handleAnalyseSkin()}
                      className="btn-3d-tactile w-full cursor-pointer inline-flex items-center justify-center gap-2.5 rounded-full bg-primary text-on-primary px-8 py-4 font-body text-label-md font-medium hover:bg-secondary disabled:opacity-45 disabled:cursor-not-allowed group"
                    >
                      <span>
                        {status === "scanning"
                          ? "Analysing Your Photo..."
                          : selectedTierCredits <= 0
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
                        {isHairMode
                          ? "Evaluating visible hair & scalp characteristics..."
                          : "Evaluating visible skin & hair characteristics..."}
                      </p>
                    )}

                    {analysisError && (
                      <p
                        role="alert"
                        className="rounded-xl border border-[#8E2A2A]/30 bg-[#8E2A2A]/8 px-4 py-3 font-body text-body-md text-[#8E2A2A]"
                      >
                        {analysisError}
                      </p>
                    )}
                  </div>
                </Interactive3DCard>
              </div>
            </div>

            {/* E. ANALYSIS RESULTS */}
            <Interactive3DCard
              tone="light"
              intensity="subtle"
              className="rounded-2xl bg-surface-container-lowest border border-[#C5A477]/65 shadow-[0_20px_48px_-18px_rgba(145,121,88,0.20)] p-6 sm:p-8 lg:p-10"
            >
              <div
                aria-live="polite"
                className="relative z-20 flex flex-col gap-7"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-outline-variant/60">
                  <div className="flex flex-col gap-1">
                    <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                      {isHairMode ? "Hair & Scalp Analysis Results" : "Analysis Results"}
                    </span>
                    <h2 className="font-display text-headline-md text-on-surface">
                      {activeResult
                        ? `${activeResult.tier === "advanced" ? "Advanced" : "Basic"} ${isHairMode ? "Hair & Scalp Visual Estimate" : "Skin & Hair Assessment"}`
                        : isHairMode
                          ? "Your Hair Results Will Appear Here"
                          : "Your Results Will Appear Here"}
                    </h2>
                  </div>

                  {activeResult && (
                    <div className="flex flex-wrap items-center gap-2">
                      {isHairMode && (
                        <span className="font-label text-mono-xs uppercase px-3 py-1 rounded-full bg-surface border border-[#C5A477]/55 text-[#7A6448]">
                          Visual Estimate · Not a Diagnosis
                        </span>
                      )}
                      <span className="font-label text-mono-xs uppercase px-3.5 py-1 rounded-full bg-[#EDE5D8] border border-[#C5A477]/60 text-on-surface">
                        {new Date(activeResult.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  )}
                </div>

                {activeResult ? (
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
                )}
              </div>
            </Interactive3DCard>

            {/* 6. Previous Analysis / History */}
            {visibleHistory.length > 0 && (
              <div className="rounded-2xl bg-surface-container-lowest border border-[#C5A477]/55 p-6 sm:p-8 flex flex-col gap-4">
                <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                  {isHairMode
                    ? "Previous Hair Analysis & Progress History"
                    : "Previous Analysis History"}
                </span>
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
                        onClick={() => setActiveResult(entry)}
                        className="relative z-20 w-full text-left cursor-pointer p-4"
                      >
                        <div className="flex items-center justify-between gap-2 pb-1">
                          <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                            {entry.tier === "advanced"
                              ? "Advanced AI Analysis"
                              : "Basic AI Analysis"}
                          </span>
                          <span className="font-label text-mono-xs text-on-surface-variant">
                            {new Date(entry.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="font-body text-body-md text-on-surface line-clamp-2">
                          {entry.summary}
                        </p>
                      </button>
                    </Interactive3DCard>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      <Footer onOpenDialog={setDialog} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
