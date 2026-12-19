export interface BrowserQualityCheck {
  passed: boolean;
  width: number;
  height: number;
  blurScore: number;
  blurStatus: "sharp" | "acceptable" | "blurry";
  meanBrightness: number;
  lightingStatus: "even" | "too_dark" | "too_bright" | "uneven";
  warnings: string[];
}

/**
 * Lightweight browser-side pre-flight quality engine (Phase 6 Hybrid Processing).
 * Validates dimensions, luminance/exposure, left-right lighting balance, and
 * Laplacian sharpness before uploading images to the FastAPI backend.
 */
export async function runBrowserQualityCheck(
  file: File,
  options: { domain: "skin" | "hair"; captureMode?: "general_hair" | "scalp_closeup" | "hairline" }
): Promise<BrowserQualityCheck> {
  const bitmap = await createImageBitmap(file);
  const origW = bitmap.width;
  const origH = bitmap.height;

  // Downsample proportionally for fast, deterministic Canvas telemetry
  const targetW = Math.min(240, origW);
  const targetH = Math.max(24, Math.round((origH / Math.max(origW, 1)) * targetW));
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return {
      passed: true,
      width: origW,
      height: origH,
      blurScore: 0,
      blurStatus: "acceptable",
      meanBrightness: 128,
      lightingStatus: "even",
      warnings: [],
    };
  }

  ctx.drawImage(bitmap, 0, 0, targetW, targetH);
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, targetW, targetH);

  const luma = new Float32Array(targetW * targetH);
  let sumLuma = 0;
  let under = 0;
  let over = 0;
  let leftSum = 0;
  let rightSum = 0;
  const midX = Math.floor(targetW / 2);

  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const idx = (y * targetW + x) * 4;
      const yVal = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      luma[y * targetW + x] = yVal;
      sumLuma += yVal;
      if (yVal < 20) under++;
      if (yVal > 245) over++;
      if (x < midX) leftSum += yVal;
      else rightSum += yVal;
    }
  }

  const total = targetW * targetH;
  const meanBrightness = sumLuma / Math.max(total, 1);
  const leftMean = leftSum / Math.max(midX * targetH, 1);
  const rightMean = rightSum / Math.max((targetW - midX) * targetH, 1);

  // Laplacian variance estimate on luminance
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < targetH - 1; y++) {
    for (let x = 1; x < targetW - 1; x++) {
      const c = luma[y * targetW + x];
      const lap =
        luma[(y - 1) * targetW + x] +
        luma[(y + 1) * targetW + x] +
        luma[y * targetW + (x - 1)] +
        luma[y * targetW + (x + 1)] -
        4 * c;
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }
  const lapMean = lapSum / Math.max(lapCount, 1);
  const blurScore = Math.max(0, lapSqSum / Math.max(lapCount, 1) - lapMean * lapMean);

  const warnings: string[] = [];
  const minDim =
    options.domain === "hair" && options.captureMode === "scalp_closeup" ? 480 : 320;
  if (origW < minDim || origH < minDim) {
    warnings.push(
      `Resolution (${origW}x${origH}) is below ${minDim}x${minDim}; upload a sharper photo.`
    );
  }

  let blurStatus: "sharp" | "acceptable" | "blurry" = "acceptable";
  if (blurScore < 28) {
    blurStatus = "blurry";
    warnings.push("Photo looks slightly blurry; steady the camera and tap to focus.");
  } else if (blurScore >= 85) {
    blurStatus = "sharp";
  }

  let lightingStatus: "even" | "too_dark" | "too_bright" | "uneven" = "even";
  if (meanBrightness < 52 || under / total > 0.35) {
    lightingStatus = "too_dark";
    warnings.push("Lighting appears too dark; move toward soft natural daylight.");
  } else if (meanBrightness > 220 || over / total > 0.35) {
    lightingStatus = "too_bright";
    warnings.push("Photo appears overexposed; avoid direct camera flash or glare.");
  } else if (Math.abs(leftMean - rightMean) > 65) {
    lightingStatus = "uneven";
    warnings.push("Uneven side lighting detected; face light evenly for consistent readings.");
  }

  const passed =
    origW >= minDim &&
    origH >= minDim &&
    blurStatus !== "blurry" &&
    lightingStatus !== "too_dark" &&
    lightingStatus !== "too_bright";

  return {
    passed,
    width: origW,
    height: origH,
    blurScore: Math.round(blurScore * 10) / 10,
    blurStatus,
    meanBrightness: Math.round(meanBrightness * 10) / 10,
    lightingStatus,
    warnings,
  };
}

const MAX_UPLOAD_DIMENSION = 1600;
const TARGET_UPLOAD_BYTES = 1_800_000;

/**
 * Downscales & compresses oversized images in the browser so uploads stay well
 * below serverless body limits (e.g. 4.5 MB on Vercel) while keeping valid
 * moderately-sized JPG/PNG/WebP images unchanged.
 */
export async function prepareImageForUpload(file: File): Promise<File> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
    return file;
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    const maxSide = Math.max(width, height);
    const needsResize = maxSide > MAX_UPLOAD_DIMENSION;
    const needsCompress = file.size > TARGET_UPLOAD_BYTES;

    if (!needsResize && !needsCompress) {
      return file;
    }

    const scale = needsResize ? MAX_UPLOAD_DIMENSION / maxSide : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.88)
    );
    if (!blob || blob.size === 0 || (blob.size >= file.size && !needsResize)) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "skin-photo";
    return new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}
