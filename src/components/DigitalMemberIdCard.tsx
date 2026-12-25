"use client";

import Image from "next/image";
import { useState } from "react";
import { AlbaLogoMark } from "@/components/Icons";
import {
  buildSinglePageJpegPdf,
  renderMemberCardToCanvas,
  resolveMemberCardDisplayData,
} from "@/lib/memberId/cardExport";
import type { PublicUser } from "@/lib/serverStore";

function CopyIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function DownloadIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] || "";
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function DigitalMemberIdCard({
  user,
  avatarUrl = null,
}: {
  user: PublicUser;
  avatarUrl?: string | null;
}) {
  const card = resolveMemberCardDisplayData(user);
  const [copied, setCopied] = useState(false);
  const [hideEmailOnExport, setHideEmailOnExport] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState<"png" | "pdf" | null>(
    null
  );
  const [exportError, setExportError] = useState("");

  const handleCopyId = async () => {
    if (!user.memberId) return;
    try {
      await navigator.clipboard.writeText(user.memberId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const triggerDownloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadPng = async () => {
    setExportError("");
    setDownloadingFormat("png");
    try {
      const canvas = renderMemberCardToCanvas(card, {
        hideEmail: hideEmailOnExport,
      });
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png", 1)
      );
      if (!blob) throw new Error("Unable to render PNG card.");
      const safeId = card.memberId.replace(/[^A-Z0-9-]/gi, "");
      triggerDownloadBlob(blob, `Skinbeauty4u-Member-Card-${safeId}.png`);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Unable to download PNG card."
      );
    } finally {
      setDownloadingFormat(null);
    }
  };

  const handleDownloadPdf = async () => {
    setExportError("");
    setDownloadingFormat("pdf");
    try {
      const canvas = renderMemberCardToCanvas(card, {
        hideEmail: hideEmailOnExport,
      });
      const jpegDataUrl = canvas.toDataURL("image/jpeg", 0.94);
      const jpegBytes = dataUrlToBytes(jpegDataUrl);
      const pdfBytes = buildSinglePageJpegPdf(
        jpegBytes,
        canvas.width,
        canvas.height
      );
      const pdfBuffer = pdfBytes.buffer.slice(
        pdfBytes.byteOffset,
        pdfBytes.byteOffset + pdfBytes.byteLength
      ) as ArrayBuffer;
      const safeId = card.memberId.replace(/[^A-Z0-9-]/gi, "");
      triggerDownloadBlob(
        new Blob([pdfBuffer], { type: "application/pdf" }),
        `Skinbeauty4u-Member-Card-${safeId}.pdf`
      );
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Unable to download PDF card."
      );
    } finally {
      setDownloadingFormat(null);
    }
  };

  return (
    <section
      aria-labelledby="digital-member-card-heading"
      className="flex flex-col gap-3"
    >
      <div className="relative overflow-hidden rounded-3xl border border-[#C5A477] bg-gradient-to-br from-[#FDFBF6] via-[#F9F2E2] to-[#EFE1C3] p-6 sm:p-8 shadow-[0_22px_50px_-20px_rgba(145,121,88,0.34)]">
        {/* Decorative metallic hairline frame */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 rounded-2xl border border-[#C5A477]/40"
        />

        <div className="relative z-10 flex flex-col gap-6">
          {/* Card Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#C5A477]/40">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#C5A477]/80 bg-[#FFFFFF]/80 text-[#27211C] shadow-xs">
                <AlbaLogoMark className="h-5 w-5" />
              </div>
              <div>
                <p className="font-display italic text-[24px] sm:text-[26px] leading-none text-[#27211C] tracking-[0.01em]">
                  Skinbeauty4u
                </p>
                <p
                  id="digital-member-card-heading"
                  className="font-label text-[9.5px] uppercase tracking-[0.18em] text-[#7A6448] mt-1"
                >
                  Digital Member Card
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {avatarUrl && (
                <Image
                  src={avatarUrl}
                  alt={card.realName}
                  width={40}
                  height={40}
                  className="h-10 w-10 rounded-full object-cover border border-[#C5A477]"
                />
              )}
              <span
                className={`inline-flex items-center rounded-full border px-3 py-1 font-label text-[10px] uppercase tracking-[0.12em] ${
                  card.statusLabel === "Active"
                    ? "border-[#B8D0C3] bg-[#EAF2EE] text-[#0F3D2E]"
                    : "border-[#E8C5BF] bg-[#FBECEA] text-[#8E352B]"
                }`}
              >
                {card.statusLabel}
              </span>
            </div>
          </div>

          {/* Primary Identity Row */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
            <div className="md:col-span-7 flex flex-col gap-1">
              <span className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                Member Name
              </span>
              <p
                data-testid="member-card-real-name"
                className="font-display text-[26px] sm:text-[30px] leading-tight font-medium text-[#27211C] break-words"
              >
                {card.realName}
              </p>
            </div>

            <div className="md:col-span-5 flex flex-col gap-1.5">
              <span className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                Member ID
              </span>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#C5A477]/80 bg-[#FFFFFF]/90 px-4 py-2.5 shadow-2xs">
                <span
                  data-testid="member-card-id"
                  className="font-mono text-[17px] sm:text-[18px] font-semibold tracking-[0.08em] text-[#27211C]"
                >
                  {card.memberId}
                </span>
                {user.memberId && (
                  <button
                    type="button"
                    onClick={() => void handleCopyId()}
                    className="cursor-pointer inline-flex items-center gap-1 rounded-full border border-[#D8CEB8] bg-[#FAF8F2] px-2.5 py-1 font-label text-[10px] uppercase tracking-[0.08em] text-[#27211C] hover:border-[#8D6E42] transition-colors"
                  >
                    <CopyIcon className="h-3 w-3" />
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Metadata Grid */}
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#C5A477]/35">
            <div className="flex flex-col gap-0.5 min-w-0">
              <dt className="font-label text-[9.5px] uppercase tracking-[0.14em] text-[#7A6448]">
                Registered Email
              </dt>
              <dd className="font-body text-[13.5px] font-medium text-[#3A332C] truncate">
                {hideEmailOnExport ? card.maskedEmail : card.email}
              </dd>
            </div>

            <div className="flex flex-col gap-0.5">
              <dt className="font-label text-[9.5px] uppercase tracking-[0.14em] text-[#7A6448]">
                Membership
              </dt>
              <dd
                data-testid="member-card-membership"
                className="font-display text-[17px] font-medium text-[#0F3D2E]"
              >
                {card.membershipLabel}
              </dd>
            </div>

            <div className="flex flex-col gap-0.5">
              <dt className="font-label text-[9.5px] uppercase tracking-[0.14em] text-[#7A6448]">
                Member Since
              </dt>
              <dd className="font-body text-[13.5px] font-medium text-[#27211C]">
                {card.memberSince}
              </dd>
            </div>
          </dl>

          {/* Footer Tagline & Export Bar */}
          <div className="pt-3 border-t border-[#C5A477]/35 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <span className="font-label text-[9.5px] uppercase tracking-[0.18em] text-[#7A6448]">
              YOUR SKIN, YOUR HAIR, OUR SCIENCE
            </span>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-2 cursor-pointer rounded-full border border-[#D8CEB8] bg-[#FFFFFF]/80 px-3 py-1.5 font-body text-[12px] text-[#4A433D]">
                <input
                  type="checkbox"
                  checked={hideEmailOnExport}
                  onChange={(e) => setHideEmailOnExport(e.target.checked)}
                  className="accent-[#0F3D2E] cursor-pointer"
                />
                <span>Hide email on download</span>
              </label>

              <button
                type="button"
                disabled={downloadingFormat !== null}
                onClick={() => void handleDownloadPng()}
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-full border border-[#27211C] bg-[#FFFFFF] px-3.5 py-1.5 font-body text-[12px] font-medium text-[#27211C] hover:bg-[#FAF8F2] disabled:opacity-60"
              >
                <DownloadIcon className="h-3.5 w-3.5" />
                <span>
                  {downloadingFormat === "png" ? "Rendering..." : "Download PNG"}
                </span>
              </button>

              <button
                type="button"
                disabled={downloadingFormat !== null}
                onClick={() => void handleDownloadPdf()}
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-full bg-[#27211C] text-[#FAF8F2] border border-[#C5A477]/70 px-3.5 py-1.5 font-body text-[12px] font-medium hover:bg-[#3A312A] disabled:opacity-60"
              >
                <DownloadIcon className="h-3.5 w-3.5" />
                <span>
                  {downloadingFormat === "pdf" ? "Rendering..." : "Download PDF"}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {exportError && (
        <p role="alert" className="font-body text-[12.5px] text-[#8E2A2A]">
          {exportError}
        </p>
      )}
    </section>
  );
}
