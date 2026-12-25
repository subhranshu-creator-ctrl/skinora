-- Skinbeauty4u Customer Reviews Instant-Publish Upgrade
-- Run cleanly in Supabase Dashboard SQL Editor to allow newly submitted reviews to publish immediately (`status = 'approved'`) without admin approval while keeping admin Delete/Reject moderation active.

ALTER TABLE public.user_reviews
  ALTER COLUMN status SET DEFAULT 'approved';

UPDATE public.user_reviews
SET status = 'approved',
    updated_at = NOW()
WHERE status = 'pending';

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
      NEW.status := 'approved';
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
      NEW.status := 'approved';
      NEW.moderated_by := NULL;
      NEW.moderated_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS "Authenticated users insert pending reviews" ON public.user_reviews;
DROP POLICY IF EXISTS "Authenticated users insert approved reviews" ON public.user_reviews;
CREATE POLICY "Authenticated users insert approved reviews"
  ON public.user_reviews
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'approved'
    AND rating BETWEEN 1 AND 5
    AND char_length(btrim(review_text)) BETWEEN 10 AND 1500
  );

DROP POLICY IF EXISTS "Users update own reviews" ON public.user_reviews;
CREATE POLICY "Users update own reviews"
  ON public.user_reviews
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'approved'
    AND rating BETWEEN 1 AND 5
    AND char_length(btrim(review_text)) BETWEEN 10 AND 1500
  );
