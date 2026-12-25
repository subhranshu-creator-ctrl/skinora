import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { ensureAuthoritativeCreditAccount } from "@/lib/credits/service";
import { normalizeUserGender } from "@/lib/memberId/gender";
import { isValidMemberId, normalizeMemberId } from "@/lib/memberId/generator";
import { ensureMemberIdForAuthenticatedUser } from "@/lib/memberId/service";
import {
  findUserById,
  toPublicUser,
  type PublicUser,
} from "@/lib/serverStore";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const SESSION_COOKIE_NAME = "skinbeauty_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const DATA_DIR = path.join(process.cwd(), ".data");
const SECRET_PATH = path.join(DATA_DIR, ".auth-secret");

let cachedSecret: string | null = null;

function getSessionSecret(): string {
  const envSecret =
    process.env.AUTH_SECRET || process.env.SESSION_SECRET || "";
  if (envSecret.length >= 16) return envSecret;

  if (cachedSecret) return cachedSecret;

  try {
    const existing = fs.readFileSync(SECRET_PATH, "utf8").trim();
    if (existing.length >= 32) {
      cachedSecret = existing;
      return existing;
    }
  } catch {
    // Generate once below
  }

  const generated = crypto.randomBytes(32).toString("hex");
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SECRET_PATH, generated, { mode: 0o600 });
  } catch {
    // Fallback to in-memory secret if filesystem is read-only
  }
  cachedSecret = generated;
  return generated;
}

export function signInternalProxyValue(value: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(value)
    .digest("base64url");
}

export function signVerifiedAnalysisHeader(
  userId: string,
  analysisId: string
): string {
  const exp = Math.floor(Date.now() / 1000) + 120;
  const payload = `${userId}:${analysisId}:${exp}`;
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload, "utf8")
    .digest("hex");
  return `${payload}:${sig}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface SessionPayload {
  uid: string;
  exp: number;
}

export function createSessionToken(userId: string): string {
  const payload: SessionPayload = {
    uid: userId,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (!parsed.uid || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

export function getSessionCookieOptions(requestUrl?: string) {
  const isHttps =
    typeof requestUrl === "string" && requestUrl.startsWith("https://");
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: process.env.NODE_ENV === "production" && isHttps,
  };
}

export async function getSessionUser(): Promise<PublicUser | null> {
  const { configured } = getSupabaseConfig();

  if (configured) {
    const supabase = await createClient();
    if (!supabase) return null;

    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return null;
    }

    const metaName =
      typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name
        : typeof user.user_metadata?.name === "string"
          ? user.user_metadata.name
          : user.email?.split("@")[0] ?? "Member";

    const emailVerified = Boolean(user.email_confirmed_at || user.confirmed_at);

    const { user: authoritativeUser } = await ensureAuthoritativeCreditAccount({
      userId: user.id,
      email: user.email ?? "",
      name: metaName,
      emailVerified,
    });

    const metaWa =
      typeof user.user_metadata?.whatsapp_number === "string" &&
      user.user_metadata.whatsapp_number.trim()
        ? user.user_metadata.whatsapp_number.trim()
        : null;
    const metaPref: "email" | "whatsapp" =
      user.user_metadata?.preferred_report_delivery === "whatsapp"
        ? "whatsapp"
        : "email";

    const metaGender = normalizeUserGender(user.user_metadata?.gender);
    let hydratedUser: PublicUser = {
      ...authoritativeUser,
      gender: metaGender ?? authoritativeUser.gender ?? null,
      whatsappNumber: metaWa ?? authoritativeUser.whatsappNumber ?? null,
      whatsappVerified: Boolean(authoritativeUser.whatsappVerified),
      preferredReportDelivery:
        metaPref ?? authoritativeUser.preferredReportDelivery ?? "email",
    };

    try {
      const { data: profileData, error: profileErr } = await supabase.rpc(
        "get_own_user_profile"
      );
      if (!profileErr && profileData && typeof profileData === "object") {
        const p = profileData as Record<string, unknown>;
        hydratedUser = {
          ...hydratedUser,
          memberId:
            typeof p.memberId === "string" && isValidMemberId(p.memberId)
              ? normalizeMemberId(p.memberId)
              : hydratedUser.memberId ?? null,
          gender:
            normalizeUserGender(p.gender) ?? hydratedUser.gender ?? null,
          name:
            typeof p.fullName === "string" && p.fullName.trim()
              ? p.fullName.trim()
              : hydratedUser.name,
          email:
            typeof p.email === "string" && p.email.trim()
              ? p.email.trim().toLowerCase()
              : hydratedUser.email,
          whatsappNumber:
            typeof p.whatsappNumber === "string" && p.whatsappNumber.trim()
              ? p.whatsappNumber.trim()
              : null,
          whatsappVerified: Boolean(p.whatsappVerified),
          preferredReportDelivery:
            p.preferredReportDelivery === "whatsapp" ? "whatsapp" : "email",
          createdAt:
            typeof p.registeredAt === "string" && p.registeredAt.trim()
              ? p.registeredAt
              : hydratedUser.createdAt,
        };
      }
    } catch {
      // Optional before profile migration is applied
    }

    if (!hydratedUser.memberId) {
      const ensuredMember = await ensureMemberIdForAuthenticatedUser({
        userId: user.id,
        email: hydratedUser.email,
        fullName: hydratedUser.name,
        supabaseClient: supabase,
      }).catch(() => ({ memberId: null, registeredAt: null }));
      if (ensuredMember.memberId) {
        hydratedUser.memberId = ensuredMember.memberId;
      }
      if (ensuredMember.registeredAt) {
        hydratedUser.createdAt = ensuredMember.registeredAt;
      }
    }

    return hydratedUser;
  }

  // Fallback when Supabase environment variables are not configured yet
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const userId = verifySessionToken(token);
  if (!userId) return null;

  const stored = await findUserById(userId);
  if (!stored) return null;

  return toPublicUser(stored);
}

export async function getVerifiedAccessToken(): Promise<string | null> {
  const { configured } = getSupabaseConfig();
  if (configured) {
    const supabase = await createClient();
    if (!supabase) return null;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.access_token ?? null;
  }

  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
}
