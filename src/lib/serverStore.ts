import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { AnalysisFocusId, AnalysisTierId } from "@/data/alba";
import { isFounderEmail as isConfiguredFounderEmail } from "@/lib/founder";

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

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  emailVerified?: boolean;
  passwordHash: string;
  plan: SubscriptionPlanId;
  basicCredits: number;
  advancedCredits: number;
  concerns: UserConcerns | null;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  plan: SubscriptionPlanId;
  isFounder: boolean;
  unlimitedAccess: boolean;
  basicCredits: number;
  advancedCredits: number;
  concerns: UserConcerns | null;
  createdAt: string;
}

export interface StoredAnalysis {
  id: string;
  userId: string;
  tier: AnalysisTierId;
  focus: AnalysisFocusId;
  categories?: string[];
  summary: string;
  detectedConcerns?: string[];
  markers: { index: string; label: string; value: string }[];
  recommendations: string[];
  suggestedRoutine?: { phase: string; steps: string[] }[];
  recommendedProductsNote: string;
  createdAt: string;
}

interface StoreShape {
  users: StoredUser[];
  analyses: StoredAnalysis[];
}

const DATA_DIR = path.join(process.cwd(), ".data");
const STORE_PATH = path.join(DATA_DIR, "skinbeauty-store.json");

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
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<StoreShape>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      analyses: Array.isArray(parsed.analyses) ? parsed.analyses : [],
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { users: [], analyses: [] };
    }
    throw error;
  }
}

async function writeStore(store: StoreShape): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tempPath = `${STORE_PATH}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(store, null, 2), "utf8");
  await fs.rename(tempPath, STORE_PATH);
}

export function isFounderEmail(
  email: string | null | undefined,
  emailVerified = false
): boolean {
  return isConfiguredFounderEmail(email, emailVerified);
}

export function toPublicUser(user: StoredUser): PublicUser {
  const founder = isFounderEmail(user.email, Boolean(user.emailVerified));
  const safePlan: SubscriptionPlanId = founder
    ? "founder"
    : user.plan === "founder"
      ? "free"
      : user.plan;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    plan: safePlan,
    isFounder: founder,
    unlimitedAccess: founder,
    basicCredits: user.basicCredits,
    advancedCredits: user.advancedCredits,
    concerns: user.concerns,
    createdAt: user.createdAt,
  };
}

export async function findUserByEmail(
  email: string
): Promise<StoredUser | null> {
  const normalized = email.trim().toLowerCase();
  const store = await readStore();
  return store.users.find((u) => u.email === normalized) ?? null;
}

export async function findUserById(id: string): Promise<StoredUser | null> {
  const store = await readStore();
  return store.users.find((u) => u.id === id) ?? null;
}

export async function listAnalysesForUser(
  userId: string
): Promise<StoredAnalysis[]> {
  const store = await readStore();
  return store.analyses
    .filter((a) => a.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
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
      basicCredits: 1,
      advancedCredits: 1,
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
  return withStoreLock(async () => {
    const store = await readStore();
    const normalizedEmail = input.email.trim().toLowerCase();
    const displayName = input.name.trim() || normalizedEmail.split("@")[0] || "Member";
    const verified = Boolean(input.emailVerified);

    const byId = store.users.find((u) => u.id === input.id);
    if (byId) {
      let dirty = false;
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
      if (displayName && !byEmail.name) {
        byEmail.name = displayName;
      }
      if (isFounderEmail(byEmail.email, verified) && byEmail.plan !== "founder") {
        byEmail.plan = "founder";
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
    const user: StoredUser = {
      id: input.id,
      name: displayName,
      email: normalizedEmail,
      emailVerified: verified,
      passwordHash: "supabase-managed",
      plan: founder ? "founder" : "free",
      basicCredits: founder ? 999999 : 1,
      advancedCredits: founder ? 999999 : 1,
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

export async function consumeCreditAndRecordAnalysis(input: {
  userId: string;
  tier: AnalysisTierId;
  focus: AnalysisFocusId;
  categories?: string[];
  summary: string;
  detectedConcerns?: string[];
  markers: { index: string; label: string; value: string }[];
  recommendations: string[];
  suggestedRoutine?: { phase: string; steps: string[] }[];
  recommendedProductsNote: string;
}): Promise<
  | { ok: true; user: PublicUser; analysis: StoredAnalysis }
  | { ok: false; code: "USER_NOT_FOUND" | "QUOTA_EXHAUSTED"; user: PublicUser | null }
> {
  return withStoreLock(async () => {
    const store = await readStore();
    const user = store.users.find((u) => u.id === input.userId);
    if (!user) {
      return { ok: false, code: "USER_NOT_FOUND", user: null };
    }

    const founder = isFounderEmail(user.email, Boolean(user.emailVerified));
    const remaining =
      input.tier === "advanced" ? user.advancedCredits : user.basicCredits;
    if (!founder && remaining <= 0) {
      return {
        ok: false,
        code: "QUOTA_EXHAUSTED",
        user: toPublicUser(user),
      };
    }

    if (!founder) {
      if (input.tier === "advanced") {
        user.advancedCredits -= 1;
      } else {
        user.basicCredits -= 1;
      }
    }

    const analysis: StoredAnalysis = {
      id: crypto.randomUUID(),
      userId: user.id,
      tier: input.tier,
      focus: input.focus,
      categories: input.categories,
      summary: input.summary,
      detectedConcerns: input.detectedConcerns,
      markers: input.markers,
      recommendations: input.recommendations,
      suggestedRoutine: input.suggestedRoutine,
      recommendedProductsNote: input.recommendedProductsNote,
      createdAt: new Date().toISOString(),
    };

    store.analyses.push(analysis);
    await writeStore(store);

    return {
      ok: true,
      user: toPublicUser(user),
      analysis,
    };
  });
}
