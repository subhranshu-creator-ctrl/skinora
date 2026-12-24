import assert from "node:assert/strict";
import os from "node:os";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { registerHooks } from "node:module";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();
const tmpInvDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb4u-rev-inv-"));
process.env.SKINBEAUTY_DATA_DIR = tmpInvDir;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase/server") {
      return {
        url: "data:text/javascript,export async function createClient(){return null;}",
        shortCircuit: true,
      };
    }
    if (specifier === "next/headers") {
      return {
        url: "data:text/javascript,export async function cookies(){return {get:()=>undefined};}",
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
const { createFreePlanUser } = await import("../src/lib/serverStore.ts");
const { sanitizeNextPath, buildSignInRedirectHref } = await import(
  "../src/lib/safeRedirect.ts"
);

test("Review validation enforces 1-5 integer stars and 10-1500 char text", () => {
  const valid = validateReviewSubmissionInput({
    rating: 5,
    reviewText: "Really appreciated how clear the skincare guidance was.",
  });
  assert.equal(valid.rating, 5);
  assert.equal(
    valid.reviewText,
    "Really appreciated how clear the skincare guidance was."
  );

  for (const badRating of [0, 6, 3.5, "abc", null]) {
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
    () => validateReviewSubmissionInput({ rating: 4, reviewText: "Too short" }),
    (err) => err instanceof ReviewServiceError && err.code === "REVIEW_TOO_SHORT"
  );
});

test("Aggregate rating computes accurately from approved reviews only without fake seeds", () => {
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

test("Supabase user_reviews migration defines required columns, RLS policies, and admin gate", () => {
  const sql = fs.readFileSync(
    path.join(projectRoot, "supabase/migrations/20261224_user_reviews.sql"),
    "utf8"
  );
  for (const token of [
    "CREATE TABLE IF NOT EXISTS public.user_reviews",
    "user_id UUID NOT NULL REFERENCES auth.users(id)",
    "rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5)",
    "review_text TEXT NOT NULL",
    "status TEXT NOT NULL DEFAULT 'pending'",
    "created_at TIMESTAMPTZ NOT NULL",
    "updated_at TIMESTAMPTZ NOT NULL",
    "ENABLE ROW LEVEL SECURITY",
    "USING (status = 'approved')",
    "public.is_skinbeauty_admin()",
  ]) {
    assert.equal(sql.includes(token), true, `Missing SQL clause: ${token}`);
  }

  const invSql = fs.readFileSync(
    path.join(projectRoot, "supabase/migrations/20261224_review_invitations.sql"),
    "utf8"
  );
  assert.equal(invSql.includes("CREATE TABLE IF NOT EXISTS public.review_invitations"), true);
  assert.equal(invSql.includes("ENABLE ROW LEVEL SECURITY"), true);
});

test("Dashboard review invitation lifecycle is idempotent, respects Maybe Later & submitted state, and footer holds /reviews link", async () => {
  // 1. Verify no floating review button on layout & footer links to /reviews
  const layoutSrc = fs.readFileSync(path.join(projectRoot, "src/app/layout.tsx"), "utf8");
  assert.equal(layoutSrc.includes("FloatingReviewsButton"), false);
  assert.equal(
    fs.existsSync(path.join(projectRoot, "src/components/FloatingReviewsButton.tsx")),
    false
  );
  const footerSrc = fs.readFileSync(path.join(projectRoot, "src/components/Footer.tsx"), "utf8");
  assert.equal(footerSrc.includes('href="/reviews"'), true);

  // 2. Fresh user with no analysis has status "none"
  const u1 = await createFreePlanUser({
    name: "Fresh Member",
    email: `fresh_${Date.now()}@example.com`,
    passwordHash: "hash",
  });
  const initialState = await resolveDashboardReviewState(u1.id, false);
  assert.equal(initialState.status, "none");

  // 3. Successful analysis triggers "pending" idempotently (subsequent triggers do not duplicate or reset)
  const firstTrigger = await triggerReviewInvitationOnAnalysisSuccess(u1.id, "analysis-001");
  assert.equal(firstTrigger, "pending");
  const repeatTrigger = await triggerReviewInvitationOnAnalysisSuccess(u1.id, "analysis-002");
  assert.equal(repeatTrigger, "pending");

  const afterAnalysisState = await resolveDashboardReviewState(u1.id, true);
  assert.equal(afterAnalysisState.status, "pending");
  assert.equal(afterAnalysisState.triggeredByAnalysisId, "analysis-001");

  // 4. Maybe Later dismisses cleanly and subsequent analyses do not keep popping up
  await dismissReviewInvitationForUser(u1.id);
  const afterDismiss = await resolveDashboardReviewState(u1.id, true);
  assert.equal(afterDismiss.status, "dismissed");
  const triggerAfterDismiss = await triggerReviewInvitationOnAnalysisSuccess(u1.id, "analysis-003");
  assert.equal(triggerAfterDismiss, "dismissed");

  // 5. Submitted review stays submitted permanently across refreshes & further scans
  await markReviewInvitationSubmittedForUser(u1.id);
  const afterSubmit = await resolveDashboardReviewState(u1.id, true);
  assert.equal(afterSubmit.status, "submitted");
  await dismissReviewInvitationForUser(u1.id); // Must not downgrade submitted -> dismissed
  const afterLaterDismissAttempt = await resolveDashboardReviewState(u1.id, true);
  assert.equal(afterLaterDismissAttempt.status, "submitted");

  // Clean unused import warning prevention check
  await fsp.access(tmpInvDir);
});

test("Instant-publish SQL migration sets approved default and RLS policies", () => {
  const instantSql = fs.readFileSync(
    path.join(projectRoot, "supabase/migrations/20261224_reviews_instant_publish.sql"),
    "utf8"
  );
  for (const token of [
    "ALTER COLUMN status SET DEFAULT 'approved'",
    "NEW.status := 'approved'",
    'CREATE POLICY "Authenticated users insert approved reviews"',
    "AND status = 'approved'",
  ]) {
    assert.equal(
      instantSql.includes(token),
      true,
      `Missing instant-publish SQL clause: ${token}`
    );
  }
});

test("Sliding footer reviews carousel renders below Consultancy Form without fake data", () => {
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
  assert.equal(footerSrc.includes("https://www.instagram.com/care.skinbeauty4u/"), true);
  assert.equal(footerSrc.includes("@care.skinbeauty4u"), true);

  const carouselSrc = fs.readFileSync(
    path.join(projectRoot, "src/components/CustomerReviewsCarousel.tsx"),
    "utf8"
  );
  for (const token of [
    "Loved by Our Customers",
    "Your experience inspires us to make skincare more personal.",
    "Be the first to share your",
    "skinbeauty:reviews-updated",
    "getPrefersReducedMotion",
    "Previous customer reviews",
    "Next customer reviews",
    "onTouchStart",
    "onTouchEnd",
    "/api/reviews",
  ]) {
    assert.equal(carouselSrc.includes(token), true, `Missing carousel token: ${token}`);
  }
  assert.equal(carouselSrc.includes("Visit Customer Reviews"), false);
  assert.equal(carouselSrc.includes("Customer stories are on their way"), false);

  const serviceSrc = fs.readFileSync(
    path.join(projectRoot, "src/lib/reviews/service.ts"),
    "utf8"
  );
  assert.equal(serviceSrc.includes("createPublishedReviewForUser"), true);
});
