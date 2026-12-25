import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import zlib from "node:zlib";

const projectRoot = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb4u-gender-suite-"));
process.env.SKINBEAUTY_DATA_DIR = tmpDir;
process.env.GEMINI_API_KEY = "test-gemini-key-gender-suite";
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

globalThis.__sb4uGenderCookies = globalThis.__sb4uGenderCookies || {};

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
        url: "data:text/javascript,export const NextResponse={json:(data,init)=>{const r=new Response(JSON.stringify(data),{status:init?.status??200,headers:{'content-type':'application/json',...(init?.headers??{})}});r.cookies={set:(name,val)=>{if(typeof name==='string'){globalThis.__sb4uGenderCookies[name]=val;}else if(name&&name.name){globalThis.__sb4uGenderCookies[name.name]=name.value;}},delete:(name)=>{delete globalThis.__sb4uGenderCookies[name];}};return r;}};",
        shortCircuit: true,
      };
    }
    if (specifier === "next/headers") {
      return {
        url: "data:text/javascript,export async function cookies(){return {get:(n)=>globalThis.__sb4uGenderCookies[n]?{value:globalThis.__sb4uGenderCookies[n]}:undefined,set:(n,v)=>{globalThis.__sb4uGenderCookies[n]=v;},delete:(n)=>{delete globalThis.__sb4uGenderCookies[n];}};}",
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

test.after(async () => {
  await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
});

function createValidTestPng(width = 320, height = 320) {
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
    const typeBuf = Buffer.from(type, "ascii");
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height, 148);
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const genderMod = await import("../src/lib/memberId/gender.ts");
const cardExportMod = await import("../src/lib/memberId/cardExport.ts");
const storeMod = await import("../src/lib/serverStore.ts");
const authMod = await import("../src/lib/auth.ts");
const founderMod = await import("../src/lib/founder.ts");

const signupRoute = await import("../src/app/api/auth/signup/route.ts");
const loginRoute = await import("../src/app/api/auth/login/route.ts");
const profileRoute = await import("../src/app/api/profile/route.ts");
const meRoute = await import("../src/app/api/auth/me/route.ts");
const analysisRoute = await import("../src/app/api/analysis/route.ts");
const ceoUsersRoute = await import("../src/app/api/ceo/users/route.ts");

const MOCK_GEMINI_SKIN_JSON = {
  summary: "Even cosmetic tone with light T-zone surface shine.",
  markers: [{ index: "01", label: "Texture", value: "Refined" }],
  overall_appearance: "Balanced overall visible cosmetic appearance.",
  skin_tone_evenness: "Mostly uniform tone.",
  visible_texture: "Smooth cheek texture with mild nose pores.",
  surface_shine: "Light T-zone sheen.",
  visible_blemishes: "No notable visible blemishes.",
  redness_indicators: "Minimal visible redness.",
  pores_appearance: "Fine nasal pores.",
  under_eye_appearance: "Natural under-eye contour.",
  dry_or_oily_zones: "Mild T-zone shine.",
  overall_skin_score: 84,
  overall_hair_score: null,
  dimension_scores: [],
  region_assessments: [],
  structured_concerns: [],
  detailed_findings: [],
  visible_hair_findings: [],
  morning_steps: [],
  evening_steps: [],
  recommendations: ["Gentle sulfate-free cleanser", "Daily broad-spectrum SPF 50"],
};

test("Gender normalization helpers and avatar static assets are valid", () => {
  assert.equal(genderMod.normalizeUserGender("male"), "male");
  assert.equal(genderMod.normalizeUserGender("Female"), "female");
  assert.equal(genderMod.normalizeUserGender("  MALE  "), "male");
  assert.equal(genderMod.normalizeUserGender(""), null);
  assert.equal(genderMod.normalizeUserGender("other"), null);
  assert.equal(genderMod.normalizeUserGender(null), null);
  assert.equal(genderMod.formatGenderLabel("male"), "Male");
  assert.equal(genderMod.formatGenderLabel("female"), "Female");
  assert.equal(genderMod.formatGenderLabel(null), "Not set");

  const maleAvatar = cardExportMod.resolveMemberAvatarAsset("male");
  const femaleAvatar = cardExportMod.resolveMemberAvatarAsset("female");
  const nullAvatar = cardExportMod.resolveMemberAvatarAsset(null);
  assert.equal(maleAvatar.avatarSrc, "/images/avatars/male-avatar.png");
  assert.equal(femaleAvatar.avatarSrc, "/images/avatars/female-avatar.png");
  assert.equal(nullAvatar.avatarSrc, null);

  for (const rel of [
    "public/images/avatars/male-avatar.png",
    "public/images/avatars/female-avatar.png",
  ]) {
    const abs = path.join(projectRoot, rel);
    assert.equal(fs.existsSync(abs), true, `${rel} must exist`);
    const bytes = fs.readFileSync(abs);
    assert.equal(
      bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
      true,
      `${rel} must be a valid PNG file`
    );
  }
});

test("Compulsory gender signup validation blocks missing or invalid gender and accepts Male/Female", async () => {
  const missingGenderRes = await signupRoute.POST(
    new Request("http://localhost/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.1.1" },
      body: JSON.stringify({
        name: "No Gender User",
        email: "nogender@example.com",
        password: "Password123!",
      }),
    })
  );
  assert.equal(missingGenderRes.status, 400);
  const missingBody = await missingGenderRes.json();
  assert.equal(missingBody.code, "INVALID_GENDER");

  const invalidGenderRes = await signupRoute.POST(
    new Request("http://localhost/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.1.2" },
      body: JSON.stringify({
        name: "Bad Gender User",
        email: "badgender@example.com",
        password: "Password123!",
        gender: "unknown",
      }),
    })
  );
  assert.equal(invalidGenderRes.status, 400);

  const maleRes = await signupRoute.POST(
    new Request("http://localhost/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.1.3" },
      body: JSON.stringify({
        name: "Arjun Mehta",
        email: "arjun.mehta@example.com",
        password: "Password123!",
        gender: "male",
      }),
    })
  );
  assert.equal(maleRes.status, 201);
  const maleBody = await maleRes.json();
  assert.equal(maleBody.user.gender, "male");
  assert.match(maleBody.memberId, /^SB4U-[A-Z0-9]{6}$/);

  const femaleRes = await signupRoute.POST(
    new Request("http://localhost/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.1.4" },
      body: JSON.stringify({
        name: "Meera Nair",
        email: "meera.nair@example.com",
        password: "Password123!",
        gender: "female",
      }),
    })
  );
  assert.equal(femaleRes.status, 201);
  const femaleBody = await femaleRes.json();
  assert.equal(femaleBody.user.gender, "female");
  assert.match(femaleBody.memberId, /^SB4U-[A-Z0-9]{6}$/);

  // Dual login with Member ID preserves saved gender
  delete globalThis.__sb4uGenderCookies[authMod.SESSION_COOKIE_NAME];
  const loginRes = await loginRoute.POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.1.5" },
      body: JSON.stringify({
        identifier: femaleBody.memberId,
        password: "Password123!",
      }),
    })
  );
  assert.equal(loginRes.status, 200);
  const loginBody = await loginRes.json();
  assert.equal(loginBody.user.gender, "female");
  assert.equal(loginBody.user.memberId, femaleBody.memberId);
});

test("Legacy un-gendered users keep null gender, cannot run analysis until completing profile, and preserve Member ID on edit", async () => {
  const legacyUser = await storeMod.ensureSupabaseUserRecord({
    id: "legacy-no-gender-01",
    name: "Legacy Account",
    email: "legacy.nogender@example.com",
    emailVerified: true,
    authoritativeAccount: {
      plan: "free",
      basicCredits: 2,
      advancedCredits: 2,
      role: "customer",
      accountStatus: "active",
    },
  });
  assert.equal(legacyUser.gender ?? null, null);
  const originalMemberId = legacyUser.memberId;
  assert.match(originalMemberId ?? "", /^SB4U-[A-Z0-9]{6}$/);

  globalThis.__sb4uGenderCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(legacyUser.id);

  // Blocked from analysis until gender is selected (no credit deducted)
  const formBlocked = new FormData();
  formBlocked.append(
    "image",
    new Blob([createValidTestPng()], { type: "image/png" }),
    "face.png"
  );
  formBlocked.append("tier", "basic");
  formBlocked.append("focus", "skin");
  formBlocked.append("idempotency_key", `legacy-block-${Date.now()}`);

  const blockedRes = await analysisRoute.POST(
    new Request("http://localhost/api/analysis", {
      method: "POST",
      body: formBlocked,
    })
  );
  assert.equal(blockedRes.status, 400);
  const blockedBody = await blockedRes.json();
  assert.equal(blockedBody.code, "PROFILE_GENDER_REQUIRED");

  const reloadedBefore = await storeMod.findUserById(legacyUser.id);
  assert.equal(reloadedBefore?.basicCredits, 2);
  assert.equal(reloadedBefore?.gender ?? null, null);

  // Invalid PATCH gender returns 400
  const badPatch = await profileRoute.PATCH(
    new Request("http://localhost/api/profile", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ gender: "invalid-choice" }),
    })
  );
  assert.equal(badPatch.status, 400);

  // Cross-user privilege escalation blocked with 403
  const spoofPatch = await profileRoute.PATCH(
    new Request("http://localhost/api/profile", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: "another-user", gender: "female" }),
    })
  );
  assert.equal(spoofPatch.status, 403);

  // Valid gender completion works and keeps Member ID unchanged
  const goodPatch = await profileRoute.PATCH(
    new Request("http://localhost/api/profile", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fullName: "Legacy Updated", gender: "female" }),
    })
  );
  assert.equal(goodPatch.status, 200);
  const patchBody = await goodPatch.json();
  assert.equal(patchBody.user.gender, "female");
  assert.equal(patchBody.user.name, "Legacy Updated");
  assert.equal(patchBody.user.memberId, originalMemberId);
});

test("AI Skin Analysis injects trusted saved backend gender into Gemini prompt and ignores client gender overrides", async () => {
  const maleUser = await storeMod.createFreePlanUser({
    name: "Rohan Sharma",
    email: `rohan.ai.${Date.now()}@example.com`,
    passwordHash: "hash",
    gender: "male",
  });
  const femaleUser = await storeMod.createFreePlanUser({
    name: "Kavya Verma",
    email: `kavya.ai.${Date.now()}@example.com`,
    passwordHash: "hash",
    gender: "female",
  });

  const capturedPrompts = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("generativelanguage.googleapis.com")) {
      const payload = JSON.parse(String(init?.body ?? "{}"));
      const userPromptText = payload?.contents?.[0]?.parts?.[0]?.text ?? "";
      const sysPromptText = payload?.systemInstruction?.parts?.[0]?.text ?? "";
      capturedPrompts.push({ userPromptText, sysPromptText });
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify(MOCK_GEMINI_SKIN_JSON) }],
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return originalFetch(url, init);
  };

  try {
    // 1. Male Basic Analysis — even with spoofed gender="female" in FormData
    globalThis.__sb4uGenderCookies[authMod.SESSION_COOKIE_NAME] =
      authMod.createSessionToken(maleUser.id);
    const maleForm = new FormData();
    maleForm.append(
      "image",
      new Blob([createValidTestPng()], { type: "image/png" }),
      "male-face.png"
    );
    maleForm.append("tier", "basic");
    maleForm.append("focus", "skin");
    maleForm.append("gender", "female");
    maleForm.append(
      "skin_profile_json",
      JSON.stringify({ gender: "female", skin_type: "Oily" })
    );
    maleForm.append("idempotency_key", `male-basic-${Date.now()}`);

    const maleRes = await analysisRoute.POST(
      new Request("http://localhost/api/analysis", {
        method: "POST",
        body: maleForm,
      })
    );
    assert.equal(maleRes.status, 200);
    const maleData = await maleRes.json();
    assert.equal(maleData.user.basicCredits, 1);
    assert.equal(maleData.user.gender, "male");
    assert.equal(capturedPrompts.length, 1);
    assert.match(capturedPrompts[0].userPromptText, /Authenticated user gender: male/i);
    assert.doesNotMatch(
      capturedPrompts[0].userPromptText,
      /Authenticated user gender: female/i
    );
    assert.match(capturedPrompts[0].sysPromptText, /cosmetic and skincare observations only/i);

    // 2. Female Advanced Analysis
    globalThis.__sb4uGenderCookies[authMod.SESSION_COOKIE_NAME] =
      authMod.createSessionToken(femaleUser.id);
    const femaleForm = new FormData();
    femaleForm.append(
      "image",
      new Blob([createValidTestPng()], { type: "image/png" }),
      "female-face.png"
    );
    femaleForm.append("tier", "advanced");
    femaleForm.append("focus", "skin");
    femaleForm.append("idempotency_key", `female-adv-${Date.now()}`);

    const femaleRes = await analysisRoute.POST(
      new Request("http://localhost/api/analysis", {
        method: "POST",
        body: femaleForm,
      })
    );
    assert.equal(femaleRes.status, 200);
    const femaleData = await femaleRes.json();
    assert.equal(femaleData.user.advancedCredits, 1);
    assert.equal(femaleData.user.gender, "female");
    assert.equal(capturedPrompts.length, 2);
    assert.match(capturedPrompts[1].userPromptText, /Authenticated user gender: female/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("CEO Control Centre users list includes user gender and enforces CEO access", async () => {
  const ceoUser = await storeMod.ensureSupabaseUserRecord({
    id: "ceo-gender-tester",
    name: "Subhranshu Sekhar",
    email: founderMod.CEO_EMAIL,
    emailVerified: true,
    gender: "male",
    authoritativeAccount: {
      plan: "premium",
      basicCredits: 999999,
      advancedCredits: 999999,
      role: "ceo",
      accountStatus: "active",
    },
  });

  // Non-CEO rejected
  const nonCeo = await storeMod.findUserByEmail("arjun.mehta@example.com");
  assert.ok(nonCeo);
  globalThis.__sb4uGenderCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(nonCeo.id);
  const forbiddenCeo = await ceoUsersRoute.GET(
    new Request("http://localhost/api/ceo/users")
  );
  assert.equal(forbiddenCeo.status, 403);

  // Authorized CEO sees accurate gender rows
  globalThis.__sb4uGenderCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(ceoUser.id);
  const okCeo = await ceoUsersRoute.GET(
    new Request("http://localhost/api/ceo/users")
  );
  assert.equal(okCeo.status, 200);
  const ceoBody = await okCeo.json();
  const arjunRow = ceoBody.users.find(
    (u) => u.email === "arjun.mehta@example.com"
  );
  const meeraRow = ceoBody.users.find(
    (u) => u.email === "meera.nair@example.com"
  );
  assert.equal(arjunRow?.gender, "male");
  assert.equal(meeraRow?.gender, "female");
});

test("Database migration defines safe CHECK constraint and preserves existing user profile functions", () => {
  const migrationPath = path.join(
    projectRoot,
    "supabase",
    "migrations",
    "20261225_compulsory_gender_and_analysis.sql"
  );
  assert.equal(fs.existsSync(migrationPath), true);
  const sql = fs.readFileSync(migrationPath, "utf8");
  assert.match(sql, /CHECK\s*\(\s*gender IS NULL OR gender IN \('male',\s*'female'\)\s*\)/i);
  assert.match(sql, /handle_auth_user_created/i);
  assert.match(sql, /get_own_user_profile/i);
  assert.match(sql, /update_own_user_profile/i);
  assert.match(sql, /ceo_list_users/i);
});

test("Digital Member ID Card appears ONLY in My Profile via View Digital ID Card, updates with edits/plans, and omits QR scanning", async () => {
  const shellSrc = fs.readFileSync(
    path.join(projectRoot, "src", "components", "UserDashboardShell.tsx"),
    "utf8"
  );
  const overviewStart = shellSrc.indexOf("{/* 1. DASHBOARD OVERVIEW */}");
  const profileStart = shellSrc.indexOf("{/* 7. MY PROFILE */}");
  const settingsStart = shellSrc.indexOf("{/* 8. SETTINGS */}");
  assert.ok(overviewStart > 0 && profileStart > overviewStart && settingsStart > profileStart);

  const overviewSlice = shellSrc.slice(overviewStart, profileStart);
  const profileSlice = shellSrc.slice(profileStart, settingsStart);

  // Absent from main dashboard overview
  assert.equal(overviewSlice.includes("<DigitalMemberIdCard"), false);
  // Present strictly inside My Profile with explicit toggle button
  assert.equal(profileSlice.includes('data-testid="profile-digital-id-section"'), true);
  assert.equal(profileSlice.includes("View Digital ID Card"), true);
  assert.equal(profileSlice.includes("<DigitalMemberIdCard user={user} />"), true);
  assert.equal(profileSlice.includes("showMemberIdCard &&"), true);

  // No QR scanning in DigitalMemberIdCard
  const cardSrc = fs.readFileSync(
    path.join(projectRoot, "src", "components", "DigitalMemberIdCard.tsx"),
    "utf8"
  );
  assert.doesNotMatch(cardSrc, /\bqr\b|QRCode|qrcode/i);

  // Verify Male & Female accounts + plan update + name/gender edit update card data cleanly while keeping Member ID fixed
  const arjun = await storeMod.findUserByEmail("arjun.mehta@example.com");
  const meera = await storeMod.findUserByEmail("meera.nair@example.com");
  assert.ok(arjun && meera);
  const arjunOriginalId = arjun.memberId;

  const maleCard = cardExportMod.resolveMemberCardDisplayData({
    ...arjun,
    isFounder: false,
    isCeo: false,
    role: "customer",
    accountStatus: "active",
    unlimitedAccess: false,
  });
  assert.equal(maleCard.avatarSrc, "/images/avatars/male-avatar.png");
  assert.equal(maleCard.genderLabel, "Male");
  assert.equal(maleCard.email, "arjun.mehta@example.com");
  assert.equal(maleCard.membershipLabel, "Free Member");

  const femaleCard = cardExportMod.resolveMemberCardDisplayData({
    ...meera,
    isFounder: false,
    isCeo: false,
    role: "customer",
    accountStatus: "active",
    unlimitedAccess: false,
  });
  assert.equal(femaleCard.avatarSrc, "/images/avatars/female-avatar.png");
  assert.equal(femaleCard.genderLabel, "Female");

  // Edit profile name + gender via API and upgrade plan in backend -> /api/auth/me reflects both while keeping Member ID immutable
  globalThis.__sb4uGenderCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(arjun.id);
  const editRes = await profileRoute.PATCH(
    new Request("http://localhost/api/profile", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fullName: "Arjun Mehta Upgraded",
        gender: "male",
      }),
    })
  );
  assert.equal(editRes.status, 200);
  await storeMod.updateLocalSubscriptionRecord({
    targetUserId: arjun.id,
    planId: "premium",
    status: "active",
    reason: "Test subscription plan upgrade",
    actorUserId: "ceo-gender-tester",
    actorEmail: founderMod.CEO_EMAIL,
  });

  const meRes = await meRoute.GET();
  assert.equal(meRes.status, 200);
  const meBody = await meRes.json();
  assert.equal(meBody.authenticated, true);
  assert.equal(meBody.user.name, "Arjun Mehta Upgraded");
  assert.equal(meBody.user.plan, "premium");
  assert.equal(meBody.user.memberId, arjunOriginalId);

  const upgradedCard = cardExportMod.resolveMemberCardDisplayData(meBody.user);
  assert.equal(upgradedCard.realName, "Arjun Mehta Upgraded");
  assert.equal(upgradedCard.membershipLabel, "Premium Member");
  assert.equal(upgradedCard.memberId, arjunOriginalId);
});
