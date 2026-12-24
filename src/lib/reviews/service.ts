import { createClient as createSupabaseJsClient, type SupabaseClient } from "@supabase/supabase-js";
import { sanitizeText } from "@/lib/ai/security";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient as createCookieSupabaseClient } from "@/lib/supabase/server";

export type ReviewStatus = "pending" | "approved" | "rejected";

export interface PublicReviewItem {
  id: string;
  authorName: string;
  rating: number;
  reviewText: string;
  isVerifiedUser: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OwnReviewItem extends PublicReviewItem {
  status: ReviewStatus;
}

export interface AdminReviewItem extends OwnReviewItem {
  userId: string;
  moderatedAt: string | null;
}

export interface PublicReviewsPayload {
  averageRating: number | null;
  totalApprovedReviews: number;
  reviews: PublicReviewItem[];
  myReviews: OwnReviewItem[];
  tableReady: boolean;
  notice?: string;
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

interface RawReviewRow {
  id: string;
  user_id: string;
  author_name: string | null;
  is_verified_user: boolean | null;
  rating: number;
  review_text: string;
  status: ReviewStatus;
  moderated_at: string | null;
  created_at: string;
  updated_at: string;
}

export const MIN_REVIEW_LENGTH = 10;
export const MAX_REVIEW_LENGTH = 1500;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidReviewId(id: string): boolean {
  return UUID_PATTERN.test(id.trim());
}

export function validateReviewSubmissionInput(input: {
  rating?: unknown;
  reviewText?: unknown;
}): { rating: number; reviewText: string } {
  const numericRating =
    typeof input.rating === "number" ? input.rating : Number(input.rating);
  if (
    !Number.isInteger(numericRating) ||
    numericRating < 1 ||
    numericRating > 5
  ) {
    throw new ReviewServiceError(
      "Please select a star rating between 1 and 5.",
      400,
      "INVALID_RATING"
    );
  }

  if (typeof input.reviewText !== "string") {
    throw new ReviewServiceError(
      "Please enter your review feedback.",
      400,
      "INVALID_REVIEW_TEXT"
    );
  }

  const cleaned = sanitizeText(input.reviewText, MAX_REVIEW_LENGTH);
  if (cleaned.length < MIN_REVIEW_LENGTH) {
    throw new ReviewServiceError(
      `Review must be at least ${MIN_REVIEW_LENGTH} characters long.`,
      400,
      "REVIEW_TOO_SHORT"
    );
  }

  return {
    rating: numericRating,
    reviewText: cleaned,
  };
}

export function computeAverageStarRating(
  rows: ReadonlyArray<{ rating: number }>
): number | null {
  if (!rows.length) return null;
  const total = rows.reduce((sum, item) => sum + Number(item.rating || 0), 0);
  return Math.round((total / rows.length) * 10) / 10;
}

function formatDisplayName(rawName: string | null | undefined): string {
  const cleaned = sanitizeText(rawName || "", 60);
  if (cleaned.length >= 2) {
    return cleaned;
  }
  return "Skinbeauty4u Member";
}

function toPublicReview(row: RawReviewRow): PublicReviewItem {
  return {
    id: row.id,
    authorName: formatDisplayName(row.author_name),
    rating: Number(row.rating),
    reviewText: row.review_text,
    isVerifiedUser: Boolean(row.is_verified_user),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toOwnReview(row: RawReviewRow): OwnReviewItem {
  return {
    ...toPublicReview(row),
    status: row.status,
  };
}

function toAdminReview(row: RawReviewRow): AdminReviewItem {
  return {
    ...toOwnReview(row),
    userId: row.user_id,
    moderatedAt: row.moderated_at,
  };
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code || "";
  const msg = (error.message || "").toLowerCase();
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    msg.includes("could not find the table") ||
    msg.includes("does not exist")
  );
}

function mapSupabaseError(
  error: { code?: string; message?: string },
  fallbackMessage: string
): ReviewServiceError {
  if (isMissingTableError(error)) {
    return new ReviewServiceError(
      "Reviews database table (user_reviews) has not been applied to Supabase yet.",
      503,
      "REVIEWS_TABLE_UNCONFIGURED"
    );
  }
  if (error.code === "42501") {
    return new ReviewServiceError(
      "You do not have permission to perform this review action.",
      403,
      "FORBIDDEN"
    );
  }
  return new ReviewServiceError(fallbackMessage, 502, "SUPABASE_QUERY_ERROR");
}

function createAnonSupabaseClient(): SupabaseClient {
  const { url, publishableKey, configured } = getSupabaseConfig();
  if (!configured) {
    throw new ReviewServiceError(
      "Supabase authentication and database configuration is required for reviews.",
      503,
      "SUPABASE_UNCONFIGURED"
    );
  }
  return createSupabaseJsClient(url, publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

function createServiceRoleSupabaseClientIfConfigured(): SupabaseClient | null {
  const { url } = getSupabaseConfig();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceRoleKey) return null;
  return createSupabaseJsClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

async function getAuthenticatedSupabaseClient(): Promise<{
  client: SupabaseClient;
  authUserId: string;
  authorName: string;
  emailVerified: boolean;
}> {
  const cookieClient = await createCookieSupabaseClient();
  if (!cookieClient) {
    throw new ReviewServiceError(
      "Supabase authentication is not configured on this server.",
      503,
      "SUPABASE_UNCONFIGURED"
    );
  }

  const {
    data: { user },
    error,
  } = await cookieClient.auth.getUser();
  if (error || !user) {
    throw new ReviewServiceError(
      "Please sign in to submit or manage your review.",
      401,
      "UNAUTHORIZED"
    );
  }

  const metaName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : typeof user.user_metadata?.name === "string"
        ? user.user_metadata.name
        : user.email?.split("@")[0] || "Skinbeauty4u Member";

  return {
    client: cookieClient,
    authUserId: user.id,
    authorName: formatDisplayName(metaName),
    emailVerified: Boolean(user.email_confirmed_at || user.confirmed_at),
  };
}

const SELECT_PUBLIC_COLS =
  "id, user_id, author_name, is_verified_user, rating, review_text, status, moderated_at, created_at, updated_at";

export async function fetchPublicReviewsPayload(
  authenticatedUserId: string | null
): Promise<PublicReviewsPayload> {
  const { configured } = getSupabaseConfig();
  if (!configured) {
    return {
      averageRating: null,
      totalApprovedReviews: 0,
      reviews: [],
      myReviews: [],
      tableReady: false,
      notice: "Reviews service requires Supabase configuration.",
    };
  }

  const anonClient = createAnonSupabaseClient();
  const { data: approvedData, error: approvedErr } = await anonClient
    .from("user_reviews")
    .select(SELECT_PUBLIC_COLS)
    .eq("status", "approved")
    .order("created_at", { ascending: false })
    .limit(100);

  if (approvedErr) {
    if (isMissingTableError(approvedErr)) {
      return {
        averageRating: null,
        totalApprovedReviews: 0,
        reviews: [],
        myReviews: [],
        tableReady: false,
        notice:
          "Customer reviews will appear once the Supabase user_reviews table migration is applied.",
      };
    }
    throw mapSupabaseError(approvedErr, "Unable to load approved reviews right now.");
  }

  const approvedRows = (approvedData ?? []) as RawReviewRow[];
  const reviews = approvedRows.map(toPublicReview);
  const averageRating = computeAverageStarRating(reviews);

  let myReviews: OwnReviewItem[] = [];
  if (authenticatedUserId) {
    try {
      const cookieClient = await createCookieSupabaseClient();
      if (cookieClient) {
        const { data: ownData } = await cookieClient
          .from("user_reviews")
          .select(SELECT_PUBLIC_COLS)
          .eq("user_id", authenticatedUserId)
          .order("created_at", { ascending: false })
          .limit(30);
        if (Array.isArray(ownData)) {
          myReviews = (ownData as RawReviewRow[]).map(toOwnReview);
        }
      }
    } catch {
      myReviews = [];
    }
  }

  return {
    averageRating,
    totalApprovedReviews: reviews.length,
    reviews,
    myReviews,
    tableReady: true,
  };
}

export async function createPublishedReviewForUser(input: {
  rating: unknown;
  reviewText: unknown;
}): Promise<OwnReviewItem> {
  const validated = validateReviewSubmissionInput(input);
  const { client, authUserId, authorName, emailVerified } =
    await getAuthenticatedSupabaseClient();

  const { data, error } = await client
    .from("user_reviews")
    .insert({
      user_id: authUserId,
      author_name: authorName,
      is_verified_user: emailVerified,
      rating: validated.rating,
      review_text: validated.reviewText,
      status: "approved",
    })
    .select(SELECT_PUBLIC_COLS)
    .single();

  if (!error && data) {
    return toOwnReview(data as RawReviewRow);
  }

  // Fallback when Supabase still has the legacy pending-only INSERT RLS policy applied:
  // insert as pending, then auto-approve if the session belongs to an authorised admin.
  if (error?.code === "42501") {
    const { data: legacyData, error: legacyErr } = await client
      .from("user_reviews")
      .insert({
        user_id: authUserId,
        author_name: authorName,
        is_verified_user: emailVerified,
        rating: validated.rating,
        review_text: validated.reviewText,
        status: "pending",
      })
      .select(SELECT_PUBLIC_COLS)
      .single();

    if (legacyErr || !legacyData) {
      throw mapSupabaseError(
        legacyErr ?? error ?? {},
        "Unable to submit your review right now."
      );
    }

    const inserted = legacyData as RawReviewRow;
    const { data: promotedData } = await client
      .from("user_reviews")
      .update({
        status: "approved",
        moderated_by: authUserId,
        moderated_at: new Date().toISOString(),
      })
      .eq("id", inserted.id)
      .select(SELECT_PUBLIC_COLS)
      .single();

    return toOwnReview((promotedData as RawReviewRow | null) ?? inserted);
  }

  throw mapSupabaseError(error ?? {}, "Unable to submit your review right now.");
}

export async function updateOwnReviewForUser(
  reviewId: string,
  input: { rating: unknown; reviewText: unknown }
): Promise<OwnReviewItem> {
  if (!isValidReviewId(reviewId)) {
    throw new ReviewServiceError("Invalid review ID.", 400, "INVALID_REVIEW_ID");
  }
  const validated = validateReviewSubmissionInput(input);
  const { client, authUserId } = await getAuthenticatedSupabaseClient();

  const { data, error } = await client
    .from("user_reviews")
    .update({
      rating: validated.rating,
      review_text: validated.reviewText,
      status: "approved",
    })
    .eq("id", reviewId)
    .eq("user_id", authUserId)
    .select(SELECT_PUBLIC_COLS)
    .single();

  if (error || !data) {
    if (error?.code === "PGRST116") {
      throw new ReviewServiceError(
        "Review not found or you do not have permission to edit it.",
        404,
        "NOT_FOUND"
      );
    }
    throw mapSupabaseError(error ?? {}, "Unable to update your review right now.");
  }

  return toOwnReview(data as RawReviewRow);
}

export async function deleteOwnReviewForUser(reviewId: string): Promise<void> {
  if (!isValidReviewId(reviewId)) {
    throw new ReviewServiceError("Invalid review ID.", 400, "INVALID_REVIEW_ID");
  }
  const { client, authUserId } = await getAuthenticatedSupabaseClient();

  const { data, error } = await client
    .from("user_reviews")
    .delete()
    .eq("id", reviewId)
    .eq("user_id", authUserId)
    .select("id");

  if (error) {
    throw mapSupabaseError(error, "Unable to delete your review right now.");
  }
  if (!Array.isArray(data) || data.length === 0) {
    throw new ReviewServiceError(
      "Review not found or already deleted.",
      404,
      "NOT_FOUND"
    );
  }
}

async function getAdminSupabaseClient(): Promise<{
  client: SupabaseClient;
  adminUserId: string;
}> {
  const serviceClient = createServiceRoleSupabaseClientIfConfigured();
  const cookieClient = await createCookieSupabaseClient();
  if (!cookieClient) {
    throw new ReviewServiceError(
      "Supabase authentication is not configured.",
      503,
      "SUPABASE_UNCONFIGURED"
    );
  }
  const {
    data: { user },
    error,
  } = await cookieClient.auth.getUser();
  if (error || !user) {
    throw new ReviewServiceError("Authentication required.", 401, "UNAUTHORIZED");
  }
  return {
    client: serviceClient ?? cookieClient,
    adminUserId: user.id,
  };
}

export async function fetchAllReviewsForAdmin(
  statusFilter?: ReviewStatus | "all"
): Promise<{ tableReady: boolean; reviews: AdminReviewItem[]; notice?: string }> {
  const { client } = await getAdminSupabaseClient();
  let query = client
    .from("user_reviews")
    .select(SELECT_PUBLIC_COLS)
    .order("created_at", { ascending: false })
    .limit(200);

  if (statusFilter && statusFilter !== "all") {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error)) {
      return {
        tableReady: false,
        reviews: [],
        notice:
          "Apply supabase/migrations/20261224_user_reviews.sql in Supabase SQL Editor to enable review moderation.",
      };
    }
    throw mapSupabaseError(error, "Unable to load submitted reviews for moderation.");
  }

  return {
    tableReady: true,
    reviews: ((data ?? []) as RawReviewRow[]).map(toAdminReview),
  };
}

export async function moderateReviewAsAdmin(
  reviewId: string,
  nextStatus: "approved" | "rejected"
): Promise<AdminReviewItem> {
  if (!isValidReviewId(reviewId)) {
    throw new ReviewServiceError("Invalid review ID.", 400, "INVALID_REVIEW_ID");
  }
  const { client, adminUserId } = await getAdminSupabaseClient();

  const { data, error } = await client
    .from("user_reviews")
    .update({
      status: nextStatus,
      moderated_by: adminUserId,
      moderated_at: new Date().toISOString(),
    })
    .eq("id", reviewId)
    .select(SELECT_PUBLIC_COLS)
    .single();

  if (error || !data) {
    if (error?.code === "PGRST116") {
      throw new ReviewServiceError("Review not found.", 404, "NOT_FOUND");
    }
    throw mapSupabaseError(error ?? {}, "Unable to update review status.");
  }

  return toAdminReview(data as RawReviewRow);
}

export async function deleteReviewAsAdmin(reviewId: string): Promise<void> {
  if (!isValidReviewId(reviewId)) {
    throw new ReviewServiceError("Invalid review ID.", 400, "INVALID_REVIEW_ID");
  }
  const { client } = await getAdminSupabaseClient();

  const { data, error } = await client
    .from("user_reviews")
    .delete()
    .eq("id", reviewId)
    .select("id");

  if (error) {
    throw mapSupabaseError(error, "Unable to delete review right now.");
  }
  if (!Array.isArray(data) || data.length === 0) {
    throw new ReviewServiceError("Review not found.", 404, "NOT_FOUND");
  }
}
