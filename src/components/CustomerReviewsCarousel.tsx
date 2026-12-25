"use client";

import { useEffect, useRef, useState } from "react";
import type { PublicReviewItem, PublicReviewsPayload } from "@/lib/reviews/service";
import { getPrefersReducedMotion } from "@/lib/scrollMotion";

function GoldStarIcon({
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

function ChevronLeftIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

function ChevronRightIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function formatDateLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function CustomerReviewsCarousel() {
  const [reviews, setReviews] = useState<PublicReviewItem[]>([]);
  const [averageRating, setAverageRating] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [fetchError, setFetchError] = useState(false);
  const [publicVisible, setPublicVisible] = useState(true);

  const [cardsPerView, setCardsPerView] = useState(1);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;

    const load = () => {
      fetch("/api/reviews", {
        cache: "no-store",
        credentials: "same-origin",
      })
        .then(async (res) => {
          if (!res.ok) {
            if (active) setFetchError(true);
            return;
          }
          const data = (await res.json()) as PublicReviewsPayload;
          if (!active) return;
          setFetchError(false);
          setReviews(Array.isArray(data.reviews) ? data.reviews : []);
          setAverageRating(data.averageRating ?? null);
        })
        .catch(() => {
          if (active) setFetchError(true);
        })
        .finally(() => {
          if (active) setLoaded(true);
        });

      fetch("/api/site-settings", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { settings?: { publicReviewsVisible?: boolean } } | null) => {
          if (active && typeof data?.settings?.publicReviewsVisible === "boolean") {
            setPublicVisible(data.settings.publicReviewsVisible);
          }
        })
        .catch(() => undefined);
    };

    load();

    const handleUpdated = () => {
      load();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        load();
      }
    };
    window.addEventListener("skinbeauty:reviews-updated", handleUpdated);
    window.addEventListener("focus", handleUpdated);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      active = false;
      window.removeEventListener("skinbeauty:reviews-updated", handleUpdated);
      window.removeEventListener("focus", handleUpdated);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    const syncViewport = () => {
      const w = window.innerWidth;
      setCardsPerView(w >= 1024 ? 3 : w >= 640 ? 2 : 1);
      setReducedMotion(getPrefersReducedMotion());
    };
    syncViewport();
    window.addEventListener("resize", syncViewport);
    return () => window.removeEventListener("resize", syncViewport);
  }, []);

  const maxIndex = Math.max(0, reviews.length - cardsPerView);
  const safeActiveIndex = Math.min(activeIndex, maxIndex);

  useEffect(() => {
    if (paused || reducedMotion || maxIndex <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => {
        const current = Math.min(prev, maxIndex);
        return current >= maxIndex ? 0 : current + 1;
      });
    }, 4500);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion, maxIndex]);

  const handlePrev = () => {
    setActiveIndex((prev) => {
      const current = Math.min(prev, maxIndex);
      return current <= 0 ? maxIndex : current - 1;
    });
  };

  const handleNext = () => {
    setActiveIndex((prev) => {
      const current = Math.min(prev, maxIndex);
      return current >= maxIndex ? 0 : current + 1;
    });
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    setPaused(true);
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const startX = touchStartXRef.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    touchStartXRef.current = null;
    if (startX !== null && endX !== null) {
      const delta = endX - startX;
      if (Math.abs(delta) >= 40) {
        if (delta < 0) handleNext();
        else handlePrev();
      }
    }
    setPaused(false);
  };

  const totalDots = maxIndex + 1;

  if (!publicVisible) {
    return null;
  }

  return (
    <section
      aria-labelledby="footer-customer-reviews-heading"
      className="w-full bg-[#FAF8F2] text-[#27211C] border-b border-[#C5A477]/35"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-14 sm:py-16 flex flex-col gap-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex flex-col gap-2 max-w-[600px]">
            <span className="font-label text-[10.5px] uppercase tracking-[0.18em] text-[#7A6448]">
              Real Member Experiences
            </span>
            <h2
              id="footer-customer-reviews-heading"
              className="font-display text-[32px] sm:text-[38px] leading-[1.1] tracking-[-0.01em] text-[#27211C]"
            >
              Loved by Our Customers
            </h2>
            <p className="font-body text-[15px] text-[#5D584F]">
              Your experience inspires us to make skincare more personal.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {reviews.length > 0 && averageRating !== null && (
              <div className="inline-flex items-center gap-2 rounded-full bg-[#FFFFFF] border border-[#C5A477]/65 px-4 py-2 shadow-xs">
                <span className="inline-flex items-center gap-0.5 text-[#B69A69]">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <GoldStarIcon
                      key={star}
                      filled={star <= Math.round(averageRating)}
                      className="h-3.5 w-3.5"
                    />
                  ))}
                </span>
                <span className="font-display text-[17px] font-medium text-[#27211C]">
                  {averageRating.toFixed(1)}
                </span>
                <span className="font-body text-[12px] text-[#6B655D]">
                  ({reviews.length})
                </span>
              </div>
            )}

            {reviews.length > cardsPerView && (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Previous customer reviews"
                  className="cursor-pointer inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#C5A477]/75 bg-[#FFFFFF] text-[#27211C] hover:border-[#8D6E42] hover:bg-[#F5F1E8] transition-colors"
                >
                  <ChevronLeftIcon className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Next customer reviews"
                  className="cursor-pointer inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#C5A477]/75 bg-[#FFFFFF] text-[#27211C] hover:border-[#8D6E42] hover:bg-[#F5F1E8] transition-colors"
                >
                  <ChevronRightIcon className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {!loaded ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[0, 1, 2].map((skeleton) => (
              <div
                key={skeleton}
                className="h-40 rounded-2xl border border-[#DFD7C5] bg-[#FFFFFF]/70 animate-pulse"
              />
            ))}
          </div>
        ) : fetchError ? (
          <div className="rounded-2xl border border-[#DFD7C5] bg-[#FFFFFF] px-6 py-8 text-center flex flex-col items-center gap-2">
            <p className="font-body text-[14px] text-[#5D584F]">
              Unable to load customer reviews right now. Please refresh shortly.
            </p>
          </div>
        ) : reviews.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#C5A477]/70 bg-[#FFFFFF] px-6 py-8 text-center flex flex-col items-center gap-2.5">
            <span className="inline-flex items-center gap-1 text-[#B69A69]">
              {[1, 2, 3, 4, 5].map((s) => (
                <GoldStarIcon key={s} filled={false} className="h-4 w-4" />
              ))}
            </span>
            <p className="font-display text-[21px] text-[#27211C]">
              Be the first to share your{" "}
              <em className="italic">Skinbeauty4u</em> experience.
            </p>
          </div>
        ) : (
          <div
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="flex flex-col gap-5"
          >
            <div className="overflow-hidden -mx-2.5">
              <div
                className="flex transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                style={{
                  transform: `translate3d(-${(safeActiveIndex * 100) / cardsPerView}%, 0, 0)`,
                }}
              >
                {reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="shrink-0 px-2.5"
                    style={{ width: `${100 / cardsPerView}%` }}
                  >
                    <article className="h-full rounded-2xl border border-[#C5A477]/55 bg-[#FFFFFF] p-6 shadow-[0_14px_32px_-18px_rgba(145,121,88,0.22)] flex flex-col justify-between gap-4">
                      <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="inline-flex items-center gap-0.5 text-[#B69A69]"
                            aria-label={`${rev.rating} out of 5 stars`}
                          >
                            {[1, 2, 3, 4, 5].map((star) => (
                              <GoldStarIcon
                                key={star}
                                filled={star <= rev.rating}
                                className="h-4 w-4"
                              />
                            ))}
                          </span>
                          {rev.isVerifiedUser && (
                            <span className="rounded-full bg-[#EAF2EE] border border-[#B8D0C3] px-2.5 py-0.5 font-label text-[9.5px] uppercase tracking-[0.08em] text-[#0F3D2E]">
                              Verified User
                            </span>
                          )}
                        </div>

                        {rev.reviewText ? (
                          <p className="font-body text-[14.5px] text-[#2E2721] leading-relaxed line-clamp-5">
                            &ldquo;{rev.reviewText}&rdquo;
                          </p>
                        ) : (
                          <p className="font-body text-[13px] italic text-[#6B655D]">
                            Rated {rev.rating} out of 5 stars after completing a Skinbeauty4u AI skin analysis.
                          </p>
                        )}
                      </div>

                      <footer className="pt-3 border-t border-[#EFECE4] flex items-center justify-between gap-2">
                        <span className="font-display text-[17px] font-medium text-[#27211C] truncate">
                          {rev.authorName}
                        </span>
                        <time
                          dateTime={rev.createdAt}
                          className="font-label text-[10.5px] uppercase tracking-[0.08em] text-[#7A6448] shrink-0"
                        >
                          {formatDateLabel(rev.createdAt)}
                        </time>
                      </footer>
                    </article>
                  </div>
                ))}
              </div>
            </div>

            {totalDots > 1 && (
              <div
                className="flex items-center justify-center gap-2"
                role="tablist"
                aria-label="Customer review slide indicators"
              >
                {Array.from({ length: totalDots }, (_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    role="tab"
                    aria-selected={safeActiveIndex === idx}
                    aria-label={`Show review slide ${idx + 1}`}
                    onClick={() => setActiveIndex(idx)}
                    className={`cursor-pointer h-2 rounded-full transition-all duration-300 ${
                      safeActiveIndex === idx
                        ? "w-6 bg-[#8D6E42]"
                        : "w-2 bg-[#D6CCB8] hover:bg-[#B69A69]"
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
