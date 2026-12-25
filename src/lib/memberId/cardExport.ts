import { formatGenderLabel, normalizeUserGender, type UserGender } from "@/lib/memberId/gender";
import { maskEmailForPrivacy } from "@/lib/memberId/generator";
import type { PublicUser } from "@/lib/serverStore";

export interface MemberCardDisplayData {
  realName: string;
  memberId: string;
  email: string;
  maskedEmail: string;
  gender: UserGender | null;
  genderLabel: string;
  avatarSrc: string | null;
  avatarAlt: string;
  membershipLabel: string;
  memberSince: string;
  statusLabel: "Active" | "Suspended";
}

export function resolveMemberAvatarAsset(gender: UserGender | null | undefined): {
  avatarSrc: string | null;
  avatarAlt: string;
} {
  const normalized = normalizeUserGender(gender);
  if (normalized === "male") {
    return {
      avatarSrc: "/images/avatars/male-avatar.png",
      avatarAlt: "Skinbeauty4u male member illustrated avatar",
    };
  }
  if (normalized === "female") {
    return {
      avatarSrc: "/images/avatars/female-avatar.png",
      avatarAlt: "Skinbeauty4u female member illustrated avatar",
    };
  }
  return {
    avatarSrc: null,
    avatarAlt: "Profile gender selection required for member avatar",
  };
}

export function formatMembershipLabel(
  user: Pick<PublicUser, "plan" | "isFounder" | "isCeo">
): string {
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
  return d
    .toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    })
    .toUpperCase();
}

/**
 * Resolves display fields strictly from real authenticated user data.
 * Never substitutes email address or Member ID for real name.
 */
export function resolveMemberCardDisplayData(
  user: Pick<
    PublicUser,
    | "name"
    | "memberId"
    | "email"
    | "gender"
    | "plan"
    | "isFounder"
    | "isCeo"
    | "accountStatus"
    | "createdAt"
  >
): MemberCardDisplayData {
  const rawName = (user.name || "").trim();
  const cleanEmail = (user.email || "").trim().toLowerCase();
  const memberId = (user.memberId || "").trim().toUpperCase() || "PENDING";
  const looksLikeEmailOrId =
    !rawName ||
    rawName.toLowerCase() === cleanEmail ||
    rawName.toUpperCase() === memberId;
  const resolvedGender = normalizeUserGender(user.gender);
  const avatar = resolveMemberAvatarAsset(resolvedGender);

  return {
    realName: looksLikeEmailOrId ? "Skinbeauty4u Member" : rawName,
    memberId,
    email: cleanEmail || "Not provided",
    maskedEmail: cleanEmail ? maskEmailForPrivacy(cleanEmail) : "Hidden",
    gender: resolvedGender,
    genderLabel: formatGenderLabel(resolvedGender),
    avatarSrc: avatar.avatarSrc,
    avatarAlt: avatar.avatarAlt,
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

function drawOrnamentalDivider(
  ctx: CanvasRenderingContext2D,
  xStart: number,
  xEnd: number,
  y: number
) {
  const mid = (xStart + xEnd) / 2;
  ctx.save();
  ctx.strokeStyle = "#C5A477";
  ctx.lineWidth = 1.6;

  // Left & right main horizontal lines
  ctx.beginPath();
  ctx.moveTo(xStart, y);
  ctx.lineTo(mid - 74, y);
  ctx.moveTo(mid + 74, y);
  ctx.lineTo(xEnd, y);
  ctx.stroke();

  // Subtle ornamental center diamond filigree (< ◆ >)
  ctx.beginPath();
  ctx.moveTo(mid - 74, y);
  ctx.quadraticCurveTo(mid - 34, y - 5, mid - 14, y);
  ctx.quadraticCurveTo(mid - 34, y + 5, mid - 74, y);
  ctx.moveTo(mid + 74, y);
  ctx.quadraticCurveTo(mid + 34, y - 5, mid + 14, y);
  ctx.quadraticCurveTo(mid + 34, y + 5, mid + 74, y);
  ctx.moveTo(mid, y - 7);
  ctx.lineTo(mid + 12, y);
  ctx.lineTo(mid, y + 7);
  ctx.lineTo(mid - 12, y);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawBotanicalMolecularCrest(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number
) {
  ctx.save();
  ctx.strokeStyle = "#A98650";
  ctx.fillStyle = "#A98650";
  ctx.lineWidth = 2;

  // Outer circle
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  // Diagonal botanical stem curve
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.56, cy + r * 0.56);
  ctx.quadraticCurveTo(cx - r * 0.05, cy - r * 0.05, cx + r * 0.56, cy - r * 0.56);
  ctx.stroke();

  // Leaves along top-left
  ctx.lineWidth = 1.7;
  const drawLeaf = (lx: number, ly: number, angle: number, len: number, wid: number) => {
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.5, -wid, len, 0);
    ctx.quadraticCurveTo(len * 0.5, wid, 0, 0);
    ctx.stroke();
    ctx.restore();
  };
  drawLeaf(cx - r * 0.48, cy + r * 0.25, -1.05, r * 0.42, r * 0.16);
  drawLeaf(cx - r * 0.25, cy - r * 0.02, -1.25, r * 0.48, r * 0.18);
  drawLeaf(cx + r * 0.02, cy - r * 0.28, -0.75, r * 0.44, r * 0.15);

  // Subtle molecular nodes on bottom-right half
  const nodes: [number, number, number][] = [
    [cx + r * 0.14, cy + r * 0.12, 3.2],
    [cx + r * 0.45, cy + r * 0.02, 2.8],
    [cx + r * 0.26, cy + r * 0.46, 3.2],
    [cx + r * 0.58, cy + r * 0.34, 2.5],
  ];
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(nodes[0][0], nodes[0][1]);
  ctx.lineTo(nodes[1][0], nodes[1][1]);
  ctx.lineTo(nodes[3][0], nodes[3][1]);
  ctx.moveTo(nodes[0][0], nodes[0][1]);
  ctx.lineTo(nodes[2][0], nodes[2][1]);
  ctx.lineTo(nodes[3][0], nodes[3][1]);
  ctx.stroke();

  for (const [nx, ny, nr] of nodes) {
    ctx.beginPath();
    ctx.arc(nx, ny, nr, 0, Math.PI * 2);
    ctx.fillStyle = "#FAF7EE";
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawSilhouettePortrait(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  // Warm parchment circular backdrop inside frame
  const discGrad = ctx.createRadialGradient(cx, cy - r * 0.25, r * 0.1, cx, cy, r);
  discGrad.addColorStop(0, "#FCF9F2");
  discGrad.addColorStop(1, "#F3ECE0");
  ctx.fillStyle = discGrad;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  // Elegant champagne-gold silhouette matching reference visual
  const silGrad = ctx.createLinearGradient(cx - r * 0.5, cy - r * 0.6, cx + r * 0.5, cy + r * 0.85);
  silGrad.addColorStop(0, "#D6BD94");
  silGrad.addColorStop(0.6, "#C5AA7E");
  silGrad.addColorStop(1, "#B29568");
  ctx.fillStyle = silGrad;

  // Shoulders bust
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.72, cy + r * 0.84);
  ctx.quadraticCurveTo(cx - r * 0.68, cy + r * 0.34, cx - r * 0.20, cy + r * 0.26);
  ctx.lineTo(cx + r * 0.20, cy + r * 0.26);
  ctx.quadraticCurveTo(cx + r * 0.68, cy + r * 0.34, cx + r * 0.72, cy + r * 0.84);
  ctx.closePath();
  ctx.fill();

  // Neck
  ctx.fillRect(cx - r * 0.14, cy + r * 0.08, r * 0.28, r * 0.24);

  // Soft hair silhouette + head oval
  ctx.beginPath();
  ctx.ellipse(cx, cy - r * 0.14, r * 0.38, r * 0.42, 0, Math.PI * 0.82, Math.PI * 2.18);
  ctx.quadraticCurveTo(cx + r * 0.42, cy + r * 0.16, cx + r * 0.24, cy + r * 0.16);
  ctx.lineTo(cx - r * 0.24, cy + r * 0.16);
  ctx.quadraticCurveTo(cx - r * 0.42, cy + r * 0.16, cx - r * 0.37, cy - r * 0.05);
  ctx.closePath();
  ctx.fill();

  // Inner soft highlight on face profile
  ctx.fillStyle = "#E5D3B3";
  ctx.beginPath();
  ctx.ellipse(cx, cy - r * 0.10, r * 0.23, r * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hair sweep across brow
  ctx.fillStyle = silGrad;
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.03, cy - r * 0.32, r * 0.25, r * 0.14, -0.22, 0, Math.PI * 2);
  ctx.fill();

  // "MEMBER PHOTO" subtle caption inside lower portion of circle
  ctx.fillStyle = "#7A6448";
  ctx.font = "600 17px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("MEMBER PHOTO", cx, cy + r * 0.68);
  ctx.textAlign = "left";

  ctx.restore();
}

export function renderMemberCardToCanvas(
  data: MemberCardDisplayData,
  options?: { hideEmail?: boolean; avatarImage?: HTMLImageElement | null }
): HTMLCanvasElement {
  const width = 1400;
  const height = 860;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D rendering is not supported in this browser.");
  }

  // Soft studio parchment outer background with subtle radial vignette
  const studioGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    120,
    width * 0.5,
    height * 0.5,
    width * 0.72
  );
  studioGrad.addColorStop(0, "#F6F2E9");
  studioGrad.addColorStop(1, "#EAE4D7");
  ctx.fillStyle = studioGrad;
  ctx.fillRect(0, 0, width, height);

  const cardX = 64;
  const cardY = 58;
  const cardW = width - 128;
  const cardH = height - 116;

  // Ambient card drop shadow matching luxury physical card mockup
  ctx.save();
  ctx.shadowColor = "rgba(62, 48, 28, 0.22)";
  ctx.shadowBlur = 42;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 20;
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 30);
  const cardGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  cardGrad.addColorStop(0, "#FDFBF5");
  cardGrad.addColorStop(0.55, "#FAF6EB");
  cardGrad.addColorStop(1, "#F6EFE0");
  ctx.fillStyle = cardGrad;
  ctx.fill();
  ctx.restore();

  // Crisp subtle outer ivory edge bevel
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 30);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#E7DFCE";
  ctx.stroke();

  // Inner metallic champagne-gold frame
  drawRoundedRectPath(ctx, cardX + 20, cardY + 20, cardW - 40, cardH - 40, 22);
  const goldStroke = ctx.createLinearGradient(
    cardX + 20,
    cardY + 20,
    cardX + cardW - 20,
    cardY + cardH - 20
  );
  goldStroke.addColorStop(0, "#C5A477");
  goldStroke.addColorStop(0.35, "#D9C198");
  goldStroke.addColorStop(0.7, "#B08B55");
  goldStroke.addColorStop(1, "#C9AA79");
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = goldStroke;
  ctx.stroke();

  // Header row: Botanical emblem + Skinbeauty4u wordmark (left) | DIGITAL MEMBER CARD (right)
  drawBotanicalMolecularCrest(ctx, cardX + 94, cardY + 86, 36);

  ctx.fillStyle = "#A98650";
  ctx.font = "500 46px Georgia, 'Times New Roman', serif";
  ctx.fillText("Skinbeauty4u", cardX + 146, cardY + 101);

  ctx.textAlign = "right";
  ctx.fillStyle = "#8B714A";
  ctx.font = "500 22px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText("D I G I T A L   M E M B E R   C A R D", cardX + cardW - 64, cardY + 97);
  ctx.textAlign = "left";

  // Top ornamental divider
  drawOrnamentalDivider(ctx, cardX + 58, cardX + cardW - 58, cardY + 148);

  // Left Column: Circular Framed Member Photo with double gold rings & cardinal dots
  const photoCx = cardX + 258;
  const photoCy = cardY + 382;
  const innerR = 148;
  const midR = 166;
  const outerR = 180;

  // Inner circle photo or soft champagne silhouette
  if (options?.avatarImage) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(photoCx, photoCy, innerR, 0, Math.PI * 2);
    ctx.clip();
    const img = options.avatarImage;
    const scale = Math.max((innerR * 2) / img.width, (innerR * 2) / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    ctx.drawImage(img, photoCx - drawW / 2, photoCy - drawH / 2, drawW, drawH);
    ctx.restore();
  } else {
    drawSilhouettePortrait(ctx, photoCx, photoCy, innerR);
  }

  // Concentric double metallic gold rings
  ctx.strokeStyle = "#C5A477";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(photoCx, photoCy, innerR + 2, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = goldStroke;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(photoCx, photoCy, midR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "#C5A477";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(photoCx, photoCy, outerR, 0, Math.PI * 2);
  ctx.stroke();

  // Cardinal double accent dots on middle ring space (12, 3, 6, 9 o'clock)
  const dotR = (midR + outerR) / 2;
  ctx.fillStyle = "#9C7A46";
  const drawDotPair = (angleRad: number) => {
    for (const offset of [-0.045, 0.045]) {
      const a = angleRad + offset;
      ctx.beginPath();
      ctx.arc(photoCx + Math.cos(a) * dotR, photoCy + Math.sin(a) * dotR, 2.7, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  drawDotPair(-Math.PI / 2);
  drawDotPair(0);
  drawDotPair(Math.PI / 2);
  drawDotPair(Math.PI);

  // Right Column: Exact Member Details Layout
  const colX = cardX + 510;
  let cursorY = cardY + 234;

  // MEMBER NAME
  ctx.fillStyle = "#8C7452";
  ctx.font = "500 18px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText("MEMBER NAME", colX, cursorY);

  ctx.fillStyle = "#27211C";
  ctx.font = "700 44px Georgia, 'Times New Roman', serif";
  ctx.fillText(data.realName.slice(0, 30), colX, cursorY + 50);

  // MEMBER ID
  cursorY += 108;
  ctx.fillStyle = "#8C7452";
  ctx.font = "500 18px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText("MEMBER ID", colX, cursorY);

  ctx.fillStyle = "#27211C";
  ctx.font = "600 28px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText(data.memberId, colX, cursorY + 34);

  // MEMBERSHIP PLAN
  cursorY += 86;
  ctx.fillStyle = "#8C7452";
  ctx.font = "500 18px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText("MEMBERSHIP PLAN", colX, cursorY);

  ctx.fillStyle = "#27211C";
  ctx.font = "600 25px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText(data.membershipLabel.toUpperCase(), colX, cursorY + 32);

  // Bottom 2-column sub-row: MEMBER SINCE & ACCOUNT STATUS (+ optional Registered Email if enabled)
  cursorY += 86;
  ctx.fillStyle = "#8C7452";
  ctx.font = "500 18px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText("MEMBER SINCE", colX, cursorY);
  ctx.fillText("ACCOUNT STATUS", colX + 365, cursorY);

  ctx.fillStyle = "#27211C";
  ctx.font = "500 23px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText(data.memberSince, colX, cursorY + 32);

  // Status dot + label
  ctx.beginPath();
  ctx.arc(colX + 373, cursorY + 24, 6.5, 0, Math.PI * 2);
  ctx.fillStyle = data.statusLabel === "Active" ? "#C5A068" : "#A23E34";
  ctx.fill();

  ctx.fillStyle = data.statusLabel === "Active" ? "#27211C" : "#8E352B";
  ctx.font = "600 24px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText(data.statusLabel.toUpperCase(), colX + 390, cursorY + 32);

  // Discreet Registered Email row below if privacy toggle is OFF
  if (!options?.hideEmail) {
    ctx.fillStyle = "#8C7452";
    ctx.font = "500 15px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    ctx.fillText(`REGISTERED EMAIL:  ${data.email.slice(0, 48)}`, colX, cursorY + 72);
  }

  // Bottom ornamental divider & footer tagline
  drawOrnamentalDivider(ctx, cardX + 58, cardX + cardW - 58, cardY + cardH - 96);

  ctx.textAlign = "center";
  ctx.fillStyle = "#8A714C";
  ctx.font = "500 20px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText(
    "Y O U R   S K I N ,   Y O U R   H A I R ,   O U R   S C I E N C E",
    cardX + cardW / 2,
    cardY + cardH - 50
  );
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

  startObj();
  pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  startObj();
  pushStr("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");

  startObj();
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  startObj();
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr("\nendstream\nendobj\n");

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
