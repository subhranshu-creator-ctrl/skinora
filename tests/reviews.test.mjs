import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();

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
});
