"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  IconAlertTriangle,
  IconCheckCircle,
  IconGrid,
  IconImage,
  IconRefreshCw,
  IconX,
} from "@/components/pwa-app/GlowIcons";
import type { AnalysisTierId } from "@/data/glowai4u";
import type { GlowScreenId } from "@/lib/appSections";
import {
  prepareImageForUpload,
  runBrowserQualityCheck,
  type BrowserQualityCheck,
} from "@/lib/browserVision";
import type { PublicUser, StoredAnalysis } from "@/lib/serverStore";

interface GlowScannerFlowProps {
  screen: GlowScreenId;
  user: PublicUser;
  onNavigate: (screen: GlowScreenId) => void;
  onAnalysisCompleted: (saved: StoredAnalysis, updatedUser: PublicUser) => void;
  onToast: (message: string) => void;
}

export function GlowScannerFlow({
  screen,
  user,
  onNavigate,
  onAnalysisCompleted,
  onToast,
}: GlowScannerFlowProps) {
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraPermissionError, setCameraPermissionError] = useState("");
  const [showGrid, setShowGrid] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [browserQuality, setBrowserQuality] = useState<BrowserQualityCheck | null>(null);
  const [liveLightLabel, setLiveLightLabel] = useState<"Good lighting" | "Low light" | "Bright glare" | "Ready">("Ready");
  const [tier, setTier] = useState<AnalysisTierId>(() =>
    user.unlimitedAccess || user.advancedCredits > 0 ? "advanced" : "basic"
  );

  // Screen 12 live loading stages & failure handling
  const [loadingStage, setLoadingStage] = useState<1 | 2 | 3>(1);
  const [loadingMessage, setLoadingMessage] = useState("Validating photo & lighting clarity");
  const [loadingError, setLoadingError] = useState<string | null>(null);
  const [quotaBlocked, setQuotaBlocked] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const clearPreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      clearPreview();
    };
  }, [clearPreview, stopCamera]);

  const startCameraStream = useCallback(
    async (mode: "user" | "environment") => {
      setCameraPermissionError("");
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        setCameraPermissionError(
          "Live camera is unavailable in this browser. Choose Gallery below to upload a clear face photo."
        );
        return;
      }

      stopCamera();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);
        setLiveLightLabel("Good lighting");
      } catch {
        setCameraPermissionError(
          "Camera permission was blocked or no camera detected. You can upload any face photograph via Gallery."
        );
      }
    },
    [stopCamera]
  );

  // Sample video frame luminance periodically on Screen 11 when live camera runs
  useEffect(() => {
    if (screen !== 11 || !cameraActive) return;
    const interval = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || !video.videoWidth || !video.videoHeight) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 48;
        canvas.height = 48;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, 48, 48);
        const data = ctx.getImageData(0, 0, 48, 48).data;
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) {
          sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        }
        const avg = sum / (48 * 48);
        if (avg < 52) setLiveLightLabel("Low light");
        else if (avg > 218) setLiveLightLabel("Bright glare");
        else setLiveLightLabel("Good lighting");
      } catch {
        // Ignore transient canvas sampling failure
      }
    }, 1200);
    return () => window.clearInterval(interval);
  }, [cameraActive, screen]);

  const executeAnalysis = useCallback(
    async (fileToAnalyze: File, qualityOverride?: BrowserQualityCheck | null) => {
      if (analyzing) return;
      setAnalyzing(true);
      setLoadingError(null);
      setQuotaBlocked(false);
      setLoadingStage(1);
      setLoadingMessage("Checking image lighting, resolution & focus");
      onNavigate(12);

      const idempotencyKey =
        idempotencyKeyRef.current ??
        (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `scan-${tier}-${Math.random().toString(16).slice(2)}`);
      idempotencyKeyRef.current = idempotencyKey;

      try {
        const uploadFile = await prepareImageForUpload(fileToAnalyze);
        const qualityReport = qualityOverride ?? browserQuality;

        setLoadingStage(2);
        setLoadingMessage("Mapping facial zones & evaluating 10 visible skin metrics");

        const formData = new FormData();
        formData.append("image", uploadFile);
        formData.append("tier", tier);
        formData.append("focus", "facial-skin");
        formData.append("idempotency_key", idempotencyKey);
        formData.append("image_consent", "true");
        formData.append("retain_image", "true");
        if (qualityReport) {
          formData.append("quality_report_json", JSON.stringify(qualityReport));
        }

        const c = user.concerns;
        formData.append(
          "skin_profile_json",
          JSON.stringify({
            primary_goal: c?.primaryGoal || "Personalised skin care",
            skin_type: c?.skinType || "Combination",
            age: c?.age,
            age_range: c?.age ? String(c.age) : c?.ageRange,
            skin_goals: c?.skinGoals,
            primary_concerns: c?.primaryConcerns,
            lifestyle: c?.lifestyle,
            sensitivity: c?.sensitivity,
            current_routine: c?.currentRoutine || c?.lifestyle?.routine,
            current_products: c?.currentProducts,
            ingredient_sensitivities: c?.ingredientSensitivities,
            product_reactions: c?.productReactions,
            notes: c?.notes || "",
          })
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

        setLoadingStage(3);
        setLoadingMessage("Finalising personalised routine & report ledger");

        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
          analysis?: StoredAnalysis;
          user?: PublicUser;
        };

        if (!res.ok || !data.analysis) {
          idempotencyKeyRef.current = null;
          if (res.status === 403 || data.code === "QUOTA_EXHAUSTED") {
            setQuotaBlocked(true);
          }
          setLoadingError(
            data.error ||
              "We could not complete your analysis right now. No credit was deducted."
          );
          return;
        }

        idempotencyKeyRef.current = null;
        stopCamera();
        onAnalysisCompleted(data.analysis, data.user ?? user);
        onNavigate(13);
      } catch (err) {
        idempotencyKeyRef.current = null;
        const timedOut = err instanceof Error && err.name === "TimeoutError";
        setLoadingError(
          timedOut
            ? "The AI analysis timed out after waiting cleanly. No credit was deducted — please tap Retry."
            : "Network or AI server error occurred. Your photo is preserved and no credit was deducted."
        );
      } finally {
        setAnalyzing(false);
      }
    },
    [analyzing, browserQuality, onAnalysisCompleted, onNavigate, stopCamera, tier, user]
  );

  const stageGalleryFile = async (file: File) => {
    const extAllowed = /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!file.type.startsWith("image/") && !extAllowed) {
      setCameraPermissionError("Please select a valid JPG, PNG, or WebP photograph.");
      return;
    }
    stopCamera();
    clearPreview();
    idempotencyKeyRef.current = null;
    const url = URL.createObjectURL(file);
    previewUrlRef.current = url;
    setPreviewUrl(url);
    setSelectedFile(file);

    try {
      const q = await runBrowserQualityCheck(file, { domain: "skin" });
      setBrowserQuality(q);
      setLiveLightLabel(
        q.lightingStatus?.toLowerCase().includes("dark")
          ? "Low light"
          : q.lightingStatus?.toLowerCase().includes("bright")
            ? "Bright glare"
            : "Good lighting"
      );
      if (!q.passed && q.warnings.length > 0) {
        setCameraPermissionError(q.warnings[0]);
      }
    } catch {
      setBrowserQuality(null);
    }
  };

  const handleCaptureAndAnalyse = async () => {
    if (selectedFile && !cameraActive) {
      await executeAnalysis(selectedFile, browserQuality);
      return;
    }

    if (cameraActive && videoRef.current && videoRef.current.videoWidth > 0) {
      const video = videoRef.current;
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
      const captured = new File([blob], "glowai4u-face-scan.jpg", {
        type: "image/jpeg",
      });
      await stageGalleryFile(captured);
      const q = await runBrowserQualityCheck(captured, { domain: "skin" }).catch(() => null);
      await executeAnalysis(captured, q);
      return;
    }

    // Open camera if not yet started
    await startCameraStream(facingMode);
  };

  /* SCREEN 11 — CAMERA & FACE SCANNER (ESPRESSO STUDIO + CHAMPAGNE GOLD RETICLE) */
  if (screen === 11) {
    const canSubmitReady = Boolean(selectedFile && !cameraActive) || cameraActive;
    const badgeTone =
      liveLightLabel === "Good lighting"
        ? "bg-[#437C63]/90 text-white"
        : liveLightLabel === "Ready"
          ? "bg-white/15 text-[#FAF7F1] border border-[#C5A477]/40"
          : "bg-[#B86A3A]/95 text-white";

    return (
      <section
        data-testid="glow-screen-11"
        className="flex flex-col justify-between min-h-full bg-[#1C1814] text-white px-5 py-6 relative overflow-hidden"
      >
        <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-[#29231D] to-black/85" />

        {/* Top controls */}
        <div className="relative z-10 flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Close camera"
            onClick={() => {
              stopCamera();
              onNavigate(13);
            }}
            className="cursor-pointer w-10 h-10 rounded-full bg-white/10 backdrop-blur border border-[#C5A477]/25 flex items-center justify-center"
          >
            <IconX />
          </button>

          <div
            className={`flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-full shadow ${badgeTone}`}
          >
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            <span>{liveLightLabel}</span>
          </div>

          <button
            type="button"
            aria-label="Toggle alignment grid"
            onClick={() => {
              setShowGrid((g) => !g);
              onToast(showGrid ? "Alignment grid hidden" : "Alignment grid visible");
            }}
            className="cursor-pointer w-10 h-10 rounded-full bg-white/10 backdrop-blur border border-[#C5A477]/25 flex items-center justify-center"
          >
            <IconGrid />
          </button>
        </div>

        {/* Tier Selector Pill */}
        <div className="relative z-10 flex items-center justify-center gap-2 mt-3">
          {(["basic", "advanced"] as const).map((t) => {
            const creditsLeft =
              user.unlimitedAccess
                ? "Unlimited"
                : t === "advanced"
                  ? `${user.advancedCredits} left`
                  : `${user.basicCredits} left`;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTier(t)}
                className={`cursor-pointer rounded-full px-3.5 py-1 text-[11px] font-semibold transition border ${
                  tier === t
                    ? "bg-[#C5A477] border-[#E6C896] text-[#1C1814]"
                    : "bg-white/10 border-white/15 text-white/85"
                }`}
              >
                {t === "advanced" ? "Advanced" : "Basic"} ({creditsLeft})
              </button>
            );
          })}
        </div>

        {/* Center Viewfinder */}
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center my-4">
          <div className="relative w-64 h-72 rounded-[140px] border-2 border-dashed border-[#DFCEA9]/80 glow-pulse-ring flex items-center justify-center overflow-hidden bg-black/35">
            {cameraActive ? (
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="w-full h-full object-cover"
              />
            ) : previewUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={previewUrl}
                alt="Staged face photograph"
                className="w-full h-full object-contain object-center"
              />
            ) : (
              <svg viewBox="0 0 200 240" className="w-52 h-60 opacity-50">
                <ellipse
                  cx="100"
                  cy="95"
                  rx="52"
                  ry="66"
                  fill="none"
                  stroke="#E6C896"
                  strokeWidth="1.5"
                />
                <path
                  d="M40 225 C45 178, 155 178, 160 225"
                  fill="none"
                  stroke="#E6C896"
                  strokeWidth="1.5"
                />
              </svg>
            )}

            {showGrid && (
              <>
                <div className="pointer-events-none absolute top-6 left-6 w-5 h-5 border-t-2 border-l-2 border-[#C5A477] rounded-tl-lg" />
                <div className="pointer-events-none absolute top-6 right-6 w-5 h-5 border-t-2 border-r-2 border-[#C5A477] rounded-tr-lg" />
                <div className="pointer-events-none absolute bottom-6 left-6 w-5 h-5 border-b-2 border-l-2 border-[#C5A477] rounded-bl-lg" />
                <div className="pointer-events-none absolute bottom-6 right-6 w-5 h-5 border-b-2 border-r-2 border-[#C5A477] rounded-br-lg" />
              </>
            )}
          </div>

          <p className="mt-4 text-xs text-white/85 font-medium text-center max-w-[280px]">
            {cameraActive
              ? "Center your face inside the oval · Tap shutter"
              : selectedFile
                ? "Photo ready · Tap shutter button to start AI analysis"
                : "Tap center button for camera, or upload via Gallery"}
          </p>

          {cameraPermissionError && (
            <p className="mt-2 max-w-[290px] rounded-xl bg-[#B86A3A]/25 border border-[#C5A477]/45 px-3 py-2 text-[11px] text-[#F3E2C1] text-center">
              {cameraPermissionError}
            </p>
          )}
        </div>

        {/* Hidden Gallery File Input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void stageGalleryFile(file);
            e.target.value = "";
          }}
        />

        {/* Bottom Shutter Controls */}
        <div className="relative z-10 flex items-center justify-around pt-2">
          <button
            type="button"
            data-testid="glow-scanner-gallery-btn"
            onClick={() => fileInputRef.current?.click()}
            className="cursor-pointer flex flex-col items-center gap-1 text-[11px] text-white/85"
          >
            <div className="w-11 h-11 rounded-2xl bg-white/10 border border-[#C5A477]/25 flex items-center justify-center">
              <IconImage />
            </div>
            <span>Gallery</span>
          </button>

          <button
            type="button"
            data-testid="glow-scanner-shutter-btn"
            aria-label={canSubmitReady ? "Capture and Analyse" : "Enable Camera"}
            onClick={() => void handleCaptureAndAnalyse()}
            className="cursor-pointer w-[74px] h-[74px] rounded-full border-4 border-[#DFCEA9]/85 p-1 active:scale-95 transition"
          >
            <div className="w-full h-full rounded-full bg-gradient-to-br from-[#D4B684] to-[#9E7B42] shadow-[0_12px_32px_-4px_rgba(197,164,119,0.55)]" />
          </button>

          <button
            type="button"
            data-testid="glow-scanner-flip-btn"
            onClick={() => {
              const nextMode = facingMode === "user" ? "environment" : "user";
              setFacingMode(nextMode);
              clearPreview();
              setSelectedFile(null);
              void startCameraStream(nextMode);
            }}
            className="cursor-pointer flex flex-col items-center gap-1 text-[11px] text-white/85"
          >
            <div className="w-11 h-11 rounded-2xl bg-white/10 border border-[#C5A477]/25 flex items-center justify-center">
              <IconRefreshCw />
            </div>
            <span>Flip</span>
          </button>
        </div>
      </section>
    );
  }

  /* SCREEN 12 — AI ANALYSIS LOADING & REAL ERROR/RETRY STATE */
  const progressPct = loadingError
    ? "100%"
    : loadingStage === 1
      ? "25%"
      : loadingStage === 2
        ? "64%"
        : "92%";

  return (
    <section
      data-testid="glow-screen-12"
      className="flex flex-col items-center justify-center min-h-full px-6 py-8 bg-[#FAF7F1] text-center"
    >
      <div className="relative w-52 h-56 rounded-[110px] bg-white shadow-[0_14px_36px_-14px_rgba(36,31,26,0.12)] overflow-hidden mb-8 flex items-center justify-center border border-[#DFCEA9]">
        {previewUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={previewUrl}
            alt="Face scan being analysed"
            className="w-full h-full object-contain"
          />
        ) : (
          <svg viewBox="0 0 200 220" className="w-44 h-48">
            <ellipse
              cx="100"
              cy="100"
              rx="58"
              ry="72"
              fill="#F7F0E2"
              stroke="#9E7B42"
              strokeWidth="1.5"
            />
            <path d="M100 28 L100 172" stroke="#B69156" strokeOpacity="0.3" strokeDasharray="4 4" />
            <path d="M42 100 L158 100" stroke="#B69156" strokeOpacity="0.3" strokeDasharray="4 4" />
            <circle cx="76" cy="88" r="3" fill="#437C63" />
            <circle cx="124" cy="88" r="3" fill="#437C63" />
            <circle cx="72" cy="122" r="3" fill="#9E7B42" />
            <circle cx="128" cy="122" r="3" fill="#9E7B42" />
          </svg>
        )}
        {!loadingError && <div className="glow-scan-line" />}
      </div>

      <h2 className="font-glow-serif text-2xl font-semibold text-[#241F1A] mb-1.5">
        {loadingError ? "Could not finish scan" : "Analysing your skin…"}
      </h2>
      <p className="text-xs text-[#6E6559] mb-6 max-w-[290px]">
        {loadingError ? loadingError : loadingMessage}
      </p>

      {loadingError ? (
        <div className="w-full max-w-[280px] flex flex-col gap-2.5">
          {quotaBlocked ? (
            <button
              type="button"
              onClick={() => onNavigate(18)}
              className="cursor-pointer w-full py-3 rounded-2xl bg-[#241F1A] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-xs shadow-sm"
            >
              View Plans &amp; Credits
            </button>
          ) : (
            selectedFile && (
              <button
                type="button"
                onClick={() => void executeAnalysis(selectedFile, browserQuality)}
                className="cursor-pointer w-full py-3 rounded-2xl bg-[#241F1A] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-xs shadow-sm"
              >
                Retry AI Analysis
              </button>
            )
          )}
          <button
            type="button"
            onClick={() => {
              setLoadingError(null);
              onNavigate(11);
            }}
            className="cursor-pointer w-full py-3 rounded-2xl bg-white border border-[#E6DEC8] text-[#241F1A] font-semibold text-xs"
          >
            Choose Another Photo
          </button>
        </div>
      ) : (
        <>
          <div className="w-full max-w-[260px] h-2 bg-[#ECE3D0] rounded-full overflow-hidden mb-6">
            <div
              className="h-full bg-gradient-to-r from-[#C5A477] to-[#9E7B42] rounded-full transition-all duration-300"
              style={{ width: progressPct }}
            />
          </div>

          <div className="w-full max-w-[280px] space-y-2.5 text-left text-xs">
            {[
              { stage: 1, label: "Checking image quality & lighting" },
              { stage: 2, label: "Evaluating 10 visible characteristics" },
              { stage: 3, label: "Preparing routine & saving credit ledger" },
            ].map((item) => {
              const done = loadingStage > item.stage;
              const current = loadingStage === item.stage;
              return (
                <div
                  key={item.stage}
                  className={`flex items-center gap-2.5 ${
                    done || current
                      ? "text-[#241F1A] font-medium"
                      : "text-[#6E6559]"
                  }`}
                >
                  {done ? (
                    <IconCheckCircle className="w-4 h-4 text-[#437C63]" />
                  ) : current ? (
                    <span className="w-4 h-4 rounded-full border-2 border-[#9E7B42] border-t-transparent animate-spin" />
                  ) : (
                    <IconAlertTriangle className="w-4 h-4 opacity-30" />
                  )}
                  <span>{item.label}</span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
