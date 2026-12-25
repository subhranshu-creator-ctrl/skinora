import { cookies } from "next/headers";
import type { OwnReviewItem } from "@/lib/reviews/service";
import {
  getLocalReviewInvitation,
  recordPendingReviewInvitation,
  updateLocalReviewInvitationStatus,
} from "@/lib/serverStore";
import { createClient } from "@/lib/supabase/server";

export type DashboardReviewInvitationStatus =
  | "none"
  | "pending"
  | "dismissed"
  | "submitted";

export interface DashboardReviewState {
  status: DashboardReviewInvitationStatus;
  triggeredByAnalysisId: string | null;
  ownReview: OwnReviewItem | null;
  myReviews: OwnReviewItem[];
  reviewedAnalysisIds: string[];
}

export const REVIEW_INVITATION_COOKIE = "sb4u_rev_inv";

function encodeInvitationCookie(
  userId: string,
  status: "pending" | "dismissed" | "submitted",
  analysisId?: string | null
): string {
  return JSON.stringify({
    uid: userId,
    status,
    aid: analysisId ?? null,
  });
}

function parseInvitationCookie(
  raw: string | undefined,
  expectedUserId: string
): { status: "pending" | "dismissed" | "submitted"; analysisId: string | null } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as {
      uid?: unknown;
      status?: unknown;
      aid?: unknown;
    };
    if (parsed.uid !== expectedUserId) return null;
    if (
      parsed.status !== "pending" &&
      parsed.status !== "dismissed" &&
      parsed.status !== "submitted"
    ) {
      return null;
    }
    return {
      status: parsed.status,
      analysisId: typeof parsed.aid === "string" ? parsed.aid : null,
    };
  } catch {
    return null;
  }
}

export function getInvitationCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
    secure: process.env.NODE_ENV === "production",
  };
}

/**
 * Triggers a review invitation idempotently ONLY after an actual successful skin analysis.
 * Returns the resulting status (`pending` if newly triggered, or existing `dismissed`/`submitted`).
 */
export async function triggerReviewInvitationOnAnalysisSuccess(
  userId: string,
  analysisId: string
): Promise<"pending" | "dismissed" | "submitted"> {
  const localRes = await recordPendingReviewInvitation(userId, analysisId);
  const resolvedStatus: "pending" | "dismissed" | "submitted" =
    localRes.record?.status ?? "pending";

  try {
    const supabase = await createClient();
    if (!supabase) {
      return resolvedStatus;
    }

    // Keep existing review_invitations pending cleanly when a brand-new unreviewed analysis arrives
    // only if not dismissed; otherwise user can review per-analysis directly from their history/card
    const { data: existingInvite, error: fetchErr } = await supabase
      .from("review_invitations")
      .select("status")
      .eq("user_id", userId)
      .maybeSingle();

    if (!fetchErr && existingInvite?.status) {
      const dbStatus = existingInvite.status as
        | "pending"
        | "dismissed"
        | "submitted";
      if (dbStatus === "dismissed" || dbStatus === "submitted") {
        await updateLocalReviewInvitationStatus(userId, dbStatus);
      }
      return dbStatus;
    }

    // Insert new pending invitation cleanly (no duplicate rows thanks to UNIQUE(user_id))
    if (!fetchErr && !existingInvite) {
      await supabase.from("review_invitations").insert({
        user_id: userId,
        triggered_by_analysis_id: analysisId,
        status: "pending",
      });
    }
  } catch {
    // Graceful fallback to local/cookie persistence if review_invitations migration isn't applied yet
  }

  return resolvedStatus;
}

export async function dismissReviewInvitationForUser(userId: string): Promise<void> {
  await updateLocalReviewInvitationStatus(userId, "dismissed");
  try {
    const supabase = await createClient();
    if (supabase) {
      await supabase.from("review_invitations").upsert(
        {
          user_id: userId,
          status: "dismissed",
          dismissed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );
    }
  } catch {
    // Local & cookie state remain active
  }
}

export async function markReviewInvitationSubmittedForUser(
  userId: string
): Promise<void> {
  await updateLocalReviewInvitationStatus(userId, "submitted");
  try {
    const supabase = await createClient();
    if (supabase) {
      await supabase.from("review_invitations").upsert(
        {
          user_id: userId,
          status: "submitted",
          submitted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );
    }
  } catch {
    // Local & cookie state remain active
  }
}

export async function resolveDashboardReviewState(
  userId: string,
  hasCompletedSkinAnalysis: boolean,
  completedSkinAnalysisIds: string[] = []
): Promise<DashboardReviewState> {
  let myReviews: OwnReviewItem[] = [];
  let dbInviteStatus: "pending" | "dismissed" | "submitted" | null = null;
  let dbAnalysisId: string | null = null;

  try {
    const supabase = await createClient();
    if (supabase) {
      const fullRes = await supabase
        .from("user_reviews")
        .select(
          "id, analysis_id, author_name, is_verified_user, rating, review_text, status, deleted_at, created_at, updated_at"
        )
        .eq("user_id", userId)
        .is("deleted_at", null)
        .neq("status", "deleted")
        .order("created_at", { ascending: false })
        .limit(50);

      let revRows = fullRes.data as Record<string, unknown>[] | null;
      if (fullRes.error) {
        const legacyRes = await supabase
          .from("user_reviews")
          .select(
            "id, author_name, is_verified_user, rating, review_text, status, created_at, updated_at"
          )
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(50);
        revRows = (legacyRes.data as Record<string, unknown>[] | null) ?? null;
      }

      if (Array.isArray(revRows)) {
        myReviews = revRows
          .filter((r) => !r.deleted_at && r.status !== "deleted")
          .map((revRow) => ({
            id: String(revRow.id),
            analysisId:
              typeof revRow.analysis_id === "string" ? revRow.analysis_id : null,
            authorName: String(revRow.author_name || "Skinbeauty4u Member"),
            isVerifiedUser: Boolean(revRow.is_verified_user),
            rating: Number(revRow.rating),
            reviewText: String(revRow.review_text || ""),
            status:
              revRow.status === "approved"
                ? "published"
                : (revRow.status as OwnReviewItem["status"]),
            createdAt: String(revRow.created_at),
            updatedAt: String(revRow.updated_at),
          }));
      }

      const { data: invRow, error: invErr } = await supabase
        .from("review_invitations")
        .select("status, triggered_by_analysis_id")
        .eq("user_id", userId)
        .maybeSingle();

      if (!invErr && invRow?.status) {
        dbInviteStatus = invRow.status as "pending" | "dismissed" | "submitted";
        dbAnalysisId =
          typeof invRow.triggered_by_analysis_id === "string"
            ? invRow.triggered_by_analysis_id
            : null;
      }
    }
  } catch {
    // Fallback cleanly to local/cookie state
  }

  const reviewedAnalysisIds = myReviews
    .map((r) => r.analysisId)
    .filter((id): id is string => typeof id === "string" && id.length > 0);
  const unreviewedSkinId =
    completedSkinAnalysisIds.find((id) => !reviewedAnalysisIds.includes(id)) ?? null;
  const ownReview = myReviews[0] ?? null;

  const localInvite = await getLocalReviewInvitation(userId);
  let cookieInvite: {
    status: "pending" | "dismissed" | "submitted";
    analysisId: string | null;
  } | null = null;
  try {
    const cookieStore = await cookies();
    cookieInvite = parseInvitationCookie(
      cookieStore.get(REVIEW_INVITATION_COOKIE)?.value,
      userId
    );
  } catch {
    cookieInvite = null;
  }

  const statuses = [
    dbInviteStatus,
    localInvite?.status ?? null,
    cookieInvite?.status ?? null,
  ];
  const analysisId =
    unreviewedSkinId ??
    dbAnalysisId ??
    localInvite?.triggeredByAnalysisId ??
    cookieInvite?.analysisId ??
    null;

  // If user has a brand-new unreviewed skin analysis different from any already submitted review, keep invitation available unless explicitly dismissed
  if (ownReview && !unreviewedSkinId) {
    return {
      status: "submitted",
      triggeredByAnalysisId: analysisId,
      ownReview,
      myReviews,
      reviewedAnalysisIds,
    };
  }

  if (statuses.includes("dismissed") && !unreviewedSkinId) {
    return {
      status: "dismissed",
      triggeredByAnalysisId: analysisId,
      ownReview,
      myReviews,
      reviewedAnalysisIds,
    };
  }

  if (unreviewedSkinId) {
    if (statuses.includes("dismissed") && dbAnalysisId === unreviewedSkinId) {
      return {
        status: "dismissed",
        triggeredByAnalysisId: analysisId,
        ownReview,
        myReviews,
        reviewedAnalysisIds,
      };
    }
    return {
      status: "pending",
      triggeredByAnalysisId: unreviewedSkinId,
      ownReview,
      myReviews,
      reviewedAnalysisIds,
    };
  }

  if (statuses.includes("submitted")) {
    return {
      status: "submitted",
      triggeredByAnalysisId: analysisId,
      ownReview,
      myReviews,
      reviewedAnalysisIds,
    };
  }
  if (statuses.includes("dismissed")) {
    return {
      status: "dismissed",
      triggeredByAnalysisId: analysisId,
      ownReview,
      myReviews,
      reviewedAnalysisIds,
    };
  }
  if (statuses.includes("pending") || hasCompletedSkinAnalysis) {
    return {
      status: "pending",
      triggeredByAnalysisId: analysisId,
      ownReview,
      myReviews,
      reviewedAnalysisIds,
    };
  }

  return {
    status: "none",
    triggeredByAnalysisId: null,
    ownReview: null,
    myReviews: [],
    reviewedAnalysisIds: [],
  };
}

export { encodeInvitationCookie };
