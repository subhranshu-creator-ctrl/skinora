import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  deleteReviewAsCeo,
  listReviewsOverview,
  ReviewServiceError,
  upsertReviewForAuthenticatedUser,
  validateReviewInput,
} from "@/lib/reviews";

test("1. Validation allows rating 1-5 with optional reviewText and rejects invalid values", () => {
  assert.deepEqual(validateReviewInput({ rating: 5 }), {
    rating: 5,
    reviewText: null,
  });
  assert.deepEqual(validateReviewInput({ rating: 4, reviewText: "   " }), {
    rating: 4,
    reviewText: null,
  });
  assert.deepEqual(validateReviewInput({ rating: 3, reviewText: "  Clean experience  " }), {
    rating: 3,
    reviewText: "Clean experience",
  });

  assert.throws(() => validateReviewInput({ rating: 0 }), ReviewServiceError);
  assert.throws(() => validateReviewInput({ rating: 6 }), ReviewServiceError);
  assert.throws(() => validateReviewInput({ rating: 4.5 }), ReviewServiceError);
  assert.throws(
    () => validateReviewInput({ rating: 5, reviewText: "a".repeat(1501) }),
    ReviewServiceError
  );
});

test("2. Reviews submit without AI analysis, edit without duplicates, display publicly, and enforce CEO-only delete", async () => {
  const origCwd = process.cwd();
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const prevCeo = process.env.CEO_EMAIL;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  process.env.CEO_EMAIL = "ceo.verified@skinbeauty4u.test";

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "skinbeauty-reviews-"));
  process.chdir(tempDir);

  try {
    const member = {
      id: "member-no-scan-1",
      email: "member1@example.com",
      name: "Aarav Sharma",
      emailVerified: true,
    };
    const otherMember = {
      id: "member-2",
      email: "member2@example.com",
      name: "Meera Nair",
      emailVerified: true,
    };
    const ceo = {
      id: "ceo-user-1",
      email: "ceo.verified@skinbeauty4u.test",
      name: "Subhranshu Sekhar",
      emailVerified: true,
    };

    // Unauthenticated user cannot submit
    await assert.rejects(
      () => upsertReviewForAuthenticatedUser({ rating: 5, reviewText: "Guest", fallbackUser: null }),
      (err: unknown) => err instanceof ReviewServiceError && err.status === 401
    );

    // Authenticated member submits rating-only review without completing any AI scan
    const created = await upsertReviewForAuthenticatedUser({
      rating: 5,
      fallbackUser: member,
    });
    assert.equal(created.action, "created");
    assert.equal(created.review.rating, 5);
    assert.equal(created.review.reviewText, null);

    // Authenticated member edits their own review -> updates existing row (no duplicate)
    const edited = await upsertReviewForAuthenticatedUser({
      rating: 4,
      reviewText: "Calm UI and helpful skin guidance.",
      fallbackUser: member,
    });
    assert.equal(edited.action, "updated");
    assert.equal(edited.review.id, created.review.id);
    assert.equal(edited.review.rating, 4);
    assert.equal(edited.review.reviewText, "Calm UI and helpful skin guidance.");

    // Second user adds a review
    await upsertReviewForAuthenticatedUser({
      rating: 5,
      reviewText: "Smooth experience!",
      fallbackUser: otherMember,
    });

    // Public footer listing returns both reviews & accurate average (4 + 5) / 2 = 4.5
    const publicOverview = await listReviewsOverview(null);
    assert.equal(publicOverview.totalCount, 2);
    assert.equal(publicOverview.averageRating, 4.5);
    assert.equal(publicOverview.viewer.isCeo, false);

    // Ordinary user (even review owner) CANNOT delete reviews
    await assert.rejects(
      () => deleteReviewAsCeo({ reviewId: created.review.id, fallbackUser: member }),
      (err: unknown) => err instanceof ReviewServiceError && err.status === 403
    );

    // CEO account sees isCeo=true and CAN delete any review
    const ceoOverview = await listReviewsOverview(ceo);
    assert.equal(ceoOverview.viewer.isCeo, true);
    const deleted = await deleteReviewAsCeo({
      reviewId: created.review.id,
      fallbackUser: ceo,
    });
    assert.equal(deleted.deletedId, created.review.id);

    const afterDelete = await listReviewsOverview(null);
    assert.equal(afterDelete.totalCount, 1);
    assert.equal(afterDelete.averageRating, 5);
  } finally {
    process.chdir(origCwd);
    await fs.rm(tempDir, { recursive: true, force: true });
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevKey;
    if (prevCeo === undefined) delete process.env.CEO_EMAIL;
    else process.env.CEO_EMAIL = prevCeo;
  }
});
