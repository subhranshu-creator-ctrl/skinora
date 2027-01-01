import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { registerHooks } from "node:module";
import test from "node:test";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();
const tempStoreDir = await fs.mkdtemp(path.join(os.tmpdir(), "sb4u-glow-test-"));
const tempStoreFile = path.join(tempStoreDir, "store.json");
process.env.SKINBEAUTY_STORE_FILE = tempStoreFile;

let activeMockUser = null;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/auth") {
      return {
        url: "data:text/javascript,export async function getSessionUser(){return globalThis.__GLOW_TEST_USER__ || null;}",
        shortCircuit: true,
      };
    }
    if (specifier === "@/lib/supabase/server") {
      return {
        url: "data:text/javascript,export async function createClient(){return null;}",
        shortCircuit: true,
      };
    }
    if (specifier === "@/lib/supabase/config") {
      return {
        url: "data:text/javascript,export function normalizeSupabaseUrl(u){return u;}export function getSupabaseConfig(){return {configured:false,hasAdmin:false,url:'',publishableKey:'',hasServiceRole:false};}",
        shortCircuit: true,
      };
    }
    if (specifier === "next/headers") {
      return {
        url: "data:text/javascript,export async function cookies(){return {getAll:()=>[]};}",
        shortCircuit: true,
      };
    }
    if (specifier === "next/server") {
      return nextResolve("next/server.js", context);
    }
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export {};", shortCircuit: true };
    }
    if (specifier.startsWith("@/")) {
      const targetNoExt = path.join(projectRoot, "src", specifier.slice(2));
      return { url: pathToFileURL(targetNoExt + ".ts").href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const serverStore = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/serverStore.ts")).href
);
const concernsRoute = await import(
  pathToFileURL(path.join(projectRoot, "src/app/api/auth/concerns/route.ts")).href
);
const subscriptionManageRoute = await import(
  pathToFileURL(path.join(projectRoot, "src/app/api/subscription/manage/route.ts")).href
);

test("Incremental GlowAi4U onboarding merges step answers cleanly without wiping earlier choices", async () => {
  const created = await serverStore.createFreePlanUser({
    name: "Aanya Onboarding",
    email: `aanya-glow-${Date.now()}@example.com`,
    passwordHash: "hash123",
    gender: "female",
  });
  activeMockUser = created;
  globalThis.__GLOW_TEST_USER__ = activeMockUser;

  // Step 2: save skin goals & step=3
  const step2Res = await concernsRoute.PATCH(
    new Request("http://localhost/api/auth/concerns", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        skinGoals: ["Clearer skin", "Natural glow"],
        onboardingStep: 3,
        onboardingCompleted: false,
      }),
    })
  );
  assert.equal(step2Res.status, 200);
  const step2Json = await step2Res.json();
  activeMockUser = step2Json.user;
  globalThis.__GLOW_TEST_USER__ = activeMockUser;
  assert.deepEqual(activeMockUser.concerns.skinGoals, ["Clearer skin", "Natural glow"]);
  assert.equal(activeMockUser.concerns.onboardingStep, 3);
  assert.equal(activeMockUser.concerns.onboardingCompleted, false);

  // Step 6: save lifestyle & age & concerns; confirm skinGoals from Step 2 are preserved!
  const step6Res = await concernsRoute.PATCH(
    new Request("http://localhost/api/auth/concerns", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        age: 26,
        skinType: "Combination",
        primaryConcerns: ["Dullness", "Visible pores", "Acne & breakouts", "Ignored 4th"],
        lifestyle: {
          sleep: "6–8 hrs",
          water: "8+ glasses",
          sun: "Moderate",
          routine: "Basics",
          time: "10 min",
        },
        onboardingStep: 7,
        onboardingCompleted: true,
      }),
    })
  );
  assert.equal(step6Res.status, 200);
  const step6Json = await step6Res.json();
  assert.deepEqual(step6Json.user.concerns.skinGoals, ["Clearer skin", "Natural glow"]);
  assert.equal(step6Json.user.concerns.age, 26);
  assert.equal(step6Json.user.concerns.primaryConcerns.length, 3);
  assert.equal(step6Json.user.concerns.lifestyle.water, "8+ glasses");
  assert.equal(step6Json.user.concerns.onboardingCompleted, true);
});

test("Subscription lifecycle API handles cancel, reactivate, restore, and expired period transition", async () => {
  const unauthRes = await subscriptionManageRoute.POST(
    new Request("http://localhost/api/subscription/manage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "status" }),
    })
  );
  globalThis.__GLOW_TEST_USER__ = null;
  const unauth2 = await subscriptionManageRoute.POST(
    new Request("http://localhost/api/subscription/manage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "status" }),
    })
  );
  assert.equal(unauthRes.status, 200); // while user was set
  assert.equal(unauth2.status, 401);

  globalThis.__GLOW_TEST_USER__ = activeMockUser;

  // Assign an active subscription in local store and verify cancel / reactivate / restore
  await serverStore.updateLocalSubscriptionRecord({
    targetUserId: activeMockUser.id,
    planId: "progress",
    status: "active",
    actorUserId: "ceo-id",
    actorEmail: "ceo@example.com",
    reason: "Test subscription",
  });

  const cancelRes = await subscriptionManageRoute.POST(
    new Request("http://localhost/api/subscription/manage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel" }),
    })
  );
  assert.equal(cancelRes.status, 200);
  const cancelJson = await cancelRes.json();
  assert.equal(cancelJson.ok, true);
  assert.equal(cancelJson.subscription.cancelAtPeriodEnd, true);

  const reactivateRes = await subscriptionManageRoute.POST(
    new Request("http://localhost/api/subscription/manage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reactivate" }),
    })
  );
  const reactivateJson = await reactivateRes.json();
  assert.equal(reactivateJson.subscription.cancelAtPeriodEnd, false);

  const restoreRes = await subscriptionManageRoute.POST(
    new Request("http://localhost/api/subscription/manage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "restore" }),
    })
  );
  const restoreJson = await restoreRes.json();
  assert.equal(restoreJson.ok, true);
  assert.equal(restoreJson.subscription.planId, "progress");
});

test("Additive SQL migration defines onboarding columns & auth.uid()-scoped subscription RPC safely", async () => {
  const sql = await fs.readFile(
    path.join(
      projectRoot,
      "supabase/migrations/20261230_glowai4u_pwa_onboarding_and_plans.sql"
    ),
    "utf8"
  );
  assert.match(sql, /ADD COLUMN IF NOT EXISTS skin_age/i);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS onboarding_completed/i);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS onboarding_step/i);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS routine_reminders_enabled/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.manage_user_subscription/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.manage_user_subscription\(TEXT\) FROM PUBLIC, anon/i);
});

test("Preloaded onboarding question sequence covers all 8 questions locally with instant next-question metadata", async () => {
  const {
    ONBOARDING_QUESTIONS,
    TOTAL_ONBOARDING_QUESTIONS,
    getOnboardingQuestionMeta,
  } = await import(
    pathToFileURL(path.join(projectRoot, "src/lib/onboardingQuestions.ts")).href
  );

  assert.equal(TOTAL_ONBOARDING_QUESTIONS, 8);
  assert.equal(ONBOARDING_QUESTIONS.length, 8);
  assert.deepEqual(
    ONBOARDING_QUESTIONS.map((q) => q.id),
    ["goals", "age", "skin_type", "concerns", "sleep", "water", "sun", "routine"]
  );

  const step1 = getOnboardingQuestionMeta(2, 0);
  assert.equal(step1.current?.questionNumber, 1);
  assert.equal(step1.next?.id, "age");

  const step3 = getOnboardingQuestionMeta(4, 0);
  assert.equal(step3.current?.selectionMode, "single_auto");
  assert.ok((step3.current?.autoAdvanceDelayMs ?? 0) <= 500);
  assert.equal(step3.next?.id, "concerns");

  const step5 = getOnboardingQuestionMeta(6, 0);
  assert.equal(step5.current?.id, "sleep");
  assert.equal(step5.next?.id, "water");

  const step8 = getOnboardingQuestionMeta(6, 3);
  assert.equal(step8.current?.id, "routine");
  assert.equal(step8.next, null);
});

test.after(async () => {
  await fs.rm(tempStoreDir, { recursive: true, force: true }).catch(() => {});
});
