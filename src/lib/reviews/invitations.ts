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

    // Check if user already submitted a review in Supabase user_reviews
    const { data: existingReview } = await supabase
      .from("user_reviews")
      .select("id")
      .eq("user_id", userId)
      .limit(1)
      .maybeSingle();

    if (existingReview?.id) {
      await updateLocalReviewInvitationStatus(userId, "submitted");
      await supabase
        .from("review_invitations")
        .upsert(
          {
            user_id: userId,
            triggered_by_analysis_id: analysisId,
            status: "submitted",
            submitted_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        );
      return "submitted";
    }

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
  hasCompletedSkinAnalysis: boolean
): Promise<DashboardReviewState> {
  let ownReview: OwnReviewItem | null = null;
  let dbInviteStatus: "pending" | "dismissed" | "submitted" | null = null;
  let dbAnalysisId: string | null = null;

  try {
    const supabase = await createClient();
    if (supabase) {
      const { data: revRow } = await supabase
        .from("user_reviews")
        .select(
          "id, author_name, is_verified_user, rating, review_text, status, created_at, updated_at"
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (revRow && revRow.id) {
        ownReview = {
          id: String(revRow.id),
          authorName: String(revRow.author_name || "Skinbeauty4u Member"),
          isVerifiedUser: Boolean(revRow.is_verified_user),
          rating: Number(revRow.rating),
          reviewText: String(revRow.review_text || ""),
          status: revRow.status as "pending" | "approved" | "rejected",
          createdAt: String(revRow.created_at),
          updatedAt: String(revRow.updated_at),
        };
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

  // If user already submitted a review, never show pending invitation popup again
  if (ownReview) {
    return {
      status: "submitted",
      triggeredByAnalysisId: dbAnalysisId,
      ownReview,
    };
  }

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
    dbAnalysisId ??
    localInvite?.triggeredByAnalysisId ??
    cookieInvite?.analysisId ??
    null;

  if (statuses.includes("submitted")) {
    return {
      status: "submitted",
      triggeredByAnalysisId: analysisId,
      ownReview: null,
    };
  }
  if (statuses.includes("dismissed")) {
    return {
      status: "dismissed",
      triggeredByAnalysisId: analysisId,
      ownReview: null,
    };
  }
  if (statuses.includes("pending") || hasCompletedSkinAnalysis) {
    return {
      status: "pending",
      triggeredByAnalysisId: analysisId,
      ownReview: null,
    };
  }

  return {
    status: "none",
    triggeredByAnalysisId: null,
    ownReview: null,
  };
}

export { encodeInvitationCookie };
