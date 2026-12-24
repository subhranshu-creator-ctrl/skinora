import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AnalysisFocusId, AnalysisTierId } from "@/data/alba";
import { getConfiguredAnalysisCreditCost } from "@/lib/credits/config";
import {
  hasUnlimitedAccessEmail,
  isCeoEmail,
  isFounderEmail as isConfiguredFounderEmail,
} from "@/lib/founder";
import { createClient } from "@/lib/supabase/server";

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

export interface ReviewInvitationRecord {
  status: "pending" | "dismissed" | "submitted";
  triggeredByAnalysisId: string | null;
  dismissedAt?: string | null;
  submittedAt?: string | null;
  updatedAt: string;
}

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
  reviewInvitation?: ReviewInvitationRecord | null;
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

export interface ReportVerificationRecord {
  reportId: string;
  analysisId: string;
  customerName: string;
  generatedAt: string;
  engineName: string;
  reportStatus: "System Generated";
  digitalVerificationRef: string;
  statement: string;
}

export interface StoredAnalysis {
  id: string;
  userId: string;
  tier: AnalysisTierId;
  focus: AnalysisFocusId;
  captureMode?: string | null;
  categories?: string[];
  summary: string;
  detectedConcerns?: string[];
  markers: { index: string; label: string; value: string }[];
  recommendations: string[];
  suggestedRoutine?: { phase: string; steps: string[] }[];
  recommendedProductsNote: string;
  reportVerification?: ReportVerificationRecord | null;
  advancedReport?: Record<string, unknown> | null;
  imageStorageKey?: string | null;
  imageMimeType?: string | null;
  imageDataBase64?: string | null;
  imageRetained?: boolean;
  idempotencyKey?: string | null;
  createdAt: string;
}

const ANALYSIS_IMAGES_BUCKET = "analysis-images";
const memoryImageCache = new Map<string, Buffer>();

export function sanitizeAnalysisForClient(
  analysis: StoredAnalysis
): StoredAnalysis {
  if (!analysis.imageDataBase64) return analysis;
  const copy = { ...analysis };
  delete copy.imageDataBase64;
  return copy;
}

export type CreditTransactionType =
  | "allocation"
  | "purchase"
  | "reservation"
  | "charge"
  | "release"
  | "refund";

export type CreditTransactionStatus =
  | "pending"
  | "completed"
  | "released"
  | "refunded"
  | "failed";

export interface CreditTransactionRecord {
  id: string;
  userId: string;
  analysisId: string | null;
  idempotencyKey: string | null;
  creditTier: AnalysisTierId;
  transactionType: CreditTransactionType;
  creditAmount: number;
  previousBalance: number;
  newBalance: number;
  status: CreditTransactionStatus;
  reason: string;
  reservationTokenHash?: string | null;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

interface StoreShape {
  users: StoredUser[];
  analyses: StoredAnalysis[];
  creditTransactions: CreditTransactionRecord[];
}

function getStoragePaths() {
  const explicitDir = process.env.SKINBEAUTY_DATA_DIR?.trim();
  const isServerless = Boolean(
    process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.AWS_LAMBDA_FUNCTION_NAME
  );
  const dataDir = explicitDir
    ? explicitDir
    : isServerless
      ? path.join(os.tmpdir(), "skinbeauty-data")
      : path.join(process.cwd(), ".data");
  return {
    dataDir,
    privateImageDir: path.join(dataDir, "private_images"),
    storePath: path.join(dataDir, "skinbeauty-store.json"),
  };
}

const memoryStoreFallback = new Map<string, StoreShape>();
const READ_ONLY_FS_CODES = new Set(["EROFS", "EACCES", "EPERM"]);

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
  const { storePath } = getStoragePaths();
  try {
    const raw = await fs.readFile(/*turbopackIgnore: true*/ storePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<StoreShape>;
    const normalized: StoreShape = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      analyses: Array.isArray(parsed.analyses) ? parsed.analyses : [],
      creditTransactions: Array.isArray(parsed.creditTransactions)
        ? parsed.creditTransactions
        : [],
    };
    memoryStoreFallback.set(storePath, normalized);
    return normalized;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "";
    if (code === "ENOENT" || READ_ONLY_FS_CODES.has(code)) {
      return (
        memoryStoreFallback.get(storePath) ?? {
          users: [],
          analyses: [],
          creditTransactions: [],
        }
      );
    }
    throw error;
  }
}

async function writeStoreToPath(targetDir: string, targetPath: string, payload: string): Promise<void> {
  await fs.mkdir(targetDir, { recursive: true });
  const tempPath = `${targetPath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tempPath, payload, "utf8");
  await fs.rename(tempPath, targetPath);
}

async function writeStore(store: StoreShape): Promise<void> {
  const { dataDir, storePath } = getStoragePaths();
  memoryStoreFallback.set(storePath, store);
  const payload = JSON.stringify(store, null, 2);

  try {
    await writeStoreToPath(dataDir, storePath, payload);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "";
    if (!READ_ONLY_FS_CODES.has(code)) {
      throw error;
    }

    const tmpDir = path.join(os.tmpdir(), "skinbeauty-data");
    const tmpStorePath = path.join(tmpDir, "skinbeauty-store.json");
    if (targetIsDifferent(dataDir, tmpDir)) {
      try {
        await writeStoreToPath(tmpDir, tmpStorePath, payload);
        memoryStoreFallback.set(tmpStorePath, store);
        return;
      } catch (tmpError) {
        console.warn(
          "[serverStore] Filesystem is read-only; retaining store in memory:",
          (tmpError as Error).message
        );
        return;
      }
    }

    console.warn(
      "[serverStore] Filesystem is read-only; retaining store in memory:",
      (error as Error).message
    );
  }
}

function targetIsDifferent(a: string, b: string): boolean {
  return path.resolve(a) !== path.resolve(b);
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

function applyFreeAllowanceUpgrade(user: StoredUser): boolean {
  if ((user.freeAllowanceVersion ?? 1) >= FREE_ALLOWANCE_VERSION) {
    return false;
  }

  const isPrivileged = hasUnlimitedAccessEmail(user.email, Boolean(user.emailVerified));
  if (!isPrivileged && user.plan === "free") {
    // Preserve prior usage history by adding +1 to each independent bucket (from 1->2 total),
    // so a user who already consumed their previous 1 free credit receives 1 remaining (2 total allowance).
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
  const store = await readStore();
  return store.analyses
    .filter((a) => a.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(sanitizeAnalysisForClient);
}

export async function findAnalysisForUser(
  userId: string,
  analysisId: string
): Promise<StoredAnalysis | null> {
  const store = await readStore();
  const found =
    store.analyses.find((a) => a.userId === userId && a.id === analysisId) ??
    null;
  return found;
}

export async function findAnalysisById(
  analysisId: string
): Promise<StoredAnalysis | null> {
  const store = await readStore();
  return store.analyses.find((a) => a.id === analysisId) ?? null;
}

export async function deleteAnalysisForUser(
  userId: string,
  analysisId: string
): Promise<boolean> {
  let storageKeyToRemove: string | null = null;
  const removed = await withStoreLock(async () => {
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

  if (removed && storageKeyToRemove) {
    memoryImageCache.delete(`${userId}:${analysisId}`);
    const { privateImageDir } = getStoragePaths();
    const safeUserDir = path.resolve(privateImageDir, path.basename(userId));
    const resolvedTarget = path.resolve(privateImageDir, storageKeyToRemove);
    if (resolvedTarget.startsWith(safeUserDir + path.sep)) {
      try {
        await fs.unlink(resolvedTarget);
      } catch {
        // Ignore missing or read-only image file cleanup
      }
    }
    try {
      const supabase = await createClient();
      if (supabase) {
        await supabase.storage
          .from(ANALYSIS_IMAGES_BUCKET)
          .remove([storageKeyToRemove]);
      }
    } catch {
      // Ignore if private storage bucket is not provisioned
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

    const now = new Date().toISOString();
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
      createdAt: now,
    };

    store.users.push(user);
    store.creditTransactions.push(
      {
        id: crypto.randomUUID(),
        userId: user.id,
        analysisId: null,
        idempotencyKey: null,
        creditTier: "basic",
        transactionType: "allocation",
        creditAmount: FREE_BASIC_ALLOWANCE,
        previousBalance: 0,
        newBalance: FREE_BASIC_ALLOWANCE,
        status: "completed",
        reason: "Initial Free Plan Basic AI Analysis credits",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: crypto.randomUUID(),
        userId: user.id,
        analysisId: null,
        idempotencyKey: null,
        creditTier: "advanced",
        transactionType: "allocation",
        creditAmount: FREE_ADVANCED_ALLOWANCE,
        previousBalance: 0,
        newBalance: FREE_ADVANCED_ALLOWANCE,
        status: "completed",
        reason: "Initial Free Plan Advanced AI Analysis credits",
        createdAt: now,
        updatedAt: now,
      }
    );
    await writeStore(store);
    return toPublicUser(user);
  });
}

export async function ensureSupabaseUserRecord(input: {
  id: string;
  email: string;
  name: string;
  emailVerified?: boolean;
  authoritativeAccount?: {
    plan: SubscriptionPlanId;
    basicCredits: number;
    advancedCredits: number;
  } | null;
}): Promise<PublicUser> {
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
      if (input.authoritativeAccount) {
        if (byId.plan !== input.authoritativeAccount.plan) {
          byId.plan = input.authoritativeAccount.plan;
          dirty = true;
        }
        if (byId.basicCredits !== input.authoritativeAccount.basicCredits) {
          byId.basicCredits = input.authoritativeAccount.basicCredits;
          dirty = true;
        }
        if (byId.advancedCredits !== input.authoritativeAccount.advancedCredits) {
          byId.advancedCredits = input.authoritativeAccount.advancedCredits;
          dirty = true;
        }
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
      if (input.authoritativeAccount) {
        byEmail.plan = input.authoritativeAccount.plan;
        byEmail.basicCredits = input.authoritativeAccount.basicCredits;
        byEmail.advancedCredits = input.authoritativeAccount.advancedCredits;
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
      for (const tx of store.creditTransactions) {
        if (tx.userId === oldId) {
          tx.userId = input.id;
        }
      }
      await writeStore(store);
      return toPublicUser(byEmail);
    }

    const founder = isFounderEmail(normalizedEmail, verified);
    const ceo = isCeoEmail(normalizedEmail, verified);
    const unlimited = founder || ceo;
    const now = new Date().toISOString();
    const user: StoredUser = {
      id: input.id,
      name: displayName,
      email: normalizedEmail,
      emailVerified: verified,
      passwordHash: "supabase-managed",
      plan: founder
        ? "founder"
        : ceo
          ? "premium"
          : (input.authoritativeAccount?.plan ?? "free"),
      basicCredits: unlimited
        ? 999999
        : (input.authoritativeAccount?.basicCredits ?? FREE_BASIC_ALLOWANCE),
      advancedCredits: unlimited
        ? 999999
        : (input.authoritativeAccount?.advancedCredits ?? FREE_ADVANCED_ALLOWANCE),
      freeAllowanceVersion: FREE_ALLOWANCE_VERSION,
      concerns: null,
      createdAt: now,
    };
    store.users.push(user);
    if (!unlimited && !input.authoritativeAccount) {
      store.creditTransactions.push(
        {
          id: crypto.randomUUID(),
          userId: user.id,
          analysisId: null,
          idempotencyKey: null,
          creditTier: "basic",
          transactionType: "allocation",
          creditAmount: FREE_BASIC_ALLOWANCE,
          previousBalance: 0,
          newBalance: FREE_BASIC_ALLOWANCE,
          status: "completed",
          reason: "Initial Free Plan Basic AI Analysis credits",
          createdAt: now,
          updatedAt: now,
        },
        {
          id: crypto.randomUUID(),
          userId: user.id,
          analysisId: null,
          idempotencyKey: null,
          creditTier: "advanced",
          transactionType: "allocation",
          creditAmount: FREE_ADVANCED_ALLOWANCE,
          previousBalance: 0,
          newBalance: FREE_ADVANCED_ALLOWANCE,
          status: "completed",
          reason: "Initial Free Plan Advanced AI Analysis credits",
          createdAt: now,
          updatedAt: now,
        }
      );
    }
    await writeStore(store);
    return toPublicUser(user);
  });
}

export async function saveUserConcerns(
  userId: string,
  concerns: UserConcerns
): Promise<PublicUser | null> {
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
  const buffer = Buffer.from(params.bytes);

  memoryImageCache.set(`${params.userId}:${params.analysisId}`, buffer);

  const { privateImageDir } = getStoragePaths();
  const userDirPath = path.join(privateImageDir, safeUserDir);
  try {
    await fs.mkdir(userDirPath, { recursive: true });
    await fs.writeFile(path.join(userDirPath, safeFile), buffer);
  } catch (error) {
    console.warn(
      "[serverStore] Unable to persist private analysis image to disk:",
      (error as Error).message
    );
  }

  try {
    const supabase = await createClient();
    if (supabase) {
      await supabase.storage
        .from(ANALYSIS_IMAGES_BUCKET)
        .upload(storageKey, buffer, {
          contentType: params.mimeType || "image/jpeg",
          upsert: true,
        });
    }
  } catch {
    // Private storage bucket optional; disk + memory + base64 fallbacks remain active
  }

  return { storageKey, mimeType: params.mimeType || "image/jpeg" };
}

export async function loadOwnedAnalysisImageBytes(
  userId: string,
  analysis: StoredAnalysis
): Promise<Buffer | null> {
  if (analysis.userId !== userId || analysis.imageRetained === false) {
    return null;
  }

  const cached = memoryImageCache.get(`${userId}:${analysis.id}`);
  if (cached && cached.length > 0) {
    return cached;
  }

  if (analysis.imageStorageKey) {
    const { privateImageDir } = getStoragePaths();
    const safeUserDir = path.resolve(privateImageDir, path.basename(userId));
    const resolvedTarget = path.resolve(privateImageDir, analysis.imageStorageKey);
    if (resolvedTarget.startsWith(safeUserDir + path.sep)) {
      try {
        const diskBytes = await fs.readFile(/*turbopackIgnore: true*/ resolvedTarget);
        if (diskBytes.length > 0) {
          memoryImageCache.set(`${userId}:${analysis.id}`, diskBytes);
          return diskBytes;
        }
      } catch {
        // Fall through to embedded or Supabase storage lookup
      }
    }
  }

  if (analysis.imageDataBase64) {
    try {
      const decoded = Buffer.from(analysis.imageDataBase64, "base64");
      if (decoded.length > 0) {
        memoryImageCache.set(`${userId}:${analysis.id}`, decoded);
        return decoded;
      }
    } catch {
      // Ignore malformed base64
    }
  }

  if (analysis.imageStorageKey) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data, error } = await supabase.storage
          .from(ANALYSIS_IMAGES_BUCKET)
          .download(analysis.imageStorageKey);
        if (!error && data) {
          const buf = Buffer.from(await data.arrayBuffer());
          if (buf.length > 0) {
            memoryImageCache.set(`${userId}:${analysis.id}`, buf);
            return buf;
          }
        }
      }
    } catch {
      // Storage bucket not available
    }
  }

  return null;
}

export async function findAnalysisByIdempotencyKey(
  userId: string,
  idempotencyKey: string
): Promise<{ user: PublicUser; analysis: StoredAnalysis } | null> {
  const normalizedKey = idempotencyKey.trim();
  if (!normalizedKey) return null;
  const store = await readStore();
  const user = store.users.find((u) => u.id === userId);
  if (!user) return null;
  const existing = store.analyses.find(
    (a) => a.userId === userId && a.idempotencyKey === normalizedKey
  );
  if (!existing) return null;
  return {
    user: toPublicUser(user),
    analysis: sanitizeAnalysisForClient(existing),
  };
}

export async function consumeCreditAndRecordAnalysis(input: {
  analysisId?: string;
  idempotencyKey?: string | null;
  userId: string;
  tier: AnalysisTierId;
  focus: AnalysisFocusId;
  captureMode?: string | null;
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
  imageDataBase64?: string | null;
  imageRetained?: boolean;
}): Promise<
  | { ok: true; idempotentReplay?: boolean; user: PublicUser; analysis: StoredAnalysis }
  | { ok: false; code: "USER_NOT_FOUND" | "QUOTA_EXHAUSTED"; user: PublicUser | null }
> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === input.userId);
    if (!user) {
      return { ok: false, code: "USER_NOT_FOUND", user: null };
    }

    const cleanIdem =
      typeof input.idempotencyKey === "string" && input.idempotencyKey.trim()
        ? input.idempotencyKey.trim().slice(0, 128)
        : null;
    if (cleanIdem) {
      const existing = store.analyses.find(
        (a) => a.userId === user.id && a.idempotencyKey === cleanIdem
      );
      if (existing) {
        return {
          ok: true,
          idempotentReplay: true,
          user: toPublicUser(user),
          analysis: sanitizeAnalysisForClient(existing),
        };
      }
    }

    const cost = getConfiguredAnalysisCreditCost(input.tier);
    const upgraded = applyFreeAllowanceUpgrade(user);
    const unlimited = hasUnlimitedAccessEmail(user.email, Boolean(user.emailVerified));
    const prevBalance = unlimited
      ? 999999
      : input.tier === "advanced"
        ? user.advancedCredits
        : user.basicCredits;
    if (!unlimited && prevBalance < cost) {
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
        user.advancedCredits -= cost;
      } else {
        user.basicCredits -= cost;
      }
    }

    const newBalance = unlimited ? 999999 : prevBalance - cost;
    const analysisId = input.analysisId || crypto.randomUUID();
    const now = new Date().toISOString();

    const analysis: StoredAnalysis = {
      id: analysisId,
      userId: user.id,
      tier: input.tier,
      focus: input.focus,
      captureMode: input.captureMode ?? null,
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
      imageDataBase64: input.imageDataBase64 ?? null,
      imageRetained: input.imageRetained ?? true,
      idempotencyKey: cleanIdem,
      createdAt: now,
    };

    store.analyses.push(analysis);
    store.creditTransactions.push({
      id: crypto.randomUUID(),
      userId: user.id,
      analysisId,
      idempotencyKey: cleanIdem,
      creditTier: input.tier,
      transactionType: "charge",
      creditAmount: unlimited ? 0 : -cost,
      previousBalance: prevBalance,
      newBalance,
      status: "completed",
      reason: unlimited
        ? "Complimentary privileged access"
        : `AI ${input.tier} analysis completed`,
      createdAt: now,
      updatedAt: now,
    });
    await writeStore(store);

    return {
      ok: true,
      idempotentReplay: false,
      user: toPublicUser(user),
      analysis: sanitizeAnalysisForClient(analysis),
    };
  });
}

function sanitizeLedgerTx(tx: CreditTransactionRecord): CreditTransactionRecord {
  const copy = { ...tx };
  delete copy.reservationTokenHash;
  return copy;
}

function sha256Hex(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

export async function listLocalCreditTransactionsForUser(
  userId: string
): Promise<CreditTransactionRecord[]> {
  const store = await readStore();
  return store.creditTransactions
    .filter((tx) => tx.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(sanitizeLedgerTx);
}

export async function reserveLocalAnalysisCredit(input: {
  userId: string;
  tier: AnalysisTierId;
  analysisId: string;
  idempotencyKey?: string | null;
  cost: number;
  reservationTokenHash: string;
  reason?: string;
}): Promise<
  | {
      ok: true;
      outcome: "reserved" | "reserved_unlimited" | "idempotent_completed";
      transaction: CreditTransactionRecord;
      user: PublicUser;
      existingAnalysis?: StoredAnalysis | null;
    }
  | {
      ok: false;
      outcome: "user_not_found" | "insufficient_credits" | "in_progress_duplicate";
      user: PublicUser | null;
      transaction?: CreditTransactionRecord | null;
    }
> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === input.userId);
    if (!user) {
      return { ok: false, outcome: "user_not_found", user: null };
    }

    const upgraded = applyFreeAllowanceUpgrade(user);
    const cleanIdem =
      typeof input.idempotencyKey === "string" && input.idempotencyKey.trim()
        ? input.idempotencyKey.trim().slice(0, 128)
        : null;

    if (cleanIdem) {
      const existingTx = store.creditTransactions.find(
        (tx) =>
          tx.userId === user.id &&
          tx.idempotencyKey === cleanIdem &&
          (tx.status === "pending" || tx.status === "completed") &&
          (tx.transactionType === "reservation" || tx.transactionType === "charge")
      );
      if (existingTx) {
        if (upgraded) await writeStore(store);
        if (existingTx.status === "completed") {
          const existingAnalysis =
            store.analyses.find(
              (a) =>
                a.userId === user.id &&
                (a.idempotencyKey === cleanIdem || a.id === existingTx.analysisId)
            ) ?? null;
          return {
            ok: true,
            outcome: "idempotent_completed",
            transaction: sanitizeLedgerTx(existingTx),
            user: toPublicUser(user),
            existingAnalysis: existingAnalysis
              ? sanitizeAnalysisForClient(existingAnalysis)
              : null,
          };
        }
        return {
          ok: false,
          outcome: "in_progress_duplicate",
          user: toPublicUser(user),
          transaction: sanitizeLedgerTx(existingTx),
        };
      }
    }

    const unlimited = hasUnlimitedAccessEmail(user.email, Boolean(user.emailVerified));
    const now = new Date().toISOString();

    if (unlimited) {
      const tx: CreditTransactionRecord = {
        id: crypto.randomUUID(),
        userId: user.id,
        analysisId: input.analysisId,
        idempotencyKey: cleanIdem,
        creditTier: input.tier,
        transactionType: "reservation",
        creditAmount: 0,
        previousBalance: 999999,
        newBalance: 999999,
        status: "pending",
        reason: input.reason || "Complimentary privileged access",
        reservationTokenHash: input.reservationTokenHash,
        metadata: { unlimited: true },
        createdAt: now,
        updatedAt: now,
      };
      store.creditTransactions.push(tx);
      await writeStore(store);
      return {
        ok: true,
        outcome: "reserved_unlimited",
        transaction: sanitizeLedgerTx(tx),
        user: toPublicUser(user),
      };
    }

    const prevBalance =
      input.tier === "advanced" ? user.advancedCredits : user.basicCredits;
    if (prevBalance < input.cost) {
      if (upgraded) await writeStore(store);
      return {
        ok: false,
        outcome: "insufficient_credits",
        user: toPublicUser(user),
      };
    }

    const newBalance = prevBalance - input.cost;
    if (input.tier === "advanced") {
      user.advancedCredits = newBalance;
    } else {
      user.basicCredits = newBalance;
    }

    const tx: CreditTransactionRecord = {
      id: crypto.randomUUID(),
      userId: user.id,
      analysisId: input.analysisId,
      idempotencyKey: cleanIdem,
      creditTier: input.tier,
      transactionType: "reservation",
      creditAmount: -input.cost,
      previousBalance: prevBalance,
      newBalance,
      status: "pending",
      reason: input.reason || `Reserved ${input.cost} ${input.tier} analysis credit`,
      reservationTokenHash: input.reservationTokenHash,
      metadata: { cost: input.cost },
      createdAt: now,
      updatedAt: now,
    };

    store.creditTransactions.push(tx);
    await writeStore(store);

    return {
      ok: true,
      outcome: "reserved",
      transaction: sanitizeLedgerTx(tx),
      user: toPublicUser(user),
    };
  });
}

export async function finalizeLocalAnalysisCreditAndRecordAnalysis(input: {
  transactionId: string;
  reservationToken: string;
  analysis: StoredAnalysis;
  reason?: string;
}): Promise<{
  ok: true;
  user: PublicUser;
  analysis: StoredAnalysis;
  transaction: CreditTransactionRecord;
}> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === input.analysis.userId);
    if (!user) {
      throw new Error("USER_NOT_FOUND");
    }
    const tx = store.creditTransactions.find(
      (item) => item.id === input.transactionId && item.userId === user.id
    );
    if (!tx) {
      throw new Error("RESERVATION_NOT_FOUND");
    }

    const alreadyPersisted = store.analyses.find(
      (a) => a.id === input.analysis.id && a.userId === user.id
    );

    if (tx.transactionType === "charge" && tx.status === "completed") {
      const saved = alreadyPersisted ?? input.analysis;
      if (!alreadyPersisted) {
        store.analyses.push(saved);
        await writeStore(store);
      }
      return {
        ok: true,
        user: toPublicUser(user),
        analysis: sanitizeAnalysisForClient(saved),
        transaction: sanitizeLedgerTx(tx),
      };
    }

    if (
      tx.reservationTokenHash &&
      tx.reservationTokenHash !== sha256Hex(input.reservationToken)
    ) {
      throw new Error("INVALID_RESERVATION_TOKEN");
    }

    const now = new Date().toISOString();
    tx.transactionType = "charge";
    tx.status = "completed";
    tx.analysisId = input.analysis.id;
    tx.reason = input.reason || tx.reason;
    tx.updatedAt = now;
    tx.reservationTokenHash = null;
    tx.metadata = { ...(tx.metadata ?? {}), finalizedAt: now };

    if (!alreadyPersisted) {
      store.analyses.push(input.analysis);
    }
    await writeStore(store);

    return {
      ok: true,
      user: toPublicUser(user),
      analysis: sanitizeAnalysisForClient(alreadyPersisted ?? input.analysis),
      transaction: sanitizeLedgerTx(tx),
    };
  });
}

export async function releaseLocalAnalysisCredit(input: {
  userId: string;
  transactionId: string;
  analysisId?: string | null;
  reservationToken: string;
  reason?: string;
}): Promise<{
  ok: true;
  alreadyReleased: boolean;
  user: PublicUser;
  transaction: CreditTransactionRecord;
}> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === input.userId);
    if (!user) {
      throw new Error("USER_NOT_FOUND");
    }
    const tx = store.creditTransactions.find(
      (item) => item.id === input.transactionId && item.userId === user.id
    );
    if (!tx) {
      throw new Error("RESERVATION_NOT_FOUND");
    }
    if (tx.status === "released") {
      return {
        ok: true,
        alreadyReleased: true,
        user: toPublicUser(user),
        transaction: sanitizeLedgerTx(tx),
      };
    }
    if (
      tx.reservationTokenHash &&
      tx.reservationTokenHash !== sha256Hex(input.reservationToken)
    ) {
      throw new Error("INVALID_RESERVATION_TOKEN");
    }

    const refundAmount = Math.abs(tx.creditAmount);
    const unlimited = hasUnlimitedAccessEmail(user.email, Boolean(user.emailVerified));
    let prevBalance = 999999;
    let newBalance = 999999;

    if (!unlimited && refundAmount > 0) {
      prevBalance =
        tx.creditTier === "advanced" ? user.advancedCredits : user.basicCredits;
      newBalance = prevBalance + refundAmount;
      if (tx.creditTier === "advanced") {
        user.advancedCredits = newBalance;
      } else {
        user.basicCredits = newBalance;
      }
    }

    const now = new Date().toISOString();
    tx.status = "released";
    tx.updatedAt = now;
    tx.reservationTokenHash = null;
    tx.metadata = { ...(tx.metadata ?? {}), releasedAt: now };

    const releaseTx: CreditTransactionRecord = {
      id: crypto.randomUUID(),
      userId: user.id,
      analysisId: input.analysisId ?? tx.analysisId,
      idempotencyKey: null,
      creditTier: tx.creditTier,
      transactionType: "release",
      creditAmount: refundAmount,
      previousBalance: prevBalance,
      newBalance,
      status: "completed",
      reason: input.reason || "AI analysis failed — reserved credit released",
      metadata: { releasedReservationId: tx.id },
      createdAt: now,
      updatedAt: now,
    };
    store.creditTransactions.push(releaseTx);
    await writeStore(store);

    return {
      ok: true,
      alreadyReleased: false,
      user: toPublicUser(user),
      transaction: sanitizeLedgerTx(releaseTx),
    };
  });
}

export async function saveLocalAnalysisRecordMirror(
  analysis: StoredAnalysis,
  authoritativeCredits?: {
    plan: SubscriptionPlanId;
    basicCredits: number;
    advancedCredits: number;
  }
): Promise<PublicUser | null> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === analysis.userId) ?? null;
    if (user && authoritativeCredits) {
      user.plan = authoritativeCredits.plan;
      user.basicCredits = authoritativeCredits.basicCredits;
      user.advancedCredits = authoritativeCredits.advancedCredits;
    }
    const idx = store.analyses.findIndex(
      (a) => a.id === analysis.id && a.userId === analysis.userId
    );
    if (idx === -1) {
      store.analyses.push(analysis);
    } else {
      store.analyses[idx] = analysis;
    }
    await writeStore(store);
    return user ? toPublicUser(user) : null;
  });
}

export async function getLocalReviewInvitation(
  userId: string
): Promise<ReviewInvitationRecord | null> {
  const store = await readStore();
  const user = store.users.find((u) => u.id === userId);
  return user?.reviewInvitation ?? null;
}

export async function recordPendingReviewInvitation(
  userId: string,
  analysisId: string
): Promise<{ created: boolean; record: ReviewInvitationRecord | null }> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return { created: false, record: null };

    if (user.reviewInvitation) {
      return { created: false, record: user.reviewInvitation };
    }

    const now = new Date().toISOString();
    const rec: ReviewInvitationRecord = {
      status: "pending",
      triggeredByAnalysisId: analysisId,
      dismissedAt: null,
      submittedAt: null,
      updatedAt: now,
    };
    user.reviewInvitation = rec;
    await writeStore(store);
    return { created: true, record: rec };
  });
}

export async function updateLocalReviewInvitationStatus(
  userId: string,
  nextStatus: "dismissed" | "submitted"
): Promise<ReviewInvitationRecord | null> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return null;

    const current = user.reviewInvitation;
    if (current?.status === "submitted" && nextStatus === "dismissed") {
      return current;
    }

    const now = new Date().toISOString();
    const rec: ReviewInvitationRecord = {
      status: nextStatus,
      triggeredByAnalysisId: current?.triggeredByAnalysisId ?? null,
      dismissedAt:
        nextStatus === "dismissed" ? now : current?.dismissedAt ?? null,
      submittedAt:
        nextStatus === "submitted" ? now : current?.submittedAt ?? null,
      updatedAt: now,
    };
    user.reviewInvitation = rec;
    await writeStore(store);
    return rec;
  });
}
