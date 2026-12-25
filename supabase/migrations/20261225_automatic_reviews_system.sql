-- Skinbeauty4u Automatic Customer Reviews System Upgrade
-- 1. Publishes reviews automatically without pending/approval queues.
-- 2. Ties each review to an eligible analysis_id and enforces 1 review per (user_id, analysis_id).
-- 3. Supports optional written feedback (0-1500 chars) with mandatory 1-5 star ratings.
-- 4. Supports soft deletion (`deleted_at`, `deleted_by`, `deletion_reason`) + CEO audit logging.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

ALTER TABLE public.user_reviews
  ADD COLUMN IF NOT EXISTS analysis_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS deleted_by UUID NULL,
  ADD COLUMN IF NOT EXISTS deletion_reason TEXT NULL;

-- Relax written feedback constraint so rating-only reviews are valid while enforcing 1500-char limit
ALTER TABLE public.user_reviews
  DROP CONSTRAINT IF EXISTS user_reviews_review_text_check;

ALTER TABLE public.user_reviews
  ADD CONSTRAINT user_reviews_review_text_check
  CHECK (char_length(btrim(COALESCE(review_text, ''))) <= 1500);

-- Update publication status constraint & default to 'published'
ALTER TABLE public.user_reviews
  DROP CONSTRAINT IF EXISTS user_reviews_status_check;

ALTER TABLE public.user_reviews
  ADD CONSTRAINT user_reviews_status_check
  CHECK (status IN ('published', 'approved', 'deleted', 'pending', 'rejected'));

ALTER TABLE public.user_reviews
  ALTER COLUMN status SET DEFAULT 'published';

UPDATE public.user_reviews
SET status = 'published',
    updated_at = NOW()
WHERE status IN ('pending', 'approved')
  AND deleted_at IS NULL;

-- Prevent duplicate non-deleted reviews for the same user + analysis
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_reviews_user_analysis_active
  ON public.user_reviews (user_id, analysis_id)
  WHERE analysis_id IS NOT NULL
    AND deleted_at IS NULL
    AND status <> 'deleted';

CREATE INDEX IF NOT EXISTS idx_user_reviews_published_created
  ON public.user_reviews (created_at DESC)
  WHERE deleted_at IS NULL
    AND status IN ('published', 'approved');

-- Auto-publish trigger: every user-submitted review is published immediately with verified author flags
CREATE OR REPLACE FUNCTION public.sync_user_review_metadata()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  confirmed BOOLEAN := FALSE;
BEGIN
  SELECT (u.email_confirmed_at IS NOT NULL)
  INTO confirmed
  FROM auth.users u
  WHERE u.id = NEW.user_id;

  NEW.is_verified_user := COALESCE(confirmed, FALSE);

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
    NEW.updated_at := NOW();
    IF NEW.deleted_at IS NOT NULL OR NEW.status = 'deleted' THEN
      IF NOT public.is_skinbeauty_admin() AND auth.uid() IS DISTINCT FROM OLD.user_id THEN
        RAISE EXCEPTION 'Only authorized officials or the review author may delete reviews.';
      END IF;
      NEW.status := 'deleted';
      NEW.deleted_at := COALESCE(NEW.deleted_at, NOW());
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

DROP TRIGGER IF EXISTS trg_user_reviews_sync_metadata ON public.user_reviews;
CREATE TRIGGER trg_user_reviews_sync_metadata
  BEFORE INSERT OR UPDATE ON public.user_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_user_review_metadata();

-- RLS Policies: automatic public visibility for non-deleted published reviews, strict author/official deletion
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

DROP POLICY IF EXISTS "Users read own reviews" ON public.user_reviews;
CREATE POLICY "Users read own reviews"
  ON public.user_reviews
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = user_id
    AND deleted_at IS NULL
    AND status <> 'deleted'
  );

DROP POLICY IF EXISTS "Admins read all reviews" ON public.user_reviews;
CREATE POLICY "Admins read all reviews"
  ON public.user_reviews
  FOR SELECT
  TO authenticated
  USING (public.is_skinbeauty_admin());

DROP POLICY IF EXISTS "Authenticated users insert pending reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "Authenticated users insert approved reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "Authenticated users insert published reviews" ON public.user_reviews;
CREATE POLICY "Authenticated users insert published reviews"
  ON public.user_reviews
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND status IN ('published', 'approved')
    AND deleted_at IS NULL
    AND rating BETWEEN 1 AND 5
    AND char_length(btrim(COALESCE(review_text, ''))) <= 1500
  );

DROP POLICY IF EXISTS "Users update own reviews" ON public.user_reviews;
CREATE POLICY "Users update own reviews"
  ON public.user_reviews
  FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = user_id
    AND deleted_at IS NULL
    AND status <> 'deleted'
  )
  WITH CHECK (
    auth.uid() = user_id
    AND status IN ('published', 'approved')
    AND deleted_at IS NULL
    AND rating BETWEEN 1 AND 5
    AND char_length(btrim(COALESCE(review_text, ''))) <= 1500
  );

-- Authorized CEO / official soft-delete RPC with audit logging
CREATE OR REPLACE FUNCTION public.ceo_delete_review(
  p_review_id UUID,
  p_reason TEXT DEFAULT 'Removed by authorized official'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor_email TEXT := '';
  v_clean_reason TEXT := COALESCE(NULLIF(BTRIM(p_reason), ''), 'Removed by authorized official');
  v_deleted_id UUID;
BEGIN
  IF NOT public.is_skinbeauty_admin() THEN
    RAISE EXCEPTION 'Unauthorized: official CEO/admin access required.';
  END IF;

  SELECT LOWER(TRIM(COALESCE(email, '')))
  INTO v_actor_email
  FROM auth.users
  WHERE id = auth.uid();

  UPDATE public.user_reviews
  SET status = 'deleted',
      deleted_at = NOW(),
      deleted_by = auth.uid(),
      deletion_reason = v_clean_reason,
      moderated_by = auth.uid(),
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
      auth.uid(),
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

REVOKE ALL ON FUNCTION public.ceo_delete_review(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ceo_delete_review(UUID, TEXT) TO authenticated;
