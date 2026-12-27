-- Skinbeauty4u Customer Reviews (`public.user_reviews`) Complete Schema, Duplicate Guard & CEO-Only Delete RLS
-- Safe & idempotent: runs cleanly whether `user_reviews` is brand-new or upgrading from earlier migrations.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Ensure base table exists with all required fields
CREATE TABLE IF NOT EXISTS public.user_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL DEFAULT 'Skinbeauty4u Member',
  is_verified_user BOOLEAN NOT NULL DEFAULT FALSE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_text TEXT NULL,
  analysis_id TEXT NULL,
  status TEXT NOT NULL DEFAULT 'published',
  moderated_by UUID NULL,
  moderated_at TIMESTAMPTZ NULL,
  deleted_at TIMESTAMPTZ NULL,
  deleted_by UUID NULL,
  deletion_reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Upgrade existing columns safely if an older migration created the table
ALTER TABLE public.user_reviews
  ADD COLUMN IF NOT EXISTS author_name TEXT NOT NULL DEFAULT 'Skinbeauty4u Member',
  ADD COLUMN IF NOT EXISTS is_verified_user BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS analysis_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS deleted_by UUID NULL,
  ADD COLUMN IF NOT EXISTS deletion_reason TEXT NULL;

ALTER TABLE public.user_reviews
  ALTER COLUMN review_text DROP NOT NULL;

ALTER TABLE public.user_reviews
  DROP CONSTRAINT IF EXISTS user_reviews_review_text_check;

ALTER TABLE public.user_reviews
  ADD CONSTRAINT user_reviews_review_text_check
  CHECK (review_text IS NULL OR char_length(btrim(review_text)) <= 1500);

ALTER TABLE public.user_reviews
  DROP CONSTRAINT IF EXISTS user_reviews_rating_check;

ALTER TABLE public.user_reviews
  ADD CONSTRAINT user_reviews_rating_check
  CHECK (rating BETWEEN 1 AND 5);

ALTER TABLE public.user_reviews
  DROP CONSTRAINT IF EXISTS user_reviews_author_name_check;

ALTER TABLE public.user_reviews
  ADD CONSTRAINT user_reviews_author_name_check
  CHECK (char_length(btrim(author_name)) BETWEEN 1 AND 80);

ALTER TABLE public.user_reviews
  DROP CONSTRAINT IF EXISTS user_reviews_status_check;

ALTER TABLE public.user_reviews
  ADD CONSTRAINT user_reviews_status_check
  CHECK (status IN ('published', 'approved', 'deleted', 'pending', 'rejected'));

ALTER TABLE public.user_reviews
  ALTER COLUMN status SET DEFAULT 'published';

-- Publish existing non-deleted reviews immediately so homepage footer stays up to date
UPDATE public.user_reviews
SET status = 'published',
    updated_at = NOW()
WHERE status IN ('pending', 'approved')
  AND deleted_at IS NULL;

-- 3. Indexes & Duplicate Prevention
-- General account reviews (submitted without AI skin analysis): strictly one active review per account
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_reviews_user_general_active
  ON public.user_reviews (user_id)
  WHERE analysis_id IS NULL
    AND deleted_at IS NULL
    AND status <> 'deleted';

-- Analysis-linked reviews: strictly one active review per (user_id, analysis_id)
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_reviews_user_analysis_active
  ON public.user_reviews (user_id, analysis_id)
  WHERE analysis_id IS NOT NULL
    AND deleted_at IS NULL
    AND status <> 'deleted';

CREATE INDEX IF NOT EXISTS idx_user_reviews_published_created
  ON public.user_reviews (created_at DESC)
  WHERE deleted_at IS NULL
    AND status IN ('published', 'approved');

CREATE INDEX IF NOT EXISTS idx_user_reviews_user_id_created_at
  ON public.user_reviews (user_id, created_at DESC);

-- 4. Server-verified CEO helper (`skinbeauty.support@gmail.com`)
CREATE OR REPLACE FUNCTION public.is_skinbeauty_ceo()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = (SELECT auth.uid())
      AND (u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL)
      AND LOWER(TRIM(COALESCE(u.email, ''))) = 'skinbeauty.support@gmail.com'
      AND (
        to_regclass('public.user_credit_accounts') IS NULL
        OR NOT EXISTS (
          SELECT 1
          FROM public.user_credit_accounts a
          WHERE a.user_id = u.id
            AND a.account_status = 'suspended'
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_skinbeauty_ceo() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_skinbeauty_ceo() TO authenticated;

-- 5. Metadata & CEO-only deletion trigger
CREATE OR REPLACE FUNCTION public.sync_user_review_metadata()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_confirmed BOOLEAN := FALSE;
  v_meta_name TEXT := '';
  v_email TEXT := '';
BEGIN
  SELECT
    (u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL),
    COALESCE(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', ''),
    COALESCE(u.email, '')
  INTO v_confirmed, v_meta_name, v_email
  FROM auth.users u
  WHERE u.id = NEW.user_id;

  NEW.is_verified_user := COALESCE(v_confirmed, FALSE);
  NEW.review_text := NULLIF(BTRIM(COALESCE(NEW.review_text, '')), '');

  IF btrim(COALESCE(NEW.author_name, '')) = '' OR NEW.author_name = 'Skinbeauty4u Member' THEN
    NEW.author_name := LEFT(
      COALESCE(
        NULLIF(btrim(v_meta_name), ''),
        NULLIF(SPLIT_PART(v_email, '@', 1), ''),
        'Skinbeauty4u Member'
      ),
      80
    );
  ELSE
    NEW.author_name := LEFT(btrim(NEW.author_name), 80);
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.status := 'published';
    NEW.deleted_at := NULL;
    NEW.deleted_by := NULL;
    NEW.deletion_reason := NULL;
    NEW.moderated_by := NULL;
    NEW.moderated_at := NULL;
    NEW.created_at := COALESCE(NEW.created_at, NOW());
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.user_id := OLD.user_id;
    NEW.created_at := OLD.created_at;
    NEW.updated_at := NOW();
    IF NEW.deleted_at IS NOT NULL OR NEW.status = 'deleted' THEN
      IF NOT public.is_skinbeauty_ceo() THEN
        RAISE EXCEPTION 'Only authorized CEO accounts can delete reviews.';
      END IF;
      NEW.status := 'deleted';
      NEW.deleted_at := COALESCE(NEW.deleted_at, NOW());
      NEW.deleted_by := COALESCE(NEW.deleted_by, (SELECT auth.uid()));
    ELSE
      NEW.status := 'published';
      NEW.deleted_at := NULL;
      NEW.deleted_by := NULL;
      NEW.deletion_reason := NULL;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_user_review_metadata() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_user_reviews_sync_metadata ON public.user_reviews;
CREATE TRIGGER trg_user_reviews_sync_metadata
  BEFORE INSERT OR UPDATE ON public.user_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_user_review_metadata();

-- 6. Strict Row Level Security (RLS)
ALTER TABLE public.user_reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_reviews FROM PUBLIC, anon, authenticated;
-- Public visitors (anon) receive SELECT strictly on safe display columns (never user_id/moderated_by/deleted_by)
GRANT SELECT (id, author_name, is_verified_user, rating, review_text, analysis_id, status, created_at, updated_at) ON public.user_reviews TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_reviews TO authenticated;

-- Public & authenticated visitors read non-deleted published reviews for footer display
DROP POLICY IF EXISTS "Public read approved user reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "Public read published user reviews" ON public.user_reviews;
CREATE POLICY "Public read published user reviews"
  ON public.user_reviews
  FOR SELECT
  TO anon, authenticated
  USING (
    status IN ('published', 'approved')
    AND deleted_at IS NULL
  );

-- Authenticated authors read their own non-deleted reviews
DROP POLICY IF EXISTS "Users read own reviews" ON public.user_reviews;
CREATE POLICY "Users read own reviews"
  ON public.user_reviews
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND deleted_at IS NULL
    AND status <> 'deleted'
  );

-- Authorized CEO reads all reviews including audit/deleted state
DROP POLICY IF EXISTS "Admins read all reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "CEO read all reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "CEO reads all reviews" ON public.user_reviews;
CREATE POLICY "CEO reads all reviews"
  ON public.user_reviews
  FOR SELECT
  TO authenticated
  USING (public.is_skinbeauty_ceo());

-- Authenticated users submit their own reviews without requiring skin analysis
DROP POLICY IF EXISTS "Authenticated users insert pending reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "Authenticated users insert own review" ON public.user_reviews;
DROP POLICY IF EXISTS "Authenticated users insert approved reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "Authenticated users insert published reviews" ON public.user_reviews;
CREATE POLICY "Authenticated users insert published reviews"
  ON public.user_reviews
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND status IN ('published', 'approved')
    AND deleted_at IS NULL
    AND rating BETWEEN 1 AND 5
    AND (review_text IS NULL OR char_length(btrim(review_text)) <= 1500)
  );

-- Authenticated authors can edit only their own active reviews
DROP POLICY IF EXISTS "Users update own reviews" ON public.user_reviews;
CREATE POLICY "Users update own reviews"
  ON public.user_reviews
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND deleted_at IS NULL
    AND status <> 'deleted'
  )
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND status IN ('published', 'approved')
    AND deleted_at IS NULL
    AND rating BETWEEN 1 AND 5
    AND (review_text IS NULL OR char_length(btrim(review_text)) <= 1500)
  );

-- ONLY authorized CEO accounts may delete reviews (hard DELETE or soft-delete UPDATE)
DROP POLICY IF EXISTS "Admins moderate reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "CEO update any review" ON public.user_reviews;
DROP POLICY IF EXISTS "CEO updates or soft deletes reviews" ON public.user_reviews;
CREATE POLICY "CEO updates or soft deletes reviews"
  ON public.user_reviews
  FOR UPDATE
  TO authenticated
  USING (public.is_skinbeauty_ceo())
  WITH CHECK (public.is_skinbeauty_ceo());

DROP POLICY IF EXISTS "Users or admins delete reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "CEO delete any review" ON public.user_reviews;
DROP POLICY IF EXISTS "CEO deletes reviews" ON public.user_reviews;
CREATE POLICY "CEO deletes reviews"
  ON public.user_reviews
  FOR DELETE
  TO authenticated
  USING (public.is_skinbeauty_ceo());

-- 7. Authorized CEO delete RPC with audit log
CREATE OR REPLACE FUNCTION public.ceo_delete_review(
  p_review_id UUID,
  p_reason TEXT DEFAULT 'Removed by authorized CEO'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor_email TEXT := '';
  v_clean_reason TEXT := COALESCE(NULLIF(BTRIM(p_reason), ''), 'Removed by authorized CEO');
  v_deleted_id UUID;
BEGIN
  IF NOT public.is_skinbeauty_ceo() THEN
    RAISE EXCEPTION 'Unauthorized: CEO authorization required to delete reviews.';
  END IF;

  SELECT LOWER(TRIM(COALESCE(email, '')))
  INTO v_actor_email
  FROM auth.users
  WHERE id = (SELECT auth.uid());

  UPDATE public.user_reviews
  SET status = 'deleted',
      deleted_at = NOW(),
      deleted_by = (SELECT auth.uid()),
      deletion_reason = v_clean_reason,
      moderated_by = (SELECT auth.uid()),
      moderated_at = NOW(),
      updated_at = NOW()
  WHERE id = p_review_id
    AND deleted_at IS NULL
  RETURNING id INTO v_deleted_id;

  IF v_deleted_id IS NULL THEN
    RETURN FALSE;
  END IF;

  IF to_regclass('public.ceo_audit_logs') IS NOT NULL THEN
    INSERT INTO public.ceo_audit_logs (
      actor_user_id,
      actor_email,
      action_type,
      target_type,
      target_id,
      reason,
      details
    )
    VALUES (
      (SELECT auth.uid()),
      v_actor_email,
      'review_deleted',
      'user_review',
      p_review_id::text,
      v_clean_reason,
      jsonb_build_object('soft_deleted', true)
    );
  END IF;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.ceo_delete_review(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ceo_delete_review(UUID, TEXT) TO authenticated;
