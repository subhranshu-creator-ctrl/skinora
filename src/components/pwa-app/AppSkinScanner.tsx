"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DownloadPdfButton } from "@/components/DownloadPdfButton";
import {
  SkinIntelligenceReport,
  type Phase1SkinReportPayload,
} from "@/components/SkinIntelligenceReport";
import {
  ANALYSIS_CATEGORIES,
  type AnalysisCategoryId,
  type AnalysisTierId,
} from "@/data/alba";
import {
  runBrowserQualityCheck,
  type BrowserQualityCheck,
} from "@/lib/browserVision";
import { downloadOfficialReportPdf } from "@/lib/pdfDownload";
import type { PublicUser, StoredAnalysis } from "@/lib/serverStore";

type JourneyStep =
  | "questionnaire"
  | "prep"
  | "capture"
  | "results"
  | "recommendations";

interface AppSkinScannerProps {
  user: PublicUser;
  mode: "onboarding" | "scan" | "edit-profile";
  onProfileUpdated: (updatedUser: PublicUser) => void;
  onAnalysisCompleted: (saved: StoredAnalysis, updatedUser: PublicUser) => void;
  onFinishJourney: () => void;
}

const SKIN_TYPE_CHOICES = [
  "Balanced",
  "Dry",
  "Oily",
  "Combination",
  "Sensitive",
] as const;

const SENSITIVITY_CHOICES = ["Low", "Moderate", "High / Reactive"] as const;

const ROUTINE_CHOICES = [
  "None",
  "Minimal (cleanser + moisturizer)",
  "Moderate (includes sunscreen)",
  "Active treatments (acids / retinoids)",
] as const;

const GOAL_CHOICES = [
  "Calm clarity & barrier balance",
  "Hydration & smooth texture",
  "Acne & pore refinement",
  "Tone evenness & brightness",
  "Healthy aging & fine-line care",
] as const;

const INGREDIENT_SENSITIVITY_CHOICES = [
  "Retinoids",
  "Salicylic Acid / BHAs",
  "Vitamin C",
  "Niacinamide",
  "Azelaic Acid",
  "Fragrance",
] as const;

export function AppSkinScanner({
  user,
  mode,
  onProfileUpdated,
  onAnalysisCompleted,
  onFinishJourney,
}: AppSkinScannerProps) {
  const initialStep: JourneyStep =
    mode === "onboarding" || mode === "edit-profile" ? "questionnaire" : "prep";
  const [step, setStep] = useState<JourneyStep>(initialStep);

  // Questionnaire state (Step 3)
  const [skinType, setSkinType] = useState(
    user.concerns?.skinType || "Balanced"
  );
  const [primaryGoal, setPrimaryGoal] = useState(
    user.concerns?.primaryGoal || GOAL_CHOICES[0]
  );
  const [sensitivity, setSensitivity] = useState(
    user.concerns?.sensitivity || "Low"
  );
  const [currentRoutine, setCurrentRoutine] = useState(
    user.concerns?.currentRoutine || ROUTINE_CHOICES[1]
  );
  const [selectedCategories, setSelectedCategories] = useState<AnalysisCategoryId[]>([
    "skin-condition",
  ]);
  const [ingredientSensitivities, setIngredientSensitivities] = useState<string[]>(
    user.concerns?.ingredientSensitivities ?? []
  );
  const [currentProducts, setCurrentProducts] = useState(
    user.concerns?.currentProducts || ""
  );
  const [productReactions, setProductReactions] = useState(
    user.concerns?.productReactions || ""
  );
  const [concernNotes, setConcernNotes] = useState(
    user.concerns?.notes || ""
  );
  const [savingQuestionnaire, setSavingQuestionnaire] = useState(false);
  const [questionnaireError, setQuestionnaireError] = useState("");

  // Capture & Scan state (Steps 4–6)
  const [tier, setTier] = useState<AnalysisTierId>(() =>
    user.unlimitedAccess || user.advancedCredits > 0 ? "advanced" : "basic"
  );
  const [cameraActive, setCameraActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [browserQuality, setBrowserQuality] =
    useState<BrowserQualityCheck | null>(null);
  const [imageConsent, setImageConsent] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [scanStageMessage, setScanStageMessage] = useState("");
  const [scanError, setScanError] = useState("");
  const [completedAnalysis, setCompletedAnalysis] =
    useState<StoredAnalysis | null>(null);

  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  const pdfLockRef = useRef(false);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const revokePreview = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopCameraStream();
      revokePreview();
    };
  }, [stopCameraStream, revokePreview]);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [cameraActive]);

  const stageFile = async (file: File) => {
    const extAllowed = /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!file.type.startsWith("image/") && !extAllowed) {
      setScanError("Please upload a valid JPG, PNG, or WebP photograph.");
      return;
    }
    stopCameraStream();
    revokePreview();
    idempotencyKeyRef.current = null;
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setPreviewUrl(url);
    setSelectedFile(file);
    setScanError("");
    setBrowserQuality(null);

    try {
      const q = await runBrowserQualityCheck(file, { domain: "skin" });
      setBrowserQuality(q);
    } catch {
      // Non-blocking fallback
    }
  };

  const handleOpenCamera = async () => {
    setScanError("");
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setScanError(
        "Front camera access is unavailable in this browser. Please upload a photo from your gallery instead."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      revokePreview();
      setPreviewUrl(null);
      setSelectedFile(null);
      setCameraActive(true);
    } catch {
      setScanError(
        "Camera permission was blocked or unavailable. Allow camera access or choose a photo from your gallery."
      );
    }
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setScanError("Camera is still initializing. Please hold steady a moment.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.92)
    );
    if (!blob) return;
    const file = new File([blob], "skinbeauty4u-live-scan.jpg", {
      type: "image/jpeg",
    });
    await stageFile(file);
  };

  const handleSaveQuestionnaire = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    setSavingQuestionnaire(true);
    setQuestionnaireError("");

    try {
      const secondaryGoals = selectedCategories.map(
        (id) => ANALYSIS_CATEGORIES.find((c) => c.id === id)?.label || id
      );
      const res = await fetch("/api/auth/concerns", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          primaryGoal,
          skinType,
          sensitivity,
          currentRoutine,
          currentProducts: currentProducts.trim(),
          productReactions: productReactions.trim(),
          secondaryGoals,
          ingredientSensitivities,
          notes: concernNotes.trim(),
        }),
      });
      const data = (await res.json()) as { user?: PublicUser; error?: string };
      if (!res.ok || !data.user) {
        setQuestionnaireError(
          data.error || "Could not save your skin profile right now."
        );
        return;
      }
      onProfileUpdated(data.user);
      if (mode === "edit-profile") {
        onFinishJourney();
      } else {
        setStep("prep");
      }
    } catch {
      setQuestionnaireError("Network error while saving skin questionnaire.");
    } finally {
      setSavingQuestionnaire(false);
    }
  };

  const handleRunSkinAnalysis = async () => {
    if (!selectedFile) {
      setScanError("Capture or upload a clear front-facing photo first.");
      return;
    }
    if (!imageConsent) {
      setScanError("Please confirm photo processing consent before continuing.");
      return;
    }

    setAnalyzing(true);
    setScanError("");
    setScanStageMessage("Validating image sharpness, lighting, and framing...");

    try {
      const idempotencyKey =
        idempotencyKeyRef.current ??
        (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `sb4u-app-${Date.now()}`);
      idempotencyKeyRef.current = idempotencyKey;

      const formData = new FormData();
      formData.append("image", selectedFile);
      formData.append("tier", tier);
      formData.append("focus", "facial-skin");
      formData.append("categories", JSON.stringify(selectedCategories));
      formData.append("image_consent", "true");
      formData.append("retain_image", "true");
      if (browserQuality) {
        formData.append("quality_report_json", JSON.stringify(browserQuality));
      }
      formData.append(
        "skin_profile_json",
        JSON.stringify({
          skin_type: skinType,
          sensitivity,
          primary_goal: primaryGoal,
          current_routine: currentRoutine,
          current_products: currentProducts.trim(),
          product_reactions: productReactions.trim(),
          ingredient_sensitivities: ingredientSensitivities,
          notes: concernNotes.trim(),
        })
      );

      setScanStageMessage(
        "Mapping facial regions and analyzing 10 validated skin metrics..."
      );

      const res = await fetch("/api/analysis", {
        method: "POST",
        credentials: "same-origin",
        headers: { "x-idempotency-key": idempotencyKey },
        body: formData,
        signal:
          typeof AbortSignal !== "undefined" &&
          typeof AbortSignal.timeout === "function"
            ? AbortSignal.timeout(60_000)
            : undefined,
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        analysis?: StoredAnalysis;
        user?: PublicUser;
      };

      if (!res.ok || !data.analysis) {
        idempotencyKeyRef.current = null;
        setScanError(
          data.error ||
            "Skin analysis could not be completed for this photo. No credit was deducted."
        );
        return;
      }

      idempotencyKeyRef.current = null;
      const updatedUser = data.user ?? user;
      setCompletedAnalysis(data.analysis);
      onAnalysisCompleted(data.analysis, updatedUser);
      setStep("results");
    } catch {
      setScanError(
        "Connection interrupted during analysis. No credit was deducted — please retry."
      );
    } finally {
      setAnalyzing(false);
      setScanStageMessage("");
    }
  };

  const handleDownloadPdf = async () => {
    if (!completedAnalysis || pdfLockRef.current) return;
    pdfLockRef.current = true;
    setDownloadingPdf(true);
    setPdfFeedback("");
    try {
      await downloadOfficialReportPdf({
        reportId: completedAnalysis.id,
        domain: "skin",
        recoveryFile: selectedFile,
        recoverySnapshot: completedAnalysis,
      });
      setPdfFeedback("PDF report saved to your device downloads.");
    } catch (err) {
      setPdfFeedback(
        err instanceof Error ? err.message : "Could not download PDF right now."
      );
    } finally {
      pdfLockRef.current = false;
      setDownloadingPdf(false);
    }
  };

  const phaseLabel =
    step === "questionnaire"
      ? "Step 03 · Skin Questionnaire"
      : step === "prep"
        ? "Step 04 · Scan Preparation"
        : step === "capture"
          ? "Step 05 · Face Capture"
          : step === "results"
            ? "Step 06 · Skin Assessment"
            : "Step 07 · Personalized Routine";

  const advReport = (completedAnalysis?.advancedReport ??
    null) as Phase1SkinReportPayload | null;
  const amSteps = advReport?.recommendations?.morning_steps ?? [];
  const pmSteps = advReport?.recommendations?.evening_steps ?? [];

  return (
    <div className="flex flex-col gap-5">
      {/* Compact Step Progress Bar */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] px-4 py-3">
        <span className="font-label text-[10.5px] uppercase tracking-[0.14em] text-[#0F3D2E]">
          {phaseLabel}
        </span>
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {(["questionnaire", "prep", "capture", "results", "recommendations"] as const).map(
            (s) => (
              <span
                key={s}
                className={`h-1.5 rounded-full transition-all ${
                  step === s
                    ? "w-5 bg-[#27211C]"
                    : "w-2 bg-[#DED6C6]"
                }`}
              />
            )
          )}
        </div>
      </div>

      {/* STEP 3: INTERACTIVE SKIN QUESTIONNAIRE */}
      {step === "questionnaire" && (
        <form
          data-testid="app-questionnaire-form"
          onSubmit={handleSaveQuestionnaire}
          className="rounded-3xl border border-[#DFD1B4] bg-[#FFFFFF] p-5 sm:p-6 flex flex-col gap-5"
        >
          <div>
            <h2 className="font-display text-[26px] text-[#27211C] leading-tight">
              Tell Us About Your Skin
            </h2>
            <p className="font-body text-[13.5px] text-[#5D584F] mt-1">
              Your answers personalize Gemini observations, ingredient caution alerts, and AM/PM recommendations.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448]">
              Skin Type
            </span>
            <div className="flex flex-wrap gap-2">
              {SKIN_TYPE_CHOICES.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  onClick={() => setSkinType(choice)}
                  className={`cursor-pointer rounded-full px-4 py-2 font-body text-[13px] border transition-colors ${
                    skinType === choice
                      ? "bg-[#27211C] text-[#FAF8F2] border-[#27211C]"
                      : "bg-[#FAF8F2] text-[#27211C] border-[#D8D0BE]"
                  }`}
                >
                  {choice}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448]">
              Main Skin Concerns
            </span>
            <div className="flex flex-wrap gap-2">
              {ANALYSIS_CATEGORIES.filter((c) => c.id !== "hair-and-scalp").map(
                (cat) => {
                  const active = selectedCategories.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() =>
                        setSelectedCategories((prev) =>
                          prev.includes(cat.id)
                            ? prev.length > 1
                              ? prev.filter((i) => i !== cat.id)
                              : prev
                            : [...prev, cat.id]
                        )
                      }
                      className={`cursor-pointer rounded-full px-3.5 py-1.5 font-body text-[12.5px] border transition-colors ${
                        active
                          ? "bg-[#0F3D2E] text-[#FAF8F2] border-[#0F3D2E]"
                          : "bg-[#FAF8F2] text-[#27211C] border-[#D8D0BE]"
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="app-sensitivity" className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                Skin Sensitivity
              </label>
              <select
                id="app-sensitivity"
                value={sensitivity}
                onChange={(e) => setSensitivity(e.target.value)}
                className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
              >
                {SENSITIVITY_CHOICES.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="app-routine-level" className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                Current Routine
              </label>
              <select
                id="app-routine-level"
                value={currentRoutine}
                onChange={(e) => setCurrentRoutine(e.target.value)}
                className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
              >
                {ROUTINE_CHOICES.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="app-goal" className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448]">
              Primary Skincare Goal
            </label>
            <select
              id="app-goal"
              value={primaryGoal}
              onChange={(e) => setPrimaryGoal(e.target.value)}
              className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
            >
              {GOAL_CHOICES.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-2">
            <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448]">
              Ingredient Sensitivities (Optional)
            </span>
            <div className="flex flex-wrap gap-2">
              {INGREDIENT_SENSITIVITY_CHOICES.map((ing) => {
                const picked = ingredientSensitivities.includes(ing);
                return (
                  <button
                    key={ing}
                    type="button"
                    onClick={() =>
                      setIngredientSensitivities((prev) =>
                        prev.includes(ing)
                          ? prev.filter((x) => x !== ing)
                          : [...prev, ing]
                      )
                    }
                    className={`cursor-pointer rounded-full px-3 py-1 font-body text-[12px] border ${
                      picked
                        ? "bg-[#7D2B2B] text-[#FAF8F2] border-[#7D2B2B]"
                        : "bg-[#FAF8F2] text-[#4D4840] border-[#D8D0BE]"
                    }`}
                  >
                    {ing}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="app-current-products" className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                Current Products (Optional)
              </label>
              <input
                id="app-current-products"
                type="text"
                value={currentProducts}
                onChange={(e) => setCurrentProducts(e.target.value)}
                placeholder="e.g., Gel cleanser, Retinol, SPF 50"
                className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="app-product-reactions" className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                Past Reactions (Optional)
              </label>
              <input
                id="app-product-reactions"
                type="text"
                value={productReactions}
                onChange={(e) => setProductReactions(e.target.value)}
                placeholder="e.g., Stinging with strong Vitamin C"
                className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="app-notes" className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448]">
              Additional Context (Optional)
            </label>
            <textarea
              id="app-notes"
              rows={2}
              value={concernNotes}
              onChange={(e) => setConcernNotes(e.target.value)}
              placeholder="Recent reactions, climate dryness, or routine goals..."
              className="rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-3.5 py-2.5 font-body text-[13.5px] text-[#27211C]"
            />
          </div>

          {questionnaireError && (
            <p className="rounded-xl border border-[#E8C5BF] bg-[#FBECEA] px-3.5 py-2 font-body text-[13px] text-[#8E352B]">
              {questionnaireError}
            </p>
          )}

          <button
            type="submit"
            disabled={savingQuestionnaire}
            className="cursor-pointer w-full rounded-full bg-[#27211C] text-[#FAF8F2] py-3 font-body text-[14px] font-medium hover:bg-[#3A312A] disabled:opacity-60"
          >
            {savingQuestionnaire
              ? "Saving Skin Profile..."
              : mode === "edit-profile"
                ? "Save Skin Profile"
                : "Save & Prepare Face Scan"}
          </button>
        </form>
      )}

      {/* STEP 4: FACE SCAN PREPARATION */}
      {step === "prep" && (
        <section
          data-testid="app-scan-prep"
          className="rounded-3xl border border-[#DFD1B4] bg-[#FFFFFF] p-5 sm:p-6 flex flex-col gap-5"
        >
          <div>
            <h2 className="font-display text-[26px] text-[#27211C] leading-tight">
              Prepare for an Accurate Scan
            </h2>
            <p className="font-body text-[13.5px] text-[#5D584F] mt-1">
              Blurry, backlit, or filtered images automatically withhold metrics rather than guessing. Follow these four quick checks:
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              {
                title: "Even Daylight",
                desc: "Face a bright window directly so both cheeks receive balanced front light.",
              },
              {
                title: "Eye-Level Framing",
                desc: "Hold camera 25–40 cm away keeping forehead, nose, cheeks, and chin centered.",
              },
              {
                title: "No Filters or Glasses",
                desc: "Remove sunglasses and disable camera smoothing filters for sharp pore/texture reading.",
              },
              {
                title: "Live Quality Gate",
                desc: "We check focus sharpness, exposure, shadows, and white balance before deducting any credit.",
              },
            ].map((tip) => (
              <div
                key={tip.title}
                className="rounded-2xl border border-[#E4DFD4] bg-[#FAF8F2] p-4 flex flex-col gap-1"
              >
                <p className="font-body text-[13.5px] font-medium text-[#27211C]">
                  {tip.title}
                </p>
                <p className="font-body text-[12.5px] text-[#5D584F] leading-snug">
                  {tip.desc}
                </p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setStep("questionnaire")}
              className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FFFFFF] px-4 py-2.5 font-body text-[13px] text-[#27211C]"
            >
              ← Edit Questionnaire
            </button>
            <button
              type="button"
              data-testid="app-goto-capture-btn"
              onClick={() => setStep("capture")}
              className="cursor-pointer flex-1 rounded-full bg-[#27211C] text-[#FAF8F2] py-3 px-5 font-body text-[14px] font-medium hover:bg-[#3A312A]"
            >
              Continue to Camera / Upload
            </button>
          </div>
        </section>
      )}

      {/* STEP 5: CAMERA CAPTURE OR GALLERY UPLOAD */}
      {step === "capture" && (
        <section
          data-testid="app-face-capture"
          className="rounded-3xl border border-[#DFD1B4] bg-[#FFFFFF] p-5 sm:p-6 flex flex-col gap-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-[25px] text-[#27211C] leading-tight">
                Capture or Upload Face Photo
              </h2>
              <p className="font-body text-[12.5px] text-[#5D584F]">
                Original aspect ratio and full resolution preserved for AI inspection.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep("prep")}
              className="cursor-pointer font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448]"
            >
              Prep Tips
            </button>
          </div>

          {/* Tier Selection */}
          <div className="grid grid-cols-2 gap-2.5">
            {(["basic", "advanced"] as const).map((t) => {
              const credits =
                t === "advanced" ? user.advancedCredits : user.basicCredits;
              const selected = tier === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTier(t)}
                  className={`cursor-pointer rounded-2xl border p-3 text-left transition-colors ${
                    selected
                      ? "border-[#27211C] bg-[#FAF8F2]"
                      : "border-[#E4DFD4] bg-[#FFFFFF]"
                  }`}
                >
                  <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#7A6448] block">
                    {t === "advanced" ? "Advanced AI" : "Basic AI"}
                  </span>
                  <span className="font-body text-[13px] font-medium text-[#27211C]">
                    {user.unlimitedAccess ? "Unlimited" : `${credits} credits left`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Preview / Camera Viewport */}
          <div className="relative w-full min-h-[280px] rounded-2xl border border-[#E4DFD4] bg-[#FAF8F2] overflow-hidden flex items-center justify-center">
            {cameraActive ? (
              <div className="relative w-full flex flex-col items-center">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full max-h-[360px] object-contain bg-[#1B1916]"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                >
                  <div className="w-[175px] h-[230px] rounded-[50%] border-2 border-dashed border-[#DFD1B4]/85" />
                </div>
              </div>
            ) : previewUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={previewUrl}
                alt="Uploaded skin scan preview"
                className="w-full max-h-[380px] object-contain object-center"
              />
            ) : (
              <div className="p-6 text-center flex flex-col items-center gap-2">
                <p className="font-body text-[14px] text-[#27211C] font-medium">
                  No photograph selected yet
                </p>
                <p className="font-body text-[12.5px] text-[#5D584F] max-w-[34ch]">
                  Open your front camera or choose a clear daylight selfie from your gallery.
                </p>
              </div>
            )}
          </div>

          {/* Camera / Upload Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            {cameraActive ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleCaptureFrame()}
                  className="cursor-pointer flex-1 rounded-full bg-[#0F3D2E] text-[#FAF8F2] py-2.5 px-5 font-body text-[13.5px] font-medium"
                >
                  Capture Photo
                </button>
                <button
                  type="button"
                  onClick={stopCameraStream}
                  className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FFFFFF] py-2.5 px-4 font-body text-[13px] text-[#27211C]"
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handleOpenCamera()}
                  className="cursor-pointer flex-1 rounded-full bg-[#27211C] text-[#FAF8F2] py-2.5 px-4 font-body text-[13.5px] font-medium"
                >
                  {previewUrl ? "Retake with Camera" : "Open Front Camera"}
                </button>
                <label className="cursor-pointer flex-1 text-center rounded-full border border-[#C5A477] bg-[#FAF8F2] text-[#27211C] py-2.5 px-4 font-body text-[13.5px] font-medium">
                  {previewUrl ? "Choose Another Photo" : "Upload Photo"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void stageFile(f);
                      e.target.value = "";
                    }}
                    className="sr-only"
                  />
                </label>
              </>
            )}
          </div>

          {/* Pre-flight Browser Quality Telemetry */}
          {browserQuality && (
            <div className="rounded-xl border border-[#E4DFD4] bg-[#FAF8F2] p-3 flex flex-col gap-1">
              <div className="flex items-center justify-between text-[12px] font-body">
                <span className="font-medium text-[#27211C]">
                  Pre-Scan Check ({browserQuality.width}×{browserQuality.height})
                </span>
                <span className="text-[#0F3D2E]">
                  {browserQuality.blurStatus} · {browserQuality.lightingStatus.replace("_", " ")}
                </span>
              </div>
              {browserQuality.warnings.length > 0 && (
                <p className="font-body text-[12px] text-[#8E2A2A]">
                  {browserQuality.warnings[0]}
                </p>
              )}
            </div>
          )}

          {/* Explicit Privacy & Consent */}
          <label className="flex items-start gap-2.5 rounded-xl border border-[#E4DFD4] bg-[#FAF8F2] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={imageConsent}
              onChange={(e) => setImageConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#27211C]"
            />
            <span className="font-body text-[12px] text-[#5D584F] leading-snug">
              I consent to private Skinbeauty4u AI cosmetic processing. Photographs are isolated to your account and never cached publicly or shared.
            </span>
          </label>

          {scanError && (
            <div
              role="alert"
              className="rounded-xl border border-[#E8C5BF] bg-[#FBECEA] px-3.5 py-2.5 font-body text-[13px] text-[#8E352B]"
            >
              {scanError}
            </div>
          )}

          {analyzing && (
            <div
              role="status"
              className="rounded-2xl border border-[#C5A477]/65 bg-[#FAF8F2] p-4 flex items-center gap-3"
            >
              <span className="h-4 w-4 rounded-full border-2 border-[#27211C] border-t-transparent animate-spin shrink-0" />
              <p className="font-body text-[13px] text-[#27211C]">
                {scanStageMessage || "Analyzing your photograph..."}
              </p>
            </div>
          )}

          <button
            type="button"
            disabled={analyzing || !selectedFile}
            data-testid="app-run-analysis-btn"
            onClick={() => void handleRunSkinAnalysis()}
            className="cursor-pointer w-full rounded-full bg-[#0F3D2E] text-[#FAF8F2] py-3.5 px-6 font-body text-[14.5px] font-medium hover:bg-[#174F3D] disabled:opacity-50"
          >
            {analyzing ? "Analyzing Skin Metrics..." : "Analyze My Skin"}
          </button>
        </section>
      )}

      {/* STEP 6: ACTUAL AI ANALYSIS RESULTS */}
      {step === "results" && completedAnalysis && (
        <section
          data-testid="app-analysis-results"
          className="flex flex-col gap-4"
        >
          <div className="rounded-2xl border border-[#B8D0C3] bg-[#EAF2EE] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <span className="font-body text-[13px] text-[#0F3D2E] font-medium">
              Your {completedAnalysis.tier.toUpperCase()} AI Skin Report is saved.
            </span>
            <div className="flex items-center gap-2">
              {completedAnalysis.tier === "advanced" && (
                <DownloadPdfButton
                  loading={downloadingPdf}
                  label="Download PDF"
                  onClick={() => void handleDownloadPdf()}
                />
              )}
              <button
                type="button"
                onClick={() => setStep("recommendations")}
                className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] px-4 py-1.5 font-body text-[12.5px] font-medium"
              >
                View Personalized Routine →
              </button>
            </div>
          </div>

          {pdfFeedback && (
            <p className="font-body text-[12.5px] text-[#0F3D2E]">
              {pdfFeedback}
            </p>
          )}

          {advReport ? (
            <SkinIntelligenceReport
              report={{
                ...advReport,
                analysis_id: completedAnalysis.id,
                tier: completedAnalysis.tier,
                created_at: completedAnalysis.createdAt,
                report_verification_meta: completedAnalysis.reportVerification
                  ? {
                      reportId: completedAnalysis.reportVerification.reportId,
                      analysisId: completedAnalysis.reportVerification.analysisId,
                      customerName: completedAnalysis.reportVerification.customerName,
                      engineName: completedAnalysis.reportVerification.engineName,
                    }
                  : null,
              }}
              isFounder={Boolean(user.unlimitedAccess)}
              photoPreviewUrl={previewUrl}
            />
          ) : (
            <div className="rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-5">
              <p className="font-body text-[14px] text-[#27211C]">
                {completedAnalysis.summary}
              </p>
            </div>
          )}
        </section>
      )}

      {/* STEP 7: PERSONALIZED SKIN RECOMMENDATIONS */}
      {step === "recommendations" && completedAnalysis && (
        <section
          data-testid="app-recommendations-step"
          className="rounded-3xl border border-[#DFD1B4] bg-[#FFFFFF] p-5 sm:p-6 flex flex-col gap-5"
        >
          <div>
            <h2 className="font-display text-[26px] text-[#27211C]">
              Your Personalized Care Plan
            </h2>
            <p className="font-body text-[13.5px] text-[#5D584F] mt-1">
              Built from your skin questionnaire ({skinType}, goal: {primaryGoal}) and completed AI skin assessment.
            </p>
          </div>

          {amSteps.length > 0 && (
            <div className="rounded-2xl border border-[#E4DFD4] bg-[#FAF8F2] p-4 flex flex-col gap-2.5">
              <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#0F3D2E]">
                Morning Routine
              </span>
              {amSteps.map((s) => (
                <div key={s.step_number} className="border-t border-[#EAE5DA] pt-2 first:border-0 first:pt-0">
                  <p className="font-body text-[13.5px] font-medium text-[#27211C]">
                    {s.step_number}. {s.step_name}
                  </p>
                  <p className="font-body text-[12.5px] text-[#5D584F]">
                    {s.why_recommended || s.what_it_does} · {s.how_to_use}
                  </p>
                </div>
              ))}
            </div>
          )}

          {pmSteps.length > 0 && (
            <div className="rounded-2xl border border-[#E4DFD4] bg-[#FAF8F2] p-4 flex flex-col gap-2.5">
              <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                Evening Routine
              </span>
              {pmSteps.map((s) => (
                <div key={s.step_number} className="border-t border-[#EAE5DA] pt-2 first:border-0 first:pt-0">
                  <p className="font-body text-[13.5px] font-medium text-[#27211C]">
                    {s.step_number}. {s.step_name}
                  </p>
                  <p className="font-body text-[12.5px] text-[#5D584F]">
                    {s.why_recommended || s.what_it_does} · {s.how_to_use}
                  </p>
                </div>
              ))}
            </div>
          )}

          {completedAnalysis.recommendedProductsNote && (
            <div className="rounded-2xl border border-[#D9E2DC] bg-[#FFFFFF] p-4">
              <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#0F3D2E]">
                Formulation Guidance
              </span>
              <p className="font-body text-[13px] text-[#4D4840] mt-1">
                {completedAnalysis.recommendedProductsNote}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setStep("results")}
              className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FFFFFF] px-4 py-2.5 font-body text-[13px] text-[#27211C]"
            >
              ← Back to Metrics
            </button>
            <button
              type="button"
              data-testid="app-finish-onboarding-btn"
              onClick={onFinishJourney}
              className="cursor-pointer flex-1 rounded-full bg-[#27211C] text-[#FAF8F2] py-3 px-6 font-body text-[14px] font-medium hover:bg-[#3A312A]"
            >
              Go to My App Dashboard
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
