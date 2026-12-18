import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { AnalysisFocusId, AnalysisTierId } from "@/data/alba";
import { isFounderEmail } from "@/lib/founder";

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
<<<<<<< HEAD
  plan: "free" | "founder";
  isFounder: boolean;
  unlimitedAccess: boolean;
=======
  plan: SubscriptionPlanId;
  isFounder: boolean;
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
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
  const configured = process.env.FOUNDER_EMAIL?.trim().toLowerCase();
  if (!configured || !emailVerified || !email) return false;
  return email.trim().toLowerCase() === configured;
}

export function toPublicUser(user: StoredUser): PublicUser {
<<<<<<< HEAD
  const founder = isFounderEmail(user.email, Boolean(user.emailVerified));
=======
  const isFounder = isFounderEmail(user.email);
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
  return {
    id: user.id,
    name: user.name,
    email: user.email,
<<<<<<< HEAD
    plan: founder ? "founder" : user.plan,
    isFounder: founder,
    unlimitedAccess: founder,
=======
    plan: isFounder ? "founder" : user.plan,
    isFounder,
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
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
}): Promise<PublicUser> {
  return withStoreLock(async () => {
    const store = await readStore();
    const normalizedEmail = input.email.trim().toLowerCase();
    const displayName = input.name.trim() || normalizedEmail.split("@")[0] || "Member";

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
      if (dirty) {
        await writeStore(store);
      }
      return toPublicUser(byId);
    }

    // Link existing account by email without creating duplicates or re-allocating free credits
    const byEmail = normalizedEmail
      ? store.users.find((u) => u.email.toLowerCase() === normalizedEmail)
      : undefined;
    if (byEmail) {
      const oldId = byEmail.id;
      byEmail.id = input.id;
      if (displayName && !byEmail.name) {
        byEmail.name = displayName;
      }
      for (const analysis of store.analyses) {
        if (analysis.userId === oldId) {
          analysis.userId = input.id;
        }
      }
      await writeStore(store);
      return toPublicUser(byEmail);
    }

    const founder = isFounderEmail(normalizedEmail);
    const user: StoredUser = {
      id: input.id,
      name: displayName,
      email: normalizedEmail,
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

<<<<<<< HEAD
    const founderAccess = isFounderEmail(user.email, Boolean(user.emailVerified));
    if (!founderAccess) {
      const remaining =
        input.tier === "advanced" ? user.advancedCredits : user.basicCredits;
      if (remaining <= 0) {
        return {
          ok: false,
          code: "QUOTA_EXHAUSTED",
          user: toPublicUser(user),
        };
      }

=======
    const founder = isFounderEmail(user.email);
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
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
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
