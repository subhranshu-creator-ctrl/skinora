import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();
const tmpInvDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb4u-rev-inv-"));
process.env.SKINBEAUTY_DATA_DIR = tmpInvDir;

// Shared in-memory Supabase DB state for end-to-end automatic review workflow testing
globalThis.__sb4uRevDb = {
  enabled: false,
  legacyUserReviewsSchema: false,
  currentAuthUser: null,
  profiles: [],
  userAnalyses: [],
  userReviews: [],
  auditLogs: [],
};

globalThis.__sb4uRevCookies = {};

globalThis.__sb4uBuildMockSupabase = () => {
  const db = globalThis.__sb4uRevDb;

  class QueryBuilder {
    constructor(table) {
      this.table = table;
      this.op = "select";
      this.selectCols = "";
      this.filters = [];
      this.selectCols = "*";
      this.payload = null;
      this.orExpr = null;
      this.singleMode = false;
      this.maybeSingleMode = false;
      this.orderCol = null;
      this.orderAsc = true;
      this.limitCount = null;
    }
<<<<<<< HEAD
    select(cols = "") {
      if (this.op === "select") this.op = "select";
      this.selectCols = String(cols || "");
=======
    select(cols = "*") {
      if (this.op === "select") this.op = "select";
      this.selectCols = cols;
>>>>>>> cc980c94a4e6b9bdcd6e0c248969072cd97205fb
      return this;
    }
    insert(row) {
      this.op = "insert";
      this.payload = row;
      return this;
    }
    update(patch) {
      this.op = "update";
      this.payload = patch;
      return this;
    }
    upsert(row) {
      this.op = "upsert";
      this.payload = row;
      return this;
    }
    delete() {
      this.op = "delete";
      return this;
    }
    eq(col, val) {
      this.filters.push((r) => r[col] === val);
      return this;
    }
    neq(col, val) {
      this.filters.push((r) => r[col] !== val);
      return this;
    }
    in(col, vals) {
      this.filters.push((r) => vals.includes(r[col]));
      return this;
    }
    is(col, val) {
      this.filters.push((r) => (r[col] ?? null) === val);
      return this;
    }
    or(expr) {
      this.orExpr = expr;
      return this;
    }
    order(col, opts) {
      this.orderCol = col;
      this.orderAsc = opts?.ascending !== false;
      return this;
    }
    limit(n) {
      this.limitCount = n;
      return this;
    }
    single() {
      this.singleMode = true;
      return this._exec();
    }
    maybeSingle() {
      this.maybeSingleMode = true;
      return this._exec();
    }
    then(resolve, reject) {
      return this._exec().then(resolve, reject);
    }
    async _exec() {
      if (this.table === "analysis_records") {
        return {
          data: null,
          error: {
            code: "PGRST205",
            message: "Could not find the table 'public.analysis_records' in the schema cache",
          },
        };
      }

      if (
        this.table === "user_reviews" &&
        db.legacyUserReviewsSchema &&
        (this.selectCols.includes("analysis_id") ||
          this.selectCols.includes("deleted_at") ||
          this.payload?.analysis_id !== undefined)
      ) {
        return {
          data: null,
          error: {
            code: "42703",
            message: "column user_reviews.analysis_id does not exist",
          },
        };
      }

      const store =
        this.table === "user_reviews"
          ? db.userReviews
          : this.table === "user_analyses"
            ? db.userAnalyses
            : this.table === "user_profiles"
              ? db.profiles
              : [];

      const matches = (r) => {
        for (const fn of this.filters) {
          if (!fn(r)) return false;
        }
        if (this.orExpr === "status.eq.deleted,deleted_at.not.is.null") {
          if (!(r.status === "deleted" || r.deleted_at != null)) return false;
        }
        return true;
      };

      if (this.op === "insert") {
        const now = new Date().toISOString();
        const row = {
          id:
            this.payload.id ??
            crypto.randomUUID(),
          moderated_at: null,
          deleted_at: null,
          deleted_by: null,
          deletion_reason: null,
          created_at: now,
          updated_at: now,
          ...this.payload,
        };
        if (
          this.table === "user_reviews" &&
          db.legacyUserReviewsSchema &&
          this.payload.status &&
          !["pending", "approved", "rejected"].includes(this.payload.status)
        ) {
          return {
            data: null,
            error: {
              code: "23514",
              message: "new row for relation user_reviews violates check constraint user_reviews_status_check",
            },
          };
        }
        if (
          this.table === "user_reviews" &&
          db.legacyUserReviewsSchema &&
          db.userReviews.some((r) => r.user_id === row.user_id)
        ) {
          return {
            data: null,
            error: {
              code: "23505",
              message:
                'duplicate key value violates unique constraint "user_reviews_user_id_unique"',
            },
          };
        }
        if (
          this.table === "user_reviews" &&
          row.analysis_id &&
          db.userReviews.some(
            (r) =>
              r.user_id === row.user_id &&
              r.analysis_id === row.analysis_id &&
              !r.deleted_at &&
              r.status !== "deleted"
          )
        ) {
          return {
            data: null,
            error: {
              code: "23505",
              message: "duplicate key value violates unique constraint",
            },
          };
        }
        store.push(row);
        return { data: this.singleMode ? row : [row], error: null };
      }

      if (this.op === "update") {
        const updated = [];
        for (const r of store) {
          if (matches(r)) {
            Object.assign(r, this.payload, {
              updated_at: new Date().toISOString(),
            });
            updated.push({ ...r });
          }
        }
        if (this.singleMode) {
          if (!updated.length) {
            return { data: null, error: { code: "PGRST116", message: "Not found" } };
          }
          return { data: updated[0], error: null };
        }
        return { data: updated, error: null };
      }

      if (this.op === "delete") {
        const removed = [];
        for (let i = store.length - 1; i >= 0; i -= 1) {
          if (matches(store[i])) {
            removed.push(store[i]);
            store.splice(i, 1);
          }
        }
        return { data: removed, error: null };
      }

      if (
        this.table === "user_reviews" &&
        db.strictAnonColumnGrants &&
        !db.currentAuthUser &&
        (/\buser_id\b/.test(this.selectCols) ||
          /\bmoderated_at\b/.test(this.selectCols) ||
          /\bmoderated_by\b/.test(this.selectCols) ||
          /\bdeleted_at\b/.test(this.selectCols))
      ) {
        return {
          data: null,
          error: {
            code: "42501",
            message: "permission denied for table user_reviews",
          },
        };
      }

      if (
        this.table === "user_reviews" &&
        db.missingUpgradeCols &&
        /\banalysis_id\b/.test(this.selectCols)
      ) {
        return {
          data: null,
          error: {
            code: "42703",
            message: "column user_reviews.analysis_id does not exist",
          },
        };
      }

      let res = store.filter(matches).map((r) => ({ ...r }));
      if (this.orderCol) {
        res.sort((a, b) =>
          this.orderAsc
            ? String(a[this.orderCol]).localeCompare(String(b[this.orderCol]))
            : String(b[this.orderCol]).localeCompare(String(a[this.orderCol]))
        );
      }
      if (typeof this.limitCount === "number") {
        res = res.slice(0, this.limitCount);
      }
      if (this.singleMode) {
        if (!res.length) {
          return { data: null, error: { code: "PGRST116", message: "Not found" } };
        }
        return { data: res[0], error: null };
      }
      if (this.maybeSingleMode) {
        return { data: res[0] ?? null, error: null };
      }
      return { data: res, error: null };
    }
  }

  return {
    auth: {
      async getUser() {
        return {
          data: { user: db.currentAuthUser },
          error: db.currentAuthUser ? null : { message: "No user" },
        };
      },
    },
    from(table) {
      return new QueryBuilder(table);
    },
    async rpc(fnName, params) {
      if (fnName === "ensure_user_profile") {
        const actor = db.currentAuthUser;
<<<<<<< HEAD
        const userId = params?.p_user_id || actor?.id || "user-mock";
        let existing = db.profiles.find((p) => p.id === userId);
        if (!existing) {
          const email = String(
            (actor?.id === userId ? actor?.email : undefined) ||
              `${userId}@example.com`
          ).toLowerCase();
          const role =
            params?.p_is_ceo || email === "skinbeauty.support@gmail.com"
              ? "ceo"
              : params?.p_is_founder || email === "jenakanhucharan20@gmail.com"
                ? "founder"
                : "customer";
          existing = {
            id: userId,
            email,
            full_name: params?.p_full_name || "Skinbeauty4u Member",
            role,
            plan: role === "founder" ? "founder" : role === "ceo" ? "premium" : "free",
            basic_credits: role === "customer" ? 2 : 999999,
            advanced_credits: role === "customer" ? 2 : 999999,
            free_allowance_version: 2,
            account_status: "active",
            primary_goal: "",
            skin_type: "",
            hair_type: "",
            concern_notes: "",
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          db.profiles.push(existing);
        }
        return { data: existing, error: null };
=======
        if (!actor) {
          return { data: null, error: { code: "42501", message: "AUTHENTICATION_REQUIRED" } };
        }
        const email = String(actor.email || "").trim().toLowerCase();
        const isCeo = email === "skinbeauty.support@gmail.com";
        return {
          data: {
            id: actor.id,
            email,
            full_name: params?.p_full_name || actor.user_metadata?.full_name || "Member",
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
          },
          error: null,
        };
>>>>>>> cc980c94a4e6b9bdcd6e0c248969072cd97205fb
      }
      if (fnName === "ceo_delete_review") {
        const actor = db.currentAuthUser;
        if (
          !actor ||
          !["skinbeauty.support@gmail.com", "jenakanhucharan20@gmail.com"].includes(
            String(actor.email || "").toLowerCase()
          )
        ) {
          return { data: null, error: { code: "42501", message: "Unauthorized" } };
        }
        const target = db.userReviews.find(
          (r) => r.id === params.p_review_id && !r.deleted_at
        );
        if (!target) return { data: false, error: null };
        target.status = "deleted";
        target.deleted_at = new Date().toISOString();
        target.deleted_by = actor.id;
        target.deletion_reason = params.p_reason || "Removed by authorized official";
        db.auditLogs.push({
          actor_user_id: actor.id,
          actor_email: actor.email,
          action_type: "review_deleted",
          target_id: target.id,
          reason: target.deletion_reason,
        });
        return { data: true, error: null };
      }
      if (fnName === "is_skinbeauty_ceo") {
        const actor = db.currentAuthUser;
        return {
          data:
            Boolean(actor) &&
            String(actor.email || "").toLowerCase() ===
              "skinbeauty.support@gmail.com",
          error: null,
        };
      }
      return { data: null, error: { code: "PGRST202", message: "Missing RPC" } };
    },
  };
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase/server") {
      return {
        url: "data:text/javascript,export async function createClient(){return globalThis.__sb4uRevDb?.enabled ? globalThis.__sb4uBuildMockSupabase() : null;}",
        shortCircuit: true,
      };
    }
    if (specifier === "@supabase/supabase-js") {
      return {
        url: "data:text/javascript,export function createClient(){return globalThis.__sb4uBuildMockSupabase();}",
        shortCircuit: true,
      };
    }
    if (specifier === "next/server") {
      return {
        url: "data:text/javascript,export const NextResponse={json:(data,init)=>{const r=new Response(JSON.stringify(data),{status:init?.status??200,headers:{'content-type':'application/json',...(init?.headers??{})}});r.cookies={set:(name,val)=>{if(typeof name==='string'){globalThis.__sb4uRevCookies[name]=val;}else if(name&&name.name){globalThis.__sb4uRevCookies[name.name]=name.value;}},delete:(name)=>{delete globalThis.__sb4uRevCookies[name];}};return r;}};",
        shortCircuit: true,
      };
    }
    if (specifier === "next/headers") {
      return {
        url: "data:text/javascript,export async function cookies(){return {get:(n)=>globalThis.__sb4uRevCookies[n]?{value:globalThis.__sb4uRevCookies[n]}:undefined,set:(n,v)=>{globalThis.__sb4uRevCookies[n]=v;},delete:(n)=>{delete globalThis.__sb4uRevCookies[n];}};}",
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
  await fsp.rm(tmpInvDir, { recursive: true, force: true }).catch(() => undefined);
});

const {
  validateReviewSubmissionInput,
  computeAverageStarRating,
  isValidReviewId,
  ReviewServiceError,
} = await import("../src/lib/reviews/service.ts");
const {
  triggerReviewInvitationOnAnalysisSuccess,
  dismissReviewInvitationForUser,
  markReviewInvitationSubmittedForUser,
  resolveDashboardReviewState,
} = await import("../src/lib/reviews/invitations.ts");
const storeMod = await import("../src/lib/serverStore.ts");
const authMod = await import("../src/lib/auth.ts");
const founderMod = await import("../src/lib/founder.ts");
const { sanitizeNextPath, buildSignInRedirectHref } = await import(
  "../src/lib/safeRedirect.ts"
);

const reviewsApiRoute = await import("../src/app/api/reviews/route.ts");
const reviewByIdApiRoute = await import("../src/app/api/reviews/[id]/route.ts");
const ceoReviewsApiRoute = await import("../src/app/api/ceo/reviews/route.ts");

test("Review validation enforces 1-5 integer stars, allows optional written feedback, and rejects excessively long or invalid input", () => {
  const validWithText = validateReviewSubmissionInput({
    rating: 5,
    reviewText: "Really appreciated how clear the skincare guidance was.",
  });
  assert.equal(validWithText.rating, 5);
  assert.equal(
    validWithText.reviewText,
    "Really appreciated how clear the skincare guidance was."
  );

  // Optional written feedback
  const validRatingOnly = validateReviewSubmissionInput({
    rating: 5,
    reviewText: "",
  });
  assert.equal(validRatingOnly.rating, 5);
  assert.equal(validRatingOnly.reviewText, "");

  const validOmittedText = validateReviewSubmissionInput({ rating: 4 });
  assert.equal(validOmittedText.rating, 4);
  assert.equal(validOmittedText.reviewText, "");

  for (const badRating of [0, 6, 3.5, "abc", null, undefined]) {
    assert.throws(
      () =>
        validateReviewSubmissionInput({
          rating: badRating,
          reviewText: "Valid review message with enough length.",
        }),
      (err) => err instanceof ReviewServiceError && err.code === "INVALID_RATING"
    );
  }

  assert.throws(
    () =>
      validateReviewSubmissionInput({
        rating: 4,
        reviewText: "x".repeat(1501),
      }),
    (err) => err instanceof ReviewServiceError && err.code === "REVIEW_TOO_LONG"
  );

  assert.throws(
    () =>
      validateReviewSubmissionInput({
        rating: 5,
        reviewText: "<script>alert(1)</script>",
      }),
    (err) => err instanceof ReviewServiceError && err.code === "INVALID_REVIEW_TEXT"
  );
});

test("Aggregate rating computes accurately from published reviews only without fake seeds", () => {
  assert.equal(computeAverageStarRating([]), null);
  assert.equal(
    computeAverageStarRating([{ rating: 5 }, { rating: 4 }, { rating: 5 }]),
    4.7
  );
  assert.equal(computeAverageStarRating([{ rating: 3 }, { rating: 4 }]), 3.5);
});

test("Review ID validation and /reviews auth redirect preserve destination safely", () => {
  assert.equal(isValidReviewId("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(isValidReviewId("not-a-uuid"), false);
  assert.equal(sanitizeNextPath("/reviews"), "/reviews");
  assert.equal(
    buildSignInRedirectHref("/reviews"),
    "/signin?next=%2Freviews"
  );
});

test("Supabase automatic review migrations define analysis_id, unique constraint, auto-publish trigger, and soft deletion RPC", () => {
  const autoSql = fs.readFileSync(
    path.join(projectRoot, "supabase/migrations/20261225_automatic_reviews_system.sql"),
    "utf8"
  );
  for (const token of [
    "ADD COLUMN IF NOT EXISTS analysis_id TEXT NULL",
    "ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL",
    "uq_user_reviews_user_analysis_active",
    "NEW.status := 'published'",
    "ceo_delete_review(",
    "public.is_skinbeauty_admin()",
  ]) {
    assert.equal(autoSql.includes(token), true, `Missing auto-review SQL clause: ${token}`);
  }
});

test("Dashboard review invitation lifecycle is idempotent and respects dismissal/submission", async () => {
  globalThis.__sb4uRevDb.enabled = false;
  const u1 = await storeMod.createFreePlanUser({
    name: "Fresh Member",
    email: `fresh_${Date.now()}@example.com`,
    passwordHash: "hash",
  });
  const initialState = await resolveDashboardReviewState(u1.id, false);
  assert.equal(initialState.status, "none");

  const firstTrigger = await triggerReviewInvitationOnAnalysisSuccess(u1.id, "analysis-001");
  assert.equal(firstTrigger, "pending");
  const afterAnalysisState = await resolveDashboardReviewState(u1.id, true);
  assert.equal(afterAnalysisState.status, "pending");

  await dismissReviewInvitationForUser(u1.id);
  const afterDismiss = await resolveDashboardReviewState(u1.id, true);
  assert.equal(afterDismiss.status, "dismissed");

  await markReviewInvitationSubmittedForUser(u1.id);
  const afterSubmit = await resolveDashboardReviewState(u1.id, true);
  assert.equal(afterSubmit.status, "submitted");
});

test("Sliding footer reviews carousel renders below Consultancy Form without fake data or approval requirements", () => {
  const homeSrc = fs.readFileSync(
    path.join(projectRoot, "src/components/HomepageShell.tsx"),
    "utf8"
  );
  const consultIdx = homeSrc.indexOf("<ConsultSection");
  const footerIdx = homeSrc.indexOf("<Footer");
  assert.equal(consultIdx > 0, true);
  assert.equal(footerIdx > consultIdx, true);

  const footerSrc = fs.readFileSync(
    path.join(projectRoot, "src/components/Footer.tsx"),
    "utf8"
  );
  assert.equal(footerSrc.includes("CustomerReviewsCarousel"), true);
  assert.equal(footerSrc.includes("showReviewsCarousel = true"), true);

  const carouselSrc = fs.readFileSync(
    path.join(projectRoot, "src/components/CustomerReviewsCarousel.tsx"),
    "utf8"
  );
  for (const token of [
    "Real Member Experiences",
    "Loved by Our Customers",
    "Your experience inspires us to make skincare more personal.",
    "Be the first to share your",
    "skinbeauty:reviews-updated",
    "getPrefersReducedMotion",
    "/api/reviews",
  ]) {
    assert.equal(carouselSrc.includes(token), true, `Missing carousel token: ${token}`);
  }
});

test("End-to-end Automatic Reviews workflow: eligibility, auto-publish, duplicate prevention, and CEO deletion", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-sb4u.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_mock_key";
  globalThis.__sb4uRevDb.enabled = true;
  globalThis.__sb4uRevDb.legacyUserReviewsSchema = false;
  globalThis.__sb4uRevDb.userReviews = [];
  globalThis.__sb4uRevDb.userAnalyses = [];
  globalThis.__sb4uRevDb.auditLogs = [];
  globalThis.__sb4uRevDb.profiles = [];

  try {
    // 1. Registered regular user WITHOUT completed skin analysis
    globalThis.__sb4uRevDb.currentAuthUser = {
      id: "user-rev-e2e-1",
      email: "priya.sharma@example.com",
      email_confirmed_at: new Date().toISOString(),
      user_metadata: { full_name: "Priya Sharma" },
    };
    const cust = await storeMod.ensureSupabaseUserRecord({
      id: "user-rev-e2e-1",
      name: "Priya Sharma",
      email: "priya.sharma@example.com",
      emailVerified: true,
      authoritativeAccount: {
        plan: "free",
        basicCredits: 2,
        advancedCredits: 2,
        role: "customer",
        accountStatus: "active",
      },
    });
<<<<<<< HEAD
=======
    globalThis.__sb4uRevDb.profiles.push({
      user_id: cust.id,
      full_name: cust.name,
    });
>>>>>>> cc980c94a4e6b9bdcd6e0c248969072cd97205fb
    globalThis.__sb4uRevCookies[authMod.SESSION_COOKIE_NAME] =
      authMod.createSessionToken(cust.id);

    // 1. Registered user WITHOUT completed skin analysis CAN submit one account review,
    //    cannot submit a duplicate general review, CAN edit their own review, and CANNOT delete reviews
    const generalPostRes = await reviewsApiRoute.POST(
      new Request("http://localhost/api/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          rating: 5,
          reviewText: "Smooth experience even before scanning!",
        }),
      })
    );
    assert.equal(generalPostRes.status, 201);
    const generalPostBody = await generalPostRes.json();
    assert.equal(generalPostBody.review.status, "published");
    assert.equal(generalPostBody.review.authorName, "Priya Sharma");

    // Duplicate account review without analysisId must be blocked (409)
    const generalDupRes = await reviewsApiRoute.POST(
      new Request("http://localhost/api/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          rating: 4,
          reviewText: "Trying to post a second general account review.",
        }),
      })
    );
    assert.equal(generalDupRes.status, 409);
    const generalDupBody = await generalDupRes.json();
    assert.equal(generalDupBody.code, "DUPLICATE_ACCOUNT_REVIEW");

    // Author can edit their own review
    const editRes = await reviewByIdApiRoute.PATCH(
      new Request(`http://localhost/api/reviews/${generalPostBody.review.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          rating: 4,
          reviewText: "Updated review text after using my routine!",
        }),
      }),
      { params: Promise.resolve({ id: generalPostBody.review.id }) }
    );
    assert.equal(editRes.status, 200);
    const editBody = await editRes.json();
    assert.equal(editBody.review.rating, 4);
    assert.equal(
      editBody.review.reviewText,
      "Updated review text after using my routine!"
    );

    // Ordinary user CANNOT delete even their own review (403)
    const ordSelfDeleteRes = await reviewByIdApiRoute.DELETE(
      new Request(`http://localhost/api/reviews/${generalPostBody.review.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: generalPostBody.review.id }) }
    );
    assert.equal(ordSelfDeleteRes.status, 403);

    // Remove the general review from mock store cleanly via CEO for per-analysis assertions below
    globalThis.__sb4uRevDb.userReviews = [];

    // 2. Complete first skin analysis in user_analyses & submit 5-star review
    const analysis1Id = "11111111-1111-4111-8111-111111111111";
    const otherUserAnalysisId = "33333333-3333-4333-8333-333333333333";
    const hairAnalysisId = "44444444-4444-4444-8444-444444444444";
    const failedAnalysisId = "55555555-5555-4555-8555-555555555555";
    globalThis.__sb4uRevDb.userAnalyses.push(
      {
        id: analysis1Id,
        user_id: cust.id,
        analysis_type: "skin",
        focus: "facial-skin",
        tier: "basic",
        status: "completed",
        created_at: new Date().toISOString(),
      },
      {
        id: otherUserAnalysisId,
        user_id: "user-rev-other-99",
        analysis_type: "skin",
        focus: "facial-skin",
        tier: "basic",
        status: "completed",
        created_at: new Date().toISOString(),
      },
      {
        id: hairAnalysisId,
        user_id: cust.id,
        analysis_type: "hair",
        focus: "hair-and-scalp",
        tier: "basic",
        status: "completed",
        created_at: new Date().toISOString(),
      },
      {
        id: failedAnalysisId,
        user_id: cust.id,
        analysis_type: "skin",
        focus: "facial-skin",
        tier: "basic",
        status: "failed",
        created_at: new Date().toISOString(),
      }
    );

    // Other user's analysis, hair analysis, failed analysis, nonexistent UUID, and malformed ID must all fail with 403
    const invalidTargets = [
      otherUserAnalysisId,
      hairAnalysisId,
      failedAnalysisId,
      "99999999-9999-4999-8999-999999999999",
      "not-a-valid-uuid",
    ];
    for (let idx = 0; idx < invalidTargets.length; idx += 1) {
      const badId = invalidTargets[idx];
      const badRes = await reviewsApiRoute.POST(
        new Request("http://localhost/api/reviews", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": `198.51.100.${idx + 1}`,
          },
          body: JSON.stringify({
            analysisId: badId,
            rating: 5,
            reviewText: "Should not be eligible for this account.",
          }),
        })
      );
      assert.equal(badRes.status, 403, `Expected 403 for analysisId=${badId}`);
      const badBody = await badRes.json();
      assert.equal(badBody.code, "ANALYSIS_NOT_ELIGIBLE");
    }

    const post1Res = await reviewsApiRoute.POST(
      new Request("http://localhost/api/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          analysisId: analysis1Id,
          rating: 5,
          reviewText: "Very clear skin insights and helpful morning routine!",
        }),
      })
    );
    assert.equal(post1Res.status, 201);
    const post1Data = await post1Res.json();
    assert.equal(post1Data.review.status, "published");
    assert.equal(post1Data.review.rating, 5);
    assert.equal(post1Data.review.authorName, "Priya Sharma");

    // 3 & 5. Immediately visible on public homepage GET /api/reviews without admin approval
    delete globalThis.__sb4uRevCookies[authMod.SESSION_COOKIE_NAME];
    globalThis.__sb4uRevDb.currentAuthUser = null;
    const publicRes1 = await reviewsApiRoute.GET();
    assert.equal(publicRes1.status, 200);
    const publicData1 = await publicRes1.json();
    assert.equal(publicData1.reviews.length, 1);
    assert.equal(publicData1.reviews[0].rating, 5);
    assert.equal(publicData1.reviews[0].authorName, "Priya Sharma");
    assert.equal(publicData1.averageRating, 5);

    // 4 & 6. Duplicate review for analysis1Id must fail (409), while second skin analysis succeeds with optional feedback
    globalThis.__sb4uRevDb.currentAuthUser = {
      id: cust.id,
      email: cust.email,
      email_confirmed_at: new Date().toISOString(),
      user_metadata: { full_name: cust.name },
    };
    globalThis.__sb4uRevCookies[authMod.SESSION_COOKIE_NAME] =
      authMod.createSessionToken(cust.id);

    const dupRes = await reviewsApiRoute.POST(
      new Request("http://localhost/api/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          analysisId: analysis1Id,
          rating: 4,
          reviewText: "Trying to duplicate review on same analysis.",
        }),
      })
    );
    assert.equal(dupRes.status, 409);

    const analysis2Id = "22222222-2222-4222-8222-222222222222";
    globalThis.__sb4uRevDb.userAnalyses.push({
      id: analysis2Id,
      user_id: cust.id,
      analysis_type: "skin",
      focus: "facial-skin",
      tier: "advanced",
      status: "completed",
      created_at: new Date().toISOString(),
    });
    const post2Res = await reviewsApiRoute.POST(
      new Request("http://localhost/api/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          analysisId: analysis2Id,
          rating: 4,
          reviewText: "", // Optional written feedback
        }),
      })
    );
    assert.equal(post2Res.status, 201);

    // 10. Ordinary user CANNOT access or delete via CEO Review Management API
    const ordGetCeo = await ceoReviewsApiRoute.GET(
      new Request("http://localhost/api/ceo/reviews")
    );
    assert.equal(ordGetCeo.status, 403);
    const ordDelCeo = await ceoReviewsApiRoute.PATCH(
      new Request("http://localhost/api/ceo/reviews", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reviewId: post1Data.review.id,
          action: "delete",
        }),
      })
    );
    assert.equal(ordDelCeo.status, 403);

    // 8 & 9. CEO deletes the first review -> disappears from public homepage & logs audit record
    globalThis.__sb4uRevDb.currentAuthUser = {
      id: "ceo-reviewer-admin",
      email: founderMod.CEO_EMAIL,
      email_confirmed_at: new Date().toISOString(),
      user_metadata: { full_name: "Subhranshu Sekhar" },
    };
    const ceoUser = await storeMod.ensureSupabaseUserRecord({
      id: "ceo-reviewer-admin",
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
    globalThis.__sb4uRevCookies[authMod.SESSION_COOKIE_NAME] =
      authMod.createSessionToken(ceoUser.id);

    const ceoListRes = await ceoReviewsApiRoute.GET(
      new Request("http://localhost/api/ceo/reviews")
    );
    assert.equal(ceoListRes.status, 200);
    const ceoListData = await ceoListRes.json();
    assert.equal(ceoListData.reviews.length, 2);

    const ceoDeleteRes = await ceoReviewsApiRoute.PATCH(
      new Request("http://localhost/api/ceo/reviews", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reviewId: post1Data.review.id,
          action: "delete",
          reason: "Spam test cleanup",
        }),
      })
    );
    assert.equal(ceoDeleteRes.status, 200);
    assert.equal(globalThis.__sb4uRevDb.auditLogs.length, 1);
    assert.equal(globalThis.__sb4uRevDb.auditLogs[0].action_type, "review_deleted");

    // Verify deleted review is gone publicly while second review stays published
    const publicRes2 = await reviewsApiRoute.GET();
    const publicData2 = await publicRes2.json();
    assert.equal(publicRes2.status ?? 200, 200);
    assert.equal(publicData2.reviews.length, 1);
    assert.equal(publicData2.reviews[0].rating, 4);

    // Live 20261225191048 user_reviews schema compatibility (user_analyses exists, user_reviews lacks analysis_id/deleted_at & requires status='approved')
    globalThis.__sb4uRevDb.legacyUserReviewsSchema = true;
    globalThis.__sb4uRevDb.userReviews = [];
    globalThis.__sb4uRevDb.currentAuthUser = {
      id: "user-rev-legacy-1",
      email: "aarav.mehta@example.com",
      email_confirmed_at: new Date().toISOString(),
      user_metadata: { full_name: "Aarav Mehta" },
    };
    const legacyCust = await storeMod.ensureSupabaseUserRecord({
      id: "user-rev-legacy-1",
      name: "Aarav Mehta",
      email: "aarav.mehta@example.com",
      emailVerified: true,
      authoritativeAccount: {
        plan: "free",
        basicCredits: 2,
        advancedCredits: 2,
        role: "customer",
        accountStatus: "active",
      },
    });
    const legacyAnalysisId = "66666666-6666-4666-8666-666666666666";
    const legacyAnalysis2Id = "77777777-7777-4777-8777-777777777777";
    globalThis.__sb4uRevDb.userAnalyses.push(
      {
        id: legacyAnalysisId,
        user_id: legacyCust.id,
        analysis_type: "skin",
        focus: "facial-skin",
        tier: "basic",
        status: "completed",
        created_at: new Date().toISOString(),
      },
      {
        id: legacyAnalysis2Id,
        user_id: legacyCust.id,
        analysis_type: "skin",
        focus: "facial-skin",
        tier: "advanced",
        status: "completed",
        created_at: new Date().toISOString(),
      }
    );
    globalThis.__sb4uRevCookies[authMod.SESSION_COOKIE_NAME] =
      authMod.createSessionToken(legacyCust.id);

    const legacyAnalysisPostRes = await reviewsApiRoute.POST(
      new Request("http://localhost/api/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          analysisId: legacyAnalysisId,
          rating: 5,
          reviewText: "Tested against legacy 20261225191048 user_reviews schema.",
        }),
      })
    );
    assert.equal(legacyAnalysisPostRes.status, 201);
    const legacyPostData = await legacyAnalysisPostRes.json();
    assert.equal(legacyPostData.review.status, "published");
    assert.equal(legacyPostData.review.rating, 5);

    const legacyDupRes = await reviewsApiRoute.POST(
      new Request("http://localhost/api/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          analysisId: legacyAnalysis2Id,
          rating: 4,
          reviewText: "Second review under 1-per-user legacy unique constraint.",
        }),
      })
    );
    assert.equal(legacyDupRes.status, 409);
    const legacyDupData = await legacyDupRes.json();
    assert.equal(legacyDupData.code, "DUPLICATE_ACCOUNT_REVIEW");

    delete globalThis.__sb4uRevCookies[authMod.SESSION_COOKIE_NAME];
    globalThis.__sb4uRevDb.currentAuthUser = null;
    const legacyPublicRes = await reviewsApiRoute.GET();
    assert.equal(legacyPublicRes.status, 200);
    const legacyPublicData = await legacyPublicRes.json();
    assert.equal(legacyPublicData.reviews.length, 1);

    // Complete user_reviews migration verification
    const completeSql = fs.readFileSync(
      path.join(projectRoot, "supabase/migrations/20261226_user_reviews_complete.sql"),
      "utf8"
    );
    for (const token of [
      "CREATE TABLE IF NOT EXISTS public.user_reviews",
      "uq_user_reviews_user_general_active",
      "uq_user_reviews_user_analysis_active",
      "CREATE POLICY \"CEO deletes reviews\"",
      "public.is_skinbeauty_ceo()",
      "ceo_delete_review(",
      "GRANT SELECT (",
    ]) {
      assert.equal(completeSql.includes(token), true, `Missing complete migration token: ${token}`);
    }
  } finally {
    globalThis.__sb4uRevDb.legacyUserReviewsSchema = false;
    globalThis.__sb4uRevDb.enabled = false;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  }
});

test("Public reviews avoid 42501 permission denied even when Supabase anon role lacks user_id/moderated_at grants and analysis_id column", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-sb4u.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_mock_key";
  globalThis.__sb4uRevDb.enabled = true;
  globalThis.__sb4uRevDb.strictAnonColumnGrants = true;
  globalThis.__sb4uRevDb.missingUpgradeCols = true;
  globalThis.__sb4uRevDb.currentAuthUser = null;
  globalThis.__sb4uRevDb.userReviews = [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      user_id: "owner-1",
      author_name: "Ananya Verma",
      is_verified_user: true,
      rating: 5,
      review_text: "Approved public feedback visible cleanly to visitors.",
      status: "approved",
      created_at: "2026-12-25T10:00:00.000Z",
      updated_at: "2026-12-25T10:00:00.000Z",
    },
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
      user_id: "owner-2",
      author_name: "Hidden Pending",
      is_verified_user: false,
      rating: 2,
      review_text: "Pending review should never leak to anonymous visitors.",
      status: "pending",
      created_at: "2026-12-25T11:00:00.000Z",
      updated_at: "2026-12-25T11:00:00.000Z",
    },
  ];

  try {
    delete globalThis.__sb4uRevCookies[authMod.SESSION_COOKIE_NAME];
    const res = await reviewsApiRoute.GET();
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.tableReady, true);
    assert.equal(body.reviews.length, 1);
    assert.equal(body.reviews[0].authorName, "Ananya Verma");
    assert.equal("user_id" in body.reviews[0], false);
  } finally {
    globalThis.__sb4uRevDb.strictAnonColumnGrants = false;
    globalThis.__sb4uRevDb.missingUpgradeCols = false;
    globalThis.__sb4uRevDb.enabled = false;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  }
});
