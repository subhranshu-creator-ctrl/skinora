import { maskEmailForPrivacy } from "@/lib/memberId/generator";
import type { PublicUser } from "@/lib/serverStore";

export interface MemberCardDisplayData {
  realName: string;
  memberId: string;
  email: string;
  maskedEmail: string;
  membershipLabel: string;
  memberSince: string;
  statusLabel: "Active" | "Suspended";
}

export function formatMembershipLabel(user: Pick<PublicUser, "plan" | "isFounder" | "isCeo">): string {
  if (user.isFounder) return "Founder Access";
  if (user.isCeo) return "CEO Access";
  const plan = (user.plan || "free").trim().toLowerCase();
  if (plan === "free") return "Free Member";
  return `${plan.charAt(0).toUpperCase()}${plan.slice(1)} Member`;
}

export function formatMemberSinceDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "Registered Member";
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "Registered Member";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

/**
 * Resolves display fields strictly from real authenticated user data.
 * Never substitutes email address or Member ID for real name.
 */
export function resolveMemberCardDisplayData(
  user: Pick<PublicUser, "name" | "memberId" | "email" | "plan" | "isFounder" | "isCeo" | "accountStatus" | "createdAt">
): MemberCardDisplayData {
  const rawName = (user.name || "").trim();
  const cleanEmail = (user.email || "").trim().toLowerCase();
  const memberId = (user.memberId || "").trim().toUpperCase() || "Pending Sync";
  const looksLikeEmailOrId =
    !rawName ||
    rawName.toLowerCase() === cleanEmail ||
    rawName.toUpperCase() === memberId;

  return {
    realName: looksLikeEmailOrId ? "Skinbeauty4u Member" : rawName,
    memberId,
    email: cleanEmail || "Not provided",
    maskedEmail: cleanEmail ? maskEmailForPrivacy(cleanEmail) : "Hidden for Privacy",
    membershipLabel: formatMembershipLabel(user),
    memberSince: formatMemberSinceDate(user.createdAt),
    statusLabel: user.accountStatus === "suspended" ? "Suspended" : "Active",
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function renderMemberCardToCanvas(
  data: MemberCardDisplayData,
  options?: { hideEmail?: boolean }
): HTMLCanvasElement {
  const width = 1200;
  const height = 740;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D rendering is not supported in this browser.");
  }

  // Outer warm cream backdrop
  ctx.fillStyle = "#F5F0E5";
  ctx.fillRect(0, 0, width, height);

  // Luxury champagne-gold card frame
  drawRoundedRectPath(ctx, 28, 28, width - 56, height - 56, 36);
  const bgGrad = ctx.createLinearGradient(28, 28, width - 28, height - 28);
  bgGrad.addColorStop(0, "#FDFBF6");
  bgGrad.addColorStop(0.55, "#F9F3E4");
  bgGrad.addColorStop(1, "#EFE2C8");
  ctx.fillStyle = bgGrad;
  ctx.fill();

  ctx.lineWidth = 3;
  const goldStroke = ctx.createLinearGradient(28, 28, width - 28, height - 28);
  goldStroke.addColorStop(0, "#C5A477");
  goldStroke.addColorStop(0.5, "#E0C99E");
  goldStroke.addColorStop(1, "#9B7A4A");
  ctx.strokeStyle = goldStroke;
  ctx.stroke();

  // Inner fine double border
  drawRoundedRectPath(ctx, 44, 44, width - 88, height - 88, 26);
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = "rgba(182, 154, 105, 0.42)";
  ctx.stroke();

  // Subtle decorative gold emblem arc on top right
  ctx.save();
  ctx.strokeStyle = "rgba(197, 164, 119, 0.20)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(width - 140, 145, 92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(width - 140, 145, 64, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Header brand
  ctx.fillStyle = "#27211C";
  ctx.font = "italic 600 44px Georgia, serif";
  ctx.fillText("Skinbeauty4u", 84, 118);

  ctx.fillStyle = "#7A6448";
  ctx.font = "600 16px 'Courier New', monospace";
  ctx.fillText("DIGITAL MEMBER CARD", 84, 150);

  // Status badge pill on top right
  const pillW = 148;
  const pillH = 42;
  const pillX = width - 84 - pillW;
  const pillY = 88;
  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 21);
  ctx.fillStyle =
    data.statusLabel === "Active" ? "#EAF2EE" : "#FBECEA";
  ctx.fill();
  ctx.strokeStyle =
    data.statusLabel === "Active" ? "#B8D0C3" : "#E8C5BF";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle =
    data.statusLabel === "Active" ? "#0F3D2E" : "#8E352B";
  ctx.font = "700 15px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(data.statusLabel.toUpperCase(), pillX + pillW / 2, pillY + 26);
  ctx.textAlign = "left";

  // Divider line
  ctx.strokeStyle = "rgba(197, 164, 119, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(84, 186);
  ctx.lineTo(width - 84, 186);
  ctx.stroke();

  // Row 1: MEMBER NAME & MEMBER ID
  ctx.fillStyle = "#7A6448";
  ctx.font = "600 14px 'Courier New', monospace";
  ctx.fillText("MEMBER NAME", 84, 240);
  ctx.fillText("MEMBER ID", 720, 240);

  ctx.fillStyle = "#27211C";
  ctx.font = "600 38px Georgia, serif";
  ctx.fillText(data.realName.slice(0, 28), 84, 290);

  // Member ID champagne highlight pill
  drawRoundedRectPath(ctx, 720, 254, 396, 62, 14);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.strokeStyle = "#C5A477";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#27211C";
  ctx.font = "700 30px 'Courier New', monospace";
  ctx.fillText(data.memberId, 746, 295);

  // Row 2: REGISTERED EMAIL
  const emailDisplay = options?.hideEmail ? "Private (Hidden for Sharing)" : data.email;
  ctx.fillStyle = "#7A6448";
  ctx.font = "600 14px 'Courier New', monospace";
  ctx.fillText("REGISTERED EMAIL", 84, 366);

  ctx.fillStyle = "#3A332C";
  ctx.font = "500 24px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(emailDisplay.slice(0, 56), 84, 404);

  // Row 3: MEMBERSHIP & MEMBER SINCE
  ctx.fillStyle = "#7A6448";
  ctx.font = "600 14px 'Courier New', monospace";
  ctx.fillText("MEMBERSHIP", 84, 482);
  ctx.fillText("MEMBER SINCE", 460, 482);
  ctx.fillText("STATUS", 840, 482);

  ctx.fillStyle = "#0F3D2E";
  ctx.font = "600 26px Georgia, serif";
  ctx.fillText(data.membershipLabel, 84, 522);

  ctx.fillStyle = "#27211C";
  ctx.font = "500 24px Georgia, serif";
  ctx.fillText(data.memberSince, 460, 522);

  ctx.fillStyle = data.statusLabel === "Active" ? "#0F3D2E" : "#8E352B";
  ctx.font = "600 24px Georgia, serif";
  ctx.fillText(data.statusLabel, 840, 522);

  // Footer band
  ctx.strokeStyle = "rgba(197, 164, 119, 0.45)";
  ctx.beginPath();
  ctx.moveTo(84, 588);
  ctx.lineTo(width - 84, 588);
  ctx.stroke();

  ctx.fillStyle = "#7A6448";
  ctx.font = "600 15px 'Courier New', monospace";
  ctx.fillText("YOUR SKIN, YOUR HAIR, OUR SCIENCE", 84, 636);

  ctx.textAlign = "right";
  ctx.fillStyle = "#6B655D";
  ctx.font = "500 14px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("skinora-sand.vercel.app", width - 84, 636);
  ctx.textAlign = "left";

  return canvas;
}

/**
 * Wraps a JPEG byte stream inside a compliant single-page PDF document (72dpi landscape).
 * Pure client-safe TypeScript without external runtime font dependencies.
 */
export function buildSinglePageJpegPdf(
  jpegBytes: Uint8Array,
  imageWidth: number,
  imageHeight: number
): Uint8Array {
  const pageW = 612;
  const pageH = Math.round((imageHeight / imageWidth) * pageW);
  const enc = new TextEncoder();

  const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let cursor = 0;

  const pushStr = (s: string) => {
    const bytes = enc.encode(s);
    chunks.push(bytes);
    cursor += bytes.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    cursor += b.length;
  };

  pushStr("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n");

  const startObj = () => {
    offsets.push(cursor);
  };

  // 1: Catalog
  startObj();
  pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  // 2: Pages
  startObj();
  pushStr("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");

  // 3: Page
  startObj();
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  // 4: Image XObject (DCTDecode JPEG)
  startObj();
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr("\nendstream\nendobj\n");

  // 5: Content stream
  startObj();
  pushStr(
    `5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
  );

  const xrefOffset = cursor;
  pushStr(`xref\n0 ${offsets.length + 1}\n`);
  pushStr("0000000000 65535 f \n");
  for (const off of offsets) {
    pushStr(`${String(off).padStart(10, "0")} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  );

  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}
