import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();
const tmpProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb4u-profile-test-"));
process.env.SKINBEAUTY_DATA_DIR = tmpProfileDir;
process.env.GEMINI_API_KEY = "test-gemini-key-profile-suite";
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
delete process.env.WHATSAPP_CLOUD_API_TOKEN;
delete process.env.WHATSAPP_PHONE_NUMBER_ID;
delete process.env.TWILIO_ACCOUNT_SID;
delete process.env.RESEND_API_KEY;

globalThis.__sb4uProfileCookies = globalThis.__sb4uProfileCookies || {};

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
        url: "data:text/javascript,export async function cookies(){return {get:(n)=>globalThis.__sb4uProfileCookies[n]?{value:globalThis.__sb4uProfileCookies[n]}:undefined,set:(n,v)=>{globalThis.__sb4uProfileCookies[n]=v;}};}",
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
  await fsp.rm(tmpProfileDir, { recursive: true, force: true }).catch(() => undefined);
});

const authMod = await import("../src/lib/auth.ts");
const founderMod = await import("../src/lib/founder.ts");
const storeMod = await import("../src/lib/serverStore.ts");

const profileRoute = await import("../src/app/api/profile/route.ts");
const passwordRoute = await import("../src/app/api/profile/password/route.ts");
const deliverRoute = await import("../src/app/api/reports/[id]/deliver/route.ts");

test("User Edit Profile supports name, instant email update, optional WhatsApp, security guards, password change & honest delivery", async () => {
  // 1. Unauthenticated -> 401
  delete globalThis.__sb4uProfileCookies[authMod.SESSION_COOKIE_NAME];
  assert.equal((await profileRoute.GET()).status, 401);
  assert.equal(
    (
      await passwordRoute.POST(
        new Request("http://localhost/api/profile/password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        })
      )
    ).status,
    401
  );

  // Create two users & hash initial password securely using scrypt
  const userA = await storeMod.ensureSupabaseUserRecord({
    id: "profile-user-a",
    name: "Aarav Sharma",
    email: "aarav@example.com",
    emailVerified: true,
    authoritativeAccount: {
      plan: "free",
      basicCredits: 2,
      advancedCredits: 2,
      role: "customer",
      accountStatus: "active",
    },
  });
  await storeMod.updateLocalUserPassword({
    userId: userA.id,
    passwordHash: authMod.hashPassword("InitialPass1"),
  });
  await storeMod.ensureSupabaseUserRecord({
    id: "profile-user-b",
    name: "Existing User B",
    email: "existing.b@example.com",
    emailVerified: true,
    authoritativeAccount: {
      plan: "free",
      basicCredits: 2,
      advancedCredits: 2,
      role: "customer",
      accountStatus: "active",
    },
  });

  globalThis.__sb4uProfileCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(userA.id);

  // 2. Profile GET shows optional null WhatsApp & email preference
  const getInitial = await (await profileRoute.GET()).json();
  assert.equal(getInitial.user.whatsappNumber, null);
  assert.equal(getInitial.user.preferredReportDelivery, "email");
  assert.equal(getInitial.whatsappIntegration.configured, false);

  // 3. Direct update of name, email (no confirmation required), and optional WhatsApp number with country code
  const updateOk = await profileRoute.PATCH(
    new Request("http://localhost/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Aarav Kumar Sharma",
        email: "aarav.updated@example.com",
        whatsappNumber: "9876543210",
        countryCodeHint: "+91",
        preferredReportDelivery: "whatsapp",
      }),
    })
  );
  assert.equal(updateOk.status, 200);
  const updateOkJson = await updateOk.json();
  assert.equal(updateOkJson.emailChanged, true);
  assert.equal(updateOkJson.user.name, "Aarav Kumar Sharma");
  assert.equal(updateOkJson.user.email, "aarav.updated@example.com");
  assert.equal(updateOkJson.user.whatsappNumber, "+919876543210");
  assert.equal(updateOkJson.user.whatsappVerified, false);
  assert.equal(updateOkJson.user.preferredReportDelivery, "whatsapp");

  // 4. Clearing WhatsApp works cleanly (not mandatory)
  const clearWaRes = await profileRoute.PATCH(
    new Request("http://localhost/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Aarav Kumar Sharma",
        email: "aarav.updated@example.com",
        whatsappNumber: "",
        preferredReportDelivery: "email",
      }),
    })
  );
  assert.equal(clearWaRes.status, 200);
  assert.equal((await clearWaRes.json()).user.whatsappNumber, null);

  // 5. Validation errors: bad email, bad phone format, duplicate email, reserved CEO email
  const badEmailRes = await profileRoute.PATCH(
    new Request("http://localhost/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Aarav Kumar Sharma",
        email: "not-an-email",
      }),
    })
  );
  assert.equal(badEmailRes.status, 400);

  const badPhoneRes = await profileRoute.PATCH(
    new Request("http://localhost/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Aarav Kumar Sharma",
        email: "aarav.updated@example.com",
        whatsappNumber: "123",
        countryCodeHint: "+91",
      }),
    })
  );
  assert.equal(badPhoneRes.status, 400);

  const dupEmailRes = await profileRoute.PATCH(
    new Request("http://localhost/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Aarav Kumar Sharma",
        email: "existing.b@example.com",
      }),
    })
  );
  assert.equal(dupEmailRes.status, 409);

  const ceoEmailRes = await profileRoute.PATCH(
    new Request("http://localhost/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Aarav Kumar Sharma",
        email: founderMod.CEO_EMAIL,
      }),
    })
  );
  assert.equal(ceoEmailRes.status, 403);

  // 6. Reject privilege modification attempts
  const escalationRes = await profileRoute.PATCH(
    new Request("http://localhost/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Aarav Kumar Sharma",
        email: "aarav.updated@example.com",
        role: "ceo",
        basicCredits: 999,
      }),
    })
  );
  assert.equal(escalationRes.status, 403);

  // 7. Password change rejects wrong current password & weak password, updates hashed password cleanly
  const wrongPwRes = await passwordRoute.POST(
    new Request("http://localhost/api/profile/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        currentPassword: "WrongPassword9",
        newPassword: "NewStrongPass9",
        confirmPassword: "NewStrongPass9",
      }),
    })
  );
  assert.equal(wrongPwRes.status, 403);

  const weakPwRes = await passwordRoute.POST(
    new Request("http://localhost/api/profile/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        currentPassword: "InitialPass1",
        newPassword: "short",
        confirmPassword: "short",
      }),
    })
  );
  assert.equal(weakPwRes.status, 400);

  const okPwRes = await passwordRoute.POST(
    new Request("http://localhost/api/profile/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        currentPassword: "InitialPass1",
        newPassword: "NewStrongPass9!",
        confirmPassword: "NewStrongPass9!",
      }),
    })
  );
  assert.equal(okPwRes.status, 200);

  // Password must NEVER be stored as plain text; stored hash verifies cleanly via scrypt
  const storedAfterPw = await storeMod.findUserById(userA.id);
  assert.ok(storedAfterPw);
  assert.notEqual(storedAfterPw.passwordHash, "NewStrongPass9!");
  assert.equal(
    authMod.verifyPassword("NewStrongPass9!", storedAfterPw.passwordHash),
    true
  );
  assert.equal(
    authMod.verifyPassword("InitialPass1", storedAfterPw.passwordHash),
    false
  );

  // Active session must STILL remain valid after email & password changes
  const sessionStillValid = await authMod.getSessionUser();
  assert.ok(sessionStillValid);
  assert.equal(sessionStillValid.email, "aarav.updated@example.com");

  // 8. Report delivery: WhatsApp when unconfigured returns honest 501 (never claims sent); verified check enforced
  await profileRoute.PATCH(
    new Request("http://localhost/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Aarav Kumar Sharma",
        email: "aarav.updated@example.com",
        whatsappNumber: "+919876543210",
        preferredReportDelivery: "whatsapp",
      }),
    })
  );

  const analysisId = "rep-delivery-test-1";
  await storeMod.saveLocalAnalysisRecordMirror({
    id: analysisId,
    userId: userA.id,
    tier: "advanced",
    focus: "facial-skin",
    summary: "Balanced skin surface with minor hydration variation.",
    markers: [],
    recommendations: [],
    recommendedProductsNote: "",
    createdAt: new Date().toISOString(),
  });

  const waDeliverUnconfigured = await deliverRoute.POST(
    new Request(`http://localhost/api/reports/${analysisId}/deliver`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: "whatsapp" }),
    }),
    { params: Promise.resolve({ id: analysisId }) }
  );
  assert.equal(waDeliverUnconfigured.status, 501);
  const waJson = await waDeliverUnconfigured.json();
  assert.equal(waJson.code, "WHATSAPP_NOT_CONFIGURED");
  assert.equal(waJson.ok, false);

  // Even when WhatsApp env is configured, an unverified number must NEVER receive reports
  process.env.WHATSAPP_CLOUD_API_TOKEN = "test-wa-token";
  process.env.WHATSAPP_PHONE_NUMBER_ID = "123456789";
  const waDeliverUnverified = await deliverRoute.POST(
    new Request(`http://localhost/api/reports/${analysisId}/deliver`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: "whatsapp" }),
    }),
    { params: Promise.resolve({ id: analysisId }) }
  );
  assert.equal(waDeliverUnverified.status, 403);
  assert.equal((await waDeliverUnverified.json()).code, "WHATSAPP_NUMBER_NOT_VERIFIED");
  delete process.env.WHATSAPP_CLOUD_API_TOKEN;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;

  // Email delivery without RESEND_API_KEY reports honest 503 instead of fake success
  const emailUnconfigured = await deliverRoute.POST(
    new Request(`http://localhost/api/reports/${analysisId}/deliver`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: "email" }),
    }),
    { params: Promise.resolve({ id: analysisId }) }
  );
  assert.equal(emailUnconfigured.status, 503);
  assert.equal((await emailUnconfigured.json()).code, "EMAIL_DELIVERY_UNCONFIGURED");
});

test("Supabase profile migration defines RLS, instant email RPC, optional WhatsApp check & no privilege mutations", () => {
  const sql = fs.readFileSync(
    path.join(
      projectRoot,
      "supabase/migrations/20261224_user_profile_whatsapp.sql"
    ),
    "utf8"
  );
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS public.user_profiles"));
  assert.ok(sql.includes("CREATE OR REPLACE FUNCTION public.update_own_user_profile"));
  assert.ok(sql.includes("whatsapp_number ~ '^\\+[1-9][0-9]{6,14}$'"));
  assert.ok(sql.includes("EMAIL_RESERVED"));
  assert.ok(sql.includes("EMAIL_ALREADY_IN_USE"));
  assert.ok(sql.includes("UPDATE auth.identities"));
});
