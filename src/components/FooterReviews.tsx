"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { PublicReview, ReviewsOverview } from "@/lib/reviews";

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={`h-4 w-4 transition-colors ${
        filled ? "text-accent fill-current" : "text-on-dark-surface/25"
      }`}
    >
      <path
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.4"
        d="M10 1.8l2.45 4.97 5.48.8-3.96 3.86.93 5.46L10 14.32l-4.9 2.57.93-5.46-3.96-3.86 5.48-.8L10 1.8z"
      />
    </svg>
  );
}

function formatReviewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function wasEdited(review: PublicReview): boolean {
  const c = new Date(review.createdAt).getTime();
  const u = new Date(review.updatedAt).getTime();
  if (Number.isNaN(c) || Number.isNaN(u)) return false;
  return u - c > 2000;
}

export function FooterReviews() {
  const [overview, setOverview] = useState<ReviewsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [composerOpen, setComposerOpen] = useState(false);

  const [rating, setRating] = useState<number>(5);
  const [reviewText, setReviewText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState("");
  const [feedbackSuccess, setFeedbackSuccess] = useState("");

  const loadReviews = useCallback(async () => {
    try {
      const res = await fetch("/api/reviews", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as ReviewsOverview;
      setOverview(data);
      if (data.myReview) {
        setRating(data.myReview.rating);
        setReviewText(data.myReview.reviewText ?? "");
      }
    } catch {
      // Non-fatal footer fetch error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/reviews", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ReviewsOverview | null) => {
        if (!active || !data) return;
        setOverview(data);
        if (data.myReview) {
          setRating(data.myReview.rating);
          setReviewText(data.myReview.reviewText ?? "");
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOpenComposer = () => {
    setFeedbackError("");
    setFeedbackSuccess("");
    if (overview?.myReview) {
      setRating(overview.myReview.rating);
      setReviewText(overview.myReview.reviewText ?? "");
    }
    setComposerOpen((prev) => !prev);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFeedbackError("");
    setFeedbackSuccess("");

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      setFeedbackError("Please choose a rating between 1 and 5 stars.");
      return;
    }

    const trimmed = reviewText.trim();
    if (trimmed.length > 1500) {
      setFeedbackError("Review comment must be 1500 characters or fewer.");
      return;
    }

    setSubmitting(true);
    try {
      const method = overview?.myReview ? "PUT" : "POST";
      const res = await fetch("/api/reviews", {
        method,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating,
          reviewText: trimmed.length > 0 ? trimmed : null,
        }),
      });

      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        action?: "created" | "updated";
      };

      if (!res.ok) {
        setFeedbackError(body.error || "Unable to save your review right now.");
        return;
      }

      setFeedbackSuccess(
        body.action === "updated"
          ? "Your review has been updated."
          : "Thank you — your review is now live."
      );
      setComposerOpen(false);
      await loadReviews();
    } catch {
      setFeedbackError("Network error while saving your review.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCeoDelete = async (reviewId: string) => {
    if (!overview?.viewer.isCeo || deletingId) return;
    setFeedbackError("");
    setFeedbackSuccess("");
    setDeletingId(reviewId);
    try {
      const res = await fetch(`/api/reviews/${encodeURIComponent(reviewId)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setFeedbackError(body.error || "Unable to delete review.");
        return;
      }
      setFeedbackSuccess("Review deleted.");
      await loadReviews();
    } catch {
      setFeedbackError("Network error while deleting review.");
    } finally {
      setDeletingId(null);
    }
  };

  const reviews = overview?.reviews ?? [];
  const viewer = overview?.viewer;
  const myReview = overview?.myReview ?? null;

  return (
    <section
      id="footer-reviews"
      aria-label="Member Reviews"
      className="pt-8 border-t border-on-dark-surface/15 flex flex-col gap-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-accent">
            Verified Community Voices
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="font-display text-headline-sm text-on-dark-surface">
              Skinbeauty4u Reviews
            </h3>
            {overview && overview.totalCount > 0 && overview.averageRating !== null && (
              <div className="inline-flex items-center gap-2 rounded-full border border-accent/35 bg-on-dark-surface/[0.04] px-3 py-1">
                <StarIcon filled />
                <span className="font-body text-[13px] font-medium text-on-dark-surface tabular-nums">
                  {overview.averageRating.toFixed(1)} / 5
                </span>
                <span className="font-label text-mono-xs text-on-dark-surface/65">
                  ({overview.totalCount} {overview.totalCount === 1 ? "review" : "reviews"})
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {viewer?.authenticated ? (
            <button
              type="button"
              onClick={handleOpenComposer}
              className="cursor-pointer rounded-full border border-accent/60 bg-on-dark-surface/[0.05] px-4 py-2 font-body text-[13px] font-medium text-on-dark-surface transition-colors hover:border-accent hover:bg-accent/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {composerOpen
                ? "Close Review Form"
                : myReview
                  ? "Edit Your Review"
                  : "Write a Review"}
            </button>
          ) : (
            <Link
              href="/signin?next=%2F%23footer-reviews"
              className="rounded-full border border-on-dark-surface/25 px-4 py-2 font-body text-[13px] text-on-dark-surface/85 transition-colors hover:border-accent hover:text-on-dark-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Sign In to Leave a Review
            </Link>
          )}
        </div>
      </div>

      {feedbackError && (
        <p
          role="alert"
          className="rounded-xl border border-[#C67B7B]/45 bg-[#8E2A2A]/20 px-4 py-2.5 font-body text-[13px] text-[#F7D7D7]"
        >
          {feedbackError}
        </p>
      )}

      {feedbackSuccess && !feedbackError && (
        <p
          role="status"
          className="rounded-xl border border-accent/40 bg-accent/10 px-4 py-2.5 font-body text-[13px] text-on-dark-surface"
        >
          {feedbackSuccess}
        </p>
      )}

      {composerOpen && viewer?.authenticated && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-2xl border border-on-dark-surface/15 bg-on-dark-surface/[0.04] p-5 flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-body text-[13.5px] font-medium text-on-dark-surface">
              {myReview ? "Update your Skinbeauty4u review" : "Share your Skinbeauty4u experience"}
            </span>
            <div className="flex items-center gap-1.5" role="group" aria-label="Star rating">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setRating(value)}
                  aria-label={`${value} star${value === 1 ? "" : "s"}`}
                  aria-pressed={rating === value}
                  className="cursor-pointer rounded-md p-1 transition-transform hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <StarIcon filled={value <= rating} />
                </button>
              ))}
              <span className="ml-2 font-label text-mono-xs text-accent tabular-nums">
                {rating}/5
              </span>
            </div>
          </div>

          <textarea
            rows={3}
            maxLength={1500}
            value={reviewText}
            onChange={(e) => setReviewText(e.target.value)}
            placeholder="Write an optional review comment about your experience (no AI analysis required)..."
            aria-label="Optional review comment"
            className="w-full rounded-xl border border-on-dark-surface/20 bg-dark-surface/75 px-3.5 py-2.5 font-body text-[13.5px] text-on-dark-surface placeholder:text-on-dark-surface/45 focus:border-accent focus:outline-none resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-label text-mono-xs text-on-dark-surface/55">
              One review per account · Optional comment ({reviewText.trim().length}/1500)
            </span>
            <button
              type="submit"
              disabled={submitting}
              className="cursor-pointer rounded-full bg-accent text-dark-surface px-5 py-2 font-body text-[13px] font-medium transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {submitting
                ? "Saving..."
                : myReview
                  ? "Save Review Changes"
                  : "Publish Review"}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="font-body text-[13px] text-on-dark-surface/60">
          Loading community reviews...
        </p>
      ) : reviews.length === 0 ? (
        <p className="font-body text-[13.5px] text-on-dark-surface/65">
          Be the first verified member to leave a rating or review for Skinbeauty4u.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reviews.slice(0, 6).map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-on-dark-surface/15 bg-on-dark-surface/[0.03] p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-0.5" aria-label={`Rated ${item.rating} out of 5`}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <StarIcon key={star} filled={star <= item.rating} />
                    ))}
                  </div>
                  <span className="font-label text-[10.5px] text-on-dark-surface/55">
                    {formatReviewDate(item.updatedAt || item.createdAt)}
                    {wasEdited(item) ? " · Edited" : ""}
                  </span>
                </div>

                {item.reviewText && (
                  <p className="font-body text-[13px] leading-relaxed text-on-dark-surface/85 line-clamp-4">
                    &ldquo;{item.reviewText}&rdquo;
                  </p>
                )}
              </div>

              <div className="pt-2 border-t border-on-dark-surface/10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-body text-[12.5px] font-medium text-on-dark-surface truncate">
                    {item.authorName}
                  </span>
                  {item.isVerifiedUser && (
                    <span className="font-label text-[9.5px] uppercase tracking-[0.08em] text-accent">
                      Verified
                    </span>
                  )}
                  {item.isOwner && (
                    <span className="font-label text-[9.5px] uppercase tracking-[0.08em] text-on-dark-surface/60">
                      You
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.isOwner && (
                    <button
                      type="button"
                      onClick={() => {
                        setRating(item.rating);
                        setReviewText(item.reviewText ?? "");
                        setFeedbackError("");
                        setFeedbackSuccess("");
                        setComposerOpen(true);
                      }}
                      className="cursor-pointer font-label text-[10.5px] uppercase tracking-[0.08em] text-accent hover:underline"
                    >
                      Edit
                    </button>
                  )}
                  {viewer?.isCeo && (
                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      onClick={() => void handleCeoDelete(item.id)}
                      className="cursor-pointer font-label text-[10.5px] uppercase tracking-[0.08em] text-[#E8A5A5] hover:underline disabled:opacity-50"
                    >
                      {deletingId === item.id ? "Deleting..." : "Delete"}
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
