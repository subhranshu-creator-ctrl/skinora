import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AnalysisFocusId, AnalysisTierId } from "@/data/alba";
import {
  hasUnlimitedAccessEmail,
  isCeoEmail,
  isFounderEmail as isConfiguredFounderEmail,
} from "@/lib/founder";
import {
  consumeSupabaseCreditAndRecordAnalysis,
  deleteSupabaseAnalysisForUser,
  ensureSupabaseProfileInDb,
  findSupabaseAnalysisByIdAdmin,
  findSupabaseAnalysisForUser,
  findSupabaseIdempotentAnalysisForUser,
  listSupabaseAnalysesForUser,
  saveSupabaseUserConcerns,
} from "@/lib/supabase/creditsStore";
import { getSupabaseConfig } from "@/lib/supabase/config";

export type SubscriptionPlanId =
  | "free"
  | "starter"
  | "progress"
  | "premium"
  | "founder";

export interface UserConcerns {
  primaryGoal: string;
  skinType: string;
  hairType: string;
  notes: string;
  sensitivity?: string;
  secondaryGoals?: string[];
  currentRoutine?: string;
  currentProducts?: string;
  ingredientSensitivities?: string[];
  productReactions?: string;
}

export const FREE_BASIC_ALLOWANCE = 2;
export const FREE_ADVANCED_ALLOWANCE = 2;
export const FREE_ALLOWANCE_VERSION = 2;

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  emailVerified?: boolean;
  passwordHash: string;
  plan: SubscriptionPlanId;
  basicCredits: number;
  advancedCredits: number;
  freeAllowanceVersion?: number;
  concerns: UserConcerns | null;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  plan: SubscriptionPlanId;
  isFounder: boolean;
  isCeo: boolean;
  unlimitedAccess: boolean;
  basicCredits: number;
  advancedCredits: number;
  concerns: UserConcerns | null;
  createdAt: string;
}

export interface StoredAnalysis {
  id: string;
  requestId?: string;
  userId: string;
  analysisType?: "skin" | "hair";
  status?: "pending" | "completed" | "failed";
  transactionId?: string | null;
  tier: AnalysisTierId;
  focus: AnalysisFocusId;
  categories?: string[];
  summary: string;
  detectedConcerns?: string[];
  markers: { index: string; label: string; value: string }[];
  recommendations: string[];
  suggestedRoutine?: { phase: string; steps: string[] }[];
  recommendedProductsNote: string;
  advancedReport?: Record<string, unknown> | null;
  imageStorageKey?: string | null;
  imageMimeType?: string | null;
  imageRetained?: boolean;
  createdAt: string;
  completedAt?: string | null;
}

export interface StoredCreditTransaction {
  id: string;
  userId: string;
  idempotencyKey: string;
  analysisId: string;
  tier: AnalysisTierId;
  delta: number;
  basicCreditsAfter: number;
  advancedCreditsAfter: number;
  isPrivileged: boolean;
  createdAt: string;
}

interface StoreShape {
  users: StoredUser[];
  analyses: StoredAnalysis[];
  transactions: StoredCreditTransaction[];
}

const FALLBACK_DATA_DIR = path.join(os.tmpdir(), "skinbeauty-data");
const resolvedDirByCwd = new Map<string, string>();

async function getStoreDir(): Promise<string> {
  const cwd = process.cwd();
  const cached = resolvedDirByCwd.get(cwd);
  if (cached) {
    return cached;
  }
  const primaryDir = path.join(cwd, ".data");
  try {
    await fs.mkdir(primaryDir, { recursive: true });
    // Probe writability only if running on potentially read-only serverless FS
    if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
      const probe = path.join(primaryDir, `.probe-${crypto.randomUUID()}`);
      await fs.writeFile(probe, "", "utf8");
      await fs.unlink(probe);
    }
    resolvedDirByCwd.set(cwd, primaryDir);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EROFS" || code === "EACCES" || code === "EPERM") {
      await fs.mkdir(FALLBACK_DATA_DIR, { recursive: true });
      resolvedDirByCwd.set(cwd, FALLBACK_DATA_DIR);
    } else {
      throw error;
    }
  }
  return resolvedDirByCwd.get(cwd)!;
}

async function getPrivateImageDir(): Promise<string> {
  return path.join(await getStoreDir(), "private_images");
}

async function getStorePath(): Promise<string> {
  return path.join(await getStoreDir(), "skinbeauty-store.json");
}

let writeQueue: Promise<unknown> = Promise.resolve();

function withStoreLock<T>(operation: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(operation, operation);
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function readStore(): Promise<StoreShape> {
  const storePath = await getStorePath();
  try {
    const raw = await fs.readFile(storePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<StoreShape>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      analyses: Array.isArray(parsed.analyses) ? parsed.analyses : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { users: [], analyses: [], transactions: [] };
    }
    throw error;
  }
}

async function writeStore(store: StoreShape): Promise<void> {
  const storePath = await getStorePath();
  await fs.mkdir(path.dirname(storePath), { recursive: true });
  const tempPath = `${storePath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(store, null, 2), "utf8");
  await fs.rename(tempPath, storePath);
}

export function isFounderEmail(
  email: string | null | undefined,
  emailVerified = false
): boolean {
  return isConfiguredFounderEmail(email, emailVerified);
}

export function toPublicUser(user: StoredUser): PublicUser {
  const verified = Boolean(user.emailVerified);
  const founder = isFounderEmail(user.email, verified);
  const ceo = isCeoEmail(user.email, verified);
  const unlimitedAccess = founder || ceo;
  const safePlan: SubscriptionPlanId = founder
    ? "founder"
    : ceo
      ? "premium"
      : user.plan === "founder"
        ? "free"
        : user.plan;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    plan: safePlan,
    isFounder: founder,
    isCeo: ceo,
    unlimitedAccess,
    basicCredits: unlimitedAccess ? 999999 : user.basicCredits,
    advancedCredits: unlimitedAccess ? 999999 : user.advancedCredits,
    concerns: user.concerns,
    createdAt: user.createdAt,
  };
}

function applyFreeAllowanceUpgrade(
  user: StoredUser,
  existingAnalysisCount = 0
): boolean {
  if ((user.freeAllowanceVersion ?? 0) >= FREE_ALLOWANCE_VERSION) {
    return false;
  }

  // Only upgrade explicit legacy v1 accounts with zero recorded v2 credits; never reset or top up active users.
  if (user.freeAllowanceVersion !== 1 || existingAnalysisCount > 1) {
    user.freeAllowanceVersion = FREE_ALLOWANCE_VERSION;
    return true;
  }

  const isPrivileged = hasUnlimitedAccessEmail(user.email, Boolean(user.emailVerified));
  if (!isPrivileged && user.plan === "free") {
    user.basicCredits = Math.min(
      FREE_BASIC_ALLOWANCE,
      Math.max(0, user.basicCredits) + 1
    );
    user.advancedCredits = Math.min(
      FREE_ADVANCED_ALLOWANCE,
      Math.max(0, user.advancedCredits) + 1
    );
  }
  user.freeAllowanceVersion = FREE_ALLOWANCE_VERSION;
  return true;
}

export async function findUserByEmail(
  email: string
): Promise<StoredUser | null> {
  const normalized = email.trim().toLowerCase();
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.email === normalized) ?? null;
    if (user && applyFreeAllowanceUpgrade(user)) {
      await writeStore(store);
    }
    return user;
  });
}

export async function findUserById(id: string): Promise<StoredUser | null> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === id) ?? null;
    if (user && applyFreeAllowanceUpgrade(user)) {
      await writeStore(store);
    }
    return user;
  });
}

export async function listAnalysesForUser(
  userId: string
): Promise<StoredAnalysis[]> {
  if (getSupabaseConfig().configured) {
    return (await listSupabaseAnalysesForUser(userId)) ?? [];
  }

  const store = await readStore();
  return store.analyses
    .filter((a) => a.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function findAnalysisForUser(
  userId: string,
  analysisId: string
): Promise<StoredAnalysis | null> {
  if (getSupabaseConfig().configured) {
    return (await findSupabaseAnalysisForUser(userId, analysisId)) ?? null;
  }

  const store = await readStore();
  return (
    store.analyses.find((a) => a.userId === userId && a.id === analysisId) ??
    null
  );
}

export async function findIdempotentAnalysisForUser(
  userId: string,
  idempotencyKey: string
): Promise<StoredAnalysis | null> {
  const normalizedKey = idempotencyKey.trim();
  if (!normalizedKey) return null;

  if (getSupabaseConfig().configured) {
    return (
      (await findSupabaseIdempotentAnalysisForUser(userId, normalizedKey)) ??
      null
    );
  }

  const store = await readStore();
  const tx = store.transactions.find(
    (t) => t.userId === userId && t.idempotencyKey === normalizedKey
  );
  if (!tx) return null;
  return (
    store.analyses.find(
      (a) => a.userId === userId && a.id === tx.analysisId
    ) ?? null
  );
}

export async function findAnalysisByIdForVerification(
  analysisId: string
): Promise<StoredAnalysis | null> {
  if (getSupabaseConfig().configured) {
    return await findSupabaseAnalysisByIdAdmin(analysisId);
  }

  const store = await readStore();
  return store.analyses.find((a) => a.id === analysisId) ?? null;
}

export async function deleteAnalysisForUser(
  userId: string,
  analysisId: string
): Promise<boolean> {
  let storageKeyToRemove: string | null = null;
  let removed = false;

  if (getSupabaseConfig().configured) {
    const dbDeleted = await deleteSupabaseAnalysisForUser(userId, analysisId);
    removed = Boolean(dbDeleted?.found);
    storageKeyToRemove = dbDeleted?.imageStorageKey ?? null;
  } else {
    removed = await withStoreLock(async () => {
      const store = await readStore();
      const index = store.analyses.findIndex(
        (a) => a.userId === userId && a.id === analysisId
      );
      if (index === -1) return false;
      const [deleted] = store.analyses.splice(index, 1);
      storageKeyToRemove = deleted?.imageStorageKey ?? null;
      await writeStore(store);
      return true;
    });
  }

  if (removed && storageKeyToRemove) {
    const privateImageDir = await getPrivateImageDir();
    const safeUserDir = path.resolve(privateImageDir, path.basename(userId));
    const resolvedTarget = path.resolve(privateImageDir, storageKeyToRemove);
    if (resolvedTarget.startsWith(safeUserDir + path.sep)) {
      try {
        await fs.unlink(resolvedTarget);
      } catch {
        // Ignore missing image file on disk
      }
    }
  }

  return removed;
}

export async function createFreePlanUser(input: {
  name: string;
  email: string;
  passwordHash: string;
  concerns?: UserConcerns | null;
}): Promise<PublicUser> {
  return withStoreLock(async () => {
    const store = await readStore();
    const normalizedEmail = input.email.trim().toLowerCase();

    if (store.users.some((u) => u.email === normalizedEmail)) {
      throw new Error("EMAIL_EXISTS");
    }

    const user: StoredUser = {
      id: crypto.randomUUID(),
      name: input.name.trim(),
      email: normalizedEmail,
      emailVerified: false,
      passwordHash: input.passwordHash,
      plan: "free",
      basicCredits: FREE_BASIC_ALLOWANCE,
      advancedCredits: FREE_ADVANCED_ALLOWANCE,
      freeAllowanceVersion: FREE_ALLOWANCE_VERSION,
      concerns: input.concerns ?? null,
      createdAt: new Date().toISOString(),
    };

    store.users.push(user);
    await writeStore(store);
    return toPublicUser(user);
  });
}

export async function ensureSupabaseUserRecord(input: {
  id: string;
  email: string;
  name: string;
  emailVerified?: boolean;
}): Promise<PublicUser> {
  if (getSupabaseConfig().configured) {
    const dbProfile = await ensureSupabaseProfileInDb(input);
    if (!dbProfile) {
      throw new Error("SUPABASE_PROFILE_UNAVAILABLE");
    }
    return dbProfile;
  }

  return withStoreLock(async () => {
    const store = await readStore();
    const normalizedEmail = input.email.trim().toLowerCase();
    const displayName = input.name.trim() || normalizedEmail.split("@")[0] || "Member";
    const verified = Boolean(input.emailVerified);

    const byId = store.users.find((u) => u.id === input.id);
    if (byId) {
      let dirty = applyFreeAllowanceUpgrade(byId);
      if (normalizedEmail && byId.email !== normalizedEmail) {
        byId.email = normalizedEmail;
        dirty = true;
      }
      if (displayName && byId.name !== displayName) {
        byId.name = displayName;
        dirty = true;
      }
      if (Boolean(byId.emailVerified) !== verified) {
        byId.emailVerified = verified;
        dirty = true;
      }
      const founder = isFounderEmail(byId.email, verified);
      if (founder && byId.plan !== "founder") {
        byId.plan = "founder";
        byId.basicCredits = 999999;
        byId.advancedCredits = 999999;
        dirty = true;
      }
      if (dirty) {
        await writeStore(store);
      }
      return toPublicUser(byId);
    }

    // Link existing account by verified email without creating duplicates or re-allocating free credits
    const byEmail =
      normalizedEmail && verified
        ? store.users.find((u) => u.email.toLowerCase() === normalizedEmail)
        : undefined;
    if (byEmail) {
      const oldId = byEmail.id;
      byEmail.id = input.id;
      byEmail.emailVerified = verified;
      applyFreeAllowanceUpgrade(byEmail);
      if (displayName && !byEmail.name) {
        byEmail.name = displayName;
      }
      if (isFounderEmail(byEmail.email, verified) && byEmail.plan !== "founder") {
        byEmail.plan = "founder";
        byEmail.basicCredits = 999999;
        byEmail.advancedCredits = 999999;
      } else if (isCeoEmail(byEmail.email, verified) && byEmail.plan !== "premium") {
        byEmail.plan = "premium";
        byEmail.basicCredits = 999999;
        byEmail.advancedCredits = 999999;
      }
      for (const analysis of store.analyses) {
        if (analysis.userId === oldId) {
          analysis.userId = input.id;
        }
      }
      await writeStore(store);
      return toPublicUser(byEmail);
    }

    const founder = isFounderEmail(normalizedEmail, verified);
    const ceo = isCeoEmail(normalizedEmail, verified);
    const unlimited = founder || ceo;
    const user: StoredUser = {
      id: input.id,
      name: displayName,
      email: normalizedEmail,
      emailVerified: verified,
      passwordHash: "supabase-managed",
      plan: founder ? "founder" : ceo ? "premium" : "free",
      basicCredits: unlimited ? 999999 : FREE_BASIC_ALLOWANCE,
      advancedCredits: unlimited ? 999999 : FREE_ADVANCED_ALLOWANCE,
      freeAllowanceVersion: FREE_ALLOWANCE_VERSION,
      concerns: null,
      createdAt: new Date().toISOString(),
    };
    store.users.push(user);
    await writeStore(store);
    return toPublicUser(user);
  });
}

export async function saveUserConcerns(
  userId: string,
  concerns: UserConcerns,
  emailVerified = false
): Promise<PublicUser | null> {
  if (getSupabaseConfig().configured) {
    return (await saveSupabaseUserConcerns(userId, concerns, emailVerified)) ?? null;
  }

  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return null;

    user.concerns = concerns;
    await writeStore(store);
    return toPublicUser(user);
  });
}

export async function storePrivateAnalysisImage(params: {
  userId: string;
  analysisId: string;
  mimeType: string;
  bytes: Uint8Array;
}): Promise<{ storageKey: string; mimeType: string }> {
  const ext =
    params.mimeType === "image/png"
      ? ".png"
      : params.mimeType === "image/webp"
        ? ".webp"
        : ".jpg";
  const safeUserDir = path.basename(params.userId);
  const safeFile = `${path.basename(params.analysisId)}${ext}`;
  const storageKey = `${safeUserDir}/${safeFile}`;
  const userDirPath = path.join(await getPrivateImageDir(), safeUserDir);
  await fs.mkdir(userDirPath, { recursive: true });
  await fs.writeFile(path.join(userDirPath, safeFile), params.bytes);
  return { storageKey, mimeType: params.mimeType || "image/jpeg" };
}

export async function loadOwnedAnalysisImageBytes(
  userId: string,
  analysis: StoredAnalysis
): Promise<Buffer | null> {
  if (analysis.userId !== userId || analysis.imageRetained === false || !analysis.imageStorageKey) {
    return null;
  }
  const privateImageDir = await getPrivateImageDir();
  const safeUserDir = path.resolve(privateImageDir, path.basename(userId));
  const resolvedTarget = path.resolve(privateImageDir, analysis.imageStorageKey);
  if (!resolvedTarget.startsWith(safeUserDir + path.sep)) {
    return null;
  }
  try {
    return await fs.readFile(resolvedTarget);
  } catch {
    return null;
  }
}

export async function consumeCreditAndRecordAnalysis(input: {
  idempotencyKey?: string;
  analysisId?: string;
  userId: string;
  requestId?: string;
  emailVerified?: boolean;
  isPrivileged?: boolean;
  tier: AnalysisTierId;
  focus: AnalysisFocusId;
  categories?: string[];
  summary: string;
  detectedConcerns?: string[];
  markers: { index: string; label: string; value: string }[];
  recommendations: string[];
  suggestedRoutine?: { phase: string; steps: string[] }[];
  recommendedProductsNote: string;
  advancedReport?: Record<string, unknown> | null;
  imageStorageKey?: string | null;
  imageMimeType?: string | null;
  imageRetained?: boolean;
}): Promise<
  | { ok: true; idempotentReplay?: boolean; user: PublicUser; analysis: StoredAnalysis }
  | { ok: false; code: "USER_NOT_FOUND" | "QUOTA_EXHAUSTED"; user: PublicUser | null }
> {
  const resolvedAnalysisId = input.analysisId || crypto.randomUUID();
  const resolvedIdempotencyKey = (
    input.idempotencyKey ||
    input.requestId ||
    resolvedAnalysisId
  ).trim();

  if (getSupabaseConfig().configured) {
    const dbResult = await consumeSupabaseCreditAndRecordAnalysis({
      idempotencyKey: resolvedIdempotencyKey,
      analysisId: resolvedAnalysisId,
      userId: input.userId,
      emailVerified: Boolean(input.emailVerified),
      isPrivileged: Boolean(input.isPrivileged),
      tier: input.tier,
      focus: input.focus,
      categories: input.categories,
      summary: input.summary,
      detectedConcerns: input.detectedConcerns,
      markers: input.markers,
      recommendations: input.recommendations,
      suggestedRoutine: input.suggestedRoutine,
      recommendedProductsNote: input.recommendedProductsNote,
      advancedReport: input.advancedReport,
      imageStorageKey: input.imageStorageKey,
      imageMimeType: input.imageMimeType,
      imageRetained: input.imageRetained,
    });
    if (!dbResult) {
      throw new Error("CREDIT_TRANSACTION_FAILED");
    }
    return dbResult;
  }

  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === input.userId);
    if (!user) {
      return { ok: false, code: "USER_NOT_FOUND", user: null };
    }

    const existingTx = store.transactions.find(
      (tx) =>
        tx.userId === user.id && tx.idempotencyKey === resolvedIdempotencyKey
    );
    if (existingTx) {
      const existingAnalysis = store.analyses.find(
        (a) => a.id === existingTx.analysisId && a.userId === user.id
      );
      if (existingAnalysis) {
        return {
          ok: true,
          idempotentReplay: true,
          user: toPublicUser(user),
          analysis: existingAnalysis,
        };
      }
    }

    if (input.requestId) {
      const existingByRequestId = store.analyses.find(
        (a) => a.userId === user.id && a.requestId === input.requestId
      );
      if (existingByRequestId) {
        return {
          ok: true,
          idempotentReplay: true,
          user: toPublicUser(user),
          analysis: existingByRequestId,
        };
      }
    }

    const userAnalysisCount = store.analyses.filter(
      (a) => a.userId === user.id
    ).length;
    const upgraded = applyFreeAllowanceUpgrade(user, userAnalysisCount);
    const unlimited = hasUnlimitedAccessEmail(user.email, Boolean(user.emailVerified));
    const remaining =
      input.tier === "advanced" ? user.advancedCredits : user.basicCredits;
    if (!unlimited && remaining <= 0) {
      if (upgraded) {
        await writeStore(store);
      }
      return {
        ok: false,
        code: "QUOTA_EXHAUSTED",
        user: toPublicUser(user),
      };
    }

    if (!unlimited) {
      if (input.tier === "advanced") {
        user.advancedCredits = Math.max(0, user.advancedCredits - 1);
      } else {
        user.basicCredits = Math.max(0, user.basicCredits - 1);
      }
    }

    const nowIso = new Date().toISOString();
    const txId = crypto.randomUUID();
    const analysisType: "skin" | "hair" =
      input.focus === "hair-and-scalp" ? "hair" : "skin";

    const analysis: StoredAnalysis = {
      id: resolvedAnalysisId,
      ...(input.requestId ? { requestId: input.requestId } : {}),
      userId: user.id,
      analysisType,
      status: "completed",
      transactionId: txId,
      tier: input.tier,
      focus: input.focus,
      categories: input.categories,
      summary: input.summary,
      detectedConcerns: input.detectedConcerns,
      markers: input.markers,
      recommendations: input.recommendations,
      suggestedRoutine: input.suggestedRoutine,
      recommendedProductsNote: input.recommendedProductsNote,
      advancedReport: input.advancedReport ?? null,
      imageStorageKey: input.imageStorageKey ?? null,
      imageMimeType: input.imageMimeType ?? null,
      imageRetained: input.imageRetained ?? true,
      createdAt: nowIso,
      completedAt: nowIso,
    };

    store.analyses.push(analysis);
    store.transactions.push({
      id: txId,
      userId: user.id,
      idempotencyKey: resolvedIdempotencyKey,
      analysisId: analysis.id,
      tier: input.tier,
      delta: unlimited ? 0 : -1,
      basicCreditsAfter: unlimited ? 999999 : user.basicCredits,
      advancedCreditsAfter: unlimited ? 999999 : user.advancedCredits,
      isPrivileged: unlimited,
      createdAt: nowIso,
    });
    await writeStore(store);

    return {
      ok: true,
      idempotentReplay: false,
      user: toPublicUser(user),
      analysis,
    };
  });
}
