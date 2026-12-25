"use client";

import { useState } from "react";
import {
  buildSinglePageJpegPdf,
  renderMemberCardToCanvas,
  resolveMemberCardDisplayData,
} from "@/lib/memberId/cardExport";
import type { PublicUser } from "@/lib/serverStore";

function BotanicalMolecularCrest({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="32" cy="32" r="28" />
      <path d="M16 48C27 37 37 27 48 16" />
      <path d="M18 39c-2-7 3-13 10-11-1 7-4 11-10 11z" />
      <path d="M25 30c-1-8 4-15 11-12-1 8-5 12-11 12z" />
      <path d="M33 22c0-7 5-11 11-9-1 6-5 9-11 9z" />
      <path d="M36 36l10-3 4 10-10 3-4-10z" />
      <circle cx="36" cy="36" r="2.2" fill="#FAF6EB" />
      <circle cx="46" cy="33" r="2.1" fill="#FAF6EB" />
      <circle cx="50" cy="43" r="2" fill="#FAF6EB" />
      <circle cx="40" cy="46" r="2.2" fill="#FAF6EB" />
    </svg>
  );
}

function OrnamentalDivider() {
  return (
    <div className="flex items-center gap-2 text-[#C5A477]" aria-hidden="true">
      <div className="h-[1px] flex-1 bg-[#C5A477]/75" />
      <svg viewBox="0 0 120 14" fill="none" className="h-3 w-24 shrink-0">
        <path
          d="M2 7c18-3.5 34-4.5 46 0-12 4.5-28 3.5-46 0zM118 7c-18-3.5-34-4.5-46 0 12 4.5 28 3.5 46 0z"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <path
          d="M60 2l9 5-9 5-9-5 9-5z"
          stroke="currentColor"
          strokeWidth="1.2"
        />
      </svg>
      <div className="h-[1px] flex-1 bg-[#C5A477]/75" />
    </div>
  );
}

function MemberSilhouettePlaceholder() {
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full" aria-hidden="true">
      <defs>
        <radialGradient id="sb4uPhotoDisc" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#FCF9F2" />
          <stop offset="100%" stopColor="#F3ECE0" />
        </radialGradient>
        <linearGradient id="sb4uGoldSil" x1="25%" y1="15%" x2="75%" y2="85%">
          <stop offset="0%" stopColor="#D6BD94" />
          <stop offset="60%" stopColor="#C5AA7E" />
          <stop offset="100%" stopColor="#B29568" />
        </linearGradient>
      </defs>
      <rect width="200" height="200" fill="url(#sb4uPhotoDisc)" />
      <path
        d="M32 186c4-36 32-54 48-58h40c16 4 44 22 48 58H32z"
        fill="url(#sb4uGoldSil)"
      />
      <rect x="86" y="106" width="28" height="24" fill="url(#sb4uGoldSil)" />
      <path
        d="M64 88c0-28 16-46 36-46s36 18 36 46c0 16-6 26-14 26H78c-8 0-14-10-14-26z"
        fill="url(#sb4uGoldSil)"
      />
      <ellipse cx="100" cy="88" rx="22" ry="26" fill="#E5D3B3" />
      <ellipse
        cx="97"
        cy="67"
        rx="24"
        ry="13"
        transform="rotate(-12 97 67)"
        fill="url(#sb4uGoldSil)"
      />
    </svg>
  );
}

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

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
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
  const [customPhotoUrl, setCustomPhotoUrl] = useState<string | null>(avatarUrl);
  const [downloadingFormat, setDownloadingFormat] = useState<"png" | "pdf" | null>(
    null
  );
  const [exportError, setExportError] = useState("");

  const activePhoto = customPhotoUrl || avatarUrl || card.avatarSrc;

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

  const handlePhotoPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCustomPhotoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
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
      const loadedAvatar = activePhoto ? await loadHtmlImage(activePhoto) : null;
      const canvas = renderMemberCardToCanvas(card, {
        hideEmail: hideEmailOnExport,
        avatarImage: loadedAvatar,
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
      const loadedAvatar = activePhoto ? await loadHtmlImage(activePhoto) : null;
      const canvas = renderMemberCardToCanvas(card, {
        hideEmail: hideEmailOnExport,
        avatarImage: loadedAvatar,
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
      className="flex flex-col gap-3.5"
    >
      {/* Luxury Ivory & Champagne Gold Physical-Style Digital Member Card */}
      <div className="rounded-3xl bg-gradient-to-br from-[#F4EFE5] to-[#ECE5D8] p-3 sm:p-5">
        <div className="relative overflow-hidden rounded-[22px] border border-[#E7DFCE] bg-gradient-to-br from-[#FDFBF5] via-[#FAF6EB] to-[#F6EFE0] p-3 sm:p-4 shadow-[0_24px_52px_-16px_rgba(62,48,28,0.24)]">
          {/* Inner metallic champagne-gold frame matching reference design */}
          <div className="rounded-[16px] border-[1.5px] border-[#C5A477] px-5 py-5 sm:px-8 sm:py-6 flex flex-col gap-5">
            {/* Header Row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-[#A98650]">
                <BotanicalMolecularCrest className="h-9 w-9 sm:h-11 sm:w-11 shrink-0" />
                <span className="font-display text-[26px] sm:text-[31px] leading-none tracking-[0.01em] text-[#A98650]">
                  Skinbeauty4u
                </span>
              </div>
              <span
                id="digital-member-card-heading"
                className="font-label text-[11px] sm:text-[13px] uppercase tracking-[0.16em] text-[#8B714A]"
              >
                Digital Member Card
              </span>
            </div>

            <OrnamentalDivider />

            {/* Body Grid: Circular Framed Portrait + Structured Metadata */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 items-center py-1">
              {/* Left: Double Gold Concentric Frame Photo */}
              <div className="md:col-span-5 flex justify-center">
                <div className="relative h-[186px] w-[186px] sm:h-[212px] sm:w-[212px] rounded-full border border-[#C5A477]/80 p-1.5 flex items-center justify-center">
                  {/* Cardinal accent dots */}
                  <span
                    aria-hidden="true"
                    className="absolute top-[2px] left-1/2 -translate-x-1/2 text-[7px] leading-none tracking-[2px] text-[#9C7A46]"
                  >
                    ••
                  </span>
                  <span
                    aria-hidden="true"
                    className="absolute bottom-[2px] left-1/2 -translate-x-1/2 text-[7px] leading-none tracking-[2px] text-[#9C7A46]"
                  >
                    ••
                  </span>
                  <span
                    aria-hidden="true"
                    className="absolute left-[1px] top-1/2 -translate-y-1/2 rotate-90 text-[7px] leading-none tracking-[2px] text-[#9C7A46]"
                  >
                    ••
                  </span>
                  <span
                    aria-hidden="true"
                    className="absolute right-[1px] top-1/2 -translate-y-1/2 rotate-90 text-[7px] leading-none tracking-[2px] text-[#9C7A46]"
                  >
                    ••
                  </span>

                  <div className="h-full w-full rounded-full border-[3px] border-[#C5A477] p-1 flex items-center justify-center">
                    <div className="relative h-full w-full rounded-full border border-[#C5A477]/90 overflow-hidden bg-[#F8F3E8]">
                      {activePhoto ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={activePhoto}
                          alt={customPhotoUrl || avatarUrl ? card.realName : card.avatarAlt}
                          data-testid="member-card-avatar-img"
                          className="h-full w-full object-cover object-center"
                        />
                      ) : (
                        <>
                          <MemberSilhouettePlaceholder />
                          <span className="pointer-events-none absolute inset-x-0 bottom-3 px-2 text-center font-body text-[9px] leading-tight tracking-[0.08em] uppercase text-[#7A6448]">
                            Complete Profile Gender
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Clean Metadata Fields */}
              <div className="md:col-span-7 flex flex-col gap-3.5 text-center md:text-left">
                <div className="flex flex-col gap-0.5">
                  <span className="font-body text-[10.5px] uppercase tracking-[0.14em] text-[#8C7452]">
                    Member Name
                  </span>
                  <p
                    data-testid="member-card-real-name"
                    className="font-display text-[26px] sm:text-[32px] font-semibold leading-tight text-[#27211C] break-words"
                  >
                    {card.realName}
                  </p>
                </div>

                <div className="flex flex-col gap-0.5">
                  <span className="font-body text-[10.5px] uppercase tracking-[0.14em] text-[#8C7452]">
                    Member ID
                  </span>
                  <p
                    data-testid="member-card-id"
                    className="font-body text-[18px] sm:text-[20px] font-semibold tracking-[0.06em] text-[#27211C]"
                  >
                    {card.memberId}
                  </p>
                </div>

                <div className="flex flex-col gap-0.5">
                  <span className="font-body text-[10.5px] uppercase tracking-[0.14em] text-[#8C7452]">
                    Membership Plan
                  </span>
                  <p
                    data-testid="member-card-membership"
                    className="font-body text-[15.5px] sm:text-[17px] font-medium uppercase tracking-[0.05em] text-[#27211C]"
                  >
                    {card.membershipLabel}
                  </p>
                </div>

                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-1 max-w-[460px] mx-auto md:mx-0">
                  <div className="flex flex-col gap-0.5">
                    <dt className="font-body text-[10.5px] uppercase tracking-[0.14em] text-[#8C7452]">
                      Member Since
                    </dt>
                    <dd className="font-body text-[13.5px] sm:text-[14.5px] font-medium uppercase text-[#27211C]">
                      {card.memberSince}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="font-body text-[10.5px] uppercase tracking-[0.14em] text-[#8C7452]">
                      Account Status
                    </dt>
                    <dd className="inline-flex items-center justify-center md:justify-start gap-1.5 font-body text-[13.5px] sm:text-[14.5px] font-medium uppercase text-[#27211C]">
                      <span
                        aria-hidden="true"
                        className={`inline-block h-2.5 w-2.5 rounded-full ${
                          card.statusLabel === "Active"
                            ? "bg-[#C5A068]"
                            : "bg-[#A23E34]"
                        }`}
                      />
                      <span>{card.statusLabel}</span>
                    </dd>
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex flex-col gap-0.5">
                    <dt className="font-body text-[10.5px] uppercase tracking-[0.14em] text-[#8C7452]">
                      Gender
                    </dt>
                    <dd
                      data-testid="member-card-gender"
                      className="font-body text-[13.5px] sm:text-[14.5px] font-medium uppercase text-[#27211C]"
                    >
                      {card.genderLabel}
                    </dd>
                  </div>
                </dl>

                {!hideEmailOnExport && (
                  <p className="font-body text-[11.5px] text-[#7A6448] break-all pt-0.5">
                    Registered Email:{" "}
                    <span data-testid="member-card-email" className="text-[#3A332C]">
                      {card.email}
                    </span>
                  </p>
                )}

                {!card.gender && (
                  <p
                    role="status"
                    className="rounded-lg border border-[#E4D1AA] bg-[#FBF4E6] px-2.5 py-1 font-body text-[11.5px] text-[#7A5B2B]"
                  >
                    Gender not recorded yet — select Male or Female in My Profile to unlock your gender-based member avatar.
                  </p>
                )}
              </div>
            </div>

            <OrnamentalDivider />

            {/* Footer Tagline */}
            <p className="text-center font-label text-[10.5px] sm:text-[12px] uppercase tracking-[0.2em] text-[#8A714C]">
              YOUR SKIN, YOUR HAIR, OUR SCIENCE
            </p>
          </div>
        </div>
      </div>

      {/* Action Controls Bar cleanly outside the card artwork */}
      <div className="rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {user.memberId && (
            <button
              type="button"
              onClick={() => void handleCopyId()}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-full border border-[#C5A477] bg-[#FAF8F2] px-3.5 py-1.5 font-body text-[12px] font-medium text-[#27211C] hover:bg-[#EFE5D1] transition-colors"
            >
              <CopyIcon className="h-3.5 w-3.5" />
              <span>{copied ? "Copied ID!" : "Copy Member ID"}</span>
            </button>
          )}

          <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-full border border-[#D8CEB8] bg-[#FFFFFF] px-3.5 py-1.5 font-body text-[12px] text-[#4A433D] hover:border-[#8D6E42]">
            <span>{activePhoto ? "Change Card Photo" : "Add Card Photo"}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoPicked}
              className="sr-only"
            />
          </label>

          {activePhoto && !avatarUrl && (
            <button
              type="button"
              onClick={() => setCustomPhotoUrl(null)}
              className="cursor-pointer font-body text-[12px] text-[#7A6448] underline underline-offset-4 hover:text-[#27211C]"
            >
              Reset Photo
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 cursor-pointer rounded-full border border-[#D8CEB8] bg-[#FAF8F2] px-3 py-1.5 font-body text-[12px] text-[#4A433D]">
            <input
              type="checkbox"
              checked={hideEmailOnExport}
              onChange={(e) => setHideEmailOnExport(e.target.checked)}
              className="accent-[#0F3D2E] cursor-pointer"
            />
            <span>Hide email for sharing</span>
          </label>

          <button
            type="button"
            disabled={downloadingFormat !== null}
            onClick={() => void handleDownloadPng()}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-full border border-[#27211C] bg-[#FFFFFF] px-4 py-1.5 font-body text-[12px] font-medium text-[#27211C] hover:bg-[#FAF8F2] disabled:opacity-60"
          >
            <DownloadIcon className="h-3.5 w-3.5" />
            <span>
              {downloadingFormat === "png" ? "Rendering PNG..." : "Download PNG"}
            </span>
          </button>

          <button
            type="button"
            disabled={downloadingFormat !== null}
            onClick={() => void handleDownloadPdf()}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-full bg-[#27211C] text-[#FAF8F2] border border-[#C5A477]/70 px-4 py-1.5 font-body text-[12px] font-medium hover:bg-[#3A312A] disabled:opacity-60"
          >
            <DownloadIcon className="h-3.5 w-3.5" />
            <span>
              {downloadingFormat === "pdf" ? "Rendering PDF..." : "Download PDF"}
            </span>
          </button>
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
