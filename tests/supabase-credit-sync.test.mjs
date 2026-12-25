import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import zlib from "node:zlib";

const projectRoot = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb4u-sb-sync-test-"));
process.env.SKINBEAUTY_DATA_DIR = tmpDir;
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kjweccrnrldmhbemnbjc.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_key";
process.env.GEMINI_API_KEY = "test-gemini-key-sync";
process.env.CEO_EMAIL = "skinbeauty.support@gmail.com";

// Simulated live Supabase Postgres schema state matching 20261219_credits_atomic_and_ai_persistence.sql
const sbState = {
  forceMissingSchema: false,
  currentAuthUser: null,
  profiles: new Map(),
  analyses: [],
  creditTransactions: [],
  creditGrants: [],
};

function makeFakeSupabaseClient() {
  return {
    auth: {
      async getUser() {
        return {
          data: { user: sbState.currentAuthUser },
          error: sbState.currentAuthUser ? null : { message: "Not authenticated" },
        };
      },
      async getSession() {
        return {
          data: {
            session: sbState.currentAuthUser
              ? { access_token: "test-access-token" }
              : null,
          },
          error: null,
        };
      },
    },
    async rpc(fnName, params = {}) {
      if (sbState.forceMissingSchema) {
        return {
          data: null,
          error: { code: "PGRST202", message: `Could not find function ${fnName}` },
        };
      }
      const user = sbState.currentAuthUser;
      if (!user) {
        return { data: null, error: { code: "42501", message: "AUTHENTICATION_REQUIRED" } };
      }

      if (fnName === "ensure_user_profile") {
        let p = sbState.profiles.get(user.id);
        if (!p) {
          const email = String(user.email || "").trim().toLowerCase();
          const isCeo = email === "skinbeauty.support@gmail.com";
          p = {
            id: user.id,
            email,
            full_name: params.p_full_name || user.user_metadata?.full_name || "Member",
            plan: isCeo ? "premium" : "free",
            basic_credits: isCeo ? 999999 : 2,
            advanced_credits: isCeo ? 999999 : 2,
            free_allowance_version: 2,
            concerns: null,
            skin_type: null,
            hair_type: null,
            primary_goal: null,
            concern_notes: null,
            created_at: new Date().toISOString(),
          };
          sbState.profiles.set(user.id, p);
          sbState.creditGrants.push({
            id: `grant-${user.id}`,
            user_id: user.id,
            idempotency_key: `signup_initial:${user.id}`,
            grant_type: isCeo ? "privileged_init" : "signup_initial",
            basic_credits_delta: p.basic_credits,
            advanced_credits_delta: p.advanced_credits,
            basic_credits_after: p.basic_credits,
            advanced_credits_after: p.advanced_credits,
            notes: "Initial 2 Basic + 2 Advanced signup allowance",
            created_at: p.created_at,
          });
        }
        return { data: { ...p }, error: null };
      }

      if (fnName === "consume_credit_and_record_analysis") {
        const p = sbState.profiles.get(user.id);
        if (!p) {
          return { data: { ok: false, code: "USER_NOT_FOUND", profile: null }, error: null };
        }
        const idem = String(params.p_idempotency_key || "").trim();
        const existingTx = sbState.creditTransactions.find(
          (tx) => tx.user_id === user.id && tx.idempotency_key === idem
        );
        if (existingTx) {
          const existingAnalysis = sbState.analyses.find(
            (a) => a.user_id === user.id && a.id === existingTx.analysis_id
          );
          return {
            data: {
              ok: true,
              idempotent_replay: true,
              profile: { ...p },
              analysis: { ...existingAnalysis },
            },
            error: null,
          };
        }

        const email = String(user.email || "").trim().toLowerCase();
        const unlimited = email === "skinbeauty.support@gmail.com";
        const tier = params.p_tier === "advanced" ? "advanced" : "basic";
        const rem = tier === "advanced" ? p.advanced_credits : p.basic_credits;

        if (!unlimited && rem <= 0) {
          return {
            data: { ok: false, code: "QUOTA_EXHAUSTED", profile: { ...p } },
            error: null,
          };
        }

        if (!unlimited) {
          if (tier === "advanced") {
            p.advanced_credits -= 1;
          } else {
            p.basic_credits -= 1;
          }
        }

        const now = new Date().toISOString();
        const txId = `tx-${sbState.creditTransactions.length + 1}`;
        const analysisRow = {
          id: params.p_analysis_id,
          user_id: user.id,
          analysis_type: params.p_focus === "hair-and-scalp" ? "hair" : "skin",
          tier,
          focus: params.p_focus,
          status: "completed",
          categories: params.p_categories ?? [],
          summary: params.p_summary,
          detected_concerns: params.p_detected_concerns ?? [],
          markers: params.p_markers ?? [],
          recommendations: params.p_recommendations ?? [],
          suggested_routine: params.p_suggested_routine ?? [],
          recommended_products_note: params.p_recommended_products_note ?? "",
          advanced_report: params.p_advanced_report ?? null,
          image_storage_key: params.p_image_storage_key ?? null,
          image_mime_type: params.p_image_mime_type ?? null,
          image_retained: params.p_image_retained ?? true,
          transaction_id: txId,
          created_at: now,
          completed_at: now,
        };
        sbState.analyses.push(analysisRow);
        sbState.creditTransactions.push({
          id: txId,
          user_id: user.id,
          idempotency_key: idem,
          analysis_id: analysisRow.id,
          tier,
          delta: unlimited ? 0 : -1,
          basic_credits_after: p.basic_credits,
          advanced_credits_after: p.advanced_credits,
          is_privileged: unlimited,
          created_at: now,
        });

        return {
          data: {
            ok: true,
            idempotent_replay: false,
            profile: { ...p },
            analysis: { ...analysisRow },
          },
          error: null,
        };
      }

      if (fnName === "get_own_user_profile") {
        return { data: null, error: null };
      }

      return {
        data: null,
        error: { code: "PGRST202", message: `Function ${fnName} does not exist` },
      };
    },
    from(table) {
      const filters = [];
      let orderDesc = false;
      const builder = {
        select() {
          return builder;
        },
        eq(col, val) {
          filters.push((r) => r[col] === val);
          return builder;
        },
        order(_col, opts) {
          orderDesc = opts?.ascending === false;
          return builder;
        },
        limit(n) {
          return builder._exec(n);
        },
        maybeSingle() {
          const rows = builder._execSync();
          return Promise.resolve({ data: rows[0] ?? null, error: null });
        },
        then(resolve, reject) {
          return builder._exec().then(resolve, reject);
        },
        _execSync(limitCount) {
          const src =
            table === "user_analyses"
              ? sbState.analyses
              : table === "credit_transactions"
                ? sbState.creditTransactions
                : table === "credit_grants"
                  ? sbState.creditGrants
                  : null;
          if (!src) return [];
          let rows = src.filter((r) => filters.every((fn) => fn(r)));
          if (orderDesc) {
            rows = [...rows].reverse();
          }
          if (typeof limitCount === "number") {
            rows = rows.slice(0, limitCount);
          }
          return rows;
        },
        async _exec(limitCount) {
          if (sbState.forceMissingSchema) {
            return {
              data: null,
              error: { code: "PGRST205", message: `Could not find table ${table}` },
            };
          }
          return { data: builder._execSync(limitCount), error: null };
        },
      };
      return builder;
    },
  };
}

globalThis.__sb4uSyncMock = makeFakeSupabaseClient;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase/server") {
      return {
        url: "data:text/javascript,export async function createClient(){return globalThis.__sb4uSyncMock();}",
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
        url: "data:text/javascript,export async function cookies(){return {get:()=>undefined,set:()=>{}};}",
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

function createValidTestPng(width = 320, height = 320) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rowStride = 1 + width * 3;
  const raw = Buffer.alloc(rowStride * height, 175);
  for (let y = 0; y < height; y += 1) raw[y * rowStride] = 0;
  const idat = zlib.deflateSync(raw);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body) >>> 0, 0);
    return Buffer.concat([len, body, crc]);
  };
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const analysisRoute = await import("../src/app/api/analysis/route.ts");
const authMeRoute = await import("../src/app/api/auth/me/route.ts");
const creditsRoute = await import("../src/app/api/credits/route.ts");

test("Supabase-configured user with 4 credits (and zero local JSON record) succeeds through POST /api/analysis and stays consistent across all endpoints", async () => {
  const pngBytes = createValidTestPng();
  let failGemini = false;
  let geminiDelayMs = 0;

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("generativelanguage.googleapis.com")) {
      if (geminiDelayMs > 0) {
        await new Promise((r) => setTimeout(r, geminiDelayMs));
      }
      if (failGemini) {
        return new Response("Upstream overloaded", { status: 503 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      summary: "Balanced visible complexion with light T-zone shine.",
                      skin_appearance_score: 81,
                      analysis_confidence_pct: 82,
                      markers: [
                        { index: "01", label: "Visible Clarity", value: "Even tone" },
                        { index: "02", label: "Surface Sheen", value: "Mild T-zone sheen" },
                      ],
                      recommendations: [
                        "Use a mild cleanser morning and evening.",
                        "Apply broad-spectrum SPF daily.",
                      ],
                      recommendedProductsNote: "Light non-comedogenic emulsion.",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return origFetch(url, init);
  };

  const makeAnalysisReq = (tier, idemKey) => {
    const fd = new FormData();
    fd.append("image", new File([pngBytes], "portrait.png", { type: "image/png" }));
    fd.append("tier", tier);
    fd.append("focus", "facial-skin");
    fd.append("retain_image", "false");
    if (idemKey) fd.append("idempotency_key", idemKey);
    return new Request("http://127.0.0.1/api/analysis", {
      method: "POST",
      headers: idemKey ? { "x-idempotency-key": idemKey } : undefined,
      body: fd,
    });
  };

  try {
    // User exists ONLY in Supabase auth + public.user_profiles (2 basic + 2 advanced = 4 credits).
    // Note: ZERO user records exist in tmpDir .data/skinbeauty-store.json!
    sbState.currentAuthUser = {
      id: "44444444-4444-4444-8444-444444444444",
      email: "supabase.only.user@example.com",
      email_confirmed_at: new Date().toISOString(),
      user_metadata: {
        full_name: "Supabase Verified User",
        gender: "female",
      },
    };

    // 1. Dashboard / session reads 4 credits (2 Basic + 2 Advanced)
    const me0 = await (await authMeRoute.GET()).json();
    assert.equal(me0.authenticated, true);
    assert.equal(me0.user.basicCredits, 2);
    assert.equal(me0.user.advancedCredits, 2);
    assert.equal(fs.existsSync(path.join(tmpDir, "skinbeauty-store.json")), false);

    // 2. First Basic analysis with 4 credits MUST SUCCEED (previously failed with 403 QUOTA_EXHAUSTED!)
    const idem1 = "sb-idem-basic-1";
    const res1 = await analysisRoute.POST(makeAnalysisReq("basic", idem1));
    assert.equal(res1.status, 200);
    const body1 = await res1.json();
    assert.equal(body1.idempotentReplay, false);
    assert.equal(body1.quota.basicCredits, 1);
    assert.equal(body1.quota.advancedCredits, 2);

    // 3. Duplicate retry does NOT deduct an extra credit
    const dupRes = await analysisRoute.POST(makeAnalysisReq("basic", idem1));
    assert.equal(dupRes.status, 200);
    const dupBody = await dupRes.json();
    assert.equal(dupBody.idempotentReplay, true);
    assert.equal(dupBody.quota.basicCredits, 1);

    // 4. Failed AI processing deducts 0 credits and keeps balance at 1 basic + 2 advanced
    failGemini = true;
    const failRes = await analysisRoute.POST(makeAnalysisReq("basic", "sb-idem-fail"));
    assert.equal(failRes.status, 502);
    const failBody = await failRes.json();
    assert.equal(failBody.quota.basicCredits, 1);
    assert.equal(failBody.quota.advancedCredits, 2);
    failGemini = false;

    // 5. Two simultaneous requests with 1 basic credit left -> ONLY ONE succeeds, second gets 403 QUOTA_EXHAUSTED
    geminiDelayMs = 40;
    const [raceA, raceB] = await Promise.all([
      analysisRoute.POST(makeAnalysisReq("basic", "sb-race-a")),
      analysisRoute.POST(makeAnalysisReq("basic", "sb-race-b")),
    ]);
    geminiDelayMs = 0;
    const statuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 403]);
    assert.equal(sbState.profiles.get(sbState.currentAuthUser.id).basic_credits, 0);

    // 6. Basic 0-credit user rejected while Advanced (2 left) still succeeds
    const zeroBasicRes = await analysisRoute.POST(makeAnalysisReq("basic", "sb-basic-0"));
    assert.equal(zeroBasicRes.status, 403);
    assert.equal((await zeroBasicRes.json()).code, "QUOTA_EXHAUSTED");

    const adv1Res = await analysisRoute.POST(makeAnalysisReq("advanced", "sb-adv-1"));
    assert.equal(adv1Res.status, 200);
    assert.equal((await adv1Res.json()).quota.advancedCredits, 1);

    const adv2Res = await analysisRoute.POST(makeAnalysisReq("advanced", "sb-adv-2"));
    assert.equal(adv2Res.status, 200);
    assert.equal((await adv2Res.json()).quota.advancedCredits, 0);

    const adv0Res = await analysisRoute.POST(makeAnalysisReq("advanced", "sb-adv-0"));
    assert.equal(adv0Res.status, 403);

    // 7. Re-reading /api/auth/me & /api/credits (simulating refresh / logout+login) shows 0/0 without reset
    const meAfter = await (await authMeRoute.GET()).json();
    assert.equal(meAfter.user.basicCredits, 0);
    assert.equal(meAfter.user.advancedCredits, 0);
    assert.equal(meAfter.analyses.length, 4);

    const creditsAfter = await (await creditsRoute.GET()).json();
    assert.equal(creditsAfter.account.basicCredits, 0);
    assert.equal(creditsAfter.account.advancedCredits, 0);
    assert.equal(creditsAfter.tableReady, true);
    assert.equal(
      creditsAfter.transactions.filter((t) => t.transactionType === "charge").length,
      4
    );

    // Ensure local JSON file was NEVER used as fallback
    assert.equal(fs.existsSync(path.join(tmpDir, "skinbeauty-store.json")), false);

    // Verify User A cannot access another user's credits or analyses
    sbState.currentAuthUser = {
      id: "66666666-6666-4666-8666-666666666666",
      email: "user.b@example.com",
      email_confirmed_at: new Date().toISOString(),
      user_metadata: { full_name: "User B", gender: "female" },
    };
    const meUserB = await (await authMeRoute.GET()).json();
    assert.equal(meUserB.user.basicCredits, 2);
    assert.equal(meUserB.user.advancedCredits, 2);
    assert.equal(meUserB.analyses.length, 0);
    const creditsUserB = await (await creditsRoute.GET()).json();
    assert.equal(
      creditsUserB.transactions.every((t) => t.userId === meUserB.user.id),
      true
    );

    // 8. CEO account retains unlimited access with zero credit deduction
    sbState.currentAuthUser = {
      id: "55555555-5555-4555-8555-555555555555",
      email: "skinbeauty.support@gmail.com",
      email_confirmed_at: new Date().toISOString(),
      user_metadata: {
        full_name: "CEO Account",
        gender: "male",
      },
    };
    const ceoRes = await analysisRoute.POST(makeAnalysisReq("advanced", "sb-ceo-1"));
    assert.equal(ceoRes.status, 200);
    const ceoBody = await ceoRes.json();
    assert.equal(ceoBody.user.unlimitedAccess, true);
    assert.equal(ceoBody.user.isCeo, true);
    assert.equal(ceoBody.quota.advancedCredits, 999999);

    // 9. Fail-closed verification: schema outage rejects instead of falling back to .data JSON
    sbState.forceMissingSchema = true;
    const outageMe = await authMeRoute.GET();
    assert.equal(outageMe.status, 503);
    assert.equal((await outageMe.json()).code, "SUPABASE_SCHEMA_MISSING");
  } finally {
    sbState.forceMissingSchema = false;
    globalThis.fetch = origFetch;
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  }
});
