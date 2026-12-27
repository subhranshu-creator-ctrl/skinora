import { createClient as createSupabaseJsClient, type SupabaseClient } from "@supabase/supabase-js";
import { sanitizeText } from "@/lib/ai/security";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient as createCookieSupabaseClient } from "@/lib/supabase/server";

export type ReviewStatus =
  | "published"
  | "approved"
  | "pending"
  | "rejected"
  | "deleted";

export interface PublicReviewItem {
  id: string;
  analysisId: string | null;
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
  deletedAt: string | null;
  deletedBy: string | null;
  deletionReason: string | null;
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
  analysis_id?: string | null;
  author_name: string | null;
  is_verified_user: boolean | null;
  rating: number;
  review_text: string | null;
  status: ReviewStatus;
  moderated_at: string | null;
  deleted_at?: string | null;
  deleted_by?: string | null;
  deletion_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export const MIN_REVIEW_LENGTH = 0;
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

  if (input.reviewText === undefined || input.reviewText === null) {
    return { rating: numericRating, reviewText: "" };
  }

  if (typeof input.reviewText !== "string") {
    throw new ReviewServiceError(
      "Review feedback must be text.",
      400,
      "INVALID_REVIEW_TEXT"
    );
  }

  const trimmedRaw = input.reviewText.trim();
  if (trimmedRaw.length === 0) {
    return { rating: numericRating, reviewText: "" };
  }

  if (trimmedRaw.length > MAX_REVIEW_LENGTH) {
    throw new ReviewServiceError(
      `Review feedback must be ${MAX_REVIEW_LENGTH} characters or fewer.`,
      400,
      "REVIEW_TOO_LONG"
    );
  }

  if (/<\/?(script|iframe|object|embed|style)\b/i.test(trimmedRaw)) {
    throw new ReviewServiceError(
      "Please enter valid review feedback without HTML or script tags.",
      400,
      "INVALID_REVIEW_TEXT"
    );
  }

  const cleaned = sanitizeText(trimmedRaw, MAX_REVIEW_LENGTH);
  if (cleaned.length === 0) {
    throw new ReviewServiceError(
      "Please enter valid review feedback without HTML or script tags.",
      400,
      "INVALID_REVIEW_TEXT"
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
    analysisId: row.analysis_id ?? null,
    authorName: formatDisplayName(row.author_name),
    rating: Number(row.rating),
    reviewText: (row.review_text ?? "").trim(),
    isVerifiedUser: Boolean(row.is_verified_user),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toOwnReview(row: RawReviewRow): OwnReviewItem {
  return {
    ...toPublicReview(row),
    status: row.status === "approved" ? "published" : row.status,
  };
}

function toAdminReview(row: RawReviewRow): AdminReviewItem {
  return {
    ...toOwnReview(row),
    userId: row.user_id,
    moderatedAt: row.moderated_at,
    deletedAt: row.deleted_at ?? null,
    deletedBy: row.deleted_by ?? null,
    deletionReason: row.deletion_reason ?? null,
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

function isMissingUpgradeColumnError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  const code = error.code || "";
  const msg = (error.message || "").toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    msg.includes("deleted_at") ||
    msg.includes("analysis_id") ||
    msg.includes("deletion_reason")
  );
}

function formatPermissionError(
  error: { code?: string; message?: string } | null
): ReviewServiceError {
  const msg = (error?.message || "").toLowerCase();
  if (msg.includes("permission denied for table")) {
    return new ReviewServiceError(
      "Database table permissions for user_reviews need updating in Supabase.",
      503,
      "REVIEWS_PERMISSION_UNCONFIGURED"
    );
  }
  return new ReviewServiceError(
    "You do not have permission to perform this review action.",
    403,
    "FORBIDDEN"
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
  if (error.code === "23505") {
    const msg = (error.message || "").toLowerCase();
    const isAccountDup =
      msg.includes("uq_user_reviews_user_general_active") ||
      msg.includes("user_reviews_user_id_unique");
    return new ReviewServiceError(
      isAccountDup
        ? "You have already submitted a review for your account. You can edit your existing review anytime."
        : "You have already submitted a review for this skin analysis.",
      409,
      isAccountDup ? "DUPLICATE_ACCOUNT_REVIEW" : "DUPLICATE_ANALYSIS_REVIEW"
    );
  }
  if (error.code === "42501") {
    return formatPermissionError(error);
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

// Public queries NEVER select private columns (user_id, moderated_at, deleted_at, deleted_by, deletion_reason)
const SELECT_PUBLIC_FULL_COLS =
  "id, analysis_id, author_name, is_verified_user, rating, review_text, status, created_at, updated_at";
const SELECT_PUBLIC_BASE_COLS =
  "id, author_name, is_verified_user, rating, review_text, status, created_at, updated_at";
const SELECT_LEGACY_COLS =
  "id, user_id, author_name, is_verified_user, rating, review_text, status, moderated_at, created_at, updated_at";
const SELECT_FULL_COLS =
  "id, user_id, analysis_id, author_name, is_verified_user, rating, review_text, status, moderated_at, deleted_at, deleted_by, deletion_reason, created_at, updated_at";

async function resolveAuthorDisplayName(
  client: SupabaseClient,
  authUserId: string,
  fallbackName: string
): Promise<string> {
  try {
    const { data } = await client
      .from("user_profiles")
      .select("full_name")
      .eq("id", authUserId)
      .maybeSingle();
    if (data && typeof data.full_name === "string") {
      return formatDisplayName(data.full_name);
    }
  } catch {
    // Use auth metadata name fallback
  }
  return fallbackName;
}

async function resolveReviewTargetAnalysis(params: {
  client: SupabaseClient;
  authUserId: string;
  requestedAnalysisId?: string | null;
}): Promise<string | null> {
  const requestedId =
    typeof params.requestedAnalysisId === "string"
      ? params.requestedAnalysisId.trim()
      : "";

<<<<<<< HEAD
  if (requestedId && !isValidReviewId(requestedId)) {
    throw new ReviewServiceError(
      "The selected skin analysis was not found under your account.",
      403,
      "ANALYSIS_NOT_ELIGIBLE"
    );
  }

  let legacyReviewSchema = false;
=======
>>>>>>> cc980c94a4e6b9bdcd6e0c248969072cd97205fb
  let existingRows: {
    id: string;
    analysis_id?: string | null;
    status?: string;
    deleted_at?: string | null;
  }[] = [];

<<<<<<< HEAD
  const fullExisting = await params.client
=======
  const existingFull = await params.client
>>>>>>> cc980c94a4e6b9bdcd6e0c248969072cd97205fb
    .from("user_reviews")
    .select("id, analysis_id, status, deleted_at")
    .eq("user_id", params.authUserId);

<<<<<<< HEAD
  if (fullExisting.error && isMissingUpgradeColumnError(fullExisting.error)) {
    legacyReviewSchema = true;
    const legacyExisting = await params.client
      .from("user_reviews")
      .select("id, status")
      .eq("user_id", params.authUserId);
    if (!legacyExisting.error && Array.isArray(legacyExisting.data)) {
      existingRows = legacyExisting.data as typeof existingRows;
    }
  } else if (!fullExisting.error && Array.isArray(fullExisting.data)) {
    existingRows = fullExisting.data as typeof existingRows;
=======
  if (!existingFull.error && Array.isArray(existingFull.data)) {
    existingRows = existingFull.data as typeof existingRows;
  } else if (existingFull.error && isMissingUpgradeColumnError(existingFull.error)) {
    const existingLegacy = await params.client
      .from("user_reviews")
      .select("id, status")
      .eq("user_id", params.authUserId);
    if (!existingLegacy.error && Array.isArray(existingLegacy.data)) {
      existingRows = existingLegacy.data as typeof existingRows;
    }
>>>>>>> cc980c94a4e6b9bdcd6e0c248969072cd97205fb
  }

  const activeReviews = existingRows.filter(
    (r) => !r.deleted_at && r.status !== "deleted"
  );

  // Case 1: Specific skin analysis review requested
  if (requestedId) {
    let { data: skinRecord, error: analysisErr } = await params.client
      .from("user_analyses")
      .select("id, user_id, analysis_type, focus, status")
      .eq("id", requestedId)
      .eq("user_id", params.authUserId)
      .neq("focus", "hair-and-scalp")
      .maybeSingle();

    if (analysisErr && isMissingTableError(analysisErr)) {
      const legacyTableRes = await params.client
        .from("analysis_records")
        .select("id, focus")
        .eq("id", requestedId)
        .eq("user_id", params.authUserId)
        .neq("focus", "hair-and-scalp")
        .maybeSingle();
      skinRecord = legacyTableRes.data
        ? {
            id: legacyTableRes.data.id,
            user_id: params.authUserId,
            analysis_type: "skin",
            focus: legacyTableRes.data.focus,
            status: "completed",
          }
        : null;
      analysisErr = legacyTableRes.error;
    }

    if (analysisErr && !isMissingTableError(analysisErr)) {
      throw mapSupabaseError(
        analysisErr,
        "Unable to verify your skin analysis eligibility right now."
      );
    }

    const recordStatus =
      skinRecord && typeof skinRecord.status === "string"
        ? skinRecord.status
        : "completed";
    const recordType =
      skinRecord && typeof skinRecord.analysis_type === "string"
        ? skinRecord.analysis_type
        : "skin";

    if (
      !skinRecord ||
      recordStatus !== "completed" ||
      recordType === "hair" ||
      skinRecord.focus === "hair-and-scalp"
    ) {
      throw new ReviewServiceError(
        "The selected skin analysis was not found under your account.",
        403,
        "ANALYSIS_NOT_ELIGIBLE"
      );
    }

    if (legacyReviewSchema) {
      if (activeReviews.length > 0) {
        throw new ReviewServiceError(
          "You have already submitted a review for your account. You can edit your existing review anytime.",
          409,
          "DUPLICATE_ACCOUNT_REVIEW"
        );
      }
      return requestedId;
    }

    if (activeReviews.some((r) => r.analysis_id === requestedId)) {
      throw new ReviewServiceError(
        "You have already submitted a review for this skin analysis.",
        409,
        "DUPLICATE_ANALYSIS_REVIEW"
      );
    }
    return requestedId;
  }

  // Case 2: Account-level review submitted without requiring AI skin analysis (1 general review per user)
  const hasGeneralAccountReview = legacyReviewSchema
    ? activeReviews.length > 0
    : activeReviews.some((r) => !r.analysis_id);
  if (hasGeneralAccountReview) {
    throw new ReviewServiceError(
      "You have already submitted a review for your account. You can edit your existing review anytime.",
      409,
      "DUPLICATE_ACCOUNT_REVIEW"
    );
  }

  return null;
}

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
  let approvedData: unknown[] | null = null;
  let approvedErr: { code?: string; message?: string } | null = null;

  const fullQuery = await anonClient
    .from("user_reviews")
    .select(SELECT_PUBLIC_FULL_COLS)
    .in("status", ["published", "approved"])
    .order("created_at", { ascending: false })
    .limit(100);

  if (
    fullQuery.error &&
    (isMissingUpgradeColumnError(fullQuery.error) ||
      fullQuery.error.code === "42501")
  ) {
    const legacyQuery = await anonClient
      .from("user_reviews")
      .select(SELECT_PUBLIC_BASE_COLS)
      .in("status", ["published", "approved"])
      .order("created_at", { ascending: false })
      .limit(100);
    approvedData = legacyQuery.data as unknown[] | null;
    approvedErr = legacyQuery.error;
  } else {
    approvedData = fullQuery.data as unknown[] | null;
    approvedErr = fullQuery.error;
  }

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
    throw mapSupabaseError(approvedErr, "Unable to load published reviews right now.");
  }

  const approvedRows = (approvedData ?? []) as RawReviewRow[];
  const reviews = approvedRows
    .filter((r) => !r.deleted_at && r.status !== "deleted")
    .map(toPublicReview);
  const averageRating = computeAverageStarRating(reviews);

  let myReviews: OwnReviewItem[] = [];
  if (authenticatedUserId) {
    try {
      const cookieClient = await createCookieSupabaseClient();
      if (cookieClient) {
        const { data: authCheck } = await cookieClient.auth.getUser();
        const verifiedUid = authCheck?.user?.id ?? null;
        if (verifiedUid) {
          const ownFull = await cookieClient
            .from("user_reviews")
            .select(SELECT_PUBLIC_FULL_COLS)
            .eq("user_id", verifiedUid)
            .is("deleted_at", null)
            .neq("status", "deleted")
            .order("created_at", { ascending: false })
            .limit(50);
          if (!ownFull.error && Array.isArray(ownFull.data)) {
            myReviews = (ownFull.data as RawReviewRow[]).map(toOwnReview);
          } else if (
            ownFull.error &&
            (isMissingUpgradeColumnError(ownFull.error) ||
              ownFull.error.code === "42501")
          ) {
            const ownLegacy = await cookieClient
              .from("user_reviews")
              .select(SELECT_PUBLIC_BASE_COLS)
              .eq("user_id", verifiedUid)
              .order("created_at", { ascending: false })
              .limit(50);
            if (Array.isArray(ownLegacy.data)) {
              myReviews = (ownLegacy.data as RawReviewRow[])
                .filter((r) => !r.deleted_at && r.status !== "deleted")
                .map(toOwnReview);
            }
          }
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
  reviewText?: unknown;
  analysisId?: unknown;
}): Promise<OwnReviewItem> {
  const validated = validateReviewSubmissionInput(input);
  const { client, authUserId, authorName: fallbackName, emailVerified } =
    await getAuthenticatedSupabaseClient();

  const authorName = await resolveAuthorDisplayName(
    client,
    authUserId,
    fallbackName
  );
  const targetAnalysisId = await resolveReviewTargetAnalysis({
    client,
    authUserId,
    requestedAnalysisId:
      typeof input.analysisId === "string" ? input.analysisId : null,
  });

  const { data, error } = await client
    .from("user_reviews")
    .insert({
      user_id: authUserId,
      ...(targetAnalysisId ? { analysis_id: targetAnalysisId } : {}),
      author_name: authorName,
      is_verified_user: emailVerified,
      rating: validated.rating,
      review_text: validated.reviewText,
      status: "published",
    })
    .select(SELECT_PUBLIC_FULL_COLS)
    .single();

  if (!error && data) {
    return toOwnReview(data as RawReviewRow);
  }

  // Fallback when DB has legacy schema (no analysis_id, missing column grants, or requires approved/pending status)
  if (
    error &&
    (isMissingUpgradeColumnError(error) || error.code === "42501" || error.code === "23514")
  ) {
    const legacyText =
      validated.reviewText.length >= 10
        ? validated.reviewText
        : `${validated.rating}/5 rating submitted for skin analysis.`;
    for (const fallbackStatus of ["approved", "pending"] as const) {
      const attempt = await client
        .from("user_reviews")
        .insert({
          user_id: authUserId,
          author_name: authorName,
          is_verified_user: emailVerified,
          rating: validated.rating,
          review_text: legacyText,
          status: fallbackStatus,
        })
        .select(SELECT_PUBLIC_BASE_COLS)
        .single();

      if (!attempt.error && attempt.data) {
        return toOwnReview(attempt.data as RawReviewRow);
      }
      if (attempt.error && attempt.error.code !== "42501" && attempt.error.code !== "23514") {
        throw mapSupabaseError(
          attempt.error,
          "Unable to submit your review right now."
        );
      }
    }
  }

  throw mapSupabaseError(error ?? {}, "Unable to submit your review right now.");
}

export async function updateOwnReviewForUser(
  reviewId: string,
  input: { rating: unknown; reviewText?: unknown }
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
      status: "published",
    })
    .eq("id", reviewId)
    .eq("user_id", authUserId)
    .is("deleted_at", null)
    .select(SELECT_PUBLIC_FULL_COLS)
    .single();

  if (
    error &&
    (isMissingUpgradeColumnError(error) || error.code === "42501" || error.code === "23514")
  ) {
    const legacyText =
      validated.reviewText.length >= 10
        ? validated.reviewText
        : `${validated.rating}/5 rating submitted for skin analysis.`;
    for (const fallbackStatus of ["approved", "pending"] as const) {
      const legacyUpdate = await client
        .from("user_reviews")
        .update({
          rating: validated.rating,
          review_text: legacyText,
          status: fallbackStatus,
        })
        .eq("id", reviewId)
        .eq("user_id", authUserId)
        .select(SELECT_PUBLIC_BASE_COLS)
        .single();
      if (!legacyUpdate.error && legacyUpdate.data) {
        return toOwnReview(legacyUpdate.data as RawReviewRow);
      }
      if (
        legacyUpdate.error &&
        legacyUpdate.error.code !== "42501" &&
        legacyUpdate.error.code !== "23514"
      ) {
        throw mapSupabaseError(
          legacyUpdate.error,
          "Unable to update your review right now."
        );
      }
    }
  }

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
    .select(SELECT_FULL_COLS)
    .order("created_at", { ascending: false })
    .limit(250);

  if (statusFilter === "deleted") {
    query = query.or("status.eq.deleted,deleted_at.not.is.null");
  } else {
    query = query.is("deleted_at", null).neq("status", "deleted");
  }

  const { data, error } = await query;
  if (error && isMissingUpgradeColumnError(error)) {
    const legacy = await client
      .from("user_reviews")
      .select(SELECT_LEGACY_COLS)
      .order("created_at", { ascending: false })
      .limit(250);
    if (legacy.error) {
      if (isMissingTableError(legacy.error)) {
        return {
          tableReady: false,
          reviews: [],
          notice:
            "Apply supabase/migrations/20261224_user_reviews.sql and 20261225_automatic_reviews_system.sql in Supabase SQL Editor.",
        };
      }
      throw mapSupabaseError(
        legacy.error,
        "Unable to load submitted reviews right now."
      );
    }
    return {
      tableReady: true,
      reviews: ((legacy.data ?? []) as RawReviewRow[]).map(toAdminReview),
    };
  }

  if (error) {
    if (isMissingTableError(error)) {
      return {
        tableReady: false,
        reviews: [],
        notice:
          "Apply supabase/migrations/20261224_user_reviews.sql and 20261225_automatic_reviews_system.sql in Supabase SQL Editor.",
      };
    }
    throw mapSupabaseError(error, "Unable to load submitted reviews right now.");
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
  const mappedStatus = nextStatus === "approved" ? "published" : "deleted";

  const { data, error } = await client
    .from("user_reviews")
    .update(
      mappedStatus === "deleted"
        ? {
            status: "deleted",
            deleted_at: new Date().toISOString(),
            deleted_by: adminUserId,
            moderated_by: adminUserId,
            moderated_at: new Date().toISOString(),
          }
        : {
            status: "published",
            deleted_at: null,
            deleted_by: null,
            moderated_by: adminUserId,
            moderated_at: new Date().toISOString(),
          }
    )
    .eq("id", reviewId)
    .select(SELECT_FULL_COLS)
    .single();

  if (error || !data) {
    if (error?.code === "PGRST116") {
      throw new ReviewServiceError("Review not found.", 404, "NOT_FOUND");
    }
    throw mapSupabaseError(error ?? {}, "Unable to update review status.");
  }

  return toAdminReview(data as RawReviewRow);
}

export async function deleteReviewAsAdmin(
  reviewId: string,
  reason = "Removed by authorized official"
): Promise<void> {
  if (!isValidReviewId(reviewId)) {
    throw new ReviewServiceError("Invalid review ID.", 400, "INVALID_REVIEW_ID");
  }
  const { client, adminUserId } = await getAdminSupabaseClient();
  const cookieClient = await createCookieSupabaseClient();

  if (cookieClient) {
    const rpcRes = await cookieClient.rpc("ceo_delete_review", {
      p_review_id: reviewId,
      p_reason: reason,
    });
    if (!rpcRes.error) {
      if (rpcRes.data === false) {
        throw new ReviewServiceError(
          "Review not found or already deleted.",
          404,
          "NOT_FOUND"
        );
      }
      return;
    }
  }

  const softRes = await client
    .from("user_reviews")
    .update({
      status: "deleted",
      deleted_at: new Date().toISOString(),
      deleted_by: adminUserId,
      deletion_reason: reason,
      moderated_by: adminUserId,
      moderated_at: new Date().toISOString(),
    })
    .eq("id", reviewId)
    .is("deleted_at", null)
    .select("id");

  if (!softRes.error) {
    if (!Array.isArray(softRes.data) || softRes.data.length === 0) {
      throw new ReviewServiceError(
        "Review not found or already deleted.",
        404,
        "NOT_FOUND"
      );
    }
    return;
  }

  if (isMissingUpgradeColumnError(softRes.error)) {
    const hardRes = await client
      .from("user_reviews")
      .delete()
      .eq("id", reviewId)
      .select("id");
    if (hardRes.error) {
      throw mapSupabaseError(hardRes.error, "Unable to delete review right now.");
    }
    if (!Array.isArray(hardRes.data) || hardRes.data.length === 0) {
      throw new ReviewServiceError("Review not found.", 404, "NOT_FOUND");
    }
    return;
  }

  throw mapSupabaseError(softRes.error, "Unable to delete review right now.");
}
