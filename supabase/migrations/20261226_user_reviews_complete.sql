-- SKINBEAUTY4U User Reviews Migration (Idempotent)
-- Ensures public.user_reviews supports:
-- 1. Rating (1-5), optional review_text, unique review per user_id, created_at & updated_at
-- 2. Authenticated users submit and edit their own review without requiring AI analysis
-- 3. Automatic publication in homepage footer (status = 'approved')
-- 4. Strictly CEO-only deletion via verified CEO email

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Private schema for SECURITY DEFINER helpers (never exposed on PostgREST /rpc/)
CREATE SCHEMA IF NOT EXISTS app_internal;
REVOKE ALL ON SCHEMA app_internal FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA app_internal TO authenticated;

CREATE OR REPLACE FUNCTION app_internal.is_skinbeauty_ceo()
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
  );
$$;

REVOKE ALL ON FUNCTION app_internal.is_skinbeauty_ceo() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_internal.is_skinbeauty_ceo() TO authenticated;

-- Create or upgrade public.user_reviews non-destructively
CREATE TABLE IF NOT EXISTS public.user_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL DEFAULT 'Skinbeauty4u Member',
  is_verified_user BOOLEAN NOT NULL DEFAULT FALSE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_text TEXT NULL,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected')),
  moderated_by UUID NULL,
  moderated_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade existing table if created by an earlier migration
ALTER TABLE public.user_reviews
  ALTER COLUMN review_text DROP NOT NULL,
  ALTER COLUMN status SET DEFAULT 'approved';

ALTER TABLE public.user_reviews
  DROP CONSTRAINT IF EXISTS user_reviews_review_text_check;

ALTER TABLE public.user_reviews
  ADD CONSTRAINT user_reviews_review_text_check
  CHECK (review_text IS NULL OR char_length(btrim(review_text)) <= 1500);

ALTER TABLE public.user_reviews
  DROP CONSTRAINT IF EXISTS user_reviews_rating_check;

ALTER TABLE public.user_reviews
  ADD CONSTRAINT user_reviews_rating_check
  CHECK (rating >= 1 AND rating <= 5);

ALTER TABLE public.user_reviews
  DROP CONSTRAINT IF EXISTS user_reviews_author_name_check;

ALTER TABLE public.user_reviews
  ADD CONSTRAINT user_reviews_author_name_check
  CHECK (char_length(btrim(author_name)) BETWEEN 1 AND 80);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'user_reviews_user_id_unique'
      AND conrelid = 'public.user_reviews'::regclass
  ) THEN
    ALTER TABLE public.user_reviews
      ADD CONSTRAINT user_reviews_user_id_unique UNIQUE (user_id);
  END IF;
END
$$;

-- Approve existing pending reviews so valid existing submissions appear cleanly
UPDATE public.user_reviews
SET status = 'approved'
WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_user_reviews_status_created_at
  ON public.user_reviews (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_reviews_user_id_created_at
  ON public.user_reviews (user_id, created_at DESC);

-- Trigger to normalize optional review_text, preserve ownership/created_at, sync author metadata & timestamps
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

  NEW.review_text := NULLIF(btrim(COALESCE(NEW.review_text, '')), '');
  NEW.is_verified_user := COALESCE(v_confirmed, FALSE);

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
    IF NOT app_internal.is_skinbeauty_ceo() THEN
      NEW.status := 'approved';
      NEW.moderated_by := NULL;
      NEW.moderated_at := NULL;
    END IF;
    NEW.created_at := NOW();
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.user_id := OLD.user_id;
    NEW.created_at := OLD.created_at;
    NEW.updated_at := NOW();
    IF NOT app_internal.is_skinbeauty_ceo() THEN
      NEW.status := 'approved';
      NEW.moderated_by := NULL;
      NEW.moderated_at := NULL;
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

-- Enforce Row Level Security & explicit privileges
ALTER TABLE public.user_reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_reviews FROM anon, authenticated;
GRANT SELECT (id, author_name, is_verified_user, rating, review_text, status, created_at, updated_at) ON public.user_reviews TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_reviews TO authenticated;

DROP POLICY IF EXISTS "Admins moderate reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "Admins read all reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "Authenticated users insert pending reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "Authenticated users insert own review" ON public.user_reviews;
DROP POLICY IF EXISTS "Public read approved user reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "Users or admins delete reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "Users read own reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "Users update own reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "CEO read all reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "CEO update any review" ON public.user_reviews;
DROP POLICY IF EXISTS "CEO delete any review" ON public.user_reviews;

CREATE POLICY "Public read approved user reviews"
  ON public.user_reviews
  FOR SELECT
  TO anon, authenticated
  USING (status = 'approved');

CREATE POLICY "Users read own reviews"
  ON public.user_reviews
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "CEO read all reviews"
  ON public.user_reviews
  FOR SELECT
  TO authenticated
  USING (app_internal.is_skinbeauty_ceo());

CREATE POLICY "Authenticated users insert own review"
  ON public.user_reviews
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND status = 'approved'
    AND rating BETWEEN 1 AND 5
    AND (review_text IS NULL OR char_length(btrim(review_text)) <= 1500)
  );

CREATE POLICY "Users update own reviews"
  ON public.user_reviews
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND status = 'approved'
    AND rating BETWEEN 1 AND 5
    AND (review_text IS NULL OR char_length(btrim(review_text)) <= 1500)
  );

CREATE POLICY "CEO delete any review"
  ON public.user_reviews
  FOR DELETE
  TO authenticated
  USING (app_internal.is_skinbeauty_ceo());
