import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { SUBSCRIPTION_PLANS, type AnalysisFocusId, type AnalysisTierId } from "@/data/glowai4u";
import { getConfiguredAnalysisCreditCost } from "@/lib/credits/config";
import { normalizeUserGender, type UserGender } from "@/lib/memberId/gender";
import {
  generateSecureMemberId,
  isValidMemberId,
  normalizeMemberId,
} from "@/lib/memberId/generator";
import {
  hasUnlimitedAccessEmail,
  hasVerifiedCeoRole,
  isCeoEmail,
  isFounderEmail as isConfiguredFounderEmail,
  type AccountRole,
  type AccountStatus,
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
import { createClient } from "@/lib/supabase/server";

export type SubscriptionPlanId =
  | "free"
  | "starter"
  | "progress"
  | "premium"
  | "founder"
  | (string & {});

export interface UserConcerns {
  primaryGoal: string;
  skinType: string;
  hairType: string;
  notes: string;
  age?: number;
  ageRange?: string;
  skinGoals?: string[];
  primaryConcerns?: string[];
  lifestyle?: {
    sleep?: string;
    water?: string;
    sun?: string;
    routine?: string;
    time?: string;
  };
  onboardingCompleted?: boolean;
  onboardingStep?: number;
  routineRemindersEnabled?: boolean;
  language?: string;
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
  memberId?: string | null;
  name: string;
  email: string;
  gender?: UserGender | null;
  emailVerified?: boolean;
  passwordHash: string;
  plan: SubscriptionPlanId;
  role?: AccountRole;
  accountStatus?: AccountStatus;
  lastSignInAt?: string | null;
  lastActivityAt?: string | null;
  loginCount?: number;
  basicCredits: number;
  advancedCredits: number;
  freeAllowanceVersion?: number;
  concerns: UserConcerns | null;
  reviewInvitation?: ReviewInvitationRecord | null;
  whatsappNumber?: string | null;
  whatsappVerified?: boolean;
  preferredReportDelivery?: "email" | "whatsapp";
  createdAt: string;
}

export interface PublicUser {
  id: string;
  memberId?: string | null;
  name: string;
  email: string;
  gender?: UserGender | null;
  plan: SubscriptionPlanId;
  role: AccountRole;
  accountStatus: AccountStatus;
  isFounder: boolean;
  isCeo: boolean;
  unlimitedAccess: boolean;
  basicCredits: number;
  advancedCredits: number;
  concerns: UserConcerns | null;
  whatsappNumber?: string | null;
  whatsappVerified?: boolean;
  preferredReportDelivery?: "email" | "whatsapp";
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
  requestId?: string;
  userId: string;
  analysisType?: "skin" | "hair";
  status?: "pending" | "completed" | "failed";
  transactionId?: string | null;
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

export interface StoredContactEnquiry {
  id: string;
  userId: string | null;
  name: string;
  email: string;
  category: string;
  message: string;
  status: "received" | "emailed" | "email_failed";
  isRead: boolean;
  responseStatus: "new" | "in_progress" | "resolved" | "archived";
  adminResponseNote: string | null;
  respondedBy: string | null;
  respondedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredPaymentRecord {
  id: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  referenceCode: string;
  planId: SubscriptionPlanId | "consultancy_report";
  paymentType: "subscription" | "consultancy_report" | "credit_pack" | "manual_upi";
  amountInr: number;
  currency: string;
  paymentMethod: string;
  verificationStatus:
    | "pending_manual_verification"
    | "verified"
    | "failed"
    | "refunded";
  gatewayStatus: string;
  billingCycle?: "monthly" | "yearly" | "one_time" | "manual";
  planVersion?: number;
  notes: string | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredSubscriptionRecord {
  id: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  planId: SubscriptionPlanId;
  status: "active" | "trialing" | "past_due" | "cancelled" | "expired";
  billingCycle: "monthly" | "yearly" | "one_time" | "manual";
  startedAt: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  agreedMonthlyPriceInr?: number | null;
  agreedYearlyPriceInr?: number | null;
  agreedBillingCycle?: "monthly" | "yearly" | "one_time" | "manual";
  agreedPlanVersion?: number;
  agreedFeatures?: string[];
  agreedBasicLimit?: number | null;
  agreedAdvancedLimit?: number | null;
  grandfathered?: boolean;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PlanMigrationPolicy =
  | "grandfather_existing"
  | "apply_on_renewal"
  | "immediate_migration";

export interface StoredSubscriptionPlanRecord {
  id: string;
  name: string;
  description: string;
  monthlyPriceInr: number;
  yearlyPriceInr: number | null;
  currency: "INR";
  badge: string | null;
  highlighted: boolean;
  ctaLabel: string;
  isActive: boolean;
  sortOrder: number;
  basicAnalysesLimit: number;
  advancedAnalysesLimit: number;
  features: string[];
  version: number;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionPlanHistoryRecord {
  id: string;
  planId: string;
  version: number;
  snapshot: StoredSubscriptionPlanRecord;
  migrationPolicy: PlanMigrationPolicy;
  changeReason: string;
  changedBy: string | null;
  changedByEmail: string | null;
  createdAt: string;
}

export const DEFAULT_LOCAL_PLANS: StoredSubscriptionPlanRecord[] = SUBSCRIPTION_PLANS.map(
  (p, idx) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    monthlyPriceInr: p.monthlyPriceInr ?? p.priceAmount,
    yearlyPriceInr: p.yearlyPriceInr ?? null,
    currency: "INR",
    badge: p.badge ?? null,
    highlighted: Boolean(p.highlighted),
    ctaLabel: p.ctaLabel,
    isActive: true,
    sortOrder: p.sortOrder ?? idx + 1,
    basicAnalysesLimit: p.basicAnalysesLimit ?? 2,
    advancedAnalysesLimit: p.advancedAnalysesLimit ?? 2,
    features: [...p.features],
    version: 1,
    updatedBy: null,
    createdAt: "2026-12-24T00:00:00.000Z",
    updatedAt: "2026-12-24T00:00:00.000Z",
  })
);

export interface WebsiteSettingsConfig {
  announcementEnabled: boolean;
  announcementText: string;
  maintenanceNoticeEnabled: boolean;
  maintenanceNoticeText: string;
  homepageNoticeText: string;
  aboutTagline: string;
  aboutIntroNote: string;
  contactEmail: string;
  supportHours: string;
  publicReviewsVisible: boolean;
  updatedBy: string | null;
  updatedAt: string;
}

export interface CeoAuditLogRecord {
  id: string;
  actorUserId: string;
  actorEmail: string;
  actionType: string;
  targetType: string;
  targetId: string | null;
  reason: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export const DEFAULT_WEBSITE_SETTINGS: WebsiteSettingsConfig = {
  announcementEnabled: false,
  announcementText: "",
  maintenanceNoticeEnabled: false,
  maintenanceNoticeText: "",
  homepageNoticeText: "",
  aboutTagline: "YOUR SKIN, YOUR HAIR, OUR SCIENCE",
  aboutIntroNote: "",
  contactEmail: "glowai4u.support@gmail.com",
  supportHours: "Mon-Sat, 10:00 AM - 6:00 PM IST",
  publicReviewsVisible: true,
  updatedBy: null,
  updatedAt: "2026-12-24T00:00:00.000Z",
};

interface StoreShape {
  users: StoredUser[];
  analyses: StoredAnalysis[];
  creditTransactions: CreditTransactionRecord[];
  enquiries: StoredContactEnquiry[];
  payments: StoredPaymentRecord[];
  subscriptions: StoredSubscriptionRecord[];
  websiteSettings: WebsiteSettingsConfig;
  auditLogs: CeoAuditLogRecord[];
  subscriptionPlans: StoredSubscriptionPlanRecord[];
  subscriptionPlanHistory: SubscriptionPlanHistoryRecord[];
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
      enquiries: Array.isArray(parsed.enquiries) ? parsed.enquiries : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
      websiteSettings:
        parsed.websiteSettings && typeof parsed.websiteSettings === "object"
          ? { ...DEFAULT_WEBSITE_SETTINGS, ...parsed.websiteSettings }
          : { ...DEFAULT_WEBSITE_SETTINGS },
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      subscriptionPlans:
        Array.isArray(parsed.subscriptionPlans) && parsed.subscriptionPlans.length > 0
          ? parsed.subscriptionPlans
          : DEFAULT_LOCAL_PLANS.map((p) => ({ ...p, features: [...p.features] })),
      subscriptionPlanHistory: Array.isArray(parsed.subscriptionPlanHistory)
        ? parsed.subscriptionPlanHistory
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
          enquiries: [],
          payments: [],
          subscriptions: [],
          websiteSettings: { ...DEFAULT_WEBSITE_SETTINGS },
          auditLogs: [],
          subscriptionPlans: DEFAULT_LOCAL_PLANS.map((p) => ({
            ...p,
            features: [...p.features],
          })),
          subscriptionPlanHistory: [],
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
  const accountStatus: AccountStatus =
    user.accountStatus === "suspended" ? "suspended" : "active";
  const isActive = accountStatus === "active";
  const founder = isActive && isFounderEmail(user.email, verified);
  const ceo = hasVerifiedCeoRole({
    email: user.email,
    emailVerified: verified,
    role: user.role,
    accountStatus,
  });
  const role: AccountRole =
    user.role === "ceo" || user.role === "founder" || user.role === "customer"
      ? user.role
      : ceo
        ? "ceo"
        : founder
          ? "founder"
          : "customer";
  const unlimitedAccess = isActive && (founder || ceo);
  const safePlan: SubscriptionPlanId = founder
    ? "founder"
    : ceo
      ? "premium"
      : user.plan === "founder"
        ? "free"
        : user.plan;
  return {
    id: user.id,
    memberId: user.memberId ?? null,
    name: user.name,
    email: user.email,
    gender: normalizeUserGender(user.gender),
    plan: safePlan,
    role,
    accountStatus,
    isFounder: founder,
    isCeo: ceo,
    unlimitedAccess,
    basicCredits: unlimitedAccess ? 999999 : user.basicCredits,
    advancedCredits: unlimitedAccess ? 999999 : user.advancedCredits,
    concerns: user.concerns,
    whatsappNumber: user.whatsappNumber ?? null,
    whatsappVerified: Boolean(user.whatsappVerified),
    preferredReportDelivery: user.preferredReportDelivery ?? "email",
    createdAt: user.createdAt,
  };
}

function allocateStoreMemberId(store: StoreShape, preferred?: string | null): string {
  const normPref = normalizeMemberId(preferred);
  if (
    normPref &&
    isValidMemberId(normPref) &&
    !store.users.some((u) => normalizeMemberId(u.memberId) === normPref)
  ) {
    return normPref;
  }
  for (let i = 0; i < 64; i += 1) {
    const candidate = generateSecureMemberId();
    if (!store.users.some((u) => normalizeMemberId(u.memberId) === candidate)) {
      return candidate;
    }
  }
  throw new Error("UNABLE_TO_ALLOCATE_MEMBER_ID");
}

function ensureUserMemberId(store: StoreShape, user: StoredUser): boolean {
  if (user.memberId && isValidMemberId(user.memberId)) {
    const upper = normalizeMemberId(user.memberId);
    if (user.memberId !== upper) {
      user.memberId = upper;
      return true;
    }
    return false;
  }
  user.memberId = allocateStoreMemberId(store);
  return true;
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
    if (user && (applyFreeAllowanceUpgrade(user) || ensureUserMemberId(store, user))) {
      await writeStore(store);
    }
    return user;
  });
}

export async function findUserByMemberId(
  memberId: string
): Promise<StoredUser | null> {
  const normalized = normalizeMemberId(memberId);
  if (!isValidMemberId(normalized)) return null;
  return withStoreLock(async () => {
    const store = await readStore();
    const user =
      store.users.find((u) => normalizeMemberId(u.memberId) === normalized) ??
      null;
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
    if (user && (applyFreeAllowanceUpgrade(user) || ensureUserMemberId(store, user))) {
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
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(sanitizeAnalysisForClient);
}

export async function findAnalysisForUser(
  userId: string,
  analysisId: string
): Promise<StoredAnalysis | null> {
  if (getSupabaseConfig().configured) {
    return (await findSupabaseAnalysisForUser(userId, analysisId)) ?? null;
  }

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
  const tx = store.creditTransactions.find(
    (t) =>
      t.userId === userId &&
      t.idempotencyKey === normalizedKey &&
      t.status === "completed"
  );
  if (tx && tx.analysisId) {
    const matched = store.analyses.find(
      (a) => a.userId === userId && a.id === tx.analysisId
    );
    if (matched) return matched;
  }
  return (
    store.analyses.find(
      (a) => a.userId === userId && a.idempotencyKey === normalizedKey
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
  gender?: UserGender | null;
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
      memberId: allocateStoreMemberId(store),
      name: input.name.trim(),
      email: normalizedEmail,
      gender: normalizeUserGender(input.gender),
      emailVerified: false,
      passwordHash: input.passwordHash,
      plan: "free",
      role: "customer",
      accountStatus: "active",
      lastSignInAt: now,
      lastActivityAt: now,
      loginCount: 1,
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
  gender?: UserGender | null;
  emailVerified?: boolean;
  authoritativeAccount?: {
    plan: SubscriptionPlanId;
    basicCredits: number;
    advancedCredits: number;
    role?: AccountRole;
    accountStatus?: AccountStatus;
  } | null;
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
      if (ensureUserMemberId(store, byId)) {
        dirty = true;
      }
      const incomingGender = normalizeUserGender(input.gender);
      if (incomingGender && !byId.gender) {
        byId.gender = incomingGender;
        dirty = true;
      }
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
        if (
          input.authoritativeAccount.role &&
          byId.role !== input.authoritativeAccount.role
        ) {
          byId.role = input.authoritativeAccount.role;
          dirty = true;
        }
        if (
          input.authoritativeAccount.accountStatus &&
          byId.accountStatus !== input.authoritativeAccount.accountStatus
        ) {
          byId.accountStatus = input.authoritativeAccount.accountStatus;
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
      ensureUserMemberId(store, byEmail);
      if (displayName && !byEmail.name) {
        byEmail.name = displayName;
      }
      if (input.authoritativeAccount) {
        byEmail.plan = input.authoritativeAccount.plan;
        byEmail.basicCredits = input.authoritativeAccount.basicCredits;
        byEmail.advancedCredits = input.authoritativeAccount.advancedCredits;
        if (input.authoritativeAccount.role) {
          byEmail.role = input.authoritativeAccount.role;
        }
        if (input.authoritativeAccount.accountStatus) {
          byEmail.accountStatus = input.authoritativeAccount.accountStatus;
        }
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
    const hasExplicitNonCeoRole =
      Boolean(input.authoritativeAccount?.role) &&
      input.authoritativeAccount?.role !== "ceo";
    const ceo =
      !hasExplicitNonCeoRole && isCeoEmail(normalizedEmail, verified);
    const unlimited = founder || ceo;
    const resolvedRole: AccountRole =
      input.authoritativeAccount?.role ??
      (ceo ? "ceo" : founder ? "founder" : "customer");
    const resolvedStatus: AccountStatus =
      input.authoritativeAccount?.accountStatus ?? "active";
    const now = new Date().toISOString();
    const user: StoredUser = {
      id: input.id,
      memberId: allocateStoreMemberId(store),
      name: displayName,
      email: normalizedEmail,
      gender: normalizeUserGender(input.gender),
      emailVerified: verified,
      passwordHash: "supabase-managed",
      plan: founder
        ? "founder"
        : ceo
          ? "premium"
          : (input.authoritativeAccount?.plan ?? "free"),
      role: resolvedRole,
      accountStatus: resolvedStatus,
      lastSignInAt: null,
      lastActivityAt: now,
      loginCount: 0,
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
  idempotencyKey?: string | null;
  analysisId?: string;
  userId: string;
  requestId?: string;
  emailVerified?: boolean;
  isPrivileged?: boolean;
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

    if (input.requestId) {
      const existingByRequestId = store.analyses.find(
        (a) => a.userId === user.id && a.requestId === input.requestId
      );
      if (existingByRequestId) {
        return {
          ok: true,
          idempotentReplay: true,
          user: toPublicUser(user),
          analysis: sanitizeAnalysisForClient(existingByRequestId),
        };
      }
    }

    const userAnalysisCount = store.analyses.filter(
      (a) => a.userId === user.id
    ).length;
    const cost = getConfiguredAnalysisCreditCost(input.tier);
    const upgraded = applyFreeAllowanceUpgrade(user, userAnalysisCount);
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
        user.advancedCredits = Math.max(0, user.advancedCredits - cost);
      } else {
        user.basicCredits = Math.max(0, user.basicCredits - cost);
      }
    }

    const newBalance = unlimited ? 999999 : prevBalance - cost;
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
      idempotencyKey: cleanIdem ?? resolvedIdempotencyKey,
      createdAt: nowIso,
      completedAt: nowIso,
    };

    store.analyses.push(analysis);
    store.creditTransactions.push({
      id: txId,
      userId: user.id,
      analysisId: analysis.id,
      idempotencyKey: cleanIdem ?? resolvedIdempotencyKey,
      creditTier: input.tier,
      transactionType: "charge",
      creditAmount: unlimited ? 0 : -cost,
      previousBalance: prevBalance,
      newBalance,
      status: "completed",
      reason: unlimited
        ? "Complimentary privileged access"
        : `AI ${input.tier} analysis completed`,
      createdAt: nowIso,
      updatedAt: nowIso,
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
  idempotentReplay?: boolean;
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
      idempotentReplay: false,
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

// ============================================================================
// CEO Control Centre Store Helpers (used locally & for test/fallback resilience)
// ============================================================================

export async function appendLocalCeoAuditLog(entry: {
  actorUserId: string;
  actorEmail: string;
  actionType: string;
  targetType: string;
  targetId?: string | null;
  reason?: string | null;
  details?: Record<string, unknown>;
}): Promise<CeoAuditLogRecord> {
  return withStoreLock(async () => {
    const store = await readStore();
    const record: CeoAuditLogRecord = {
      id: crypto.randomUUID(),
      actorUserId: entry.actorUserId,
      actorEmail: entry.actorEmail,
      actionType: entry.actionType,
      targetType: entry.targetType,
      targetId: entry.targetId ?? null,
      reason: entry.reason ?? null,
      details: entry.details ?? {},
      createdAt: new Date().toISOString(),
    };
    store.auditLogs.unshift(record);
    if (store.auditLogs.length > 500) {
      store.auditLogs.length = 500;
    }
    await writeStore(store);
    return record;
  });
}

export async function listLocalCeoAuditLogs(limit = 100): Promise<CeoAuditLogRecord[]> {
  const store = await readStore();
  return [...store.auditLogs]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export async function listLocalUsersWithStats() {
  const store = await readStore();
  return store.users
    .map((u) => {
      const pub = toPublicUser(u);
      const userAnalyses = store.analyses.filter((a) => a.userId === u.id);
      const lastAnalysis = userAnalyses.reduce<string | null>((latest, item) => {
        if (!latest || item.createdAt > latest) return item.createdAt;
        return latest;
      }, null);
      return {
        ...pub,
        emailVerified: Boolean(u.emailVerified),
        totalAnalyses: userAnalyses.length,
        lastAnalysisAt: lastAnalysis,
        lastSignInAt: u.lastSignInAt ?? null,
        lastActivityAt: u.lastActivityAt ?? u.lastSignInAt ?? null,
        loginCount: u.loginCount ?? (u.lastSignInAt ? 1 : 0),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function recordLocalUserLogin(userId: string): Promise<{
  lastLoginAt: string;
  loginCount: number;
  accountStatus: AccountStatus;
} | null> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return null;

    const now = new Date().toISOString();
    user.lastSignInAt = now;
    user.lastActivityAt = now;
    user.loginCount = (user.loginCount ?? 0) + 1;
    await writeStore(store);

    return {
      lastLoginAt: now,
      loginCount: user.loginCount,
      accountStatus: user.accountStatus === "suspended" ? "suspended" : "active",
    };
  });
}

export async function updateLocalUserStatus(input: {
  targetUserId: string;
  accountStatus: AccountStatus;
  reason: string;
  actorUserId: string;
  actorEmail: string;
}): Promise<{ user: PublicUser; auditLog: CeoAuditLogRecord }> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === input.targetUserId);
    if (!user) {
      throw new Error("USER_NOT_FOUND");
    }
    const pub = toPublicUser(user);
    if (pub.isCeo && input.accountStatus === "suspended") {
      throw new Error("CANNOT_SUSPEND_CEO");
    }
    user.accountStatus = input.accountStatus;
    const auditLog: CeoAuditLogRecord = {
      id: crypto.randomUUID(),
      actorUserId: input.actorUserId,
      actorEmail: input.actorEmail,
      actionType:
        input.accountStatus === "suspended" ? "user_suspended" : "user_reactivated",
      targetType: "user",
      targetId: user.id,
      reason: input.reason,
      details: { targetEmail: user.email, newStatus: input.accountStatus },
      createdAt: new Date().toISOString(),
    };
    store.auditLogs.unshift(auditLog);
    await writeStore(store);
    return { user: toPublicUser(user), auditLog };
  });
}

export async function listAllLocalAnalysesMetadata(): Promise<StoredAnalysis[]> {
  const store = await readStore();
  return store.analyses
    .map(sanitizeAnalysisForClient)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function findLocalAnalysisRecordById(
  analysisId: string
): Promise<StoredAnalysis | null> {
  const store = await readStore();
  const found =
    store.analyses.find(
      (a) =>
        a.id === analysisId || a.reportVerification?.reportId === analysisId
    ) ?? null;
  return found ? sanitizeAnalysisForClient(found) : null;
}

export async function listAllLocalCreditTransactions(): Promise<CreditTransactionRecord[]> {
  const store = await readStore();
  return [...store.creditTransactions]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((tx) => {
      const copy = { ...tx };
      delete copy.reservationTokenHash;
      return copy;
    });
}

export async function adjustLocalCreditsByCeo(input: {
  targetUserId: string;
  creditTier: AnalysisTierId;
  action: "add" | "deduct" | "refund";
  amount: number;
  reason: string;
  idempotencyKey?: string | null;
  actorUserId: string;
  actorEmail: string;
}): Promise<{
  replayed: boolean;
  user: PublicUser;
  transaction: CreditTransactionRecord;
  auditLog?: CeoAuditLogRecord;
}> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === input.targetUserId);
    if (!user) {
      throw new Error("USER_NOT_FOUND");
    }

    const cleanKey = input.idempotencyKey?.trim() || null;
    if (cleanKey) {
      const existing = store.creditTransactions.find(
        (tx) =>
          tx.userId === input.targetUserId && tx.idempotencyKey === cleanKey
      );
      if (existing) {
        return {
          replayed: true,
          user: toPublicUser(user),
          transaction: existing,
        };
      }
    }

    const prevBalance =
      input.creditTier === "basic" ? user.basicCredits : user.advancedCredits;
    let newBalance = prevBalance;
    let creditAmount = input.amount;
    let txType: CreditTransactionType = "allocation";
    let txStatus: CreditTransactionStatus = "completed";

    if (input.action === "deduct") {
      if (prevBalance < input.amount) {
        throw new Error("INSUFFICIENT_CREDITS_FOR_DEDUCTION");
      }
      newBalance = prevBalance - input.amount;
      creditAmount = -input.amount;
      txType = "charge";
    } else if (input.action === "refund") {
      newBalance = prevBalance + input.amount;
      creditAmount = input.amount;
      txType = "refund";
      txStatus = "refunded";
    } else {
      newBalance = prevBalance + input.amount;
      creditAmount = input.amount;
      txType = "allocation";
    }

    if (input.creditTier === "basic") {
      user.basicCredits = newBalance;
    } else {
      user.advancedCredits = newBalance;
    }

    const now = new Date().toISOString();
    const tx: CreditTransactionRecord = {
      id: crypto.randomUUID(),
      userId: user.id,
      analysisId: null,
      idempotencyKey: cleanKey,
      creditTier: input.creditTier,
      transactionType: txType,
      creditAmount,
      previousBalance: prevBalance,
      newBalance,
      status: txStatus,
      reason: `CEO adjustment (${input.action}): ${input.reason}`,
      metadata: {
        adjustedByUserId: input.actorUserId,
        adjustedByEmail: input.actorEmail,
        ceoAction: input.action,
      },
      createdAt: now,
      updatedAt: now,
    };
    store.creditTransactions.unshift(tx);

    const auditLog: CeoAuditLogRecord = {
      id: crypto.randomUUID(),
      actorUserId: input.actorUserId,
      actorEmail: input.actorEmail,
      actionType: `credit_${input.action}`,
      targetType: "credit_account",
      targetId: user.id,
      reason: input.reason,
      details: {
        creditTier: input.creditTier,
        amount: input.amount,
        previousBalance: prevBalance,
        newBalance,
        transactionId: tx.id,
      },
      createdAt: now,
    };
    store.auditLogs.unshift(auditLog);
    await writeStore(store);

    return {
      replayed: false,
      user: toPublicUser(user),
      transaction: tx,
      auditLog,
    };
  });
}

export async function recordLocalSupportEnquiry(input: {
  id: string;
  userId: string | null;
  name: string;
  email: string;
  category: string;
  message: string;
  status: "received" | "emailed" | "email_failed";
  createdAt: string;
}): Promise<StoredContactEnquiry> {
  return withStoreLock(async () => {
    const store = await readStore();
    const existing = store.enquiries.find((e) => e.id === input.id);
    if (existing) {
      existing.status = input.status;
      existing.updatedAt = new Date().toISOString();
      await writeStore(store);
      return existing;
    }
    const row: StoredContactEnquiry = {
      id: input.id,
      userId: input.userId,
      name: input.name,
      email: input.email,
      category: input.category,
      message: input.message,
      status: input.status,
      isRead: false,
      responseStatus: "new",
      adminResponseNote: null,
      respondedBy: null,
      respondedAt: null,
      createdAt: input.createdAt,
      updatedAt: input.createdAt,
    };
    store.enquiries.unshift(row);
    await writeStore(store);
    return row;
  });
}

export async function listLocalSupportEnquiries(): Promise<StoredContactEnquiry[]> {
  const store = await readStore();
  return [...store.enquiries].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export async function updateLocalSupportEnquiry(input: {
  id: string;
  isRead?: boolean;
  responseStatus: "new" | "in_progress" | "resolved" | "archived";
  adminResponseNote?: string | null;
  actorUserId: string;
  actorEmail: string;
}): Promise<StoredContactEnquiry> {
  return withStoreLock(async () => {
    const store = await readStore();
    const row = store.enquiries.find((e) => e.id === input.id);
    if (!row) {
      throw new Error("ENQUIRY_NOT_FOUND");
    }
    if (typeof input.isRead === "boolean") {
      row.isRead = input.isRead;
    }
    row.responseStatus = input.responseStatus;
    if (input.adminResponseNote !== undefined) {
      row.adminResponseNote = input.adminResponseNote?.trim() || null;
    }
    row.respondedBy = input.actorUserId;
    if (
      input.responseStatus === "resolved" ||
      input.responseStatus === "in_progress"
    ) {
      row.respondedAt = new Date().toISOString();
    }
    row.updatedAt = new Date().toISOString();

    store.auditLogs.unshift({
      id: crypto.randomUUID(),
      actorUserId: input.actorUserId,
      actorEmail: input.actorEmail,
      actionType: "enquiry_updated",
      targetType: "contact_enquiry",
      targetId: row.id,
      reason: `Updated enquiry status to ${input.responseStatus}`,
      details: { isRead: row.isRead, responseStatus: row.responseStatus },
      createdAt: row.updatedAt,
    });

    await writeStore(store);
    return row;
  });
}

export async function listLocalPayments(): Promise<StoredPaymentRecord[]> {
  const store = await readStore();
  return [...store.payments].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export async function updateLocalPaymentStatus(input: {
  paymentId: string;
  verificationStatus:
    | "pending_manual_verification"
    | "verified"
    | "failed"
    | "refunded";
  notes?: string | null;
  actorUserId: string;
  actorEmail: string;
}): Promise<StoredPaymentRecord> {
  return withStoreLock(async () => {
    const store = await readStore();
    const row = store.payments.find((p) => p.id === input.paymentId);
    if (!row) {
      throw new Error("PAYMENT_RECORD_NOT_FOUND");
    }
    row.verificationStatus = input.verificationStatus;
    row.gatewayStatus =
      input.verificationStatus === "verified"
        ? "manually_verified"
        : input.verificationStatus === "refunded"
          ? "refunded"
          : input.verificationStatus === "failed"
            ? "verification_failed"
            : "manual_review_required";
    if (input.notes) {
      row.notes = input.notes.trim();
    }
    row.verifiedBy = input.actorUserId;
    if (input.verificationStatus === "verified") {
      row.verifiedAt = new Date().toISOString();
    }
    row.updatedAt = new Date().toISOString();

    store.auditLogs.unshift({
      id: crypto.randomUUID(),
      actorUserId: input.actorUserId,
      actorEmail: input.actorEmail,
      actionType: "payment_status_updated",
      targetType: "payment_record",
      targetId: row.id,
      reason:
        input.notes?.trim() ||
        `Payment verification updated to ${input.verificationStatus}`,
      details: {
        verificationStatus: row.verificationStatus,
        amountInr: row.amountInr,
      },
      createdAt: row.updatedAt,
    });
    await writeStore(store);
    return row;
  });
}

export async function createLocalPaymentRecord(
  input: Omit<StoredPaymentRecord, "id" | "createdAt" | "updatedAt">
): Promise<StoredPaymentRecord> {
  return withStoreLock(async () => {
    const store = await readStore();
    const now = new Date().toISOString();
    const row: StoredPaymentRecord = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    store.payments.unshift(row);
    await writeStore(store);
    return row;
  });
}

export async function listLocalSubscriptions(): Promise<StoredSubscriptionRecord[]> {
  const store = await readStore();
  return [...store.subscriptions].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );
}

export async function updateLocalSubscriptionRecord(input: {
  targetUserId: string;
  planId: SubscriptionPlanId;
  status: "active" | "trialing" | "past_due" | "cancelled" | "expired";
  reason?: string;
  actorUserId: string;
  actorEmail: string;
}): Promise<StoredSubscriptionRecord> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === input.targetUserId);
    if (!user) {
      throw new Error("USER_NOT_FOUND");
    }
    const now = new Date().toISOString();
    const matchedPlan = store.subscriptionPlans.find((p) => p.id === input.planId);
    let row = store.subscriptions.find(
      (s) => s.userId === input.targetUserId
    );
    if (!row) {
      row = {
        id: crypto.randomUUID(),
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        planId: input.planId,
        status: input.status,
        billingCycle: input.planId === "free" ? "manual" : "monthly",
        startedAt: now,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: input.status === "cancelled",
        agreedMonthlyPriceInr: matchedPlan?.monthlyPriceInr ?? 0,
        agreedYearlyPriceInr: matchedPlan?.yearlyPriceInr ?? null,
        agreedBillingCycle: "monthly",
        agreedPlanVersion: matchedPlan?.version ?? 1,
        agreedFeatures: matchedPlan ? [...matchedPlan.features] : [],
        agreedBasicLimit: matchedPlan?.basicAnalysesLimit ?? 2,
        agreedAdvancedLimit: matchedPlan?.advancedAnalysesLimit ?? 2,
        grandfathered: true,
        updatedBy: input.actorUserId,
        createdAt: now,
        updatedAt: now,
      };
      store.subscriptions.unshift(row);
    } else {
      row.planId = input.planId;
      row.status = input.status;
      row.cancelAtPeriodEnd = input.status === "cancelled";
      row.agreedMonthlyPriceInr = matchedPlan?.monthlyPriceInr ?? row.agreedMonthlyPriceInr ?? 0;
      row.agreedYearlyPriceInr = matchedPlan?.yearlyPriceInr ?? row.agreedYearlyPriceInr ?? null;
      row.agreedPlanVersion = matchedPlan?.version ?? row.agreedPlanVersion ?? 1;
      row.agreedFeatures = matchedPlan ? [...matchedPlan.features] : row.agreedFeatures ?? [];
      row.agreedBasicLimit = matchedPlan?.basicAnalysesLimit ?? row.agreedBasicLimit ?? 2;
      row.agreedAdvancedLimit = matchedPlan?.advancedAnalysesLimit ?? row.agreedAdvancedLimit ?? 2;
      row.grandfathered = true;
      row.updatedBy = input.actorUserId;
      row.updatedAt = now;
    }

    user.plan =
      input.status === "cancelled" || input.status === "expired"
        ? "free"
        : input.planId;

    store.auditLogs.unshift({
      id: crypto.randomUUID(),
      actorUserId: input.actorUserId,
      actorEmail: input.actorEmail,
      actionType: "subscription_updated",
      targetType: "user_subscription",
      targetId: user.id,
      reason: input.reason?.trim() || "CEO subscription update",
      details: { planId: input.planId, status: input.status },
      createdAt: now,
    });

    await writeStore(store);
    return row;
  });
}

function normalizeWebsiteBrandText(value: string): string {
  return value
    .replace(
      /skinbeauty(?:4u)?\.support@gmail\.com/gi,
      "glowai4u.support@gmail.com"
    )
    .replace(/skinbeauty4u/gi, "GlowAi4U")
    .replace(/skinbeauty/gi, "GlowAi4U");
}

/**
 * Normalizes legacy SkinBeauty brand strings and support email addresses
 * in persisted website settings for seamless GlowAi4U backward compatibility.
 */
export function normalizeWebsiteSettingsBrand(
  settings: WebsiteSettingsConfig
): WebsiteSettingsConfig {
  return {
    ...settings,
    announcementText: normalizeWebsiteBrandText(settings.announcementText),
    maintenanceNoticeText: normalizeWebsiteBrandText(
      settings.maintenanceNoticeText
    ),
    homepageNoticeText: normalizeWebsiteBrandText(settings.homepageNoticeText),
    aboutTagline: normalizeWebsiteBrandText(settings.aboutTagline),
    aboutIntroNote: normalizeWebsiteBrandText(settings.aboutIntroNote),
    contactEmail: normalizeWebsiteBrandText(settings.contactEmail),
  };
}

export async function getLocalWebsiteSettings(): Promise<WebsiteSettingsConfig> {
  const store = await readStore();
  return normalizeWebsiteSettingsBrand(
    store.websiteSettings ?? { ...DEFAULT_WEBSITE_SETTINGS }
  );
}

export async function updateLocalWebsiteSettings(input: {
  settings: Partial<WebsiteSettingsConfig>;
  actorUserId: string;
  actorEmail: string;
}): Promise<WebsiteSettingsConfig> {
  return withStoreLock(async () => {
    const store = await readStore();
    const now = new Date().toISOString();
    store.websiteSettings = {
      ...DEFAULT_WEBSITE_SETTINGS,
      ...store.websiteSettings,
      ...input.settings,
      updatedBy: input.actorUserId,
      updatedAt: now,
    };
    store.auditLogs.unshift({
      id: crypto.randomUUID(),
      actorUserId: input.actorUserId,
      actorEmail: input.actorEmail,
      actionType: "website_settings_updated",
      targetType: "website_settings",
      targetId: "default",
      reason: "Updated public website controls",
      details: {
        announcementEnabled: store.websiteSettings.announcementEnabled,
        maintenanceNoticeEnabled: store.websiteSettings.maintenanceNoticeEnabled,
        publicReviewsVisible: store.websiteSettings.publicReviewsVisible,
      },
      createdAt: now,
    });
    await writeStore(store);
    return store.websiteSettings;
  });
}

// ============================================================================
// Dynamic Subscription Plans, History & Server Checkout (Local Store Helpers)
// ============================================================================

export async function listLocalSubscriptionPlans(options?: {
  includeInactive?: boolean;
}): Promise<StoredSubscriptionPlanRecord[]> {
  const store = await readStore();
  const plans =
    store.subscriptionPlans.length > 0
      ? store.subscriptionPlans
      : DEFAULT_LOCAL_PLANS;
  const filtered = options?.includeInactive
    ? plans
    : plans.filter((p) => p.isActive);
  return [...filtered]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((p) => ({ ...p, features: [...p.features] }));
}

export async function listLocalSubscriptionPlanHistory(
  planId?: string
): Promise<SubscriptionPlanHistoryRecord[]> {
  const store = await readStore();
  const rows = planId
    ? store.subscriptionPlanHistory.filter((h) => h.planId === planId)
    : store.subscriptionPlanHistory;
  return [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveLocalSubscriptionPlan(input: {
  id: string;
  name: string;
  description: string;
  monthlyPriceInr: number;
  yearlyPriceInr: number | null;
  badge: string | null;
  highlighted: boolean;
  ctaLabel: string;
  isActive: boolean;
  sortOrder: number;
  basicAnalysesLimit: number;
  advancedAnalysesLimit: number;
  features: string[];
  migrationPolicy: PlanMigrationPolicy;
  changeReason: string;
  actorUserId: string;
  actorEmail: string;
}): Promise<{
  plan: StoredSubscriptionPlanRecord;
  historyEntry: SubscriptionPlanHistoryRecord;
  auditLog: CeoAuditLogRecord;
}> {
  return withStoreLock(async () => {
    const store = await readStore();
    const now = new Date().toISOString();
    const cleanId = input.id.trim().toLowerCase();
    const idx = store.subscriptionPlans.findIndex((p) => p.id === cleanId);
    const existing = idx >= 0 ? store.subscriptionPlans[idx] : null;

    let savedPlan: StoredSubscriptionPlanRecord;
    let historyEntry: SubscriptionPlanHistoryRecord;

    if (existing) {
      historyEntry = {
        id: crypto.randomUUID(),
        planId: existing.id,
        version: existing.version,
        snapshot: { ...existing, features: [...existing.features] },
        migrationPolicy: input.migrationPolicy,
        changeReason: input.changeReason,
        changedBy: input.actorUserId,
        changedByEmail: input.actorEmail,
        createdAt: now,
      };
      store.subscriptionPlanHistory.unshift(historyEntry);

      savedPlan = {
        ...existing,
        name: input.name,
        description: input.description,
        monthlyPriceInr: input.monthlyPriceInr,
        yearlyPriceInr: input.yearlyPriceInr,
        badge: input.badge,
        highlighted: input.highlighted,
        ctaLabel: input.ctaLabel,
        isActive: input.isActive,
        sortOrder: input.sortOrder,
        basicAnalysesLimit: input.basicAnalysesLimit,
        advancedAnalysesLimit: input.advancedAnalysesLimit,
        features: [...input.features],
        version: existing.version + 1,
        updatedBy: input.actorUserId,
        updatedAt: now,
      };
      store.subscriptionPlans[idx] = savedPlan;

      if (input.migrationPolicy === "immediate_migration") {
        for (const sub of store.subscriptions) {
          if (
            sub.planId === cleanId &&
            (sub.status === "active" || sub.status === "trialing")
          ) {
            sub.agreedMonthlyPriceInr = savedPlan.monthlyPriceInr;
            sub.agreedYearlyPriceInr = savedPlan.yearlyPriceInr;
            sub.agreedPlanVersion = savedPlan.version;
            sub.agreedFeatures = [...savedPlan.features];
            sub.agreedBasicLimit = savedPlan.basicAnalysesLimit;
            sub.agreedAdvancedLimit = savedPlan.advancedAnalysesLimit;
            sub.grandfathered = false;
            sub.updatedBy = input.actorUserId;
            sub.updatedAt = now;
          }
        }
      }
    } else {
      savedPlan = {
        id: cleanId,
        name: input.name,
        description: input.description,
        monthlyPriceInr: input.monthlyPriceInr,
        yearlyPriceInr: input.yearlyPriceInr,
        currency: "INR",
        badge: input.badge,
        highlighted: input.highlighted,
        ctaLabel: input.ctaLabel,
        isActive: input.isActive,
        sortOrder: input.sortOrder,
        basicAnalysesLimit: input.basicAnalysesLimit,
        advancedAnalysesLimit: input.advancedAnalysesLimit,
        features: [...input.features],
        version: 1,
        updatedBy: input.actorUserId,
        createdAt: now,
        updatedAt: now,
      };
      store.subscriptionPlans.push(savedPlan);

      historyEntry = {
        id: crypto.randomUUID(),
        planId: savedPlan.id,
        version: 1,
        snapshot: { ...savedPlan, features: [...savedPlan.features] },
        migrationPolicy: input.migrationPolicy,
        changeReason: input.changeReason,
        changedBy: input.actorUserId,
        changedByEmail: input.actorEmail,
        createdAt: now,
      };
      store.subscriptionPlanHistory.unshift(historyEntry);
    }

    const auditLog: CeoAuditLogRecord = {
      id: crypto.randomUUID(),
      actorUserId: input.actorUserId,
      actorEmail: input.actorEmail,
      actionType: existing
        ? "subscription_plan_updated"
        : "subscription_plan_created",
      targetType: "subscription_plan",
      targetId: savedPlan.id,
      reason: input.changeReason,
      details: {
        version: savedPlan.version,
        monthlyPriceInr: savedPlan.monthlyPriceInr,
        yearlyPriceInr: savedPlan.yearlyPriceInr,
        isActive: savedPlan.isActive,
        migrationPolicy: input.migrationPolicy,
        previousMonthlyPriceInr: existing ? existing.monthlyPriceInr : null,
        previousYearlyPriceInr: existing ? existing.yearlyPriceInr : null,
      },
      createdAt: now,
    };
    store.auditLogs.unshift(auditLog);
    await writeStore(store);

    return { plan: savedPlan, historyEntry, auditLog };
  });
}

export async function listUserPaymentRecordsLocal(
  userId: string
): Promise<StoredPaymentRecord[]> {
  const store = await readStore();
  return store.payments
    .filter((p) => p.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function findUserSubscriptionLocal(
  userId: string
): Promise<StoredSubscriptionRecord | null> {
  const store = await readStore();
  return store.subscriptions.find((s) => s.userId === userId) ?? null;
}

export async function createLocalValidatedCheckout(input: {
  userId: string;
  userEmail: string;
  userName: string;
  planId: string;
  billingCycle: "monthly" | "yearly";
  paymentMethod?: string;
  notes?: string | null;
}): Promise<{
  payment: StoredPaymentRecord;
  planName: string;
  serverCalculatedAmountInr: number;
  billingCycle: "monthly" | "yearly";
  planVersion: number;
  grandfatheredApplied: boolean;
}> {
  return withStoreLock(async () => {
    const store = await readStore();
    const cleanId = input.planId.trim().toLowerCase();
    const plan = store.subscriptionPlans.find(
      (p) => p.id === cleanId && p.isActive
    );
    if (!plan) {
      throw new Error("PLAN_NOT_FOUND_OR_INACTIVE");
    }

    const activeSub = store.subscriptions.find(
      (s) =>
        s.userId === input.userId &&
        s.planId === cleanId &&
        (s.status === "active" || s.status === "trialing") &&
        s.grandfathered !== false
    );

    let amountInr: number;
    let planVersion: number;
    const grandfatheredApplied = Boolean(activeSub);

    if (input.billingCycle === "yearly") {
      if (activeSub && activeSub.agreedYearlyPriceInr != null) {
        amountInr = activeSub.agreedYearlyPriceInr;
        planVersion = activeSub.agreedPlanVersion ?? plan.version;
      } else if (plan.yearlyPriceInr != null) {
        amountInr = plan.yearlyPriceInr;
        planVersion = plan.version;
      } else {
        throw new Error("YEARLY_BILLING_NOT_AVAILABLE_FOR_PLAN");
      }
    } else {
      if (activeSub && activeSub.agreedMonthlyPriceInr != null) {
        amountInr = activeSub.agreedMonthlyPriceInr;
        planVersion = activeSub.agreedPlanVersion ?? plan.version;
      } else {
        amountInr = plan.monthlyPriceInr;
        planVersion = plan.version;
      }
    }

    const now = new Date().toISOString();
    const ref = `SB4U-${now.slice(2, 10).replaceAll("-", "")}-${crypto
      .randomBytes(3)
      .toString("hex")
      .toUpperCase()}`;

    const payment: StoredPaymentRecord = {
      id: crypto.randomUUID(),
      userId: input.userId,
      userEmail: input.userEmail,
      userName: input.userName,
      referenceCode: ref,
      planId: plan.id,
      paymentType: "subscription",
      amountInr,
      currency: "INR",
      paymentMethod: input.paymentMethod?.trim() || "upi_manual",
      verificationStatus:
        amountInr === 0 ? "verified" : "pending_manual_verification",
      gatewayStatus:
        amountInr === 0 ? "free_tier_confirmed" : "awaiting_payment_verification",
      billingCycle: input.billingCycle,
      planVersion,
      notes: input.notes?.trim() || null,
      verifiedBy: null,
      verifiedAt: amountInr === 0 ? now : null,
      createdAt: now,
      updatedAt: now,
    };

    store.payments.unshift(payment);
    await writeStore(store);

    return {
      payment,
      planName: plan.name,
      serverCalculatedAmountInr: amountInr,
      billingCycle: input.billingCycle,
      planVersion,
      grandfatheredApplied,
    };
  });
}

// ============================================================================
// Authenticated User Profile & Password Persistence Helpers (Local Store)
// ============================================================================

export async function updateLocalUserProfile(input: {
  userId: string;
  fullName: string;
  email: string;
  gender?: UserGender | null;
  whatsappNumber: string | null;
  preferredReportDelivery: "email" | "whatsapp";
  whatsappVerified?: boolean;
}): Promise<PublicUser> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === input.userId);
    if (!user) {
      throw new Error("USER_NOT_FOUND");
    }

    const cleanName = input.fullName.trim();
    const cleanEmail = input.email.trim().toLowerCase();
    const currentEmail = user.email.trim().toLowerCase();

    if (cleanEmail !== currentEmail) {
      if (
        isFounderEmail(cleanEmail, true) ||
        isCeoEmail(cleanEmail, true)
      ) {
        throw new Error("EMAIL_RESERVED");
      }
      const duplicate = store.users.some(
        (other) =>
          other.id !== user.id && other.email.trim().toLowerCase() === cleanEmail
      );
      if (duplicate) {
        throw new Error("EMAIL_ALREADY_IN_USE");
      }
      user.email = cleanEmail;
    }

    user.name = cleanName;
    if (input.gender !== undefined) {
      const normalizedGender = normalizeUserGender(input.gender);
      if (normalizedGender) {
        user.gender = normalizedGender;
      }
    }
    const prevWa = user.whatsappNumber ?? null;
    user.whatsappNumber = input.whatsappNumber;
    if (typeof input.whatsappVerified === "boolean") {
      user.whatsappVerified = input.whatsappVerified;
    } else if (prevWa !== input.whatsappNumber) {
      user.whatsappVerified = false;
    }
    user.preferredReportDelivery = input.preferredReportDelivery;

    // Never allow updating role, plan, credits, or accountStatus here.
    await writeStore(store);
    return toPublicUser(user);
  });
}

export async function updateLocalUserPassword(input: {
  userId: string;
  passwordHash: string;
}): Promise<{ ok: true }> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === input.userId);
    if (!user) {
      throw new Error("USER_NOT_FOUND");
    }
    user.passwordHash = input.passwordHash;
    await writeStore(store);
    return { ok: true };
  });
}

export async function manageLocalUserSubscription(
  userId: string,
  action: "status" | "cancel" | "reactivate" | "restore"
): Promise<{
  ok: boolean;
  message: string;
  subscription: StoredSubscriptionRecord | null;
  latestVerifiedPayment?: StoredPaymentRecord | null;
}> {
  return withStoreLock(async () => {
    const store = await readStore();
    const subIdx = store.subscriptions.findIndex((s) => s.userId === userId);
    let sub: StoredSubscriptionRecord | null =
      subIdx >= 0 ? store.subscriptions[subIdx] : null;
    const nowIso = new Date().toISOString();

    if (
      sub &&
      sub.status === "active" &&
      sub.currentPeriodEnd &&
      Date.parse(sub.currentPeriodEnd) < Date.now()
    ) {
      const updatedSub: StoredSubscriptionRecord = {
        ...sub,
        status: sub.cancelAtPeriodEnd ? "cancelled" : "expired",
        updatedAt: nowIso,
      };
      sub = updatedSub;
      store.subscriptions[subIdx] = updatedSub;
      await writeStore(store);
    }

    if (action === "cancel") {
      if (!sub) {
        return {
          ok: false,
          message: "No active paid subscription found to cancel.",
          subscription: null,
        };
      }
      const cancelledSub: StoredSubscriptionRecord = {
        ...sub,
        cancelAtPeriodEnd: true,
        updatedAt: nowIso,
      };
      sub = cancelledSub;
      store.subscriptions[subIdx] = cancelledSub;
      await writeStore(store);
      return {
        ok: true,
        message:
          "Auto-renewal cancelled. Your current plan stays active until period end.",
        subscription: sub,
      };
    }

    if (action === "reactivate") {
      if (!sub) {
        return {
          ok: false,
          message: "No existing subscription record found.",
          subscription: null,
        };
      }
      const reactivatedSub: StoredSubscriptionRecord = {
        ...sub,
        cancelAtPeriodEnd: false,
        status:
          !sub.currentPeriodEnd || Date.parse(sub.currentPeriodEnd) >= Date.now()
            ? "active"
            : sub.status,
        updatedAt: nowIso,
      };
      sub = reactivatedSub;
      store.subscriptions[subIdx] = reactivatedSub;
      await writeStore(store);
      return {
        ok: true,
        message: "Subscription renewal reactivated.",
        subscription: sub,
      };
    }

    if (action === "restore") {
      const latestVerified =
        store.payments.find(
          (p) => p.userId === userId && p.verificationStatus === "verified"
        ) ?? null;
      return {
        ok: Boolean(sub || latestVerified),
        message: sub
          ? "Verified subscription entitlements synchronized."
          : latestVerified
            ? "Latest verified payment found."
            : "No verified paid purchases found for this account.",
        subscription: sub,
        latestVerifiedPayment: latestVerified,
      };
    }

    return {
      ok: true,
      message: "Subscription status checked.",
      subscription: sub,
    };
  });
}
