"use client";

export interface DownloadReportPdfOptions {
  reportId: string;
  domain?: "skin" | "hair";
  recoveryFile?: File | null;
  recoverySnapshot?: unknown;
  timeoutMs?: number;
}

export interface DownloadReportPdfResult {
  ok: true;
  filename: string;
}

export class PdfDownloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfDownloadError";
  }
}

export function buildOfficialPdfFilename(domain: "skin" | "hair" = "skin"): string {
  return domain === "hair"
    ? "Skinbeauty4u_Hair_Analysis_Report.pdf"
    : "Skinbeauty4u_Skin_Analysis_Report.pdf";
}

function parseFilenameFromContentDisposition(header: string | null): string | null {
  if (!header) return null;
  const utf8Match = header.match(/filename\*=UTF-8''([^;\n]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^"|"$/g, ""));
    } catch {
      return utf8Match[1].trim().replace(/^"|"$/g, "");
    }
  }
  const basicMatch = header.match(/filename="?([^";\n]+)"?/i);
  return basicMatch?.[1]?.trim() || null;
}

/**
 * Triggers a single browser file download cleanly across desktop, Android Chrome, and iOS Safari.
 * Keeps the object URL alive long enough for mobile download managers before revoking.
 */
export function triggerSingleBrowserPdfDownload(blob: Blob, filename: string): void {
  const safeBlob =
    blob.type === "application/pdf"
      ? blob
      : new Blob([blob], { type: "application/pdf" });
  const objectUrl = URL.createObjectURL(safeBlob);

  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = "noopener noreferrer";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  // Delayed revocation prevents premature cancellation on Android Chrome and mobile WebViews
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 60_000);
}

/**
 * Fetches and downloads an official Skinbeauty4u PDF report once, with optional
 * stateless-server image recovery and strict PDF validation.
 */
export async function downloadOfficialReportPdf(
  options: DownloadReportPdfOptions
): Promise<DownloadReportPdfResult> {
  const timeoutMs = options.timeoutMs ?? 45_000;
  const signal =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(timeoutMs)
      : undefined;

  const pdfUrl = `/api/analysis/${encodeURIComponent(options.reportId)}/pdf`;
  let res = await fetch(pdfUrl, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });

  const photoMissingOnServer =
    res.status === 404 ||
    (res.ok && res.headers.get("X-Skinbeauty-Photo-Embedded") === "0");

  if (photoMissingOnServer && options.recoveryFile && options.recoverySnapshot) {
    const recoveryForm = new FormData();
    recoveryForm.append("user_image", options.recoveryFile);
    recoveryForm.append(
      "analysis_snapshot",
      JSON.stringify(options.recoverySnapshot)
    );
    const recoveryRes = await fetch(pdfUrl, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      body: recoveryForm,
      signal,
    });
    if (recoveryRes.ok) {
      res = recoveryRes;
    }
  }

  if (!res.ok) {
    const errPayload = (await res.json().catch(() => ({}))) as {
      detail?: string;
      error?: string;
    };
    throw new PdfDownloadError(
      errPayload.detail ||
        errPayload.error ||
        "Unable to generate the official PDF report right now. Please try again."
    );
  }

  const blob = await res.blob();
  if (!blob || blob.size === 0) {
    throw new PdfDownloadError(
      "The generated PDF file was empty. Please try downloading again."
    );
  }

  // Verify the response is a genuine PDF stream (avoid saving HTML error pages as .pdf)
  const headerText = await blob.slice(0, 8).text();
  if (!headerText.startsWith("%PDF")) {
    throw new PdfDownloadError(
      "The server did not return a valid PDF document. Please refresh and try again."
    );
  }

  const headerFilename = parseFilenameFromContentDisposition(
    res.headers.get("content-disposition")
  );
  const filename =
    headerFilename || buildOfficialPdfFilename(options.domain ?? "skin");

  triggerSingleBrowserPdfDownload(blob, filename);
  return { ok: true, filename };
}
