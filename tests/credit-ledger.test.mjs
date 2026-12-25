import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import zlib from "node:zlib";

const projectRoot = process.cwd();
const tmpCreditDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb4u-credit-test-"));
process.env.SKINBEAUTY_DATA_DIR = tmpCreditDir;
process.env.GEMINI_API_KEY = "test-gemini-key-credit-suite";

globalThis.__sb4uTestCookies = globalThis.__sb4uTestCookies || {};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase/server") {
      return {
        url: "data:text/javascript,export async function createClient(){return null;}",
        shortCircuit: true,
      };
    }
    if (specifier === "next/server") {
      return {
        url: "data:text/javascript,export const NextResponse={json:(data,init)=>{const r=new Response(JSON.stringify(data),{status:init?.status??200,headers:{'content-type':'application/json',...(init?.headers??{})}});r.cookies={set:()=>{}};return r;}};",
        shortCircuit: true,
      };
    }
    if (specifier === "next/headers") {
      return {
        url: "data:text/javascript,export async function cookies(){return {get:(n)=>globalThis.__sb4uTestCookies[n]?{value:globalThis.__sb4uTestCookies[n]}:undefined,set:(n,v)=>{globalThis.__sb4uTestCookies[n]=v;}};}",
        shortCircuit: true,
      };
    }
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export {};", shortCircuit: true };
    }
    if (specifier.startsWith("@/")) {
      const targetNoExt = path.join(projectRoot, "src", specifier.slice(2));
      const tsPath = targetNoExt + ".ts";
      if (fs.existsSync(tsPath)) {
        return { url: pathToFileURL(tsPath).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

function createValidTestPng(width = 240, height = 240) {
  function crc32(buf) {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j += 1) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crcBuf]);
  }
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB
  const rowStride = 1 + width * 3;
  const raw = Buffer.alloc(rowStride * height, 180);
  for (let y = 0; y < height; y += 1) raw[y * rowStride] = 0;
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const {
  createFreePlanUser,
  findUserById,
  listLocalCreditTransactionsForUser,
} = await import("../src/lib/serverStore.ts");
const { getConfiguredAnalysisCreditCost } = await import("../src/lib/credits/config.ts");
const {
  ensureAuthoritativeCreditAccount,
  fetchCreditLedgerForUser,
  finalizeAuthoritativeAnalysisCreditAndRecord,
  releaseAuthoritativeAnalysisCredit,
  reserveAuthoritativeAnalysisCredit,
} = await import("../src/lib/credits/service.ts");
const creditsRoute = await import("../src/app/api/credits/route.ts");

test("1-6 & 8-14: End-to-end credit allocation, deduction, failure release, idempotency, concurrency, isolation, and anti-tampering", async () => {
  const basicCost = getConfiguredAnalysisCreditCost("basic");
  const advCost = getConfiguredAnalysisCreditCost("advanced");
  assert.equal(basicCost, 1);
  assert.equal(advCost, 1);

  // 1. Create dedicated test user & check initial credit balance + allocation ledger
  const userA = await createFreePlanUser({
    name: "Credit Test Customer",
    email: `credit.test.${Date.now()}@example.com`,
    passwordHash: "hash-a",
  });
  assert.equal(userA.basicCredits, 2);
  assert.equal(userA.advancedCredits, 2);

  const initialLedgerA = await listLocalCreditTransactionsForUser(userA.id);
  assert.equal(initialLedgerA.length, 2);
  assert.equal(
    initialLedgerA.every(
      (t) => t.transactionType === "allocation" && t.status === "completed"
    ),
    true
  );

  // Second test account for cross-user isolation checks
  const userB = await createFreePlanUser({
    name: "Other Customer",
    email: `other.test.${Date.now()}@example.com`,
    passwordHash: "hash-b",
  });

  // 2-5. First successful Basic analysis: reserve -> finalize -> exact 2 -> 1 deduction & ledger
  const a1Id = crypto.randomUUID();
  const idem1 = `scan-basic-1-${Date.now()}`;
  const res1 = await reserveAuthoritativeAnalysisCredit({
    user: userA,
    tier: "basic",
    analysisId: a1Id,
    idempotencyKey: idem1,
    reason: "Test basic skin scan #1",
  });
  assert.equal(res1.ok, true);
  if (res1.ok) {
    assert.equal(res1.previousBalance, 2);
    assert.equal(res1.newBalance, 1);
    assert.equal(res1.basicCredits, 1);

    const fin1 = await finalizeAuthoritativeAnalysisCreditAndRecord({
      backendSource: res1.backendSource,
      transactionId: res1.transactionId,
      reservationToken: res1.reservationToken,
      user: userA,
      analysis: {
        id: a1Id,
        userId: userA.id,
        tier: "basic",
        focus: "facial-skin",
        summary: "Test skin analysis #1",
        markers: [],
        recommendations: ["Gentle cleanser"],
        recommendedProductsNote: "Mild formula",
        idempotencyKey: idem1,
        createdAt: new Date().toISOString(),
      },
      reason: "AI skin scan #1 completed",
    });
    assert.equal(fin1.user.basicCredits, 1);
    assert.equal(fin1.user.advancedCredits, 2);
    assert.equal(fin1.transaction.transactionType, "charge");
    assert.equal(fin1.transaction.status, "completed");
    assert.equal(fin1.transaction.previousBalance, 2);
    assert.equal(fin1.transaction.newBalance, 1);
    assert.equal(fin1.transaction.creditAmount, -1);
  }

  // 9. Duplicate submission with the same idempotencyKey MUST NOT deduct again
  const dupRes = await reserveAuthoritativeAnalysisCredit({
    user: { ...userA, basicCredits: 1 },
    tier: "basic",
    analysisId: crypto.randomUUID(),
    idempotencyKey: idem1,
    reason: "Duplicate retry of scan #1",
  });
  assert.equal(dupRes.ok, true);
  if (dupRes.ok) {
    assert.equal(dupRes.outcome, "idempotent_completed");
    assert.equal(dupRes.basicCredits, 1);
  }

  // 8. Simulate AI failure: reserve (1 -> 0) -> release (+1 -> 1) -> net charge = 0
  const failAnalysisId = crypto.randomUUID();
  const failReserve = await reserveAuthoritativeAnalysisCredit({
    user: { ...userA, basicCredits: 1 },
    tier: "basic",
    analysisId: failAnalysisId,
    idempotencyKey: `scan-fail-${Date.now()}`,
    reason: "Reserved before simulated AI failure",
  });
  assert.equal(failReserve.ok, true);
  if (failReserve.ok) {
    assert.equal(failReserve.basicCredits, 0);
    const released = await releaseAuthoritativeAnalysisCredit({
      backendSource: failReserve.backendSource,
      user: { ...userA, basicCredits: 0 },
      transactionId: failReserve.transactionId,
      analysisId: failAnalysisId,
      reservationToken: failReserve.reservationToken,
      reason: "Simulated Gemini 502 error",
    });
    assert.equal(released.released, true);
    assert.equal(released.basicCredits, 1);
  }

  // 10. Simulate simultaneous concurrent requests when balance = 1 (strictly 1 succeeds, 1 rejected)
  const freshUserA = await findUserById(userA.id);
  assert.equal(freshUserA?.basicCredits, 1);
  const currentPublicA = (
    await ensureAuthoritativeCreditAccount({
      userId: userA.id,
      email: userA.email,
      name: userA.name,
      emailVerified: true,
    })
  ).user;
  assert.equal(currentPublicA.basicCredits, 1);

  const [c1, c2] = await Promise.all([
    reserveAuthoritativeAnalysisCredit({
      user: currentPublicA,
      tier: "basic",
      analysisId: crypto.randomUUID(),
      idempotencyKey: `concurrent-1-${Date.now()}`,
      reason: "Concurrent request 1",
    }),
    reserveAuthoritativeAnalysisCredit({
      user: currentPublicA,
      tier: "basic",
      analysisId: crypto.randomUUID(),
      idempotencyKey: `concurrent-2-${Date.now()}`,
      reason: "Concurrent request 2",
    }),
  ]);
  const successes = [c1, c2].filter((r) => r.ok);
  const failures = [c1, c2].filter((r) => !r.ok);
  assert.equal(successes.length, 1, "Only 1 concurrent request may consume last credit");
  assert.equal(failures.length, 1, "Second concurrent request must be blocked");
  if (!failures[0].ok) {
    assert.equal(failures[0].errorCode, "QUOTA_EXHAUSTED");
  }
  const winner = successes[0];
  if (winner.ok) {
    await finalizeAuthoritativeAnalysisCreditAndRecord({
      backendSource: winner.backendSource,
      transactionId: winner.transactionId,
      reservationToken: winner.reservationToken,
      user: currentPublicA,
      analysis: {
        id: crypto.randomUUID(),
        userId: userA.id,
        tier: "basic",
        focus: "facial-skin",
        summary: "Concurrent winner scan #2",
        markers: [],
        recommendations: [],
        recommendedProductsNote: "Mild formula",
        createdAt: new Date().toISOString(),
      },
      reason: "Concurrent winner completed",
    });
  }

  // 7. Attempt another Basic analysis with 0 credits remaining -> rejected cleanly
  const afterZeroA = await findUserById(userA.id);
  assert.ok(afterZeroA);
  assert.equal(afterZeroA.basicCredits, 0);
  const exhaustedAttempt = await reserveAuthoritativeAnalysisCredit({
    user: { ...currentPublicA, basicCredits: 0 },
    tier: "basic",
    analysisId: crypto.randomUUID(),
    idempotencyKey: `exhausted-${Date.now()}`,
    reason: "Should fail with 0 credits",
  });
  assert.equal(exhaustedAttempt.ok, false);
  if (!exhaustedAttempt.ok) {
    assert.equal(exhaustedAttempt.errorCode, "QUOTA_EXHAUSTED");
  }

  // 11-12. Reload/re-login persistence & transaction ledger math check
  const reloadedA = await findUserById(userA.id);
  assert.ok(reloadedA);
  assert.equal(reloadedA.basicCredits, 0);
  assert.equal(reloadedA.advancedCredits, 2);

  const ledgerA = await fetchCreditLedgerForUser({
    ...currentPublicA,
    basicCredits: reloadedA.basicCredits,
    advancedCredits: reloadedA.advancedCredits,
  });
  const basicNet = ledgerA.transactions
    .filter((tx) => tx.creditTier === "basic")
    .reduce((sum, tx) => sum + tx.creditAmount, 0);
  assert.equal(basicNet, 0, "Sum of basic ledger entries (+2 -1 -1 +1 -1) must equal 0");

  // 13. Users cannot modify their own credit balance via API routes
  for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
    const res = await creditsRoute[method]();
    assert.equal(res.status, 403);
  }

  // 14. User B cannot see any of User A's credit transactions
  const ledgerB = await fetchCreditLedgerForUser(userB);
  assert.equal(
    ledgerB.transactions.every((tx) => tx.userId === userB.id),
    true
  );
  assert.equal(
    ledgerB.transactions.some((tx) => tx.userId === userA.id),
    false
  );

  // Verify SQL migration & frontend balance synchronization invariants
  const sql = fs.readFileSync(
    path.join(projectRoot, "supabase/migrations/20261224_credit_ledger_system.sql"),
    "utf8"
  );
  for (const clause of [
    "CREATE TABLE IF NOT EXISTS public.user_credit_accounts",
    "CREATE TABLE IF NOT EXISTS public.credit_transactions",
    "uq_credit_tx_active_idempotency",
    "FOR UPDATE",
    "public.reserve_analysis_credit",
    "public.finalize_analysis_credit",
    "public.release_analysis_credit",
    "GRANT SELECT ON public.user_credit_accounts TO authenticated",
    "GRANT SELECT ON public.credit_transactions TO authenticated",
  ]) {
    assert.equal(sql.includes(clause), true, `Missing SQL clause: ${clause}`);
  }

  const dashSrc = fs.readFileSync(
    path.join(projectRoot, "src/components/AiAnalysisDashboard.tsx"),
    "utf8"
  );
  assert.equal(dashSrc.includes("onAnalysisCompleted?.(confirmedUser)"), true);
  assert.equal(dashSrc.includes("x-verified-analysis-id"), true);

  // Quick sanity check on PNG helper unused warning prevention
  assert.equal(createValidTestPng().length > 100, true);
  await fsp.access(tmpCreditDir);
});

const { createSessionToken, SESSION_COOKIE_NAME } = await import("../src/lib/auth.ts");
const analysisRoute = await import("../src/app/api/analysis/route.ts");
const verifyRoute = await import("../src/app/api/reports/verify/[id]/route.ts");

test("HTTP POST /api/analysis and GET /api/credits: deducts 1 per scan, refunds on AI failure, dedupes replays, isolates users", async () => {
  const user1 = await createFreePlanUser({
    name: "HTTP Test User 1",
    email: `http.test.1.${Date.now()}@example.com`,
    passwordHash: "hash1",
    gender: "female",
  });
  const user2 = await createFreePlanUser({
    name: "HTTP Test User 2",
    email: `http.test.2.${Date.now()}@example.com`,
    passwordHash: "hash2",
    gender: "male",
  });

  const pngBytes = createValidTestPng(320, 320);
  const validGeminiPayload = {
    summary: "Balanced skin surface with light forehead shine.",
    markers: [{ index: "01", label: "Texture", value: "Smooth" }],
    overall_appearance: "Healthy cosmetic tone.",
    skin_tone_evenness: "Mostly even.",
    visible_texture: "Fine pore appearance.",
    surface_shine: "Mild T-zone sheen.",
    visible_blemishes: "Minimal blemishes.",
    redness_indicators: "Low redness.",
    pores_appearance: "Mildly visible nose pores.",
    under_eye_appearance: "Light natural crease.",
    dry_or_oily_zones: "T-zone slightly shiny.",
    overall_skin_score: 82,
    overall_hair_score: null,
    dimension_scores: [],
    region_assessments: [],
    structured_concerns: [],
    detailed_findings: [],
    visible_hair_findings: [],
    morning_steps: [],
    evening_steps: [],
    recommendations: ["Gentle sulfate-free cleanser", "Daily SPF 50"],
  };

  let failGemini = false;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("generativelanguage.googleapis.com")) {
      if (failGemini) {
        return new Response("upstream error", { status: 503 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify(validGeminiPayload) }],
              },
            },
          ],
        }),
        { status: 200 }
      );
    }
    return origFetch(url, init);
  };

  try {
    globalThis.__sb4uTestCookies[SESSION_COOKIE_NAME] = createSessionToken(user1.id);

    const makeReq = (tier, idemKey) => {
      const fd = new FormData();
      fd.append("image", new File([pngBytes], "face.png", { type: "image/png" }));
      fd.append("tier", tier);
      fd.append("focus", "facial-skin");
      fd.append("idempotency_key", idemKey);
      return new Request("http://127.0.0.1/api/analysis", {
        method: "POST",
        headers: { "x-idempotency-key": idemKey },
        body: fd,
      });
    };

    // Initial credits = 2 basic, 2 advanced
    const credits0 = await (await creditsRoute.GET()).json();
    assert.equal(credits0.account.basicCredits, 2);
    assert.equal(credits0.account.advancedCredits, 2);

    // 1st scan succeeds -> 2 -> 1
    const idemA = `http-idem-a-${Date.now()}`;
    const r1 = await analysisRoute.POST(makeReq("basic", idemA));
    assert.equal(r1.status, 200);
    const b1 = await r1.json();
    assert.equal(b1.quota.basicCredits, 1);
    assert.equal(b1.quota.advancedCredits, 2);
    assert.equal(b1.user.basicCredits, 1);
    assert.equal(b1.idempotentReplay, false);
    assert.equal(b1.transaction.transactionType, "charge");
    assert.equal(b1.transaction.previousBalance, 2);
    assert.equal(b1.transaction.newBalance, 1);
    assert.equal(b1.analysis.reportVerification.reportStatus, "System Generated");
    assert.equal(b1.analysis.reportVerification.analysisId, b1.analysis.id);
    assert.equal(b1.analysis.reportVerification.customerName, "HTTP Test User 1");
    assert.equal(b1.analysis.reportVerification.reportId.startsWith("SB4U-RPT-"), true);

    // Owner can retrieve stored verification details by Unique Report ID
    const vOwnerRes = await verifyRoute.GET(
      new Request(
        `http://127.0.0.1/api/reports/verify/${b1.analysis.reportVerification.reportId}?code=${b1.analysis.reportVerification.digitalVerificationRef}`
      ),
      { params: Promise.resolve({ id: b1.analysis.reportVerification.reportId }) }
    );
    assert.equal(vOwnerRes.status, 200);
    const vOwner = await vOwnerRes.json();
    assert.equal(vOwner.verified, true);
    assert.equal(vOwner.report_status, "System Generated");
    assert.equal(vOwner.customer_name, "HTTP Test User 1");
    assert.equal(vOwner.authorized_by, undefined);

    // Replay same request -> still 1 credit left (no duplicate charge)
    const rDup = await analysisRoute.POST(makeReq("basic", idemA));
    assert.equal(rDup.status, 200);
    const bDup = await rDup.json();
    assert.equal(bDup.idempotentReplay, true);
    assert.equal(bDup.quota.basicCredits, 1);

    // Simulated AI failure -> reservation released, balance stays 1
    failGemini = true;
    const rFail = await analysisRoute.POST(makeReq("basic", `http-fail-${Date.now()}`));
    assert.equal(rFail.status, 502);
    const bFail = await rFail.json();
    assert.equal(bFail.quota.basicCredits, 1);
    failGemini = false;

    // 2nd scan succeeds -> 1 -> 0
    const r2 = await analysisRoute.POST(makeReq("basic", `http-idem-b-${Date.now()}`));
    assert.equal(r2.status, 200);
    const b2 = await r2.json();
    assert.equal(b2.quota.basicCredits, 0);

    // 3rd scan rejected with 403 QUOTA_EXHAUSTED
    const r3 = await analysisRoute.POST(makeReq("basic", `http-idem-c-${Date.now()}`));
    assert.equal(r3.status, 403);
    const b3 = await r3.json();
    assert.equal(b3.code, "QUOTA_EXHAUSTED");
    assert.equal(b3.quota.basicCredits, 0);

    // Verify ledger via GET /api/credits reflects persisted database balance & history
    const creditsEnd = await (await creditsRoute.GET()).json();
    assert.equal(creditsEnd.account.basicCredits, 0);
    assert.equal(creditsEnd.account.advancedCredits, 2);
    assert.equal(
      creditsEnd.transactions.some((tx) => tx.transactionType === "release"),
      true
    );

    // Switch session to user2 -> user2 still has 2/2, sees zero user1 transactions, and cannot verify user1's report
    globalThis.__sb4uTestCookies[SESSION_COOKIE_NAME] = createSessionToken(user2.id);
    const vOtherRes = await verifyRoute.GET(
      new Request(`http://127.0.0.1/api/reports/verify/${b1.analysis.id}`),
      { params: Promise.resolve({ id: b1.analysis.id }) }
    );
    assert.equal(vOtherRes.status, 403);
    const creditsU2 = await (await creditsRoute.GET()).json();
    assert.equal(creditsU2.account.basicCredits, 2);
    assert.equal(
      creditsU2.transactions.every((tx) => tx.userId === user2.id),
      true
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});
