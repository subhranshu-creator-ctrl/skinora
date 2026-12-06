import type {
  CareProfileInput,
  ChatMessageItem,
  ChatResponseResult,
  RecommendationsResult,
  StructuredAnalysisResult,
  UploadedImageInput,
} from "@/lib/ai/types";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_BYTES = 5 * 1024 * 1024;

export interface PreviewImageFile extends UploadedImageInput {
  previewUrl: string;
  fileName: string;
}

export async function readImageFile(file: File): Promise<PreviewImageFile> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error("Please select a JPEG, PNG, or WebP photograph.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("Image file must be 5 MB or smaller.");
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read image file."));
    };
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });

  const base64Data = dataUrl.split(",")[1] ?? "";
  return {
    mimeType: file.type,
    base64Data,
    previewUrl: dataUrl,
    fileName: file.name,
  };
}

async function postJson<T>(url: string, payload: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
  } & T;

  if (!response.ok) {
    throw new Error(
      data.error || `Request failed with status ${response.status}.`
    );
  }

  return data;
}

export function requestSkinAnalysis(
  image: UploadedImageInput,
  profile?: CareProfileInput
): Promise<StructuredAnalysisResult> {
  return postJson<StructuredAnalysisResult>("/api/ai/skin-analysis", {
    image,
    profile,
  });
}

export function requestHairAnalysis(
  images: UploadedImageInput[],
  profile?: CareProfileInput
): Promise<StructuredAnalysisResult> {
  return postJson<StructuredAnalysisResult>("/api/ai/hair-analysis", {
    images,
    profile,
  });
}

export function requestRecommendations(payload: {
  profile: CareProfileInput;
  previousSkinSummary?: string;
  previousHairSummary?: string;
}): Promise<RecommendationsResult> {
  return postJson<RecommendationsResult>("/api/ai/recommendations", payload);
}

export function requestAssistantChat(payload: {
  message: string;
  history: ChatMessageItem[];
  authorizedContext?: {
    skinSummary?: string;
    hairSummary?: string;
    profile?: CareProfileInput;
  };
}): Promise<ChatResponseResult> {
  return postJson<ChatResponseResult>("/api/ai/chat", payload);
}
