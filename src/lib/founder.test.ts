import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { getConfiguredFounderEmail, isFounderEmail } from "@/lib/founder";
import {
  consumeCreditAndRecordAnalysis,
  createFreePlanUser,
  ensureSupabaseUserRecord,
  toPublicUser,
} from "@/lib/serverStore";

test("1. isFounderEmail requires verified email and case-insensitive match with FOUNDER_EMAIL", () => {
  const prev = process.env.FOUNDER_EMAIL;
  process.env.FOUNDER_EMAIL = "jenakanhucharan20@gmail.com";

  try {
    assert.equal(getConfiguredFounderEmail(), "jenakanhucharan20@gmail.com");
    assert.equal(isFounderEmail("jenakanhucharan20@gmail.com", true), true);
    assert.equal(isFounderEmail("  JenaKanhuCharan20@GMAIL.com ", true), true);
    assert.equal(isFounderEmail("jenakanhucharan20@gmail.com", false), false);
    assert.equal(isFounderEmail("jenakanhucharan20@gmail.com"), false);
    assert.equal(isFounderEmail("other@example.com", true), false);
    assert.equal(isFounderEmail(null, true), false);
  } finally {
    if (prev === undefined) delete process.env.FOUNDER_EMAIL;
    else process.env.FOUNDER_EMAIL = prev;
  }
});

test("2. Founder vs regular user access, credit deduction, and role-tampering protection", async () => {
  const origCwd = process.cwd();
  const prevFounder = process.env.FOUNDER_EMAIL;
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  process.env.FOUNDER_EMAIL = "jenakanhucharan20@gmail.com";
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "skinbeauty-founder-test-"));
  process.chdir(tempDir);

  try {
    // A. Unverified local signup using founder email MUST NOT gain founder privileges
    const unverifiedSignup = await createFreePlanUser({
      name: "Unverified Spoof",
      email: "jenakanhucharan20@gmail.com",
      passwordHash: "hash",
    });
    assert.equal(unverifiedSignup.isFounder, false);
    assert.equal(unverifiedSignup.unlimitedAccess, false);
    assert.equal(unverifiedSignup.plan, "free");

    // B. Tampered StoredUser.plan="founder" without verified founder email is stripped by toPublicUser
    const tampered = toPublicUser({
      id: "tampered-1",
      name: "Regular User",
      email: "regular@example.com",
      emailVerified: true,
      passwordHash: "hash",
      plan: "founder",
      basicCredits: 1,
      advancedCredits: 1,
      concerns: null,
      createdAt: new Date().toISOString(),
    });
    assert.equal(tampered.isFounder, false);
    assert.equal(tampered.unlimitedAccess, false);
    assert.equal(tampered.plan, "free");

    // C. Verified Supabase founder gets Founder Access & unlimited non-deducting analyses
    const founderUser = await ensureSupabaseUserRecord({
      id: "founder-supa-1",
      email: "JenaKanhuCharan20@gmail.com",
      name: "Kanhu Charan",
      emailVerified: true,
    });
    assert.equal(founderUser.isFounder, true);
    assert.equal(founderUser.unlimitedAccess, true);
    assert.equal(founderUser.plan, "founder");

    const founderBeforeBasic = founderUser.basicCredits;
    const founderBeforeAdv = founderUser.advancedCredits;

    const basicRes = await consumeCreditAndRecordAnalysis({
      userId: founderUser.id,
      tier: "basic",
      focus: "facial-skin",
      summary: "Founder basic skin scan",
      markers: [],
      recommendations: [],
      recommendedProductsNote: "Note",
    });
    assert.equal(basicRes.ok, true);
    if (basicRes.ok) {
      assert.equal(basicRes.user.basicCredits, founderBeforeBasic);
      assert.equal(basicRes.user.isFounder, true);
    }

    const advRes = await consumeCreditAndRecordAnalysis({
      userId: founderUser.id,
      tier: "advanced",
      focus: "hair-and-scalp",
      summary: "Founder advanced hair scan",
      markers: [],
      recommendations: [],
      recommendedProductsNote: "Note",
    });
    assert.equal(advRes.ok, true);
    if (advRes.ok) {
      assert.equal(advRes.user.advancedCredits, founderBeforeAdv);
      assert.equal(advRes.user.isFounder, true);
    }

    // D. Regular verified user receives 2 Basic + 2 Advanced credits (4 total) and deducts independently
    const regularUser = await ensureSupabaseUserRecord({
      id: "regular-supa-1",
      email: "visitor@example.com",
      name: "Visitor",
      emailVerified: true,
    });
    assert.equal(regularUser.isFounder, false);
    assert.equal(regularUser.unlimitedAccess, false);
    assert.equal(regularUser.plan, "free");
    assert.equal(regularUser.basicCredits, 2);
    assert.equal(regularUser.advancedCredits, 2);

    const regFirst = await consumeCreditAndRecordAnalysis({
      userId: regularUser.id,
      tier: "advanced",
      focus: "facial-skin",
      summary: "Regular user first advanced scan",
      markers: [],
      recommendations: [],
      recommendedProductsNote: "Note",
    });
    assert.equal(regFirst.ok, true);
    if (regFirst.ok) {
      assert.equal(regFirst.user.advancedCredits, 1);
      assert.equal(regFirst.user.basicCredits, 2);
    }

    const regSecond = await consumeCreditAndRecordAnalysis({
      userId: regularUser.id,
      tier: "advanced",
      focus: "facial-skin",
      summary: "Regular user second advanced scan",
      markers: [],
      recommendations: [],
      recommendedProductsNote: "Note",
    });
    assert.equal(regSecond.ok, true);
    if (regSecond.ok) {
      assert.equal(regSecond.user.advancedCredits, 0);
      assert.equal(regSecond.user.basicCredits, 2);
    }

    const regThird = await consumeCreditAndRecordAnalysis({
      userId: regularUser.id,
      tier: "advanced",
      focus: "facial-skin",
      summary: "Regular user third advanced scan",
      markers: [],
      recommendations: [],
      recommendedProductsNote: "Note",
    });
    assert.equal(regThird.ok, false);
    if (!regThird.ok) {
      assert.equal(regThird.code, "QUOTA_EXHAUSTED");
    }

    // E. Verified CEO gets Premium unlimited access with 0 deductions
    const ceoUser = await ensureSupabaseUserRecord({
      id: "ceo-supa-1",
      email: "skinbeauty.support@gmail.com",
      name: "Subhranshu Sekhar",
      emailVerified: true,
    });
    assert.equal(ceoUser.isCeo, true);
    assert.equal(ceoUser.unlimitedAccess, true);
    assert.equal(ceoUser.plan, "premium");
  } finally {
    process.chdir(origCwd);
    await fs.rm(tempDir, { recursive: true, force: true });
    if (prevFounder === undefined) delete process.env.FOUNDER_EMAIL;
    else process.env.FOUNDER_EMAIL = prevFounder;
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevKey;
  }
});
