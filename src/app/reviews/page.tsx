import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { ReviewsPageClient } from "@/components/ReviewsPageClient";
import { getSessionUser } from "@/lib/auth";
import { fetchPublicReviewsPayload } from "@/lib/reviews/service";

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
  const initialData = await fetchPublicReviewsPayload(sessionUser?.id ?? null);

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
