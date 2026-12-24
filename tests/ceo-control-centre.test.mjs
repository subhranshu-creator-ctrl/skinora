import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();
const tmpCeoDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb4u-ceo-test-"));
process.env.SKINBEAUTY_DATA_DIR = tmpCeoDir;
process.env.GEMINI_API_KEY = "test-gemini-key-ceo-suite";
// Ensure tests exercise deterministic local serverStore & guard logic offline
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

globalThis.__sb4uCeoCookies = globalThis.__sb4uCeoCookies || {};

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
        url: "data:text/javascript,export async function cookies(){return {get:(n)=>globalThis.__sb4uCeoCookies[n]?{value:globalThis.__sb4uCeoCookies[n]}:undefined,set:(n,v)=>{globalThis.__sb4uCeoCookies[n]=v;}};}",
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
  await fsp.rm(tmpCeoDir, { recursive: true, force: true }).catch(() => undefined);
});

const authMod = await import("../src/lib/auth.ts");
const founderMod = await import("../src/lib/founder.ts");
const storeMod = await import("../src/lib/serverStore.ts");
const ceoServiceMod = await import("../src/lib/ceo/service.ts");

const overviewRoute = await import("../src/app/api/ceo/overview/route.ts");
const usersRoute = await import("../src/app/api/ceo/users/route.ts");
const creditsRoute = await import("../src/app/api/ceo/credits/route.ts");
const messagesRoute = await import("../src/app/api/ceo/messages/route.ts");
const paymentsRoute = await import("../src/app/api/ceo/payments/route.ts");
const websiteRoute = await import("../src/app/api/ceo/website/route.ts");
const auditRoute = await import("../src/app/api/ceo/audit-logs/route.ts");
const modelsRoute = await import("../src/app/api/ceo/models/route.ts");
const reportsRoute = await import("../src/app/api/ceo/reports/route.ts");
const siteSettingsRoute = await import("../src/app/api/site-settings/route.ts");
const analysisRoute = await import("../src/app/api/analysis/route.ts");

test("CEO role & security guards enforce 401/403 strictly", async () => {
  // 1. Unauthenticated -> 401
  delete globalThis.__sb4uCeoCookies[authMod.SESSION_COOKIE_NAME];
  const unauthRes = await overviewRoute.GET();
  assert.equal(unauthRes.status, 401);

  // 2. Ordinary registered user -> 403
  const customer = await storeMod.ensureSupabaseUserRecord({
    id: "regular-customer-1",
    name: "Regular Customer",
    email: "customer@example.com",
    emailVerified: true,
    authoritativeAccount: {
      plan: "free",
      basicCredits: 2,
      advancedCredits: 2,
      role: "customer",
      accountStatus: "active",
    },
  });
  globalThis.__sb4uCeoCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(customer.id);
  const custOverviewRes = await overviewRoute.GET();
  assert.equal(custOverviewRes.status, 403);
  const custUsersRes = await usersRoute.GET(
    new Request("http://localhost/api/ceo/users")
  );
  assert.equal(custUsersRes.status, 403);

  // 3. Founder account (non-CEO) -> 403 on strict /api/ceo routes
  const founder = await storeMod.ensureSupabaseUserRecord({
    id: "founder-user-1",
    email: founderMod.FOUNDER_EMAIL,
    name: "Founder",
    emailVerified: true,
  });
  globalThis.__sb4uCeoCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(founder.id);
  const founderRes = await overviewRoute.GET();
  assert.equal(founderRes.status, 403);

  // 4. CEO email WITHOUT verified CEO role -> 403
  const downgradedCeo = await storeMod.ensureSupabaseUserRecord({
    id: "ceo-downgraded-role",
    email: founderMod.CEO_EMAIL,
    name: "Fake CEO",
    emailVerified: true,
    authoritativeAccount: {
      plan: "free",
      basicCredits: 2,
      advancedCredits: 2,
      role: "customer",
      accountStatus: "active",
    },
  });
  globalThis.__sb4uCeoCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(downgradedCeo.id);
  const downgradedRes = await overviewRoute.GET();
  assert.equal(downgradedRes.status, 403);

  // 5. Verified CEO email + verified ceo role -> 200
  const realCeo = await storeMod.ensureSupabaseUserRecord({
    id: "ceo-downgraded-role",
    email: founderMod.CEO_EMAIL,
    name: "Subhranshu Sekhar",
    emailVerified: true,
    authoritativeAccount: {
      plan: "premium",
      basicCredits: 999999,
      advancedCredits: 999999,
      role: "ceo",
      accountStatus: "active",
    },
  });
  assert.equal(realCeo.isCeo, true);
  assert.equal(realCeo.role, "ceo");

  globalThis.__sb4uCeoCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(realCeo.id);
  const okRes = await overviewRoute.GET();
  assert.equal(okRes.status, 200);
  const overviewBody = await okRes.json();

  // Verify Registered vs Active Users are strictly computed (not equated)
  assert.ok(overviewBody.metrics.totalRegisteredUsers >= 3);
  assert.equal(overviewBody.metrics.activeUsersLast30Days, 0);
  assert.equal(overviewBody.metrics.verifiedRevenueInr, 0);
});

test("CEO controls user suspension, credit adjustments, enquiries, payments, website settings & audit logs", async () => {
  const ceo = await storeMod.ensureSupabaseUserRecord({
    id: "ceo-admin-main",
    email: founderMod.CEO_EMAIL,
    name: "Subhranshu Sekhar",
    emailVerified: true,
    authoritativeAccount: {
      plan: "premium",
      basicCredits: 999999,
      advancedCredits: 999999,
      role: "ceo",
      accountStatus: "active",
    },
  });
  const targetUser = await storeMod.ensureSupabaseUserRecord({
    id: "target-user-42",
    email: "member42@example.com",
    name: "Member 42",
    emailVerified: true,
    authoritativeAccount: {
      plan: "free",
      basicCredits: 2,
      advancedCredits: 2,
      role: "customer",
      accountStatus: "active",
    },
  });

  // Suspend user as CEO
  globalThis.__sb4uCeoCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(ceo.id);
  const suspendRes = await usersRoute.PATCH(
    new Request("http://localhost/api/ceo/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: targetUser.id,
        accountStatus: "suspended",
        reason: "Abuse review hold",
      }),
    })
  );
  assert.equal(suspendRes.status, 200);

  // Verify suspended user is blocked from calling /api/analysis
  globalThis.__sb4uCeoCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(targetUser.id);
  const blockedAnalysisRes = await analysisRoute.POST(
    new Request("http://localhost/api/analysis", {
      method: "POST",
      body: new FormData(),
    })
  );
  assert.equal(blockedAnalysisRes.status, 403);
  const blockedBody = await blockedAnalysisRes.json();
  assert.equal(blockedBody.code, "ACCOUNT_SUSPENDED");

  // Reactivate user as CEO
  globalThis.__sb4uCeoCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(ceo.id);
  const reactivateRes = await usersRoute.PATCH(
    new Request("http://localhost/api/ceo/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: targetUser.id,
        accountStatus: "active",
        reason: "Verification complete",
      }),
    })
  );
  assert.equal(reactivateRes.status, 200);

  // Atomic CEO credit add & idempotent replay check
  const addRes = await creditsRoute.POST(
    new Request("http://localhost/api/ceo/credits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetUserId: targetUser.id,
        creditTier: "basic",
        action: "add",
        amount: 3,
        reason: "Complimentary support bonus",
        idempotencyKey: "ceo-add-idem-1",
      }),
    })
  );
  assert.equal(addRes.status, 200);
  const addJson = await addRes.json();
  assert.equal(addJson.data.user.basicCredits, 5);

  const replayRes = await creditsRoute.POST(
    new Request("http://localhost/api/ceo/credits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetUserId: targetUser.id,
        creditTier: "basic",
        action: "add",
        amount: 3,
        reason: "Complimentary support bonus",
        idempotencyKey: "ceo-add-idem-1",
      }),
    })
  );
  assert.equal(replayRes.status, 200);
  const replayJson = await replayRes.json();
  assert.equal(replayJson.data.replayed, true);
  assert.equal(replayJson.data.user.basicCredits, 5);

  // Deduct & refund
  const deductRes = await creditsRoute.POST(
    new Request("http://localhost/api/ceo/credits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetUserId: targetUser.id,
        creditTier: "basic",
        action: "deduct",
        amount: 2,
        reason: "Duplicate grant reversal",
      }),
    })
  );
  assert.equal(deductRes.status, 200);
  assert.equal((await deductRes.json()).data.user.basicCredits, 3);

  // Customer Enquiry workflow
  const enquiry = await storeMod.recordLocalSupportEnquiry({
    id: "enq-1",
    userId: targetUser.id,
    name: "Member 42",
    email: "member42@example.com",
    category: "Skin Analysis",
    message: "When can I download my PDF report?",
    status: "emailed",
    createdAt: new Date().toISOString(),
  });
  const msgPatchRes = await messagesRoute.PATCH(
    new Request("http://localhost/api/ceo/messages", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: enquiry.id,
        isRead: true,
        responseStatus: "resolved",
        adminResponseNote: "Guided user to My PDF Reports tab.",
      }),
    })
  );
  assert.equal(msgPatchRes.status, 200);
  const msgListRes = await messagesRoute.GET(
    new Request("http://localhost/api/ceo/messages")
  );
  const msgListJson = await msgListRes.json();
  assert.equal(msgListJson.unreadCount, 0);
  assert.equal(msgListJson.messages[0].responseStatus, "resolved");

  // Payment & Subscription workflow
  const payRow = await storeMod.createLocalPaymentRecord({
    userId: targetUser.id,
    referenceCode: "UPI-MAN-1001",
    planId: "starter",
    paymentType: "manual_upi",
    amountInr: 99,
    currency: "INR",
    paymentMethod: "upi_manual",
    verificationStatus: "pending_manual_verification",
    gatewayStatus: "manual_review_required",
    notes: "UTR awaiting check",
    verifiedBy: null,
    verifiedAt: null,
  });
  const verifyPayRes = await paymentsRoute.PATCH(
    new Request("http://localhost/api/ceo/payments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "payment",
        paymentId: payRow.id,
        verificationStatus: "verified",
        notes: "UTR confirmed in bank statement",
      }),
    })
  );
  assert.equal(verifyPayRes.status, 200);
  const payGetRes = await paymentsRoute.GET();
  const payGetJson = await payGetRes.json();
  assert.equal(payGetJson.totals.verifiedRevenueInr, 99);

  // Website Management & public settings endpoint
  const sitePatchRes = await websiteRoute.PATCH(
    new Request("http://localhost/api/ceo/website", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        announcementEnabled: true,
        announcementText: "New Year Consultation Reports Live",
        publicReviewsVisible: false,
      }),
    })
  );
  assert.equal(sitePatchRes.status, 200);
  const publicSiteRes = await siteSettingsRoute.GET();
  assert.equal(publicSiteRes.status, 200);
  const publicSiteJson = await publicSiteRes.json();
  assert.equal(publicSiteJson.settings.announcementEnabled, true);
  assert.equal(publicSiteJson.settings.publicReviewsVisible, false);

  // Models & Reports endpoints return 200 without leaking secrets
  const modelsRes = await modelsRoute.GET();
  assert.equal(modelsRes.status, 200);
  const modelsText = await modelsRes.text();
  assert.equal(modelsText.includes("test-gemini-key-ceo-suite"), false);

  const reportsRes = await reportsRoute.GET(
    new Request("http://localhost/api/ceo/reports")
  );
  assert.equal(reportsRes.status, 200);

  // Audit logs captured every sensitive CEO action
  const auditRes = await auditRoute.GET(
    new Request("http://localhost/api/ceo/audit-logs?limit=50")
  );
  assert.equal(auditRes.status, 200);
  const auditJson = await auditRes.json();
  const actionTypes = new Set(auditJson.logs.map((l) => l.actionType));
  assert.ok(actionTypes.has("user_suspended"));
  assert.ok(actionTypes.has("user_reactivated"));
  assert.ok(actionTypes.has("credit_add"));
  assert.ok(actionTypes.has("credit_deduct"));
  assert.ok(actionTypes.has("enquiry_updated"));
  assert.ok(actionTypes.has("payment_status_updated"));
  assert.ok(actionTypes.has("website_settings_updated"));

  assert.equal(
    typeof ceoServiceMod.requireCeoSession,
    "function"
  );
});

test("Supabase CEO migration enforces strict DB role checks & immutable audit logs", () => {
  const sql = fs.readFileSync(
    path.join(projectRoot, "supabase/migrations/20261224_ceo_control_centre.sql"),
    "utf8"
  );
  assert.ok(sql.includes("CREATE OR REPLACE FUNCTION public.is_skinbeauty_ceo()"));
  assert.ok(sql.includes("u.email_confirmed_at IS NOT NULL"));
  assert.ok(sql.includes("LOWER(TRIM(COALESCE(u.email, ''))) = 'skinbeauty.support@gmail.com'"));
  assert.ok(sql.includes("a.role = 'ceo'"));
  assert.ok(sql.includes("a.account_status = 'active'"));
  assert.ok(sql.includes("FOR UPDATE"));
  assert.ok(sql.includes("REVOKE ALL ON public.ceo_audit_logs FROM anon, authenticated;"));
  assert.ok(sql.includes("GRANT SELECT ON public.ceo_audit_logs TO authenticated;"));
});
