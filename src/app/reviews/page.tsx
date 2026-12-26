import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { ReviewsPageClient } from "@/components/ReviewsPageClient";
import { getSessionUser } from "@/lib/auth";
import {
  fetchPublicReviewsPayload,
  ReviewServiceError,
  type PublicReviewsPayload,
} from "@/lib/reviews/service";

export const metadata: Metadata = {
  title: "Customer Reviews — Skinbeauty4u",
  description:
    "Your experience matters to us. Read approved customer reviews and share your feedback with Skinbeauty4u.",
  alternates: {
    canonical: "/reviews",
  },
};

async function ReviewsContent() {
  await connection();
  const sessionUser = await getSessionUser();
  let initialData: PublicReviewsPayload;
  try {
    initialData = await fetchPublicReviewsPayload(sessionUser?.id ?? null);
  } catch (err) {
    initialData = {
      averageRating: null,
      totalApprovedReviews: 0,
      reviews: [],
      myReviews: [],
      tableReady: false,
      notice:
        err instanceof ReviewServiceError
          ? err.message
          : "Customer reviews are temporarily unavailable. Please try again shortly.",
    };
  }

  return (
    <ReviewsPageClient
      initialData={initialData}
      isAuthenticated={Boolean(sessionUser)}
      viewerName={sessionUser ? sessionUser.name || sessionUser.email : null}
    />
  );
}

export default function ReviewsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF8F2] flex items-center justify-center font-body text-[15px] text-[#5D584F]">
          Loading customer reviews...
        </div>
      }
    >
      <ReviewsContent />
    </Suspense>
  );
}
