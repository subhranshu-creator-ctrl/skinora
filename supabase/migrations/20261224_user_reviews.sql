-- Skinbeauty4u Customer Reviews & Row-Level Security Policies
-- Apply non-destructively via Supabase Dashboard SQL Editor or `supabase db push`.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.user_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL DEFAULT 'Skinbeauty4u Member' CHECK (char_length(btrim(author_name)) BETWEEN 2 AND 80),
  is_verified_user BOOLEAN NOT NULL DEFAULT FALSE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_text TEXT NOT NULL CHECK (char_length(btrim(review_text)) BETWEEN 10 AND 1500),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  moderated_by UUID NULL,
  moderated_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_reviews_status_created_at
  ON public.user_reviews (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_reviews_user_id_created_at
  ON public.user_reviews (user_id, created_at DESC);

-- Server-verified admin check bound strictly to confirmed Supabase founder/CEO identities.
CREATE OR REPLACE FUNCTION public.is_skinbeauty_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL
      AND LOWER(TRIM(COALESCE(u.email, ''))) IN (
        'jenakanhucharan20@gmail.com',
        'skinbeauty.support@gmail.com'
      )
  );
$$;

-- Trigger: maintain updated_at and enforce server-verified `is_verified_user` status for non-admin writes.
CREATE OR REPLACE FUNCTION public.sync_user_review_metadata()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  confirmed BOOLEAN := FALSE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT (u.email_confirmed_at IS NOT NULL)
    INTO confirmed
    FROM auth.users u
    WHERE u.id = NEW.user_id;

    NEW.is_verified_user := COALESCE(confirmed, FALSE);
    IF NOT public.is_skinbeauty_admin() THEN
      NEW.status := 'pending';
      NEW.moderated_by := NULL;
      NEW.moderated_at := NULL;
    END IF;
    NEW.created_at := COALESCE(NEW.created_at, NOW());
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := NOW();
    IF NOT public.is_skinbeauty_admin() THEN
      SELECT (u.email_confirmed_at IS NOT NULL)
      INTO confirmed
      FROM auth.users u
      WHERE u.id = NEW.user_id;

      NEW.is_verified_user := COALESCE(confirmed, FALSE);
      -- Editing an existing review returns it to pending moderation cleanly.
      NEW.status := 'pending';
      NEW.moderated_by := NULL;
      NEW.moderated_at := NULL;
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

ALTER TABLE public.user_reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_reviews FROM anon, authenticated;
GRANT SELECT ON public.user_reviews TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_reviews TO authenticated;

-- 1. Public & authenticated visitors can read ONLY approved reviews
DROP POLICY IF EXISTS "Public read approved user reviews" ON public.user_reviews;
CREATE POLICY "Public read approved user reviews"
  ON public.user_reviews
  FOR SELECT
  TO anon, authenticated
  USING (status = 'approved');

-- 2. Authenticated authors can read their own pending/approved/rejected reviews
DROP POLICY IF EXISTS "Users read own reviews" ON public.user_reviews;
CREATE POLICY "Users read own reviews"
  ON public.user_reviews
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- 3. Authorised administrators can read all reviews for moderation
DROP POLICY IF EXISTS "Admins read all reviews" ON public.user_reviews;
CREATE POLICY "Admins read all reviews"
  ON public.user_reviews
  FOR SELECT
  TO authenticated
  USING (public.is_skinbeauty_admin());

-- 4. Authenticated users can submit reviews only under their own user_id as pending
DROP POLICY IF EXISTS "Authenticated users insert pending reviews" ON public.user_reviews;
CREATE POLICY "Authenticated users insert pending reviews"
  ON public.user_reviews
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'pending'
    AND rating BETWEEN 1 AND 5
    AND char_length(btrim(review_text)) BETWEEN 10 AND 1500
  );

-- 5. Authors may update only their own reviews (forced back to pending moderation)
DROP POLICY IF EXISTS "Users update own reviews" ON public.user_reviews;
CREATE POLICY "Users update own reviews"
  ON public.user_reviews
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'pending'
    AND rating BETWEEN 1 AND 5
    AND char_length(btrim(review_text)) BETWEEN 10 AND 1500
  );

-- 6. Authorised administrators may approve/reject reviews
DROP POLICY IF EXISTS "Admins moderate reviews" ON public.user_reviews;
CREATE POLICY "Admins moderate reviews"
  ON public.user_reviews
  FOR UPDATE
  TO authenticated
  USING (public.is_skinbeauty_admin())
  WITH CHECK (
    public.is_skinbeauty_admin()
    AND status IN ('pending', 'approved', 'rejected')
  );

-- 7. Authors can delete their own reviews; admins can delete any inappropriate review
DROP POLICY IF EXISTS "Users or admins delete reviews" ON public.user_reviews;
CREATE POLICY "Users or admins delete reviews"
  ON public.user_reviews
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id OR public.is_skinbeauty_admin());
