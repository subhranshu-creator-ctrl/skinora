import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { isCeoEmail } from "@/lib/founder";
import { getSupabaseConfig, normalizeSupabaseUrl } from "@/lib/supabase/config";
import { createClient as createSupabaseServerClient } from "@/lib/supabase/server";

export interface PublicReview {
  id: string;
  authorName: string;
  isVerifiedUser: boolean;
  rating: number;
  reviewText: string | null;
  createdAt: string;
  updatedAt: string;
  isOwner: boolean;
}

export interface ReviewsOverview {
  reviews: PublicReview[];
  averageRating: number | null;
  totalCount: number;
  myReview: PublicReview | null;
  viewer: {
    authenticated: boolean;
    isCeo: boolean;
    name: string | null;
  };
}

export class ReviewServiceError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 400, code = "REVIEW_ERROR") {
    super(message);
    this.name = "ReviewServiceError";
    this.status = status;
    this.code = code;
  }
}

interface LocalReviewRecord {
  id: string;
  userId: string;
  authorName: string;
  isVerifiedUser: boolean;
  rating: number;
  reviewText: string | null;
  status: "approved";
  createdAt: string;
  updatedAt: string;
}

let localReviewLock: Promise<unknown> = Promise.resolve();

function withLocalReviewLock<T>(op: () => Promise<T>): Promise<T> {
  const next = localReviewLock.then(op, op);
  localReviewLock = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function getLocalReviewsPath(): string {
  return path.join(process.cwd(), ".data", "skinbeauty-reviews.json");
}

async function readLocalReviews(): Promise<LocalReviewRecord[]> {
  try {
    const raw = await fs.readFile(getLocalReviewsPath(), "utf8");
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as LocalReviewRecord[]) : [];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw err;
  }
}

async function writeLocalReviews(rows: LocalReviewRecord[]): Promise<void> {
  const filePath = getLocalReviewsPath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(rows, null, 2), "utf8");
  await fs.rename(tmp, filePath);
}

function getAdminClient() {
  const url = normalizeSupabaseUrl(
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || ""
  );
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceKey) return null;
  return createSupabaseAdminClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function validateReviewInput(input: {
  rating?: unknown;
  reviewText?: unknown;
}): { rating: number; reviewText: string | null } {
  const numRating =
    typeof input.rating === "number"
      ? input.rating
      : typeof input.rating === "string"
        ? Number(input.rating)
        : NaN;

  if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
    throw new ReviewServiceError(
      "Please select a star rating between 1 and 5.",
      400,
      "INVALID_RATING"
    );
  }

  let normalizedText: string | null = null;
  if (input.reviewText !== undefined && input.reviewText !== null) {
    if (typeof input.reviewText !== "string") {
      throw new ReviewServiceError(
        "Review text must be plain text.",
        400,
        "INVALID_REVIEW_TEXT"
      );
    }
    const trimmed = input.reviewText.trim();
    if (trimmed.length > 1500) {
      throw new ReviewServiceError(
        "Review text must be 1500 characters or fewer.",
        400,
        "REVIEW_TOO_LONG"
      );
    }
    normalizedText = trimmed.length > 0 ? trimmed : null;
  }

  return { rating: numRating, reviewText: normalizedText };
}

function computeAverage(reviews: PublicReview[]): number | null {
  if (reviews.length === 0) return null;
  const total = reviews.reduce((acc, r) => acc + r.rating, 0);
  return Math.round((total / reviews.length) * 10) / 10;
}

interface AuthenticatedSupabaseViewer {
  userId: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  isCeo: boolean;
}

async function getAuthenticatedSupabaseViewer(): Promise<{
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;
  viewer: AuthenticatedSupabaseViewer | null;
} | null> {
  if (!getSupabaseConfig().configured) return null;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { supabase, viewer: null };
  }

  const email = (user.email ?? "").trim().toLowerCase();
  const emailVerified = Boolean(user.email_confirmed_at || user.confirmed_at);
  const rawName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : typeof user.user_metadata?.name === "string"
        ? user.user_metadata.name
        : email.split("@")[0] || "Skinbeauty4u Member";

  return {
    supabase,
    viewer: {
      userId: user.id,
      email,
      emailVerified,
      displayName: rawName.trim().slice(0, 80) || "Skinbeauty4u Member",
      isCeo: isCeoEmail(email, emailVerified),
    },
  };
}

export async function listReviewsOverview(
  fallbackViewer?: {
    id: string;
    email: string;
    name: string;
    emailVerified?: boolean;
  } | null
): Promise<ReviewsOverview> {
  const supaCtx = await getAuthenticatedSupabaseViewer();
  if (supaCtx) {
    const { supabase, viewer } = supaCtx;

    const { data: rows, error } = await supabase
      .from("user_reviews")
      .select("id, author_name, is_verified_user, rating, review_text, created_at, updated_at")
      .eq("status", "approved")
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      console.error("[reviews] Failed to load public reviews:", error.code || error.message);
      throw new ReviewServiceError(
        "Unable to load reviews right now.",
        503,
        "REVIEWS_FETCH_FAILED"
      );
    }

    let ownRowId: string | null = null;
    let myReview: PublicReview | null = null;

    if (viewer) {
      const { data: ownData } = await supabase
        .from("user_reviews")
        .select("id, author_name, is_verified_user, rating, review_text, created_at, updated_at")
        .eq("user_id", viewer.userId)
        .maybeSingle();

      if (ownData) {
        ownRowId = String(ownData.id);
        myReview = {
          id: String(ownData.id),
          authorName: String(ownData.author_name || viewer.displayName),
          isVerifiedUser: Boolean(ownData.is_verified_user),
          rating: Number(ownData.rating),
          reviewText:
            typeof ownData.review_text === "string" && ownData.review_text.trim()
              ? ownData.review_text
              : null,
          createdAt: String(ownData.created_at),
          updatedAt: String(ownData.updated_at),
          isOwner: true,
        };
      }
    }

    const reviews: PublicReview[] = (Array.isArray(rows) ? rows : []).map((row) => ({
      id: String(row.id),
      authorName: String(row.author_name || "Skinbeauty4u Member"),
      isVerifiedUser: Boolean(row.is_verified_user),
      rating: Number(row.rating),
      reviewText:
        typeof row.review_text === "string" && row.review_text.trim()
          ? row.review_text
          : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      isOwner: Boolean(ownRowId && String(row.id) === ownRowId),
    }));

    return {
      reviews,
      averageRating: computeAverage(reviews),
      totalCount: reviews.length,
      myReview,
      viewer: {
        authenticated: Boolean(viewer),
        isCeo: Boolean(viewer?.isCeo),
        name: viewer?.displayName ?? null,
      },
    };
  }

  // Fallback for isolated local dev/tests when Supabase env vars are unset
  const localRows = await readLocalReviews();
  const sorted = [...localRows].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  const viewerId = fallbackViewer?.id ?? null;
  const isCeo = Boolean(
    fallbackViewer &&
      isCeoEmail(fallbackViewer.email, Boolean(fallbackViewer.emailVerified ?? true))
  );
  const reviews: PublicReview[] = sorted.map((r) => ({
    id: r.id,
    authorName: r.authorName,
    isVerifiedUser: r.isVerifiedUser,
    rating: r.rating,
    reviewText: r.reviewText,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    isOwner: Boolean(viewerId && r.userId === viewerId),
  }));
  const myReview = reviews.find((r) => r.isOwner) ?? null;

  return {
    reviews,
    averageRating: computeAverage(reviews),
    totalCount: reviews.length,
    myReview,
    viewer: {
      authenticated: Boolean(fallbackViewer),
      isCeo,
      name: fallbackViewer?.name ?? null,
    },
  };
}

export async function upsertReviewForAuthenticatedUser(input: {
  rating: unknown;
  reviewText?: unknown;
  fallbackUser?: {
    id: string;
    email: string;
    name: string;
    emailVerified?: boolean;
  } | null;
}): Promise<{ review: PublicReview; action: "created" | "updated" }> {
  const validated = validateReviewInput(input);
  const supaCtx = await getAuthenticatedSupabaseViewer();

  if (supaCtx) {
    if (!supaCtx.viewer) {
      throw new ReviewServiceError(
        "Please sign in to submit or edit a review.",
        401,
        "UNAUTHORIZED"
      );
    }

    const { supabase, viewer } = supaCtx;
    const { data: existing } = await supabase
      .from("user_reviews")
      .select("id")
      .eq("user_id", viewer.userId)
      .maybeSingle();

    const { data: saved, error } = await supabase
      .from("user_reviews")
      .upsert(
        {
          user_id: viewer.userId,
          author_name: viewer.displayName,
          rating: validated.rating,
          review_text: validated.reviewText,
          status: "approved",
        },
        { onConflict: "user_id" }
      )
      .select("id, author_name, is_verified_user, rating, review_text, created_at, updated_at")
      .single();

    if (error || !saved) {
      console.error("[reviews] Upsert failed:", error?.code || error?.message || "UNKNOWN");
      throw new ReviewServiceError(
        "Unable to save your review right now. Please try again.",
        500,
        "REVIEW_SAVE_FAILED"
      );
    }

    return {
      action: existing ? "updated" : "created",
      review: {
        id: String(saved.id),
        authorName: String(saved.author_name || viewer.displayName),
        isVerifiedUser: Boolean(saved.is_verified_user),
        rating: Number(saved.rating),
        reviewText:
          typeof saved.review_text === "string" && saved.review_text.trim()
            ? saved.review_text
            : null,
        createdAt: String(saved.created_at),
        updatedAt: String(saved.updated_at),
        isOwner: true,
      },
    };
  }

  // Fallback for isolated local dev/tests when Supabase env vars are unset
  const actor = input.fallbackUser;
  if (!actor) {
    throw new ReviewServiceError(
      "Please sign in to submit or edit a review.",
      401,
      "UNAUTHORIZED"
    );
  }

  return withLocalReviewLock(async () => {
    const rows = await readLocalReviews();
    const idx = rows.findIndex((r) => r.userId === actor.id);
    const nowIso = new Date().toISOString();

    if (idx >= 0) {
      const updated: LocalReviewRecord = {
        ...rows[idx],
        authorName: actor.name.trim().slice(0, 80) || "Skinbeauty4u Member",
        isVerifiedUser: Boolean(actor.emailVerified ?? true),
        rating: validated.rating,
        reviewText: validated.reviewText,
        updatedAt: nowIso,
      };
      rows[idx] = updated;
      await writeLocalReviews(rows);
      return {
        action: "updated" as const,
        review: {
          id: updated.id,
          authorName: updated.authorName,
          isVerifiedUser: updated.isVerifiedUser,
          rating: updated.rating,
          reviewText: updated.reviewText,
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
          isOwner: true,
        },
      };
    }

    const created: LocalReviewRecord = {
      id: crypto.randomUUID(),
      userId: actor.id,
      authorName: actor.name.trim().slice(0, 80) || "Skinbeauty4u Member",
      isVerifiedUser: Boolean(actor.emailVerified ?? true),
      rating: validated.rating,
      reviewText: validated.reviewText,
      status: "approved",
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    rows.push(created);
    await writeLocalReviews(rows);
    return {
      action: "created" as const,
      review: {
        id: created.id,
        authorName: created.authorName,
        isVerifiedUser: created.isVerifiedUser,
        rating: created.rating,
        reviewText: created.reviewText,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
        isOwner: true,
      },
    };
  });
}

export async function deleteReviewAsCeo(input: {
  reviewId: string;
  fallbackUser?: {
    id: string;
    email: string;
    emailVerified?: boolean;
  } | null;
}): Promise<{ deletedId: string }> {
  const reviewId = input.reviewId.trim();
  if (!reviewId) {
    throw new ReviewServiceError("Review ID is required.", 400, "INVALID_ID");
  }

  const supaCtx = await getAuthenticatedSupabaseViewer();
  if (supaCtx) {
    if (!supaCtx.viewer) {
      throw new ReviewServiceError("Authentication required.", 401, "UNAUTHORIZED");
    }
    if (!supaCtx.viewer.isCeo) {
      throw new ReviewServiceError(
        "Only an authorized CEO account can delete reviews.",
        403,
        "FORBIDDEN_CEO_ONLY"
      );
    }

    const admin = getAdminClient();
    const dbClient = admin ?? supaCtx.supabase;
    const { data, error } = await dbClient
      .from("user_reviews")
      .delete()
      .eq("id", reviewId)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("[reviews] CEO delete failed:", error.code || error.message);
      throw new ReviewServiceError(
        "Unable to delete review right now.",
        500,
        "DELETE_FAILED"
      );
    }

    if (!data) {
      throw new ReviewServiceError("Review not found.", 404, "NOT_FOUND");
    }

    return { deletedId: String(data.id) };
  }

  const actor = input.fallbackUser;
  if (!actor) {
    throw new ReviewServiceError("Authentication required.", 401, "UNAUTHORIZED");
  }
  if (!isCeoEmail(actor.email, Boolean(actor.emailVerified ?? true))) {
    throw new ReviewServiceError(
      "Only an authorized CEO account can delete reviews.",
      403,
      "FORBIDDEN_CEO_ONLY"
    );
  }

  return withLocalReviewLock(async () => {
    const rows = await readLocalReviews();
    const idx = rows.findIndex((r) => r.id === reviewId);
    if (idx === -1) {
      throw new ReviewServiceError("Review not found.", 404, "NOT_FOUND");
    }
    rows.splice(idx, 1);
    await writeLocalReviews(rows);
    return { deletedId: reviewId };
  });
}
