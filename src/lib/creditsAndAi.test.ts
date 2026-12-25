import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runSkinAnalysis } from "@/lib/ai/analysis";
import { getConfiguredCeoEmail, isCeoEmail } from "@/lib/founder";
import {
  consumeCreditAndRecordAnalysis,
  ensureSupabaseUserRecord,
  findAnalysisForUser,
  findIdempotentAnalysisForUser,
  listAnalysesForUser,
  saveUserConcerns,
  toPublicUser,
} from "@/lib/serverStore";

test("1-7. Ordinary user 4-credit lifetime persistence across login/logout/refresh and zero-credit lock", async () => {
  const origCwd = process.cwd();
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "skinbeauty-credits-"));
  process.chdir(tempDir);

  try {
    // 1. New ordinary user starts with 4 lifetime free credits (2 Basic + 2 Advanced)
    const created = await ensureSupabaseUserRecord({
      id: "ord-user-1",
      email: "ordinary@example.com",
      name: "Ordinary User",
      emailVerified: true,
    });
    assert.equal(created.basicCredits + created.advancedCredits, 4);
    assert.equal(created.basicCredits, 2);
    assert.equal(created.advancedCredits, 2);
    assert.equal(created.unlimitedAccess, false);
    assert.equal(created.isCeo, false);

    // 2. Consume 1 basic credit -> total becomes 3 (1 basic + 2 advanced)
    const afterOne = await consumeCreditAndRecordAnalysis({
      idempotencyKey: "scan-1",
      userId: created.id,
      tier: "basic",
      focus: "facial-skin",
      summary: "Scan 1 summary",
      markers: [{ index: "01", label: "Texture", value: "Balanced" }],
      recommendations: ["Gentle cleanser"],
      recommendedProductsNote: "Mild routine",
    });
    assert.equal(afterOne.ok, true);
    if (afterOne.ok) {
      assert.equal(afterOne.user.basicCredits, 1);
      assert.equal(afterOne.user.advancedCredits, 2);
      assert.equal(afterOne.user.basicCredits + afterOne.user.advancedCredits, 3);
    }

    // 3 & 4. Simulate logout/login & page refresh -> balance MUST remain 3 (never reset to 4)
    const afterRelogin = await ensureSupabaseUserRecord({
      id: "ord-user-1",
      email: "ordinary@example.com",
      name: "Ordinary User",
      emailVerified: true,
    });
    assert.equal(afterRelogin.basicCredits, 1);
    assert.equal(afterRelogin.advancedCredits, 2);
    assert.equal(afterRelogin.basicCredits + afterRelogin.advancedCredits, 3);

    // 5. Consume remaining 3 credits -> balance becomes 0
    const s2 = await consumeCreditAndRecordAnalysis({
      idempotencyKey: "scan-2",
      userId: created.id,
      tier: "basic",
      focus: "facial-skin",
      summary: "Scan 2",
      markers: [],
      recommendations: [],
      recommendedProductsNote: "",
    });
    const s3 = await consumeCreditAndRecordAnalysis({
      idempotencyKey: "scan-3",
      userId: created.id,
      tier: "advanced",
      focus: "facial-skin",
      summary: "Scan 3",
      markers: [],
      recommendations: [],
      recommendedProductsNote: "",
    });
    const s4 = await consumeCreditAndRecordAnalysis({
      idempotencyKey: "scan-4",
      userId: created.id,
      tier: "advanced",
      focus: "facial-skin",
      summary: "Scan 4",
      markers: [],
      recommendations: [],
      recommendedProductsNote: "",
    });
    assert.equal(s2.ok && s3.ok && s4.ok, true);
    if (s4.ok) {
      assert.equal(s4.user.basicCredits, 0);
      assert.equal(s4.user.advancedCredits, 0);
    }

    // 6. Logout and log back in at 0 credits -> MUST remain 0
    const zeroRelogin = await ensureSupabaseUserRecord({
      id: "ord-user-1",
      email: "ordinary@example.com",
      name: "Ordinary User",
      emailVerified: true,
    });
    assert.equal(zeroRelogin.basicCredits, 0);
    assert.equal(zeroRelogin.advancedCredits, 0);

    // 7. Zero-credit user is blocked from initiating another analysis
    const blockedBasic = await consumeCreditAndRecordAnalysis({
      idempotencyKey: "scan-5",
      userId: created.id,
      tier: "basic",
      focus: "facial-skin",
      summary: "Blocked",
      markers: [],
      recommendations: [],
      recommendedProductsNote: "",
    });
    assert.equal(blockedBasic.ok, false);
    if (!blockedBasic.ok) {
      assert.equal(blockedBasic.code, "QUOTA_EXHAUSTED");
    }
  } finally {
    process.chdir(origCwd);
    await fs.rm(tempDir, { recursive: true, force: true });
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevKey;
  }
});

test("8-9. Failed AI analysis preserves exact credit balance (0 deduction on failure)", async () => {
  const origCwd = process.cwd();
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const prevGem = process.env.GEMINI_API_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  delete process.env.GEMINI_API_KEY;

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "skinbeauty-fail-"));
  process.chdir(tempDir);

  try {
    const user = await ensureSupabaseUserRecord({
      id: "fail-user-1",
      email: "failtest@example.com",
      name: "Fail Tester",
      emailVerified: true,
    });
    assert.equal(user.basicCredits, 2);
    assert.equal(user.advancedCredits, 2);

    await assert.rejects(
      () =>
        runSkinAnalysis(
          {
            mimeType: "image/jpeg",
            base64Data: Buffer.from("fake-image").toString("base64"),
          },
          {}
        ),
      /not configured/i
    );

    const afterFailure = await ensureSupabaseUserRecord({
      id: "fail-user-1",
      email: "failtest@example.com",
      name: "Fail Tester",
      emailVerified: true,
    });
    assert.equal(afterFailure.basicCredits, 2);
    assert.equal(afterFailure.advancedCredits, 2);
  } finally {
    process.chdir(origCwd);
    await fs.rm(tempDir, { recursive: true, force: true });
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevKey;
    if (prevGem !== undefined) process.env.GEMINI_API_KEY = prevGem;
  }
});

test("10-11. Idempotency prevents double deduction on retries and locking prevents concurrent overspend", async () => {
  const origCwd = process.cwd();
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "skinbeauty-idem-"));
  process.chdir(tempDir);

  try {
    const user = await ensureSupabaseUserRecord({
      id: "race-user-1",
      email: "race@example.com",
      name: "Race Tester",
      emailVerified: true,
    });

    // Duplicate requests with the same idempotencyKey deduct only once
    const first = await consumeCreditAndRecordAnalysis({
      idempotencyKey: "idem-dup-key-1",
      userId: user.id,
      tier: "advanced",
      focus: "facial-skin",
      summary: "First",
      markers: [],
      recommendations: [],
      recommendedProductsNote: "",
    });
    const duplicate = await consumeCreditAndRecordAnalysis({
      idempotencyKey: "idem-dup-key-1",
      userId: user.id,
      tier: "advanced",
      focus: "facial-skin",
      summary: "Duplicate retry",
      markers: [],
      recommendations: [],
      recommendedProductsNote: "",
    });
    assert.equal(first.ok && duplicate.ok, true);
    if (first.ok && duplicate.ok) {
      assert.equal(duplicate.idempotentReplay, true);
      assert.equal(duplicate.analysis.id, first.analysis.id);
      assert.equal(duplicate.user.advancedCredits, 1);
    }

    const replayLookup = await findIdempotentAnalysisForUser(
      user.id,
      "idem-dup-key-1"
    );
    assert.ok(replayLookup);

    // Launch 5 simultaneous advanced requests when only 1 advanced credit remains -> exactly 1 succeeds, 0 overspend
    const concurrentResults = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        consumeCreditAndRecordAnalysis({
          idempotencyKey: `race-req-${idx}`,
          userId: user.id,
          tier: "advanced",
          focus: "facial-skin",
          summary: `Race ${idx}`,
          markers: [],
          recommendations: [],
          recommendedProductsNote: "",
        })
      )
    );
    const successes = concurrentResults.filter((r) => r.ok);
    const failures = concurrentResults.filter((r) => !r.ok);
    assert.equal(successes.length, 1);
    assert.equal(failures.length, 4);

    const refreshed = await ensureSupabaseUserRecord({
      id: "race-user-1",
      email: "race@example.com",
      name: "Race Tester",
      emailVerified: true,
    });
    assert.equal(refreshed.advancedCredits, 0);
  } finally {
    process.chdir(origCwd);
    await fs.rm(tempDir, { recursive: true, force: true });
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevKey;
  }
});

test("12-14. CEO_EMAIL env var unlimited access & tamper protection on ordinary users", async () => {
  const origCwd = process.cwd();
  const prevCeo = process.env.CEO_EMAIL;
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  process.env.CEO_EMAIL = "ceo.custom@skinbeauty.test";

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "skinbeauty-ceo-"));
  process.chdir(tempDir);

  try {
    assert.equal(getConfiguredCeoEmail(), "ceo.custom@skinbeauty.test");
    assert.equal(isCeoEmail("CEO.Custom@skinbeauty.test", true), true);
    assert.equal(isCeoEmail("ceo.custom@skinbeauty.test", false), false);
    assert.equal(isCeoEmail("normal@example.com", true), false);

    const ceoUser = await ensureSupabaseUserRecord({
      id: "ceo-custom-1",
      email: "ceo.custom@skinbeauty.test",
      name: "CEO User",
      emailVerified: true,
    });
    assert.equal(ceoUser.isCeo, true);
    assert.equal(ceoUser.unlimitedAccess, true);

    // Run 6 analyses without deductions
    for (let i = 0; i < 6; i += 1) {
      const r = await consumeCreditAndRecordAnalysis({
        idempotencyKey: `ceo-scan-${i}`,
        userId: ceoUser.id,
        tier: i % 2 === 0 ? "basic" : "advanced",
        focus: "facial-skin",
        summary: `CEO scan ${i}`,
        markers: [],
        recommendations: [],
        recommendedProductsNote: "",
      });
      assert.equal(r.ok, true);
      if (r.ok) {
        assert.equal(r.user.unlimitedAccess, true);
      }
    }

    // Ordinary user cannot mutate plan/credits via saveUserConcerns or tampered DB plan
    const ord = await ensureSupabaseUserRecord({
      id: "norm-user-1",
      email: "norm@example.com",
      name: "Normal",
      emailVerified: true,
    });
    const updatedConcerns = await saveUserConcerns(ord.id, {
      primaryGoal: "Clear tone",
      skinType: "Combination",
      hairType: "Wavy",
      notes: "",
    });
    assert.ok(updatedConcerns);
    assert.equal(updatedConcerns.basicCredits, 2);
    assert.equal(updatedConcerns.advancedCredits, 2);
    assert.equal(updatedConcerns.isCeo, false);

    const stripped = toPublicUser({
      id: "norm-spoof",
      name: "Spoofer",
      email: "spoofer@example.com",
      emailVerified: true,
      passwordHash: "hash",
      plan: "founder",
      basicCredits: 1,
      advancedCredits: 1,
      concerns: null,
      createdAt: new Date().toISOString(),
    });
    assert.equal(stripped.plan, "free");
    assert.equal(stripped.isCeo, false);
    assert.equal(stripped.unlimitedAccess, false);
  } finally {
    process.chdir(origCwd);
    await fs.rm(tempDir, { recursive: true, force: true });
    if (prevCeo === undefined) delete process.env.CEO_EMAIL;
    else process.env.CEO_EMAIL = prevCeo;
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevKey;
  }
});

test("15. Skin & Hair analysis history ordering, permanent report retrieval, transaction linking & cross-user isolation", async () => {
  const origCwd = process.cwd();
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "skinbeauty-history-"));
  process.chdir(tempDir);

  try {
    const owner = await ensureSupabaseUserRecord({
      id: "hist-owner-1",
      email: "owner@example.com",
      name: "History Owner",
      emailVerified: true,
    });
    const intruder = await ensureSupabaseUserRecord({
      id: "hist-intruder-2",
      email: "intruder@example.com",
      name: "Intruder User",
      emailVerified: true,
    });

    // 1. Successful Skin analysis -> saved with transactionId, status=completed, basicCredits 2->1
    const skinRes = await consumeCreditAndRecordAnalysis({
      idempotencyKey: "hist-skin-1",
      userId: owner.id,
      tier: "basic",
      focus: "facial-skin",
      summary: "Skin analysis session #1",
      markers: [{ index: "01", label: "Clarity", value: "Balanced" }],
      recommendations: ["Daily broad-spectrum SPF"],
      recommendedProductsNote: "Gentle cleanser",
    });
    assert.equal(skinRes.ok, true);
    if (!skinRes.ok) throw new Error("Expected skinRes ok");
    assert.equal(skinRes.analysis.analysisType, "skin");
    assert.equal(skinRes.analysis.status, "completed");
    assert.ok(skinRes.analysis.transactionId);
    assert.ok(skinRes.analysis.completedAt);
    assert.equal(skinRes.user.basicCredits, 1);

    await new Promise((r) => setTimeout(r, 15));

    // 2. Successful Hair analysis -> saved with transactionId, status=completed, advancedCredits 2->1
    const hairRes = await consumeCreditAndRecordAnalysis({
      idempotencyKey: "hist-hair-1",
      userId: owner.id,
      tier: "advanced",
      focus: "hair-and-scalp",
      summary: "Hair analysis session #2",
      markers: [{ index: "01", label: "Texture", value: "Medium wave" }],
      recommendations: ["Sulfate-free amino cleanser"],
      recommendedProductsNote: "Lightweight serum",
    });
    assert.equal(hairRes.ok, true);
    if (!hairRes.ok) throw new Error("Expected hairRes ok");
    assert.equal(hairRes.analysis.analysisType, "hair");
    assert.equal(hairRes.analysis.status, "completed");
    assert.ok(hairRes.analysis.transactionId);
    assert.equal(hairRes.user.advancedCredits, 1);

    // 3. Re-login / refresh: history returns BOTH newest-first, reports retrievable by ID
    const rehydrated = await ensureSupabaseUserRecord({
      id: owner.id,
      email: owner.email,
      name: owner.name,
      emailVerified: true,
    });
    assert.equal(rehydrated.basicCredits, 1);
    assert.equal(rehydrated.advancedCredits, 1);

    const history = await listAnalysesForUser(owner.id);
    assert.equal(history.length, 2);
    assert.equal(history[0].id, hairRes.analysis.id);
    assert.equal(history[1].id, skinRes.analysis.id);

    const loadedSkin = await findAnalysisForUser(owner.id, skinRes.analysis.id);
    const loadedHair = await findAnalysisForUser(owner.id, hairRes.analysis.id);
    assert.equal(loadedSkin?.summary, "Skin analysis session #1");
    assert.equal(loadedHair?.summary, "Hair analysis session #2");

    // 4. Cross-user isolation: another user CANNOT access owner's reports
    const blocked = await findAnalysisForUser(intruder.id, skinRes.analysis.id);
    assert.equal(blocked, null);

    // 5. Missing/unauthenticated user DB write fails safely with 0 side effects
    const missingUserWrite = await consumeCreditAndRecordAnalysis({
      idempotencyKey: "missing-user-tx",
      userId: "non-existent-user-id",
      tier: "basic",
      focus: "facial-skin",
      summary: "Should fail",
      markers: [],
      recommendations: [],
      recommendedProductsNote: "",
    });
    assert.equal(missingUserWrite.ok, false);
  } finally {
    process.chdir(origCwd);
    await fs.rm(tempDir, { recursive: true, force: true });
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevKey;
  }
});

test("16. Fail-closed Supabase enforcement: never falls back to ephemeral .data JSON when Supabase is configured", async () => {
  const origCwd = process.cwd();
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;

  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_only";
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "skinbeauty-failclosed-"));
  process.chdir(tempDir);

  try {
    // Outside a Next.js request context without service-role key, getCreditsClient() returns null.
    // With Supabase configured, serverStore MUST fail closed instead of reading/writing .data/skinbeauty-store.json.
    await assert.rejects(
      () =>
        ensureSupabaseUserRecord({
          id: "supa-failclosed-1",
          email: "failclosed@example.com",
          name: "Fail Closed",
          emailVerified: true,
        }),
      /Supabase/i
    );

    await assert.rejects(
      () =>
        consumeCreditAndRecordAnalysis({
          idempotencyKey: "supa-failclosed-tx",
          userId: "supa-failclosed-1",
          tier: "basic",
          focus: "facial-skin",
          summary: "Should fail closed",
          markers: [],
          recommendations: [],
          recommendedProductsNote: "",
        }),
      /Supabase/i
    );

    await assert.rejects(
      () => listAnalysesForUser("supa-failclosed-1"),
      /Supabase/i
    );

    // Ensure no ephemeral .data/skinbeauty-store.json file was created
    await assert.rejects(
      () => fs.stat(path.join(tempDir, ".data", "skinbeauty-store.json")),
      /ENOENT/
    );
  } finally {
    process.chdir(origCwd);
    await fs.rm(tempDir, { recursive: true, force: true });
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevKey;
    if (prevService === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
  }
});
