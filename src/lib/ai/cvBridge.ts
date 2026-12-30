import { ImageValidationError } from "@/lib/ai/imagePrep";
import { getFastApiBaseUrl, getForwardedAuthHeaders } from "@/lib/backendProxy";

export interface OpenCvLandmarkSummary {
  method: string;
  point_count: number;
  inter_ocular_px?: number;
  roll_angle_deg?: number;
  key_points?: Record<string, number[]>;
}

export interface OpenCvSkinInspection {
  quality_metrics: {
    passed: boolean;
    format: string;
    width: number;
    height: number;
    blur_score: number;
    blur_status: "sharp" | "acceptable" | "blurry";
    brisque_score?: number | null;
    brisque_status?: "good" | "acceptable" | "poor";
    brisque_method?: string;
    lighting_status: "even" | "too_dark" | "too_bright" | "uneven";
    white_balance_status: "balanced" | "warm_cast" | "cool_cast";
    shadow_status: "low" | "moderate" | "excessive" | "not_applicable";
    beauty_filter_detected?: boolean;
    face_detected?: boolean | null;
    face_count?: number;
    landmark_method?: string;
    image_quality_score: number;
    quality_status: "Good" | "Acceptable" | "Poor";
    quality_confidence: number;
    quality_observations: string[];
    failure_reasons?: string[];
    guidance?: string[];
  };
  face_regions: {
    detected: boolean;
    landmark_method: string;
    landmarks?: OpenCvLandmarkSummary;
    face_box?: { x: number; y: number; width: number; height: number };
    regions?: Record<string, { x: number; y: number; width: number; height: number }>;
  };
  colorimetry_cielab: {
    L_star: number;
    a_star: number;
    b_star: number;
    ita_angle_deg: number;
    ita_tone_band: string;
    mean_inter_zone_delta_e_00: number;
    zone_delta_e?: Record<string, number>;
  };
  skin_index: Record<string, unknown>;
  dimension_scores: Array<Record<string, unknown>>;
  region_assessments: Array<Record<string, unknown>>;
  scoring_methodology: Record<string, unknown>;
}

/**
 * Calls the stateless FastAPI OpenCV inspection endpoint (/api/skin/cv-inspect).
 * - Throws ImageValidationError cleanly BEFORE credit deduction when OpenCV fails quality/face checks (HTTP 422).
 * - Returns null cleanly when Python FastAPI is unreachable or skipped in unit tests so Next.js degrades gracefully.
 */
export async function inspectSkinWithOpenCvBridge(params: {
  bytes: Uint8Array;
  mimeType: string;
  fileName?: string;
  fetchImpl?: typeof fetch;
}): Promise<OpenCvSkinInspection | null> {
  // Skip FastAPI bridge unless FASTAPI_BACKEND_URL is explicitly configured or default dev backend responds fast
  const rawBaseUrl = process.env.FASTAPI_BACKEND_URL?.trim();
  if (!rawBaseUrl && !params.fetchImpl) {
    return null;
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const baseUrl = getFastApiBaseUrl();

  let authHeaders: Record<string, string> = {};
  if (!params.fetchImpl) {
    try {
      authHeaders = await getForwardedAuthHeaders({
        creditAuthority: "nextjs-supabase",
      });
    } catch {
      authHeaders = {};
    }
  }

  const formData = new FormData();
  const safeBytes = new Uint8Array(params.bytes.byteLength);
  safeBytes.set(params.bytes);
  const blob = new Blob([safeBytes], { type: params.mimeType });
  formData.append("image", blob, params.fileName || "skin-photo.jpg");

  let res: Response;
  try {
    res = await fetchFn(`${baseUrl}/api/skin/cv-inspect`, {
      method: "POST",
      headers: authHeaders,
      body: formData,
      cache: "no-store",
      signal: AbortSignal.timeout(6500),
    });
  } catch {
    return null;
  }

  if (res.status === 422) {
    const body = (await res.json().catch(() => ({}))) as {
      detail?: {
        error?: string;
        quality_metrics?: { failure_reasons?: string[] };
      };
    };
    const msg =
      body?.detail?.quality_metrics?.failure_reasons?.[0] ||
      body?.detail?.error ||
      "Uploaded image did not pass facial and lighting quality validation. Please retake a clear front-facing photo.";
    throw new ImageValidationError("IMAGE_QUALITY_FAILED", msg, 422);
  }

  if (!res.ok) {
    return null;
  }

  try {
    const data = (await res.json()) as OpenCvSkinInspection;
    if (!data || typeof data !== "object" || !Array.isArray(data.dimension_scores)) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}
