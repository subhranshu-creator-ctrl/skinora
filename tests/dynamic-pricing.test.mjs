import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();
const tmpPricingDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb4u-pricing-test-"));
process.env.SKINBEAUTY_DATA_DIR = tmpPricingDir;
process.env.GEMINI_API_KEY = "test-gemini-key-pricing-suite";
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

globalThis.__sb4uPricingCookies = globalThis.__sb4uPricingCookies || {};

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
        url: "data:text/javascript,export async function cookies(){return {get:(n)=>globalThis.__sb4uPricingCookies[n]?{value:globalThis.__sb4uPricingCookies[n]}:undefined,set:(n,v)=>{globalThis.__sb4uPricingCookies[n]=v;}};}",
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
  await fsp.rm(tmpPricingDir, { recursive: true, force: true }).catch(() => undefined);
});

const authMod = await import("../src/lib/auth.ts");
const founderMod = await import("../src/lib/founder.ts");
const storeMod = await import("../src/lib/serverStore.ts");

const pricingRoute = await import("../src/app/api/pricing/route.ts");
const checkoutRoute = await import("../src/app/api/checkout/route.ts");
const ceoPlansRoute = await import("../src/app/api/ceo/plans/route.ts");
const ceoPaymentsRoute = await import("../src/app/api/ceo/payments/route.ts");
const ceoAuditRoute = await import("../src/app/api/ceo/audit-logs/route.ts");

test("CEO dynamic pricing controls enforce auth, update global catalog, retain grandfathering, validate checkout server-side, and log history", async () => {
  // 1. Setup CEO, existing grandfathered subscriber, and new customer
  const ceo = await storeMod.ensureSupabaseUserRecord({
    id: "ceo-pricing-admin",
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

  const existingSubscriber = await storeMod.ensureSupabaseUserRecord({
    id: "existing-sub-user",
    email: "existing.sub@example.com",
    name: "Existing Subscriber",
    emailVerified: true,
    authoritativeAccount: {
      plan: "starter",
      basicCredits: 10,
      advancedCredits: 3,
      role: "customer",
      accountStatus: "active",
    },
  });

  const newCustomer = await storeMod.ensureSupabaseUserRecord({
    id: "new-sub-user",
    email: "new.customer@example.com",
    name: "New Customer",
    emailVerified: true,
    authoritativeAccount: {
      plan: "free",
      basicCredits: 2,
      advancedCredits: 2,
      role: "customer",
      accountStatus: "active",
    },
  });

  // Assign Starter plan at original ₹99/mo to existingSubscriber (creates grandfathered snapshot)
  globalThis.__sb4uPricingCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(ceo.id);
  const assignSubRes = await ceoPaymentsRoute.PATCH(
    new Request("http://localhost/api/ceo/payments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "subscription",
        targetUserId: existingSubscriber.id,
        planId: "starter",
        subscriptionStatus: "active",
        reason: "Initial Starter enrollment at ₹99/mo",
      }),
    })
  );
  assert.equal(assignSubRes.status, 200);

  // 2. Non-CEO cannot read/edit /api/ceo/plans
  globalThis.__sb4uPricingCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(newCustomer.id);
  const deniedGet = await ceoPlansRoute.GET(
    new Request("http://localhost/api/ceo/plans")
  );
  assert.equal(deniedGet.status, 403);
  const deniedPatch = await ceoPlansRoute.PATCH(
    new Request("http://localhost/api/ceo/plans", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "starter", monthlyPriceInr: 1 }),
    })
  );
  assert.equal(deniedPatch.status, 403);

  // 3. CEO updates Starter monthly price ₹99 -> ₹149, adds ₹1499 yearly, updates limits & features with grandfather_existing
  globalThis.__sb4uPricingCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(ceo.id);
  const updateStarterRes = await ceoPlansRoute.PATCH(
    new Request("http://localhost/api/ceo/plans", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "starter",
        name: "Starter Plus",
        description: "Updated regular skin & hair guidance",
        monthlyPriceInr: 149,
        yearlyPriceInr: 1499,
        badge: "MOST POPULAR",
        highlighted: true,
        ctaLabel: "Choose Starter Plus",
        isActive: true,
        sortOrder: 2,
        basicAnalysesLimit: 12,
        advancedAnalysesLimit: 4,
        features: [
          "12 Basic AI analyses per month",
          "4 Advanced AI analyses per month",
          "Weekly care progress tracking",
        ],
        migrationPolicy: "grandfather_existing",
        changeReason: "Added annual billing option & expanded limits",
      }),
    })
  );
  assert.equal(updateStarterRes.status, 200);
  const updatedPlanPayload = await updateStarterRes.json();
  assert.equal(updatedPlanPayload.plan.version, 2);
  assert.equal(updatedPlanPayload.plan.monthlyPriceInr, 149);
  assert.equal(updatedPlanPayload.plan.yearlyPriceInr, 1499);

  // 4. Public /api/pricing immediately reflects updated price & features globally
  const publicPricingRes = await pricingRoute.GET();
  assert.equal(publicPricingRes.status, 200);
  const publicPricingJson = await publicPricingRes.json();
  const publicStarter = publicPricingJson.plans.find((p) => p.id === "starter");
  assert.equal(publicStarter.name, "Starter Plus");
  assert.equal(publicStarter.priceAmount, 149);
  assert.equal(publicStarter.yearlyPriceInr, 1499);
  assert.equal(publicStarter.basicAnalysesLimit, 12);

  // 5. New customer checkout ignores spoofed price and uses server ₹149 monthly / ₹1499 yearly
  globalThis.__sb4uPricingCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(newCustomer.id);
  const newMonthlyCheckout = await checkoutRoute.POST(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        planId: "starter",
        billingCycle: "monthly",
        amountInr: 1, // spoofed price must be completely ignored!
      }),
    })
  );
  assert.equal(newMonthlyCheckout.status, 200);
  const newMonthlyJson = await newMonthlyCheckout.json();
  assert.equal(newMonthlyJson.serverCalculatedAmountInr, 149);
  assert.equal(newMonthlyJson.grandfatheredApplied, false);

  const newYearlyCheckout = await checkoutRoute.POST(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        planId: "starter",
        billingCycle: "yearly",
      }),
    })
  );
  assert.equal(newYearlyCheckout.status, 200);
  const newYearlyJson = await newYearlyCheckout.json();
  assert.equal(newYearlyJson.serverCalculatedAmountInr, 1499);

  // 6. Existing grandfathered subscriber retains ₹99/mo agreed price!
  globalThis.__sb4uPricingCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(existingSubscriber.id);
  const grandfatheredCheckout = await checkoutRoute.POST(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        planId: "starter",
        billingCycle: "monthly",
      }),
    })
  );
  assert.equal(grandfatheredCheckout.status, 200);
  const grandfatheredJson = await grandfatheredCheckout.json();
  assert.equal(grandfatheredJson.serverCalculatedAmountInr, 99);
  assert.equal(grandfatheredJson.grandfatheredApplied, true);

  // 7. CEO introduces a new plan ("glow-elite") and then deactivates it
  globalThis.__sb4uPricingCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(ceo.id);
  const createPlanRes = await ceoPlansRoute.POST(
    new Request("http://localhost/api/ceo/plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "glow-elite",
        name: "Glow Elite",
        description: "Executive annual skin & hair concierge tier",
        monthlyPriceInr: 1299,
        yearlyPriceInr: 11999,
        badge: "EXECUTIVE",
        highlighted: false,
        ctaLabel: "Choose Glow Elite",
        isActive: true,
        sortOrder: 5,
        basicAnalysesLimit: 60,
        advancedAnalysesLimit: 40,
        features: ["Unlimited seasonal routine refreshes", "60 Basic AI scans"],
        migrationPolicy: "grandfather_existing",
        changeReason: "Launched Glow Elite tier",
      }),
    })
  );
  assert.equal(createPlanRes.status, 200);

  const withNewRes = await (await pricingRoute.GET()).json();
  assert.ok(withNewRes.plans.some((p) => p.id === "glow-elite"));

  const deactivateRes = await ceoPlansRoute.PATCH(
    new Request("http://localhost/api/ceo/plans", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "glow-elite",
        name: "Glow Elite",
        description: "Paused temporarily",
        monthlyPriceInr: 1299,
        yearlyPriceInr: 11999,
        badge: "EXECUTIVE",
        highlighted: false,
        ctaLabel: "Choose Glow Elite",
        isActive: false,
        sortOrder: 5,
        basicAnalysesLimit: 60,
        advancedAnalysesLimit: 40,
        features: ["Unlimited seasonal routine refreshes"],
        migrationPolicy: "grandfather_existing",
        changeReason: "Temporarily paused Glow Elite intake",
      }),
    })
  );
  assert.equal(deactivateRes.status, 200);

  const afterDeactivatePublic = await (await pricingRoute.GET()).json();
  assert.equal(
    afterDeactivatePublic.plans.some((p) => p.id === "glow-elite"),
    false
  );

  // Deactivated plan must also be rejected for checkout
  globalThis.__sb4uPricingCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(newCustomer.id);
  const inactiveCheckout = await checkoutRoute.POST(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId: "glow-elite", billingCycle: "monthly" }),
    })
  );
  assert.equal(inactiveCheckout.status, 404);

  // 8. Check History & CEO Audit Log entries recorded
  globalThis.__sb4uPricingCookies[authMod.SESSION_COOKIE_NAME] =
    authMod.createSessionToken(ceo.id);
  const ceoPlansList = await (
    await ceoPlansRoute.GET(new Request("http://localhost/api/ceo/plans"))
  ).json();
  assert.ok(ceoPlansList.history.length >= 3);
  const starterV1History = ceoPlansList.history.find(
    (h) => h.planId === "starter" && h.version === 1
  );
  assert.ok(starterV1History);
  assert.equal(starterV1History.snapshot.monthlyPriceInr, 99);

  const auditJson = await (
    await ceoAuditRoute.GET(new Request("http://localhost/api/ceo/audit-logs"))
  ).json();
  const auditActions = new Set(auditJson.logs.map((l) => l.actionType));
  assert.ok(auditActions.has("subscription_plan_updated"));
  assert.ok(auditActions.has("subscription_plan_created"));
});

test("Supabase dynamic pricing migration enforces RLS, history table, server checkout & CEO lock", () => {
  const sql = fs.readFileSync(
    path.join(
      projectRoot,
      "supabase/migrations/20261224_dynamic_pricing_plans.sql"
    ),
    "utf8"
  );
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS public.subscription_plans"));
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS public.subscription_plan_history"));
  assert.ok(sql.includes("CREATE OR REPLACE FUNCTION public.ceo_save_subscription_plan"));
  assert.ok(sql.includes("CREATE OR REPLACE FUNCTION public.create_server_validated_checkout"));
  assert.ok(sql.includes("public.is_skinbeauty_ceo()"));
  assert.ok(sql.includes("agreed_monthly_price_inr"));
  assert.ok(sql.includes("grandfathered"));
});

test("Consultancy feature and ₹129 booking plan are completely removed across UI and checkout", async () => {
  assert.equal(
    fs.existsSync(path.join(projectRoot, "src/components/ConsultSection.tsx")),
    false
  );

  for (const relPath of [
    "src/components/LandingNavbar.tsx",
    "src/components/HomepageShell.tsx",
    "src/components/UserDashboardShell.tsx",
    "src/components/AiAnalysisDashboard.tsx",
    "src/lib/dashboardData.ts",
    "src/app/api/edith/route.ts",
  ]) {
    const content = fs.readFileSync(path.join(projectRoot, relPath), "utf8");
    assert.equal(content.includes("/#consult"), false, `${relPath} must not link to /#consult`);
    assert.equal(content.includes("ConsultSection"), false, `${relPath} must not reference ConsultSection`);
    assert.equal(content.includes("consultancyOffer"), false, `${relPath} must not reference consultancyOffer`);
    assert.equal(content.includes("129"), false, `${relPath} must not reference ₹129 consultancy`);
  }

  for (const discontinuedSlug of ["consultancy", "consultancy_report"]) {
    const res = await checkoutRoute.POST(
      new Request("http://localhost/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: discontinuedSlug, billingCycle: "monthly" }),
      })
    );
    assert.equal(res.status, 400);
  }
});
