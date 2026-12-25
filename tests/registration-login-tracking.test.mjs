import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb4u-reg-track-test-"));
process.env.SKINBEAUTY_DATA_DIR = tmpDir;
process.env.GEMINI_API_KEY = "test-gemini-key-tracking";
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

globalThis.__sb4uTrackCookies = globalThis.__sb4uTrackCookies || {};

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
        url: "data:text/javascript,export const NextResponse={json:(data,init)=>{const r=new Response(JSON.stringify(data),{status:init?.status??200,headers:{'content-type':'application/json',...(init?.headers??{})}});r.cookies={set:(name,val)=>{if(typeof name==='string'){globalThis.__sb4uTrackCookies[name]=val;}else if(name&&name.name){globalThis.__sb4uTrackCookies[name.name]=name.value;}},delete:(name)=>{delete globalThis.__sb4uTrackCookies[name];}};return r;}};",
        shortCircuit: true,
      };
    }
    if (specifier === "next/headers") {
      return {
        url: "data:text/javascript,export async function cookies(){return {get:(n)=>globalThis.__sb4uTrackCookies[n]?{value:globalThis.__sb4uTrackCookies[n]}:undefined,set:(n,v)=>{globalThis.__sb4uTrackCookies[n]=v;},delete:(n)=>{delete globalThis.__sb4uTrackCookies[n];}};}",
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

const authMod = await import("../src/lib/auth.ts");
const founderMod = await import("../src/lib/founder.ts");
const storeMod = await import("../src/lib/serverStore.ts");

const signupRoute = await import("../src/app/api/auth/signup/route.ts");
const signinRoute = await import("../src/app/api/auth/signin/route.ts");
const trackLoginRoute = await import("../src/app/api/auth/track-login/route.ts");
const ceoUsersRoute = await import("../src/app/api/ceo/users/route.ts");

async function signInAsCeo() {
  const ceoUser = await storeMod.ensureSupabaseUserRecord({
    id: "ceo-tracker-admin",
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
  globalThis.__sb4uTrackCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(ceoUser.id);
  return ceoUser;
}

test("Registration creates profile automatically, tracks successful logins without duplicates, and ignores failed attempts", async () => {
  // 1. Register new user via /api/auth/signup
  const signupReq = new Request("http://localhost/api/auth/signup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Ananya Roy",
      email: "ananya.roy@example.com",
      password: "Password123!",
      gender: "female",
    }),
  });
  const signupRes = await signupRoute.POST(signupReq);
  assert.equal(signupRes.status, 201);
  const signupBody = await signupRes.json();
  assert.equal(signupBody.user.email, "ananya.roy@example.com");
  assert.equal(signupBody.user.plan, "free");
  assert.equal(signupBody.user.basicCredits, 2);
  assert.equal(signupBody.user.advancedCredits, 2);

  // Clear customer cookie before testing failed login
  delete globalThis.__sb4uTrackCookies[authMod.SESSION_COOKIE_NAME];

  // 2. Failed login attempt (wrong password -> 401) must NOT update login tracking
  const badLoginRes = await signinRoute.POST(
    new Request("http://localhost/api/auth/signin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "ananya.roy@example.com",
        password: "WrongPassword!",
      }),
    })
  );
  assert.equal(badLoginRes.status, 401);

  // Non-CEO customer cannot access /api/ceo/users
  const registeredUser = await storeMod.findUserByEmail("ananya.roy@example.com");
  assert.ok(registeredUser);
  globalThis.__sb4uTrackCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(registeredUser.id);
  const nonCeoRes = await ceoUsersRoute.GET(
    new Request("http://localhost/api/ceo/users")
  );
  assert.equal(nonCeoRes.status, 403);

  // Sign in as CEO and inspect user before any successful login
  await signInAsCeo();
  const ceoInitialRes = await ceoUsersRoute.GET(
    new Request("http://localhost/api/ceo/users?q=ananya.roy@example.com")
  );
  assert.equal(ceoInitialRes.status, 200);
  const ceoInitialData = await ceoInitialRes.json();
  assert.equal(ceoInitialData.users.length, 1);
  const initialRow = ceoInitialData.users[0];
  assert.equal(initialRow.name, "Ananya Roy");
  assert.equal(initialRow.plan, "free");
  assert.equal(initialRow.accountStatus, "active");
  assert.equal(initialRow.loginCount, 1);
  assert.ok(initialRow.lastLoginAt);
  assert.equal("passwordHash" in initialRow, false);
  const loginTimeBeforeFailedAttempt = initialRow.lastLoginAt;

  // 3. Successful login updates lastLoginAt, lastActivityAt, and increments loginCount
  delete globalThis.__sb4uTrackCookies[authMod.SESSION_COOKIE_NAME];
  await new Promise((r) => setTimeout(r, 2));
  const goodLoginRes1 = await signinRoute.POST(
    new Request("http://localhost/api/auth/signin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "ananya.roy@example.com",
        password: "Password123!",
      }),
    })
  );
  assert.equal(goodLoginRes1.status, 200);

  // Wait 2ms and simulate logout + second successful login -> loginCount becomes 3 without duplicates
  await new Promise((r) => setTimeout(r, 2));
  delete globalThis.__sb4uTrackCookies[authMod.SESSION_COOKIE_NAME];
  const goodLoginRes2 = await signinRoute.POST(
    new Request("http://localhost/api/auth/signin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "ananya.roy@example.com",
        password: "Password123!",
      }),
    })
  );
  assert.equal(goodLoginRes2.status, 200);

  // Verify via CEO endpoint
  await signInAsCeo();
  const ceoAfterRes = await ceoUsersRoute.GET(
    new Request("http://localhost/api/ceo/users?q=ananya.roy@example.com")
  );
  assert.equal(ceoAfterRes.status, 200);
  const ceoAfterData = await ceoAfterRes.json();
  assert.equal(ceoAfterData.users.length, 1);
  const afterRow = ceoAfterData.users[0];
  assert.equal(afterRow.loginCount, 3);
  assert.ok(afterRow.lastLoginAt);
  assert.notEqual(afterRow.lastLoginAt, loginTimeBeforeFailedAttempt);
  assert.ok(afterRow.lastActivityAt);
  assert.equal(afterRow.activityStatus, "active_recent");
  assert.ok(ceoAfterData.stats.totalRegisteredUsers >= 2);
  assert.ok(ceoAfterData.stats.newRegistrationsToday >= 2);
  assert.ok(ceoAfterData.stats.newRegistrationsThisMonth >= 2);
  assert.ok(ceoAfterData.stats.currentlyActiveUsers >= 1);

  // Persistence check: inspect persisted JSON store on disk
  const diskRaw = JSON.parse(
    await fsp.readFile(path.join(tmpDir, "skinbeauty-store.json"), "utf8")
  );
  const diskMatches = diskRaw.users.filter(
    (u) => u.email === "ananya.roy@example.com"
  );
  assert.equal(diskMatches.length, 1);
  assert.equal(diskMatches[0].loginCount, 3);
  assert.ok(diskMatches[0].lastSignInAt);
});

test("POST /api/auth/track-login requires authentication and updates session user tracking", async () => {
  delete globalThis.__sb4uTrackCookies[authMod.SESSION_COOKIE_NAME];
  const unauthTrackRes = await trackLoginRoute.POST();
  assert.equal(unauthTrackRes.status, 401);

  const member = await storeMod.ensureSupabaseUserRecord({
    id: "supabase-session-user-1",
    name: "Meera Nair",
    email: "meera.nair@example.com",
    emailVerified: true,
    authoritativeAccount: {
      plan: "starter",
      basicCredits: 5,
      advancedCredits: 2,
      role: "customer",
      accountStatus: "active",
    },
  });
  globalThis.__sb4uTrackCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(member.id);

  const trackRes = await trackLoginRoute.POST();
  assert.equal(trackRes.status, 200);
  const trackJson = await trackRes.json();
  assert.equal(trackJson.ok, true);
  assert.equal(trackJson.tracking.loginCount, 1);
  assert.ok(trackJson.tracking.lastLoginAt);
});

test("CEO /api/ceo/users supports registration date filter, subscription filter, and pagination", async () => {
  await signInAsCeo();
  const todayFilterRes = await ceoUsersRoute.GET(
    new Request("http://localhost/api/ceo/users?regDate=today&plan=free&page=1&pageSize=1")
  );
  assert.equal(todayFilterRes.status, 200);
  const todayData = await todayFilterRes.json();
  assert.equal(todayData.users.length, 1);
  assert.equal(todayData.users[0].plan, "free");

  const emptyDateRes = await ceoUsersRoute.GET(
    new Request("http://localhost/api/ceo/users?regDate=2020-01-01")
  );
  assert.equal(emptyDateRes.status, 200);
  const emptyDateData = await emptyDateRes.json();
  assert.equal(emptyDateData.users.length, 0);
  assert.ok(emptyDateData.stats.totalRegisteredUsers >= 2);
});

test("Supabase registration & login tracking migration defines auth.users triggers and CEO RPCs", async () => {
  const sql = await fsp.readFile(
    path.join(
      projectRoot,
      "supabase",
      "migrations",
      "20261225_registration_and_login_tracking.sql"
    ),
    "utf8"
  );
  assert.match(sql, /AFTER INSERT ON auth\.users/i);
  assert.match(sql, /AFTER UPDATE[\s\S]*ON auth\.users/i);
  assert.match(sql, /record_successful_login\s*\(/i);
  assert.match(sql, /ceo_list_users\s*\(/i);
  assert.match(sql, /is_skinbeauty_ceo\s*\(/i);
});
