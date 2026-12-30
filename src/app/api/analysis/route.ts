import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { AnalysisFocusId, AnalysisTierId } from "@/data/alba";
import { getSessionUser } from "@/lib/auth";
import { normalizeUserGender } from "@/lib/memberId/gender";
import {
  buildStructuredReportPayload,
  computeImageQualitySummary,
  type ClientQualityTelemetry,
} from "@/lib/ai/advancedReportBuilder";
import {
  inspectSkinWithOpenCvBridge,
  type OpenCvSkinInspection,
} from "@/lib/ai/cvBridge";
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
  finalizeAuthoritativeAnalysisCreditAndRecord,
  findSupabaseAnalysisByIdempotencyKey,
  releaseAuthoritativeAnalysisCredit,
  reserveAuthoritativeAnalysisCredit,
} from "@/lib/credits/service";
import { getConfiguredAnalysisCreditCost } from "@/lib/credits/config";
import { buildReportVerificationRecord } from "@/lib/officialPdf";
import { sendPushNotificationToUser } from "@/lib/push/server";
import {
  encodeInvitationCookie,
  getInvitationCookieOptions,
  REVIEW_INVITATION_COOKIE,
  triggerReviewInvitationOnAnalysisSuccess,
} from "@/lib/reviews/invitations";
import {
  findAnalysisByIdempotencyKey,
  storePrivateAnalysisImage,
  type PublicUser,
  type StoredAnalysis,
  type UserConcerns,
} from "@/lib/serverStore";
import {
  SupabaseCreditsError,
  SupabaseSchemaError,
} from "@/lib/supabase/creditsStore";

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
  transaction?: {
    id: string;
    analysisId: string | null;
    transactionType: string;
    creditTier: AnalysisTierId;
    creditAmount: number;
    previousBalance: number;
    newBalance: number;
    status: string;
  } | null;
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

  if (sessionUser.accountStatus === "suspended") {
    return NextResponse.json(
      {
        error:
          "Your account has been temporarily suspended. Please contact Skinbeauty4u support.",
        code: "ACCOUNT_SUSPENDED",
        requestId,
      },
      { status: 403 }
    );
  }

  const trustedGender = normalizeUserGender(sessionUser.gender);
  if (!trustedGender) {
    return NextResponse.json(
      {
        error:
          "Please select your gender (Male or Female) in your profile before running AI skin analysis.",
        code: "PROFILE_GENDER_REQUIRED",
        category: "validation",
        retryable: false,
        requestId,
      },
      { status: 400 }
    );
  }

  let latestQuota = {
    basicCredits: sessionUser.basicCredits,
    advancedCredits: sessionUser.advancedCredits,
  };
  let wasReleasedOnError = false;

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

    const idempotencyHeader =
      request.headers.get("x-idempotency-key") ||
      request.headers.get("idempotency-key");
    const idempotencyForm = formData.get("idempotency_key");
    const idempotencyKey =
      (typeof idempotencyHeader === "string" && idempotencyHeader.trim()) ||
      (typeof idempotencyForm === "string" && idempotencyForm.trim()) ||
      null;

    if (idempotencyKey) {
      const supaExisting = await findSupabaseAnalysisByIdempotencyKey(
        sessionUser.id,
        idempotencyKey
      );
      const localExisting = supaExisting
        ? { user: sessionUser, analysis: supaExisting }
        : await findAnalysisByIdempotencyKey(sessionUser.id, idempotencyKey);
      if (localExisting) {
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
            analysis: localExisting.analysis,
            user: localExisting.user,
            quota: {
              basicCredits: localExisting.user.basicCredits,
              advancedCredits: localExisting.user.advancedCredits,
            },
            idempotentReplay: true,
            requestId,
          },
          { status: 200, headers: { "Cache-Control": "no-store" } }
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
    const rawQualityField =
      typeof qualityRaw === "string" && qualityRaw.trim()
        ? qualityRaw
        : formData.get("client_quality");
    if (typeof rawQualityField === "string" && rawQualityField.trim()) {
      try {
        clientQuality = JSON.parse(rawQualityField) as ClientQualityTelemetry;
      } catch {
        clientQuality = null;
      }
    }

    let runtimeConcerns: UserConcerns | null = sessionUser.concerns;
    if (typeof profileRaw === "string" && profileRaw.trim()) {
      try {
        const p = JSON.parse(profileRaw) as Record<string, unknown>;
        const pLifestyle =
          p.lifestyle && typeof p.lifestyle === "object" && !Array.isArray(p.lifestyle)
            ? (p.lifestyle as Record<string, unknown>)
            : null;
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
          age:
            typeof p.age === "number" && Number.isFinite(p.age)
              ? Math.round(p.age)
              : sessionUser.concerns?.age,
          ageRange:
            typeof p.age_range === "string"
              ? p.age_range
              : sessionUser.concerns?.ageRange,
          skinGoals: Array.isArray(p.skin_goals)
            ? p.skin_goals.filter((g): g is string => typeof g === "string")
            : sessionUser.concerns?.skinGoals,
          primaryConcerns: Array.isArray(p.primary_concerns)
            ? p.primary_concerns.filter((g): g is string => typeof g === "string")
            : sessionUser.concerns?.primaryConcerns,
          lifestyle: pLifestyle
            ? {
                sleep:
                  typeof pLifestyle.sleep === "string"
                    ? pLifestyle.sleep
                    : sessionUser.concerns?.lifestyle?.sleep,
                water:
                  typeof pLifestyle.water === "string"
                    ? pLifestyle.water
                    : sessionUser.concerns?.lifestyle?.water,
                sun:
                  typeof pLifestyle.sun === "string"
                    ? pLifestyle.sun
                    : sessionUser.concerns?.lifestyle?.sun,
                routine:
                  typeof pLifestyle.routine === "string"
                    ? pLifestyle.routine
                    : sessionUser.concerns?.lifestyle?.routine,
                time:
                  typeof pLifestyle.time === "string"
                    ? pLifestyle.time
                    : sessionUser.concerns?.lifestyle?.time,
              }
            : sessionUser.concerns?.lifestyle,
          sensitivity:
            typeof p.sensitivity === "string"
              ? p.sensitivity
              : sessionUser.concerns?.sensitivity,
          currentRoutine:
            typeof p.current_routine === "string"
              ? p.current_routine
              : sessionUser.concerns?.currentRoutine,
          currentProducts:
            typeof p.current_products === "string"
              ? p.current_products
              : sessionUser.concerns?.currentProducts,
          productReactions:
            typeof p.product_reactions === "string"
              ? p.product_reactions
              : sessionUser.concerns?.productReactions,
          secondaryGoals: Array.isArray(p.secondary_goals)
            ? p.secondary_goals.filter((g): g is string => typeof g === "string")
            : sessionUser.concerns?.secondaryGoals,
          ingredientSensitivities: Array.isArray(p.ingredient_sensitivities)
            ? p.ingredient_sensitivities.filter(
                (s): s is string => typeof s === "string"
              )
            : sessionUser.concerns?.ingredientSensitivities,
          notes:
            typeof p.notes === "string"
              ? p.notes
              : sessionUser.concerns?.notes || "",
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

    let qualitySummary = computeImageQualitySummary(
      { width: inspected.width, height: inspected.height },
      clientQuality
    );

    let cvInspection: OpenCvSkinInspection | null = null;
    if (focus !== "hair-and-scalp") {
      cvInspection = await inspectSkinWithOpenCvBridge({
        bytes: inspected.bytes,
        mimeType: inspected.mimeType,
        fileName: file.name,
      });
      if (cvInspection?.quality_metrics) {
        qualitySummary = {
          ...qualitySummary,
          width: cvInspection.quality_metrics.width || qualitySummary.width,
          height: cvInspection.quality_metrics.height || qualitySummary.height,
          blur_score: cvInspection.quality_metrics.blur_score ?? qualitySummary.blur_score,
          blur_status: cvInspection.quality_metrics.blur_status ?? qualitySummary.blur_status,
          lighting_status: cvInspection.quality_metrics.lighting_status ?? qualitySummary.lighting_status,
          white_balance_status:
            cvInspection.quality_metrics.white_balance_status ?? qualitySummary.white_balance_status,
          shadow_status:
            cvInspection.quality_metrics.shadow_status === "not_applicable"
              ? qualitySummary.shadow_status
              : cvInspection.quality_metrics.shadow_status,
          image_quality_score:
            cvInspection.quality_metrics.image_quality_score ?? qualitySummary.image_quality_score,
          quality_status:
            cvInspection.quality_metrics.quality_status ?? qualitySummary.quality_status,
          quality_confidence:
            cvInspection.quality_metrics.quality_confidence ?? qualitySummary.quality_confidence,
          quality_observations:
            cvInspection.quality_metrics.quality_observations?.length
              ? cvInspection.quality_metrics.quality_observations
              : qualitySummary.quality_observations,
        };
      }
    }

    stageRef.current = "quota_check";
    const requiredCost = getConfiguredAnalysisCreditCost(tier);
    const remainingCredits =
      tier === "advanced"
        ? sessionUser.advancedCredits
        : sessionUser.basicCredits;

    if (!sessionUser.unlimitedAccess && remainingCredits < requiredCost) {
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
          error: `Your Free plan ${tier === "advanced" ? "Advanced AI Analysis" : "Basic AI Analysis"} quota is exhausted (${remainingCredits} remaining, ${requiredCost} required). Upgrade your plan on Pricing to continue.`,
          code: "QUOTA_EXHAUSTED",
          category: "quota_exhausted",
          retryable: false,
          requestId,
          quota: latestQuota,
        },
        { status: 403 }
      );
    }

    const executePipeline = async (): Promise<AnalysisApiSuccessBody> => {
      const analysisId = crypto.randomUUID();
      const reservation = await reserveAuthoritativeAnalysisCredit({
        user: sessionUser,
        tier,
        analysisId,
        idempotencyKey,
        reason: `Reserved ${requiredCost} ${tier} credit for ${focus} analysis`,
      });

      if (!reservation.ok) {
        latestQuota = {
          basicCredits: reservation.basicCredits,
          advancedCredits: reservation.advancedCredits,
        };
        if (reservation.outcome === "in_progress_duplicate") {
          throw new GeminiAnalysisError({
            code: "REQUEST_IN_PROGRESS",
            message:
              "An identical analysis request is already being processed. Please wait a moment without re-charging your credits.",
            httpStatus: 409,
            category: "unknown",
            retryable: true,
          });
        }
        if (reservation.outcome === "user_not_found") {
          throw new GeminiAnalysisError({
            code: "USER_NOT_FOUND",
            message:
              "Unable to verify your account credit profile in the database. Please sign out and sign in again. No analysis credit was deducted.",
            httpStatus: 401,
            category: "unknown",
            retryable: false,
          });
        }
        throw new GeminiAnalysisError({
          code: "QUOTA_EXHAUSTED",
          message: `Your ${tier === "advanced" ? "Advanced AI Analysis" : "Basic AI Analysis"} credits are exhausted (${reservation.basicCredits} Basic, ${reservation.advancedCredits} Advanced remaining). Please upgrade to continue.`,
          httpStatus: 403,
          category: "quota_exhausted",
          retryable: false,
        });
      }

      if (reservation.outcome === "idempotent_completed") {
        latestQuota = {
          basicCredits: reservation.basicCredits,
          advancedCredits: reservation.advancedCredits,
        };
        const replayAnalysis =
          reservation.existingAnalysis ??
          (idempotencyKey
            ? (await findAnalysisByIdempotencyKey(sessionUser.id, idempotencyKey))
                ?.analysis
            : null);
        if (replayAnalysis) {
          const replayUser: PublicUser = reservation.existingUser ?? {
            ...sessionUser,
            basicCredits: reservation.basicCredits,
            advancedCredits: reservation.advancedCredits,
          };
          return {
            analysis: replayAnalysis,
            user: replayUser,
            quota: latestQuota,
            transaction: {
              id: reservation.transactionId,
              analysisId: replayAnalysis.id,
              transactionType: "charge",
              creditTier: tier,
              creditAmount: -reservation.cost,
              previousBalance: reservation.previousBalance,
              newBalance: reservation.newBalance,
              status: "completed",
            },
            idempotentReplay: true,
            modelUsed: "idempotent-replay",
            requestId,
          };
        }
      }

      try {
        stageRef.current = "gemini_request";
        console.info(
          "[SKINBEAUTY_ANALYSIS_REQUEST]",
          JSON.stringify({
            requestId,
            tier,
            focus,
            imageBytes: imageMeta?.byteSize ?? 0,
            width: imageMeta?.width ?? 0,
            height: imageMeta?.height ?? 0,
          })
        );
        const visionResult = await runGeminiVisionAnalysis(
          {
            base64Data: inspected.base64Data,
            mimeType: inspected.mimeType,
            tier,
            focus,
            categories,
            gender: trustedGender,
            concerns: runtimeConcerns,
            qualitySummary,
            cvInspection,
          },
          { requestId }
        );

        modelUsed = visionResult.modelUsed;
        geminiHttpStatus = visionResult.geminiHttpStatus;
        retryCount = visionResult.retryCount;

        stageRef.current = "schema_parse";
        const structured = buildStructuredReportPayload(visionResult.output, {
          tier,
          focus,
          quality: qualitySummary,
          concerns: runtimeConcerns,
          cvInspection,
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

        const cleanRecommendations =
          structured.filteredRecommendations.length > 0
            ? structured.filteredRecommendations
            : visionResult.output.recommendations
                .filter((r): r is string => typeof r === "string" && r.trim().length > 0)
                .slice(0, 5);
        const cleanProductNote =
          typeof visionResult.output.recommendedProductsNote === "string"
            ? visionResult.output.recommendedProductsNote
            : "Choose gentle, fragrance-free skincare formulations aligned with your visible skin characteristics.";

        const createdAt = new Date().toISOString();
        const reportVerification = buildReportVerificationRecord({
          analysisId,
          customerName: sessionUser.name || sessionUser.email,
          generatedAt: createdAt,
          engineName: `Skinbeauty4u AI Vision Engine (${visionResult.modelUsed})`,
        });
        const analysisToPersist: StoredAnalysis = {
          id: analysisId,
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
          recommendations: cleanRecommendations,
          suggestedRoutine,
          recommendedProductsNote: cleanProductNote,
          reportVerification,
          advancedReport: structured.advancedReport as unknown as Record<string, unknown>,
          imageStorageKey: expectedStorageKey,
          imageMimeType: inspected.mimeType,
          imageDataBase64: inlineImageBase64,
          imageRetained: retainImage,
          idempotencyKey,
          createdAt,
        };

        stageRef.current = "persistence";
        const finalized = await finalizeAuthoritativeAnalysisCreditAndRecord({
          backendSource: reservation.backendSource,
          transactionId: reservation.transactionId,
          reservationToken: reservation.reservationToken,
          user: sessionUser,
          analysis: analysisToPersist,
          reason: `Completed ${tier} ${focus} AI analysis`,
        });

        latestQuota = {
          basicCredits: finalized.user.basicCredits,
          advancedCredits: finalized.user.advancedCredits,
        };

        if (retainImage && !finalized.idempotentReplay) {
          await storePrivateAnalysisImage({
            userId: sessionUser.id,
            analysisId: finalized.analysis.id,
            mimeType: inspected.mimeType,
            bytes: inspected.bytes,
          });
        }

        return {
          analysis: finalized.analysis,
          user: finalized.user,
          quota: latestQuota,
          transaction: finalized.transaction,
          idempotentReplay: Boolean(finalized.idempotentReplay),
          modelUsed: visionResult.modelUsed,
          requestId,
        };
      } catch (pipelineError) {
        const released = await releaseAuthoritativeAnalysisCredit({
          backendSource: reservation.backendSource,
          user: sessionUser,
          transactionId: reservation.transactionId,
          analysisId,
          reservationToken: reservation.reservationToken,
          reason:
            pipelineError instanceof Error
              ? `AI analysis failed (${pipelineError.message.slice(0, 120)}) — credit released`
              : "AI analysis failed — credit released",
        });
        latestQuota = {
          basicCredits: released.basicCredits,
          advancedCredits: released.advancedCredits,
        };
        wasReleasedOnError = released.released;
        throw pipelineError;
      }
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

    if (!result.idempotentReplay) {
      void sendPushNotificationToUser(sessionUser.id, {
        title: "Your Skinbeauty4u Report Is Ready",
        body:
          focus === "hair-and-scalp"
            ? "Your personalised AI hair assessment has finished and is saved to your dashboard."
            : "Your personalised AI skin assessment has finished and is saved to your dashboard.",
        url: "/dashboard?tab=reports",
        tag: `sb4u-analysis-${result.analysis.id}`,
      }).catch(() => {});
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
      { status: 200, headers: { "Cache-Control": "no-store" } }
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
    if (
      error instanceof SupabaseSchemaError ||
      error instanceof SupabaseCreditsError
    ) {
      recordDiagnosticEvent({
        requestId,
        timestamp: new Date().toISOString(),
        route: "/api/analysis",
        stage: stageRef.current,
        durationMs: Date.now() - startedAt,
        ok: false,
        httpStatus: 503,
        errorCode: error.code,
        errorCategory: "database_error",
        safeMessage: "Credit backend unavailable during analysis request.",
        model: modelUsed,
        geminiHttpStatus,
        retryCount,
        imageMeta,
        dbStatus: "error",
        creditTxStatus: "not_deducted_on_error",
      });
      return NextResponse.json(
        {
          error:
            "Account credit storage is temporarily unavailable. No analysis credit was deducted.",
          code: error.code,
          category: "database_error",
          retryable: true,
          requestId,
          quota: latestQuota,
        },
        { status: 503 }
      );
    }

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
          quota: latestQuota,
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
            : wasReleasedOnError
              ? "released_on_error"
              : "not_deducted_on_error",
      });

      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          category: error.category,
          retryable: error.retryable,
          requestId,
          quota: latestQuota,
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
      creditTxStatus: wasReleasedOnError
        ? "released_on_error"
        : "not_deducted_on_error",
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
        quota: latestQuota,
      },
      { status: isPersistenceFailure ? 500 : 502 }
    );
  }
}
