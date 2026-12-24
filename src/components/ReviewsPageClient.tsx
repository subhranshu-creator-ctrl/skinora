"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlbaModal } from "@/components/AlbaModal";
import { Footer } from "@/components/Footer";
import { LandingNavbar } from "@/components/LandingNavbar";
import type { AlbaDialogState } from "@/data/alba";
import type {
  OwnReviewItem,
  PublicReviewItem,
  PublicReviewsPayload,
} from "@/lib/reviews/service";
import { buildSignInRedirectHref } from "@/lib/safeRedirect";

interface ReviewsPageClientProps {
  initialData: PublicReviewsPayload;
  isAuthenticated: boolean;
  viewerName: string | null;
}

function StarIcon({
  filled,
  className = "h-4 w-4",
}: {
  filled: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={filled ? "1.2" : "1.6"}
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2.75l2.74 5.55 6.13.89-4.43 4.32 1.05 6.1L12 16.73 6.51 19.61l1.05-6.1-4.43-4.32 6.13-.89L12 2.75z" />
    </svg>
  );
}

function StarRow({
  rating,
  sizeClass = "h-4 w-4",
}: {
  rating: number;
  sizeClass?: string;
}) {
  const rounded = Math.round(rating);
  return (
    <span
      className="inline-flex items-center gap-0.5 text-[#B69A69]"
      aria-label={`${rating} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <StarIcon key={star} filled={star <= rounded} className={sizeClass} />
      ))}
    </span>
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

export function ReviewsPageClient({
  initialData,
  isAuthenticated,
  viewerName,
}: ReviewsPageClientProps) {
  const router = useRouter();
  const [dialog, setDialog] = useState<AlbaDialogState>(null);

  const [reviews, setReviews] = useState<PublicReviewItem[]>(initialData.reviews);
  const [myReviews, setMyReviews] = useState<OwnReviewItem[]>(
    initialData.myReviews
  );
  const [averageRating, setAverageRating] = useState<number | null>(
    initialData.averageRating
  );
  const [totalApproved, setTotalApproved] = useState<number>(
    initialData.totalApprovedReviews
  );
  const [tableReady, setTableReady] = useState<boolean>(initialData.tableReady);
  const [noticeBanner, setNoticeBanner] = useState<string>(
    initialData.notice || ""
  );

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [ratingInput, setRatingInput] = useState<number>(5);
  const [reviewTextInput, setReviewTextInput] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");

  const refreshReviews = async () => {
    try {
      const res = await fetch("/api/reviews", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as PublicReviewsPayload;
      setReviews(data.reviews || []);
      setMyReviews(data.myReviews || []);
      setAverageRating(data.averageRating ?? null);
      setTotalApproved(data.totalApprovedReviews ?? 0);
      setTableReady(Boolean(data.tableReady));
      setNoticeBanner(data.notice || "");
    } catch {
      // Keep current view cleanly
    }
  };

  const handleWriteReviewClick = () => {
    if (!isAuthenticated) {
      router.push(buildSignInRedirectHref("/reviews"));
      return;
    }
    setEditingId(null);
    setRatingInput(5);
    setReviewTextInput("");
    setFormError("");
    setFormSuccess("");
    setComposerOpen((prev) => !prev);
  };

  const handleStartEdit = (item: OwnReviewItem) => {
    setEditingId(item.id);
    setRatingInput(item.rating);
    setReviewTextInput(item.reviewText);
    setFormError("");
    setFormSuccess("");
    setComposerOpen(true);
  };

  const handleSubmitReview = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (!isAuthenticated) {
      router.push(buildSignInRedirectHref("/reviews"));
      return;
    }
    setFormError("");
    setFormSuccess("");

    const trimmed = reviewTextInput.trim();
    if (trimmed.length < 10) {
      setFormError("Please write at least 10 characters sharing your experience.");
      return;
    }
    if (ratingInput < 1 || ratingInput > 5) {
      setFormError("Please choose a star rating from 1 to 5.");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = editingId
        ? `/api/reviews/${encodeURIComponent(editingId)}`
        : "/api/reviews";
      const res = await fetch(endpoint, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          rating: ratingInput,
          reviewText: trimmed,
        }),
      });

      if (res.status === 401) {
        router.push(buildSignInRedirectHref("/reviews"));
        return;
      }

      const data = (await res.json()) as {
        error?: string;
        message?: string;
      };

      if (!res.ok) {
        setFormError(
          data.error || "Unable to submit your review right now. Please try again."
        );
        return;
      }

      setFormSuccess(
        data.message ||
          "Thank you! Your review is now published."
      );
      setReviewTextInput("");
      setEditingId(null);
      setComposerOpen(false);
      await refreshReviews();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("skinbeauty:reviews-updated"));
      }
    } catch {
      setFormError("Network error while saving your review. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteOwnReview = async (id: string) => {
    setFormError("");
    setFormSuccess("");
    setDeletingId(id);
    try {
      const res = await fetch(`/api/reviews/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (res.status === 401) {
        router.push(buildSignInRedirectHref("/reviews"));
        return;
      }
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setFormError(data.error || "Unable to remove your review right now.");
        return;
      }
      if (editingId === id) {
        setEditingId(null);
        setComposerOpen(false);
      }
      setFormSuccess(data.message || "Your review was removed.");
      await refreshReviews();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("skinbeauty:reviews-updated"));
      }
    } catch {
      setFormError("Network error while removing your review.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F2] text-[#27211C]">
      <LandingNavbar />

      <main className="flex-1 w-full">
        <div className="w-full max-w-[1160px] mx-auto px-6 sm:px-10 py-14 sm:py-20 flex flex-col gap-10">
          {/* HERO HEADER & AGGREGATE RATING */}
          <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#C5A477]/45">
            <div className="flex flex-col gap-3 max-w-[640px]">
              <span className="font-label text-[11px] uppercase tracking-[0.2em] text-[#7A6448]">
                Customer Voices ·{" "}
                <em className="font-display italic normal-case text-[14px] tracking-normal text-[#27211C]">
                  Skinbeauty4u
                </em>
              </span>
              <h1 className="font-display text-[36px] sm:text-[46px] lg:text-[52px] leading-[1.08] tracking-[-0.01em] text-[#27211C]">
                Your Experience Matters to Us
              </h1>
              <p className="font-body text-[15.5px] sm:text-[16.5px] text-[#5D584F] leading-relaxed">
                Share your experience with{" "}
                <em className="font-display italic text-[1.08em] text-[#27211C]">
                  Skinbeauty4u
                </em>{" "}
                and help us improve.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="rounded-2xl border border-[#C5A477]/65 bg-[#FFFFFF] px-5 py-3.5 shadow-[0_12px_30px_-14px_rgba(145,121,88,0.2)] flex items-center gap-4">
                <div className="flex flex-col">
                  <span className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                    Overall Rating
                  </span>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="font-display text-[26px] leading-none font-medium text-[#27211C]">
                      {averageRating !== null ? averageRating.toFixed(1) : "—"}
                    </span>
                    <StarRow
                      rating={averageRating ?? 0}
                      sizeClass="h-4 w-4"
                    />
                  </div>
                </div>
                <div className="h-9 w-px bg-[#E5DEC9]" aria-hidden="true" />
                <div className="flex flex-col">
                  <span className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                    Approved Reviews
                  </span>
                  <span className="mt-1 font-display text-[26px] leading-none font-medium text-[#27211C]">
                    {totalApproved}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleWriteReviewClick}
                className="btn-3d-tactile cursor-pointer inline-flex items-center justify-center gap-2 rounded-full bg-[#27211C] text-[#FAF8F2] border border-[#C5A477]/60 px-6 py-3.5 font-label text-[11.5px] uppercase tracking-[0.12em] font-medium hover:bg-[#3A312A] transition-colors whitespace-nowrap"
              >
                <StarIcon filled className="h-3.5 w-3.5 text-[#D8C2A0]" />
                <span>
                  {isAuthenticated
                    ? composerOpen && !editingId
                      ? "Close Review Form"
                      : "Write a Review"
                    : "Write a Review"}
                </span>
              </button>
            </div>
          </header>

          {noticeBanner && !tableReady && (
            <div
              role="status"
              className="rounded-2xl border border-[#C5A477]/60 bg-[#FBF9F3] px-5 py-4 font-body text-[14px] text-[#5D584F]"
            >
              {noticeBanner}
            </div>
          )}

          {formSuccess && (
            <div
              role="status"
              className="rounded-2xl border border-[#2C6B4F]/35 bg-[#EEF5F1] px-5 py-3.5 font-body text-[14px] text-[#0F3D2E]"
            >
              {formSuccess}
            </div>
          )}

          {formError && !composerOpen && (
            <div
              role="alert"
              className="rounded-2xl border border-[#8E2A2A]/35 bg-[#FDF3F2] px-5 py-3.5 font-body text-[14px] text-[#8E2A2A]"
            >
              {formError}
            </div>
          )}

          {/* AUTHENTICATED REVIEW COMPOSER */}
          {isAuthenticated && composerOpen && (
            <section
              aria-label={editingId ? "Edit your review" : "Write a review"}
              className="rounded-2xl border border-[#C5A477]/75 bg-[#FFFFFF] p-6 sm:p-8 shadow-[0_18px_42px_-16px_rgba(39,33,28,0.14)] flex flex-col gap-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFECE4]">
                <div>
                  <span className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                    Signed in as {viewerName || "Member"}
                  </span>
                  <h2 className="font-display text-[26px] text-[#27211C] mt-0.5">
                    {editingId ? "Update Your Review" : "Share Your Experience"}
                  </h2>
                </div>
                <span className="font-label text-[10.5px] uppercase tracking-[0.1em] text-[#6B655D]">
                  Published directly to Customer Reviews
                </span>
              </div>

              <form onSubmit={handleSubmitReview} className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <span className="font-label text-[11px] uppercase tracking-[0.12em] text-[#5D584F]">
                    Your Rating
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Star rating"
                    className="inline-flex items-center gap-2"
                  >
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = star <= ratingInput;
                      return (
                        <button
                          key={star}
                          type="button"
                          role="radio"
                          aria-checked={ratingInput === star}
                          aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
                          onClick={() => setRatingInput(star)}
                          className={`cursor-pointer p-1.5 rounded-full transition-transform hover:scale-110 ${
                            active ? "text-[#B69A69]" : "text-[#D4CCB9]"
                          }`}
                        >
                          <StarIcon filled={active} className="h-7 w-7" />
                        </button>
                      );
                    })}
                    <span className="ml-2 font-body text-[13.5px] text-[#5D584F]">
                      {ratingInput} / 5
                    </span>
                  </div>
                </div>

                <label className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-[11px] uppercase tracking-[0.12em] text-[#5D584F]">
                      Your Review (10–1500 characters)
                    </span>
                    <span className="font-mono text-[11px] text-[#7A6448]">
                      {reviewTextInput.trim().length} / 1500
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    maxLength={1500}
                    required
                    value={reviewTextInput}
                    onChange={(e) => setReviewTextInput(e.target.value)}
                    placeholder="Share how Skinbeauty4u's skin or hair experience worked for you..."
                    className="w-full rounded-xl border border-[#D8D0BE] bg-[#FAF8F2] px-4 py-3 font-body text-[14.5px] text-[#27211C] placeholder:text-[#8E867B] focus:border-[#8D6E42] focus:outline-none"
                  />
                </label>

                {formError && (
                  <p
                    role="alert"
                    className="rounded-xl border border-[#8E2A2A]/30 bg-[#FDF3F2] px-4 py-2.5 font-body text-[13.5px] text-[#8E2A2A]"
                  >
                    {formError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] border border-[#C5A477]/65 px-6 py-2.5 font-label text-[11px] uppercase tracking-[0.12em] font-medium hover:bg-[#3A312A] disabled:opacity-55"
                  >
                    {submitting
                      ? "Saving..."
                      : editingId
                        ? "Save Updated Review"
                        : "Submit Review"}
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setComposerOpen(false);
                      setEditingId(null);
                      setFormError("");
                    }}
                    className="cursor-pointer rounded-full border border-[#D5CEBC] bg-[#FFFFFF] px-5 py-2.5 font-body text-[13px] text-[#4A433D] hover:border-[#8D6E42]"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* AUTHENTICATED USER'S OWN SUBMISSIONS (PENDING / APPROVED / REJECTED) */}
          {isAuthenticated && myReviews.length > 0 && (
            <section className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[24px] text-[#27211C]">
                  Your Submitted Reviews
                </h2>
                <span className="font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448]">
                  Manage or update your feedback
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {myReviews.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-2xl border border-[#DFD7C5] bg-[#FFFFFF] p-5 flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <StarRow rating={item.rating} />
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-label text-[10px] uppercase tracking-[0.1em] ${
                          item.status === "approved"
                            ? "bg-[#EAF2EE] text-[#0F3D2E] border border-[#B8D0C3]"
                            : item.status === "rejected"
                              ? "bg-[#FDF3F2] text-[#8E2A2A] border border-[#E5B8B5]"
                              : "bg-[#FBF6EA] text-[#7A6448] border border-[#D8C2A0]"
                        }`}
                      >
                        {item.status === "approved"
                          ? "Approved & Public"
                          : item.status === "rejected"
                            ? "Not Approved"
                            : "Pending Approval"}
                      </span>
                    </div>

                    <p className="font-body text-[14.5px] text-[#3A332C] leading-relaxed">
                      {item.reviewText}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFECE4] text-[12px]">
                      <span className="font-body text-[#6B655D]">
                        Submitted {formatReviewDate(item.createdAt)}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(item)}
                          className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FAF8F2] px-3 py-1 font-body text-[12px] text-[#27211C] hover:border-[#8D6E42]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === item.id}
                          onClick={() => void handleDeleteOwnReview(item.id)}
                          className="cursor-pointer rounded-full border border-[#D8C5B8] bg-[#FDF3F2] px-3 py-1 font-body text-[12px] text-[#8E2A2A] hover:bg-[#F9E3E1] disabled:opacity-60"
                        >
                          {deletingId === item.id ? "Deleting..." : "Delete"}
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* PUBLIC APPROVED CUSTOMER REVIEWS */}
          <section className="flex flex-col gap-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[26px] sm:text-[30px] text-[#27211C]">
                Customer Reviews
              </h2>
              {totalApproved > 0 && (
                <span className="font-label text-[11px] uppercase tracking-[0.12em] text-[#7A6448]">
                  Showing {totalApproved} approved{" "}
                  {totalApproved === 1 ? "review" : "reviews"}
                </span>
              )}
            </div>

            {reviews.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#C5A477]/70 bg-[#FFFFFF] p-8 sm:p-10 text-center flex flex-col items-center gap-3">
                <StarRow rating={0} sizeClass="h-5 w-5" />
                <h3 className="font-display text-[24px] text-[#27211C]">
                  Be the First to Share Your Experience
                </h3>
                <p className="font-body text-[14.5px] text-[#5D584F] max-w-[460px]">
                  No reviews yet. Be the first{" "}
                  <em className="font-display italic text-[1.06em]">
                    Skinbeauty4u
                  </em>{" "}
                  member to share your experience.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {reviews.map((rev) => (
                  <article
                    key={rev.id}
                    className="rounded-2xl border border-[#C5A477]/55 bg-[#FFFFFF] p-6 shadow-[0_14px_32px_-18px_rgba(145,121,88,0.22)] transition-all duration-300 hover:-translate-y-0.5 hover:border-[#8D6E42]/70 flex flex-col justify-between gap-4"
                  >
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <StarRow rating={rev.rating} />
                        {rev.isVerifiedUser && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF2EE] border border-[#B8D0C3] px-2.5 py-0.5 font-label text-[9.5px] uppercase tracking-[0.1em] text-[#0F3D2E]">
                            Verified User
                          </span>
                        )}
                      </div>

                      <p className="font-body text-[14.5px] text-[#2E2721] leading-relaxed">
                        &ldquo;{rev.reviewText}&rdquo;
                      </p>
                    </div>

                    <footer className="pt-3 border-t border-[#EFECE4] flex items-center justify-between gap-2">
                      <span className="font-display text-[17px] font-medium text-[#27211C] truncate">
                        {rev.authorName}
                      </span>
                      <time
                        dateTime={rev.createdAt}
                        className="font-label text-[10.5px] uppercase tracking-[0.08em] text-[#7A6448] shrink-0"
                      >
                        {formatReviewDate(rev.createdAt)}
                      </time>
                    </footer>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      <Footer onOpenDialog={setDialog} showReviewsCarousel={false} />
      <AlbaModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
