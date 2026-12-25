import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb4u-memberid-test-"));
process.env.SKINBEAUTY_DATA_DIR = tmpDir;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
delete process.env.RESEND_API_KEY;
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;

globalThis.__sb4uMemberCookies = globalThis.__sb4uMemberCookies || {};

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
        url: "data:text/javascript,export const NextResponse={json:(data,init)=>{const r=new Response(JSON.stringify(data),{status:init?.status??200,headers:{'content-type':'application/json',...(init?.headers??{})}});r.cookies={set:(name,val)=>{if(typeof name==='string'){globalThis.__sb4uMemberCookies[name]=val;}else if(name&&name.name){globalThis.__sb4uMemberCookies[name.name]=name.value;}},delete:(name)=>{delete globalThis.__sb4uMemberCookies[name];}};return r;}};",
        shortCircuit: true,
      };
    }
    if (specifier === "next/headers") {
      return {
        url: "data:text/javascript,export async function cookies(){return {get:(n)=>globalThis.__sb4uMemberCookies[n]?{value:globalThis.__sb4uMemberCookies[n]}:undefined,set:(n,v)=>{globalThis.__sb4uMemberCookies[n]=v;},delete:(n)=>{delete globalThis.__sb4uMemberCookies[n];}};}",
        shortCircuit: true,
      };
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

test.after(async () => {
  await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
});

const generatorMod = await import("../src/lib/memberId/generator.ts");
const emailMod = await import("../src/lib/memberId/email.ts");
const cardExportMod = await import("../src/lib/memberId/cardExport.ts");
const storeMod = await import("../src/lib/serverStore.ts");
const authMod = await import("../src/lib/auth.ts");
const founderMod = await import("../src/lib/founder.ts");

const signupRoute = await import("../src/app/api/auth/signup/route.ts");
const loginRoute = await import("../src/app/api/auth/login/route.ts");
const completeRegRoute = await import("../src/app/api/auth/complete-registration/route.ts");
const profileRoute = await import("../src/app/api/profile/route.ts");
const ceoUsersRoute = await import("../src/app/api/ceo/users/route.ts");

test("Generator creates valid uppercase SB4U-XXXXXX Member IDs with collision retry", async () => {
  const generated = new Set();
  for (let i = 0; i < 40; i += 1) {
    const id = generatorMod.generateSecureMemberId();
    assert.match(id, /^SB4U-[A-Z0-9]{6}$/);
    assert.equal(id, id.toUpperCase());
    generated.add(id);
  }
  assert.equal(generated.size, 40);

  let checks = 0;
  const uniqueId = await generatorMod.allocateUniqueMemberId(async () => {
    checks += 1;
    // Simulate 3 collisions before succeeding on attempt 4
    return checks <= 3;
  });
  assert.equal(checks, 4);
  assert.match(uniqueId, /^SB4U-[A-Z0-9]{6}$/);
});

test("Registration, welcome email honesty, dual login (email + Member ID), profile edit immutability, and CEO search work end-to-end", async () => {
  // 1. Register new user
  const signupRes = await signupRoute.POST(
    new Request("http://localhost/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.10" },
      body: JSON.stringify({
        name: "Riya Verma",
        email: "riya.verma@example.com",
        password: "Password123!",
        gender: "female",
      }),
    })
  );
  assert.equal(signupRes.status, 201);
  const signupData = await signupRes.json();
  assert.match(signupData.memberId, /^SB4U-[A-Z0-9]{6}$/);
  assert.equal(signupData.user.name, "Riya Verma");
  assert.equal(signupData.user.basicCredits, 2);
  assert.equal(signupData.user.advancedCredits, 2);
  assert.equal(signupData.emailDelivery.configured, false);
  assert.equal(signupData.emailDelivery.sent, false);

  const memberId = signupData.memberId;

  // Duplicate email signup must not create duplicate profile
  const dupSignupRes = await signupRoute.POST(
    new Request("http://localhost/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.10" },
      body: JSON.stringify({
        name: "Riya Verma Duplicate",
        email: "riya.verma@example.com",
        password: "Password123!",
        gender: "female",
      }),
    })
  );
  assert.equal(dupSignupRes.status, 409);

  // Confirm registration endpoint returns same immutable memberId
  const completeRes = await completeRegRoute.POST(
    new Request("http://localhost/api/auth/complete-registration", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.10" },
      body: JSON.stringify({ userId: signupData.user.id }),
    })
  );
  assert.equal(completeRes.status, 200);
  const completeJson = await completeRes.json();
  assert.equal(completeJson.memberId, memberId);

  // 2. Log out and test dual login via Email + Password
  delete globalThis.__sb4uMemberCookies[authMod.SESSION_COOKIE_NAME];
  const emailLoginRes = await loginRoute.POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.11" },
      body: JSON.stringify({
        identifier: "riya.verma@example.com",
        password: "Password123!",
      }),
    })
  );
  assert.equal(emailLoginRes.status, 200);
  const emailLoginData = await emailLoginRes.json();
  assert.equal(emailLoginData.user.memberId, memberId);

  // 3. Log out and test dual login via Member ID (lowercase whitespace-padded) + Password
  delete globalThis.__sb4uMemberCookies[authMod.SESSION_COOKIE_NAME];
  const idLoginRes = await loginRoute.POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.12" },
      body: JSON.stringify({
        identifier: `  ${memberId.toLowerCase()}  `,
        password: "Password123!",
      }),
    })
  );
  assert.equal(idLoginRes.status, 200);
  const idLoginData = await idLoginRes.json();
  assert.equal(idLoginData.user.email, "riya.verma@example.com");
  assert.equal(idLoginData.user.memberId, memberId);

  // 4. Invalid Member ID & wrong password both produce identical generic 401 message (no enumeration)
  const badIdRes = await loginRoute.POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.13" },
      body: JSON.stringify({
        identifier: "SB4U-ZZZZZ9",
        password: "Password123!",
      }),
    })
  );
  const badPwRes = await loginRoute.POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.14" },
      body: JSON.stringify({
        identifier: memberId,
        password: "WrongPassword!",
      }),
    })
  );
  assert.equal(badIdRes.status, 401);
  assert.equal(badPwRes.status, 401);
  const badIdJson = await badIdRes.json();
  const badPwJson = await badPwRes.json();
  assert.equal(badIdJson.error, badPwJson.error);

  // 5. Ordinary user CANNOT tamper with memberId via PATCH /api/profile (403)
  globalThis.__sb4uMemberCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(signupData.user.id);
  const tamperRes = await profileRoute.PATCH(
    new Request("http://localhost/api/profile", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fullName: "Riya Verma",
        email: "riya.verma@example.com",
        memberId: "SB4U-AAAAAA",
      }),
    })
  );
  assert.equal(tamperRes.status, 403);

  // Editing real name updates card display data cleanly while Member ID stays identical
  const editNameRes = await profileRoute.PATCH(
    new Request("http://localhost/api/profile", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fullName: "Riya Verma-Kapoor",
        email: "riya.verma@example.com",
      }),
    })
  );
  assert.equal(editNameRes.status, 200);
  const editNameData = await editNameRes.json();
  assert.equal(editNameData.user.name, "Riya Verma-Kapoor");
  assert.equal(editNameData.user.memberId, memberId);

  // 6. Unauthorized ordinary user blocked from CEO users directory (403)
  const ordCeoRes = await ceoUsersRoute.GET(
    new Request(`http://localhost/api/ceo/users?q=${encodeURIComponent(memberId)}`)
  );
  assert.equal(ordCeoRes.status, 403);

  // 7. CEO can search by Member ID and retrieve exact real user details without passwords
  const ceoUser = await storeMod.ensureSupabaseUserRecord({
    id: "ceo-memberid-admin",
    name: "Subhranshu Sekhar",
    email: founderMod.CEO_EMAIL,
    emailVerified: true,
    authoritativeAccount: {
      plan: "premium",
      basicCredits: 999999,
      advancedCredits: 999999,
      role: "ceo",
      accountStatus: "active",
    },
  });
  globalThis.__sb4uMemberCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(ceoUser.id);
  const ceoSearchRes = await ceoUsersRoute.GET(
    new Request(`http://localhost/api/ceo/users?q=${encodeURIComponent(memberId)}`)
  );
  assert.equal(ceoSearchRes.status, 200);
  const ceoSearchData = await ceoSearchRes.json();
  assert.equal(ceoSearchData.users.length, 1);
  assert.equal(ceoSearchData.users[0].name, "Riya Verma-Kapoor");
  assert.equal(ceoSearchData.users[0].memberId, memberId);
  assert.equal(ceoSearchData.users[0].email, "riya.verma@example.com");
  assert.equal("passwordHash" in ceoSearchData.users[0], false);
});

test("Login route enforces rate limiting cleanly (429)", async () => {
  let got429 = false;
  for (let i = 0; i < 18; i += 1) {
    const res = await loginRoute.POST(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.99" },
        body: JSON.stringify({
          identifier: "SB4U-NOPE99",
          password: "bad",
        }),
      })
    );
    if (res.status === 429) {
      got429 = true;
      break;
    }
  }
  assert.equal(got429, true);
});

test("Digital Member Card display resolver & PDF exporter respect real name & privacy rules", async () => {
  const display = cardExportMod.resolveMemberCardDisplayData({
    name: "Subhranshu Sekhar Panda",
    memberId: "SB4U-8K29P6",
    email: "member@example.com",
    plan: "free",
    isFounder: false,
    isCeo: false,
    accountStatus: "active",
    createdAt: "2027-01-01T00:00:00.000Z",
  });
  assert.equal(display.realName, "Subhranshu Sekhar Panda");
  assert.equal(display.memberId, "SB4U-8K29P6");
  assert.equal(display.membershipLabel, "Free Member");
  assert.equal(display.maskedEmail, "m***@example.com");
  assert.equal(display.statusLabel, "Active");

  // Never substitutes email/ID for real name if name is corrupt/missing
  const fallback = cardExportMod.resolveMemberCardDisplayData({
    name: "member@example.com",
    memberId: "SB4U-8K29P6",
    email: "member@example.com",
    plan: "premium",
    isFounder: false,
    isCeo: false,
    accountStatus: "active",
    createdAt: "2027-01-01T00:00:00.000Z",
  });
  assert.equal(fallback.realName, "Skinbeauty4u Member");
  assert.equal(fallback.membershipLabel, "Premium Member");

  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const pdf = cardExportMod.buildSinglePageJpegPdf(fakeJpeg, 1200, 740);
  const header = new TextDecoder().decode(pdf.slice(0, 8));
  assert.equal(header.startsWith("%PDF-1.4"), true);

  // Welcome email honest reporting check
  const emailRes = await emailMod.sendMemberRegistrationEmail({
    toEmail: "test@example.com",
    fullName: "Riya",
    memberId: "SB4U-1234AB",
  });
  assert.equal(emailRes.configured, false);
  assert.equal(emailRes.sent, false);
});

test("Supabase migration and Auth UI define required constraints, labels, and controls", async () => {
  const sql = await fsp.readFile(
    path.join(projectRoot, "supabase/migrations/20261225_member_id_and_dual_login.sql"),
    "utf8"
  );
  for (const token of [
    "uq_user_profiles_member_id",
    "^SB4U-[A-Z0-9]{6}$",
    "generate_skinbeauty_member_id()",
    "enforce_user_profile_member_id()",
    "resolve_member_id_for_auth(p_member_id TEXT)",
    "REVOKE ALL ON FUNCTION public.resolve_member_id_for_auth(TEXT) FROM PUBLIC, anon, authenticated",
    "GRANT EXECUTE ON FUNCTION public.resolve_member_id_for_auth(TEXT) TO service_role",
  ]) {
    assert.equal(sql.includes(token), true, `Missing migration token: ${token}`);
  }

  const authUi = await fsp.readFile(
    path.join(projectRoot, "src/components/AuthPageClient.tsx"),
    "utf8"
  );
  for (const token of [
    "Welcome to Skinbeauty4u!",
    "Your account has been successfully created.",
    "Your unique Skinbeauty4u Member ID",
    "Copy User ID",
    "Continue to Dashboard",
    "Welcome Back",
    "Email Address or Skinbeauty4u User ID",
    "Enter your email or SB4U User ID",
    "Forgot Password?",
    "/api/auth/login",
  ]) {
    assert.equal(authUi.includes(token), true, `Missing Auth UI token: ${token}`);
  }
});
