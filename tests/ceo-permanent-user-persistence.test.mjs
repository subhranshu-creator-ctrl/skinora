import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb4u-perm-users-"));
process.env.SKINBEAUTY_DATA_DIR = tmpDir;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

globalThis.__sb4uPermCookies = globalThis.__sb4uPermCookies || {};
globalThis.__sb4uMockSupabaseState = globalThis.__sb4uMockSupabaseState || null;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@supabase/supabase-js") {
      return {
        url: "data:text/javascript,export function createClient(){return globalThis.__sb4uMockSupabaseState?.serviceClient ?? null;}",
        shortCircuit: true,
      };
    }
    if (specifier === "@/lib/supabase/server") {
      return {
        url: "data:text/javascript,export async function createClient(){return globalThis.__sb4uMockSupabaseState?.cookieClient ?? null;}",
        shortCircuit: true,
      };
    }
    if (specifier === "next/server") {
      return {
        url: "data:text/javascript,export const NextResponse={json:(data,init)=>{const r=new Response(JSON.stringify(data),{status:init?.status??200,headers:{'content-type':'application/json',...(init?.headers??{})}});r.cookies={set:(name,val)=>{const n=typeof name==='string'?name:name?.name;const v=typeof name==='string'?val:name?.value;if(!n)return;if(v===''||name?.maxAge===0){delete globalThis.__sb4uPermCookies[n];}else{globalThis.__sb4uPermCookies[n]=v;}},delete:(name)=>{delete globalThis.__sb4uPermCookies[name];}};return r;}};",
        shortCircuit: true,
      };
    }
    if (specifier === "next/headers") {
      return {
        url: "data:text/javascript,export async function cookies(){return {get:(n)=>globalThis.__sb4uPermCookies[n]?{value:globalThis.__sb4uPermCookies[n]}:undefined,set:(n,v)=>{globalThis.__sb4uPermCookies[n]=v;},delete:(n)=>{delete globalThis.__sb4uPermCookies[n];}};}",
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

const storeMod = await import("../src/lib/serverStore.ts");
const authMod = await import("../src/lib/auth.ts");
const founderMod = await import("../src/lib/founder.ts");
const ceoServiceMod = await import("../src/lib/ceo/service.ts");

const signupRoute = await import("../src/app/api/auth/signup/route.ts");
const loginRoute = await import("../src/app/api/auth/login/route.ts");
const signoutRoute = await import("../src/app/api/auth/signout/route.ts");
const ceoUsersRoute = await import("../src/app/api/ceo/users/route.ts");

function createMockSupabaseEnv(options) {
  const profiles = new Map(options.profiles ?? []);
  const credits = new Map(options.credits ?? []);
  const authUsers = [...(options.authUsers ?? [])];
  const upsertedProfiles = [];
  const upsertedCredits = [];

  function makeTableQuery(tableName, clientKind) {
    let selectedCols = "*";
    let eqFilter = null;
    const api = {
      select(cols) {
        selectedCols = cols || "*";
        return api;
      },
      eq(col, val) {
        eqFilter = { col, val };
        return api;
      },
      order() {
        return api;
      },
      async maybeSingle() {
        const res = await api;
        return { data: res.data?.[0] ?? null, error: res.error };
      },
      async upsert(payload, opts) {
        if (tableName === "user_profiles") {
          upsertedProfiles.push(payload);
          const existing = profiles.get(payload.user_id) ?? {};
          profiles.set(payload.user_id, { ...existing, ...payload });
        } else if (tableName === "user_credit_accounts") {
          upsertedCredits.push(payload);
          if (!(opts?.ignoreDuplicates && credits.has(payload.user_id))) {
            const existing = credits.get(payload.user_id) ?? {};
            credits.set(payload.user_id, { ...existing, ...payload });
          }
        }
        return { data: [payload], error: null };
      },
      then(resolve) {
        if (tableName === "user_profiles") {
          if (
            options.failRichProfileColumns &&
            (selectedCols.includes("gender") || selectedCols.includes("member_id"))
          ) {
            return resolve({
              data: null,
              error: { code: "42703", message: 'column "gender" does not exist' },
            });
          }
          let rows = Array.from(profiles.values());
          if (eqFilter) {
            rows = rows.filter((r) => r[eqFilter.col] === eqFilter.val);
          }
          return resolve({ data: rows, error: null });
        }
        if (tableName === "user_credit_accounts") {
          let rows = Array.from(credits.values());
          if (eqFilter) {
            rows = rows.filter((r) => r[eqFilter.col] === eqFilter.val);
          }
          return resolve({ data: rows, error: null });
        }
        if (tableName === "analysis_records") {
          return resolve({ data: [], error: null });
        }
        if (clientKind === "cookie") {
          return resolve({ data: [], error: null });
        }
        return resolve({ data: [], error: null });
      },
    };
    return api;
  }

  return {
    profiles,
    credits,
    upsertedProfiles,
    upsertedCredits,
    serviceClient: {
      auth: {
        admin: {
          async listUsers() {
            return { data: { users: authUsers }, error: null };
          },
        },
      },
      from(tableName) {
        return makeTableQuery(tableName, "service");
      },
    },
    cookieClient: {
      async rpc(fnName) {
        if (fnName === "ceo_list_users" && options.rpcRows) {
          return { data: options.rpcRows, error: null };
        }
        return {
          data: null,
          error: { code: "PGRST202", message: `Function ${fnName} missing` },
        };
      },
      from(tableName) {
        return makeTableQuery(tableName, "cookie");
      },
    },
  };
}

test("Registration, logout, browser close, repeated logins preserve users newest-first without duplicates or registration-date mutation", async () => {
  // Seed CEO account cleanly
  const ceo = await storeMod.ensureSupabaseUserRecord({
    id: "ceo-perm-01",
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

  // 1. Register 3 customer accounts sequentially
  const registeredEmails = [
    { name: "First User", email: "user.one@example.com", gender: "female" },
    { name: "Second User", email: "user.two@example.com", gender: "male" },
    { name: "Third User", email: "user.three@example.com", gender: "female" },
  ];
  const createdMembers = [];

  for (const item of registeredEmails) {
    // Small delay ensures distinct ISO registration timestamps
    await new Promise((r) => setTimeout(r, 15));
    const res = await signupRoute.POST(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: item.name,
          email: item.email,
          gender: item.gender,
          password: "Password123!",
        }),
      })
    );
    assert.equal(res.status, 201);
    const body = await res.json();
    createdMembers.push(body.user);
    assert.match(body.memberId, /^SB4U-[A-Z0-9]{6}$/);

    // Log out cleanly right after each registration
    const outRes = await signoutRoute.POST();
    assert.equal(outRes.status, 200);
    assert.equal(globalThis.__sb4uPermCookies[authMod.SESSION_COOKIE_NAME], undefined);
  }

  // Record original registration timestamps before repeated logins
  const originalUserTwo = await storeMod.findUserByEmail("user.two@example.com");
  assert.ok(originalUserTwo);
  const originalCreatedAt = originalUserTwo.createdAt;
  const originalMemberId = originalUserTwo.memberId;

  // Simulate browser closure (clear cookies) + repeated login via Email and Member ID
  await new Promise((r) => setTimeout(r, 20));
  globalThis.__sb4uPermCookies = {};

  const loginByEmail = await loginRoute.POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.1" },
      body: JSON.stringify({
        identifier: "user.two@example.com",
        password: "Password123!",
      }),
    })
  );
  assert.equal(loginByEmail.status, 200);

  await signoutRoute.POST();
  globalThis.__sb4uPermCookies = {};
  await new Promise((r) => setTimeout(r, 20));

  const loginByMemberId = await loginRoute.POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.2" },
      body: JSON.stringify({
        identifier: originalMemberId,
        password: "Password123!",
      }),
    })
  );
  assert.equal(loginByMemberId.status, 200);

  // User two signs out again
  await signoutRoute.POST();
  globalThis.__sb4uPermCookies = {};

  // Sign in as CEO and verify ALL 3 registered users + CEO remain visible, newest first, zero duplicates
  globalThis.__sb4uPermCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(ceo.id);
  const ceoRes = await ceoUsersRoute.GET(
    new Request("http://localhost/api/ceo/users?page=1&pageSize=25")
  );
  assert.equal(ceoRes.status, 200);
  const ceoData = await ceoRes.json();
  assert.equal(ceoData.allUsersCount, 4);

  const emailsInOrder = ceoData.users.map((u) => u.email);
  assert.deepEqual(emailsInOrder.slice(0, 3), [
    "user.three@example.com",
    "user.two@example.com",
    "user.one@example.com",
  ]);

  const userTwoRow = ceoData.users.find((u) => u.email === "user.two@example.com");
  assert.ok(userTwoRow);
  assert.equal(userTwoRow.registeredAt, originalCreatedAt);
  assert.equal(userTwoRow.memberId, originalMemberId);
  assert.equal(userTwoRow.gender, "male");
  assert.equal(userTwoRow.loginCount, 3);
  assert.ok(userTwoRow.lastLoginAt);
});

test("Supabase Auth recovery restores missing user_profiles rows even when local store is empty (Vercel cold start)", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service_role_test_secret";

  const mock = createMockSupabaseEnv({
    authUsers: [
      {
        id: "uuid-disappeared-1",
        email: "today.one@example.com",
        created_at: "2026-12-25T10:00:00.000Z",
        last_sign_in_at: null,
        email_confirmed_at: null,
        user_metadata: { full_name: "Priya Das", gender: "female" },
      },
      {
        id: "uuid-disappeared-2",
        email: "today.two@example.com",
        created_at: "2026-12-25T12:30:00.000Z",
        last_sign_in_at: "2026-12-25T12:35:00.000Z",
        email_confirmed_at: "2026-12-25T12:32:00.000Z",
        user_metadata: { full_name: "Aarav Patel", gender: "male" },
      },
      {
        id: "uuid-disappeared-3",
        email: "today.three@example.com",
        created_at: "2026-12-25T15:45:00.000Z",
        last_sign_in_at: null,
        email_confirmed_at: null,
        user_metadata: { full_name: "Neha Kulkarni", gender: "female" },
      },
    ],
    profiles: [], // Simulates 3 Auth signups that never got user_profiles rows
    credits: [],
  });
  globalThis.__sb4uMockSupabaseState = mock;

  try {
    const res = await ceoServiceMod.listCeoUsers({ page: 1, pageSize: 25 });
    assert.equal(res.source, "supabase");
    assert.equal(res.recoveredCount, 3);
    assert.equal(res.total, 3);
    assert.deepEqual(
      res.users.map((u) => u.email),
      ["today.three@example.com", "today.two@example.com", "today.one@example.com"]
    );
    assert.equal(res.users[0].name, "Neha Kulkarni");
    assert.equal(res.users[0].gender, "female");
    assert.match(res.users[0].memberId ?? "", /^SB4U-[A-Z0-9]{6}$/);
    assert.equal(res.users[1].loginCount, 1);
    assert.equal(res.users[2].lastLoginAt, null);
    assert.equal(mock.profiles.size, 3);
    assert.equal(mock.credits.size, 3);
  } finally {
    globalThis.__sb4uMockSupabaseState = null;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  }
});

test("Progressive Supabase table fallback keeps users visible even without service role or new columns", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  const mock = createMockSupabaseEnv({
    failRichProfileColumns: true,
    profiles: [
      [
        "uuid-base-1",
        {
          user_id: "uuid-base-1",
          full_name: "Baseline User",
          email: "baseline@example.com",
          created_at: "2026-12-25T09:00:00.000Z",
        },
      ],
    ],
    credits: [
      [
        "uuid-base-1",
        {
          user_id: "uuid-base-1",
          plan: "free",
          basic_credits: 2,
          advanced_credits: 2,
          created_at: "2026-12-25T09:00:00.000Z",
        },
      ],
    ],
  });
  globalThis.__sb4uMockSupabaseState = mock;

  try {
    const res = await ceoServiceMod.listCeoUsers({ page: 1, pageSize: 25 });
    assert.equal(res.source, "supabase");
    assert.equal(res.total, 1);
    assert.equal(res.users[0].email, "baseline@example.com");
    assert.equal(res.users[0].name, "Baseline User");
  } finally {
    globalThis.__sb4uMockSupabaseState = null;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  }
});

test("Permanent Supabase user sync SQL migration defines recovery backfill, newest-first RPC, and RLS", () => {
  const sqlPath = path.join(
    projectRoot,
    "supabase",
    "migrations",
    "20261225_permanent_supabase_user_sync.sql"
  );
  assert.equal(fs.existsSync(sqlPath), true);
  const sql = fs.readFileSync(sqlPath, "utf8");
  assert.match(sql, /FROM auth\.users u/i);
  assert.match(sql, /ORDER BY COALESCE\(p\.registered_at, u\.created_at\) DESC/i);
  assert.match(sql, /CEO reads all profiles/i);
  assert.match(sql, /ceo_list_users\(\)/i);
  assert.doesNotMatch(sql, /DELETE FROM public\.user_profiles/i);
});
