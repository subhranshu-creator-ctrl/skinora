import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { AnalysisFocusId, AnalysisTierId } from "@/data/alba";
import { getSessionUser } from "@/lib/auth";
import {
  buildStructuredReportPayload,
  computeImageQualitySummary,
  type ClientQualityTelemetry,
} from "@/lib/ai/advancedReportBuilder";
import {
  createDiagnosticRequestId,
  recordDiagnosticEvent,
  type DiagnosticStage,
  type SanitizedImageMeta,
} from "@/lib/ai/diagnostics";
import {
  GeminiAnalysisError,
  runGeminiVisionAnalysis,
} from "@/lib/ai/geminiVisionEngine";
import {
  ImageValidationError,
  validateAndInspectImageBytes,
} from "@/lib/ai/imagePrep";
import {
  encodeInvitationCookie,
  getInvitationCookieOptions,
  REVIEW_INVITATION_COOKIE,
  triggerReviewInvitationOnAnalysisSuccess,
} from "@/lib/reviews/invitations";
import {
  consumeCreditAndRecordAnalysis,
  findAnalysisByIdempotencyKey,
  storePrivateAnalysisImage,
  type PublicUser,
  type StoredAnalysis,
  type UserConcerns,
} from "@/lib/serverStore";

export const maxDuration = 60;

const ALLOWED_TIERS = new Set<AnalysisTierId>(["basic", "advanced"]);
const ALLOWED_FOCUSES = new Set<AnalysisFocusId>([
  "skin-and-hair",
  "facial-skin",
  "hair-and-scalp",
]);
const MIN_SERVER_DIMENSION_PX = 160;

interface AnalysisApiSuccessBody {
  analysis: StoredAnalysis;
  user: PublicUser;
  quota: { basicCredits: number; advancedCredits: number };
  idempotentReplay: boolean;
  modelUsed: string;
  requestId: string;
}

const inFlightIdempotentAnalyses = new Map<
  string,
  Promise<AnalysisApiSuccessBody>
>();

export async function POST(request: Request) {
  const startedAt = Date.now();
  const requestId = createDiagnosticRequestId();
  const stageRef: { current: DiagnosticStage } = { current: "validation" };
  let imageMeta: SanitizedImageMeta | null = null;
  let modelUsed: string | null = null;
  let geminiHttpStatus: number | null = null;
  let retryCount = 0;

  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      {
        error: "Please sign in to access your free AI analysis.",
        code: "UNAUTHORIZED",
        requestId,
      },
      { status: 401 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("image");
    const tierRaw = formData.get("tier");
    const focusRaw = formData.get("focus");
    const captureModeRaw = formData.get("capture_mode");
    const categoriesRaw = formData.get("categories");
    const qualityRaw = formData.get("quality_report_json");
    const profileRaw = formData.get("skin_profile_json");
    const retainImage = formData.get("retain_image") !== "false";

    const idempotencyHeader = request.headers.get("x-idempotency-key");
    const idempotencyForm = formData.get("idempotency_key");
    const idempotencyKey =
      (typeof idempotencyHeader === "string" && idempotencyHeader.trim()) ||
      (typeof idempotencyForm === "string" && idempotencyForm.trim()) ||
      null;

    if (idempotencyKey) {
      const replayed = await findAnalysisByIdempotencyKey(
        sessionUser.id,
        idempotencyKey
      );
      if (replayed) {
        recordDiagnosticEvent({
          requestId,
          timestamp: new Date().toISOString(),
          route: "/api/analysis",
          stage: "completed",
          durationMs: Date.now() - startedAt,
          ok: true,
          httpStatus: 200,
          errorCode: "IDEMPOTENT_REPLAY",
          errorCategory: "none",
          safeMessage: "Returned previously persisted analysis for idempotency key without extra charge.",
          model: null,
          geminiHttpStatus: null,
          retryCount: 0,
          imageMeta: null,
          dbStatus: "ok",
          creditTxStatus: "idempotent_replay",
        });
        return NextResponse.json(
          {
            analysis: replayed.analysis,
            user: replayed.user,
            quota: {
              basicCredits: replayed.user.basicCredits,
              advancedCredits: replayed.user.advancedCredits,
            },
            idempotentReplay: true,
            requestId,
          },
          { status: 200 }
        );
      }
    }

    let categories: string[] = [];
    if (typeof categoriesRaw === "string" && categoriesRaw.trim().length > 0) {
      try {
        const parsedCats = JSON.parse(categoriesRaw) as unknown;
        if (Array.isArray(parsedCats)) {
          categories = parsedCats
            .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
            .slice(0, 6);
        }
      } catch {
        categories = [];
      }
    }

    let clientQuality: ClientQualityTelemetry | null = null;
    if (typeof qualityRaw === "string" && qualityRaw.trim()) {
      try {
        clientQuality = JSON.parse(qualityRaw) as ClientQualityTelemetry;
      } catch {
        clientQuality = null;
      }
    }

    let runtimeConcerns: UserConcerns | null = sessionUser.concerns;
    if (typeof profileRaw === "string" && profileRaw.trim()) {
      try {
        const p = JSON.parse(profileRaw) as Record<string, unknown>;
        runtimeConcerns = {
          primaryGoal:
            typeof p.primary_goal === "string"
              ? p.primary_goal
              : sessionUser.concerns?.primaryGoal || "",
          skinType:
            typeof p.skin_type === "string"
              ? p.skin_type
              : sessionUser.concerns?.skinType || "",
          hairType:
            typeof p.hair_type === "string"
              ? p.hair_type
              : sessionUser.concerns?.hairType || "",
          sensitivity:
            typeof p.sensitivity === "string"
              ? p.sensitivity
              : sessionUser.concerns?.sensitivity,
          notes: sessionUser.concerns?.notes || "",
        };
      } catch {
        // Keep stored concerns
      }
    }

    const tier: AnalysisTierId =
      typeof tierRaw === "string" && ALLOWED_TIERS.has(tierRaw as AnalysisTierId)
        ? (tierRaw as AnalysisTierId)
        : "basic";
    const focus: AnalysisFocusId =
      typeof focusRaw === "string" &&
      ALLOWED_FOCUSES.has(focusRaw as AnalysisFocusId)
        ? (focusRaw as AnalysisFocusId)
        : categories.includes("Hair and scalp") && categories.length === 1
          ? "hair-and-scalp"
          : categories.includes("Hair and scalp")
            ? "skin-and-hair"
            : "facial-skin";

    if (!(file instanceof File) || file.size === 0) {
      throw new ImageValidationError(
        "EMPTY_IMAGE",
        "Please upload or capture a valid image before running analysis.",
        400
      );
    }

    stageRef.current = "image_prep";
    const arrayBuffer = await file.arrayBuffer();
    const imgBytes = new Uint8Array(arrayBuffer);
    const inspected = validateAndInspectImageBytes(imgBytes, file.type);

    imageMeta = {
      mimeType: inspected.mimeType,
      byteSize: inspected.byteSize,
      width: inspected.width,
      height: inspected.height,
      aspectRatio: Number((inspected.width / Math.max(1, inspected.height)).toFixed(2)),
    };

    stageRef.current = "quality_check";
    if (
      inspected.width < MIN_SERVER_DIMENSION_PX ||
      inspected.height < MIN_SERVER_DIMENSION_PX
    ) {
      recordDiagnosticEvent({
        requestId,
        timestamp: new Date().toISOString(),
        route: "/api/analysis",
        stage: stageRef.current,
        durationMs: Date.now() - startedAt,
        ok: false,
        httpStatus: 422,
        errorCode: "POOR_IMAGE_QUALITY",
        errorCategory: "image_quality",
        safeMessage: `Image resolution ${inspected.width}x${inspected.height} below minimum ${MIN_SERVER_DIMENSION_PX}px.`,
        model: null,
        geminiHttpStatus: null,
        retryCount: 0,
        imageMeta,
        dbStatus: "not_reached",
        creditTxStatus: "not_deducted_on_error",
      });
      return NextResponse.json(
        {
          error:
            `Photo resolution (${inspected.width}x${inspected.height}) is too small for reliable cosmetic skin or hair observation. Please upload a clear close-up photo. No analysis credit was deducted.`,
          code: "POOR_IMAGE_QUALITY",
          category: "image_quality",
          retryable: false,
          requestId,
        },
        { status: 422 }
      );
    }

    const qualitySummary = computeImageQualitySummary(
      { width: inspected.width, height: inspected.height },
      clientQuality
    );

    stageRef.current = "quota_check";
    const remainingCredits =
      tier === "advanced"
        ? sessionUser.advancedCredits
        : sessionUser.basicCredits;

    if (!sessionUser.unlimitedAccess && remainingCredits <= 0) {
      recordDiagnosticEvent({
        requestId,
        timestamp: new Date().toISOString(),
        route: "/api/analysis",
        stage: stageRef.current,
        durationMs: Date.now() - startedAt,
        ok: false,
        httpStatus: 403,
        errorCode: "QUOTA_EXHAUSTED",
        errorCategory: "quota_exhausted",
        safeMessage: "Tier credit quota exhausted prior to AI execution.",
        model: null,
        geminiHttpStatus: null,
        retryCount: 0,
        imageMeta,
        dbStatus: "not_reached",
        creditTxStatus: "quota_exhausted",
      });
      return NextResponse.json(
        {
          error: `Your Free plan ${tier === "advanced" ? "Advanced AI Analysis" : "Basic AI Analysis"} quota is exhausted (2 free ${tier} analyses used). Upgrade your plan on Pricing to continue.`,
          code: "QUOTA_EXHAUSTED",
          category: "quota_exhausted",
          retryable: false,
          requestId,
          quota: {
            basicCredits: sessionUser.basicCredits,
            advancedCredits: sessionUser.advancedCredits,
          },
        },
        { status: 403 }
      );
    }

    const executePipeline = async (): Promise<AnalysisApiSuccessBody> => {
      stageRef.current = "gemini_request";
      const visionResult = await runGeminiVisionAnalysis({
        base64Data: inspected.base64Data,
        mimeType: inspected.mimeType,
        tier,
        focus,
        categories,
        concerns: runtimeConcerns,
        qualitySummary,
      });

      modelUsed = visionResult.modelUsed;
      geminiHttpStatus = visionResult.geminiHttpStatus;
      retryCount = visionResult.retryCount;

      stageRef.current = "schema_parse";
      const structured = buildStructuredReportPayload(visionResult.output, {
        tier,
        focus,
        quality: qualitySummary,
        concerns: runtimeConcerns,
      });

      const markers = visionResult.output.markers
        .slice(0, tier === "advanced" ? 6 : 4)
        .map((m, idx) => ({
          index:
            typeof m.index === "string" && m.index
              ? m.index
              : String(idx + 1).padStart(2, "0"),
          label: typeof m.label === "string" ? m.label : "Visible Characteristic",
          value: typeof m.value === "string" ? m.value : "Observed",
        }));

      const morningRoutineSteps =
        structured.advancedReport.recommendations.morning_routine;
      const eveningRoutineSteps =
        structured.advancedReport.recommendations.evening_routine;
      const suggestedRoutine = [
        { phase: "Morning Routine", steps: morningRoutineSteps },
        { phase: "Evening Routine", steps: eveningRoutineSteps },
      ];

      const analysisId = crypto.randomUUID();
      const imgExt =
        inspected.mimeType === "image/png"
          ? ".png"
          : inspected.mimeType === "image/webp"
            ? ".webp"
            : ".jpg";
      const expectedStorageKey = retainImage
        ? `${sessionUser.id}/${analysisId}${imgExt}`
        : null;
      const captureMode =
        typeof captureModeRaw === "string" && captureModeRaw.trim()
          ? captureModeRaw.trim().slice(0, 40)
          : null;
      const inlineImageBase64 =
        retainImage && inspected.byteSize <= 1572864
          ? inspected.base64Data
          : null;

      stageRef.current = "persistence";
      const consumed = await consumeCreditAndRecordAnalysis({
        analysisId,
        idempotencyKey,
        userId: sessionUser.id,
        tier,
        focus,
        captureMode,
        categories,
        summary: structured.summary,
        detectedConcerns: structured.advancedReport.structured_concerns.map(
          (c) => c.concern_name
        ),
        markers,
        recommendations: visionResult.output.recommendations
          .filter((r): r is string => typeof r === "string" && r.trim().length > 0)
          .slice(0, 5),
        suggestedRoutine,
        recommendedProductsNote:
          typeof visionResult.output.recommendedProductsNote === "string"
            ? visionResult.output.recommendedProductsNote
            : "Choose gentle, fragrance-free skincare formulations aligned with your visible skin characteristics.",
        advancedReport: structured.advancedReport,
        imageStorageKey: expectedStorageKey,
        imageMimeType: inspected.mimeType,
        imageDataBase64: inlineImageBase64,
        imageRetained: retainImage,
      });

      if (!consumed.ok) {
        if (consumed.code === "QUOTA_EXHAUSTED") {
          throw new GeminiAnalysisError({
            code: "AI_RATE_LIMITED",
            message:
              "Your free analysis quota is exhausted. Please upgrade to continue.",
            httpStatus: 403,
            category: "quota_exhausted",
            retryable: false,
          });
        }
        throw new Error("DB_USER_SESSION_INVALID");
      }

      if (retainImage && !consumed.idempotentReplay) {
        await storePrivateAnalysisImage({
          userId: sessionUser.id,
          analysisId,
          mimeType: inspected.mimeType,
          bytes: inspected.bytes,
        });
      }

      return {
        analysis: consumed.analysis,
        user: consumed.user,
        quota: {
          basicCredits: consumed.user.basicCredits,
          advancedCredits: consumed.user.advancedCredits,
        },
        idempotentReplay: Boolean(consumed.idempotentReplay),
        modelUsed: visionResult.modelUsed,
        requestId,
      };
    };

    const inFlightKey = idempotencyKey
      ? `${sessionUser.id}:${idempotencyKey}`
      : null;

    let result: AnalysisApiSuccessBody;
    if (inFlightKey) {
      let pending = inFlightIdempotentAnalyses.get(inFlightKey);
      if (!pending) {
        pending = executePipeline().finally(() => {
          inFlightIdempotentAnalyses.delete(inFlightKey);
        });
        inFlightIdempotentAnalyses.set(inFlightKey, pending);
      }
      result = await pending;
    } else {
      result = await executePipeline();
    }

    let reviewInvitationStatus: "pending" | "dismissed" | "submitted" | null =
      null;
    if (focus !== "hair-and-scalp") {
      reviewInvitationStatus = await triggerReviewInvitationOnAnalysisSuccess(
        sessionUser.id,
        result.analysis.id
      );
    }

    recordDiagnosticEvent({
      requestId,
      timestamp: new Date().toISOString(),
      route: "/api/analysis",
      stage: "completed",
      durationMs: Date.now() - startedAt,
      ok: true,
      httpStatus: 200,
      errorCode: result.idempotentReplay ? "IDEMPOTENT_REPLAY" : "OK",
      errorCategory: "none",
      safeMessage: "AI visual analysis completed and persisted.",
      model: modelUsed,
      geminiHttpStatus,
      retryCount,
      imageMeta,
      dbStatus: "ok",
      creditTxStatus: result.idempotentReplay
        ? "idempotent_replay"
        : sessionUser.unlimitedAccess
          ? "skipped_unlimited"
          : "deducted",
    });

    const response = NextResponse.json(
      {
        ...result,
        reviewInvitationStatus,
      },
      { status: 200 }
    );
    if (reviewInvitationStatus === "pending") {
      response.cookies.set(
        REVIEW_INVITATION_COOKIE,
        encodeInvitationCookie(sessionUser.id, "pending", result.analysis.id),
        getInvitationCookieOptions()
      );
    }
    return response;
  } catch (error) {
    if (error instanceof ImageValidationError) {
      const category =
        error.code === "CORRUPTED_IMAGE"
          ? "image_corrupted"
          : error.code === "UNSUPPORTED_IMAGE_FORMAT"
            ? "unsupported_format"
            : "validation";

      recordDiagnosticEvent({
        requestId,
        timestamp: new Date().toISOString(),
        route: "/api/analysis",
        stage: stageRef.current,
        durationMs: Date.now() - startedAt,
        ok: false,
        httpStatus: error.httpStatus,
        errorCode: error.code,
        errorCategory: category,
        safeMessage: error.message,
        model: modelUsed,
        geminiHttpStatus,
        retryCount,
        imageMeta,
        dbStatus: "not_reached",
        creditTxStatus: "not_deducted_on_error",
      });

      return NextResponse.json(
        {
          error: `${error.message} No analysis credit was deducted.`,
          code: error.code,
          category,
          retryable: false,
          requestId,
          quota: {
            basicCredits: sessionUser.basicCredits,
            advancedCredits: sessionUser.advancedCredits,
          },
        },
        { status: error.httpStatus }
      );
    }

    if (error instanceof GeminiAnalysisError) {
      recordDiagnosticEvent({
        requestId,
        timestamp: new Date().toISOString(),
        route: "/api/analysis",
        stage: stageRef.current,
        durationMs: Date.now() - startedAt,
        ok: false,
        httpStatus: error.httpStatus,
        errorCode: error.code,
        errorCategory: error.category,
        safeMessage: error.message,
        model: error.model ?? modelUsed,
        geminiHttpStatus: error.geminiHttpStatus,
        retryCount: error.retryCount,
        imageMeta,
        dbStatus: stageRef.current === "persistence" ? "error" : "not_reached",
        creditTxStatus:
          error.category === "quota_exhausted"
            ? "quota_exhausted"
            : "not_deducted_on_error",
      });

      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          category: error.category,
          retryable: error.retryable,
          requestId,
          quota: {
            basicCredits: sessionUser.basicCredits,
            advancedCredits: sessionUser.advancedCredits,
          },
        },
        { status: error.httpStatus }
      );
    }

    const isPersistenceFailure = stageRef.current === "persistence";
    const errorCode = isPersistenceFailure
      ? "DB_PERSISTENCE_FAILED"
      : "ANALYSIS_FAILED";
    const errorCategory = isPersistenceFailure ? "database_error" : "unknown";

    recordDiagnosticEvent({
      requestId,
      timestamp: new Date().toISOString(),
      route: "/api/analysis",
      stage: stageRef.current,
      durationMs: Date.now() - startedAt,
      ok: false,
      httpStatus: 502,
      errorCode,
      errorCategory,
      safeMessage:
        error instanceof Error ? error.message : "Unhandled analysis error",
      model: modelUsed,
      geminiHttpStatus,
      retryCount,
      imageMeta,
      dbStatus: isPersistenceFailure ? "error" : "not_reached",
      creditTxStatus: "not_deducted_on_error",
    });

    return NextResponse.json(
      {
        error: isPersistenceFailure
          ? "Could not save your generated report right now. No analysis credit was deducted — please retry."
          : "The AI analysis engine could not process this image right now. No analysis credit was deducted.",
        code: errorCode,
        category: errorCategory,
        retryable: true,
        requestId,
        quota: {
          basicCredits: sessionUser.basicCredits,
          advancedCredits: sessionUser.advancedCredits,
        },
      },
      { status: 502 }
    );
  }
}
