-- Skinbeauty4u User Profile Editing, Instant Email Update & Optional WhatsApp Support
-- Non-destructive migration storing profile contact details cleanly with strict self-only RLS
-- and SECURITY DEFINER RPCs that prevent privilege escalation.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  whatsapp_number TEXT NULL CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^\+[1-9][0-9]{6,14}$'),
  whatsapp_verified BOOLEAN NOT NULL DEFAULT FALSE,
  preferred_report_delivery TEXT NOT NULL DEFAULT 'email'
    CHECK (preferred_report_delivery IN ('email', 'whatsapp')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Compatibility upgrade if 20261219 created public.user_profiles with `id` PK before `user_id` existed
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS whatsapp_number TEXT NULL,
  ADD COLUMN IF NOT EXISTS whatsapp_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS preferred_report_delivery TEXT NOT NULL DEFAULT 'email';

UPDATE public.user_profiles
SET user_id = id
WHERE user_id IS NULL AND id IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_profiles WHERE user_id IS NULL) THEN
    ALTER TABLE public.user_profiles ALTER COLUMN user_id SET NOT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'user_profiles'
      AND indexdef ~* 'CREATE UNIQUE INDEX .* ON public\.user_profiles USING .* \(user_id\)'
  ) THEN
    CREATE UNIQUE INDEX uq_user_profiles_user_id ON public.user_profiles (user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.user_profiles'::regclass
      AND conname = 'user_profiles_whatsapp_number_check'
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_whatsapp_number_check
      CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^\+[1-9][0-9]{6,14}$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.user_profiles'::regclass
      AND conname = 'user_profiles_preferred_report_delivery_check'
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_preferred_report_delivery_check
      CHECK (preferred_report_delivery IN ('email', 'whatsapp'));
  END IF;
END
$$;

-- Seed user_profiles from existing auth.users cleanly
INSERT INTO public.user_profiles (
  id,
  user_id,
  full_name,
  email,
  whatsapp_number,
  whatsapp_verified,
  preferred_report_delivery
)
SELECT
  u.id,
  u.id,
  COALESCE(
    NULLIF(BTRIM(u.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(BTRIM(u.raw_user_meta_data ->> 'name'), ''),
    SPLIT_PART(COALESCE(u.email, ''), '@', 1),
    'Member'
  ),
  LOWER(TRIM(COALESCE(u.email, ''))),
  NULLIF(BTRIM(COALESCE(u.raw_user_meta_data ->> 'whatsapp_number', '')), ''),
  FALSE,
  CASE
    WHEN (u.raw_user_meta_data ->> 'preferred_report_delivery') = 'whatsapp' THEN 'whatsapp'
    ELSE 'email'
  END
FROM auth.users u
WHERE u.email IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_profiles FROM anon, authenticated;
GRANT SELECT ON public.user_profiles TO authenticated;

DROP POLICY IF EXISTS "Users read own profile" ON public.user_profiles;
CREATE POLICY "Users read own profile"
  ON public.user_profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = COALESCE(user_id, id));

DO $$
BEGIN
  IF to_regprocedure('public.is_skinbeauty_ceo()') IS NOT NULL THEN
    DROP POLICY IF EXISTS "CEO reads all profiles" ON public.user_profiles;
    CREATE POLICY "CEO reads all profiles"
      ON public.user_profiles
      FOR SELECT
      TO authenticated
      USING (public.is_skinbeauty_ceo());
  END IF;
END
$$;

-- Safe profile lookup RPC for the authenticated user
CREATE OR REPLACE FUNCTION public.get_own_user_profile()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.user_profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_row FROM public.user_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'userId', v_row.user_id::text,
    'fullName', v_row.full_name,
    'email', v_row.email,
    'whatsappNumber', v_row.whatsapp_number,
    'whatsappVerified', v_row.whatsapp_verified,
    'preferredReportDelivery', v_row.preferred_report_delivery,
    'updatedAt', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_own_user_profile() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_own_user_profile() TO authenticated;

-- Authenticated self-profile update RPC:
-- - Allows updating full name, email (without confirmation link), optional WhatsApp number & preference.
-- - Rejects duplicate emails and reserved CEO/Founder impersonation emails.
-- - NEVER modifies user_credit_accounts.role, plan, credits, or account_status.
CREATE OR REPLACE FUNCTION public.update_own_user_profile(
  p_full_name TEXT,
  p_email TEXT,
  p_whatsapp_number TEXT DEFAULT NULL,
  p_preferred_delivery TEXT DEFAULT 'email'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_current_email TEXT;
  v_clean_name TEXT := NULLIF(BTRIM(COALESCE(p_full_name, '')), '');
  v_clean_email TEXT := LOWER(NULLIF(BTRIM(COALESCE(p_email, '')), ''));
  v_clean_wa TEXT := NULLIF(BTRIM(COALESCE(p_whatsapp_number, '')), '');
  v_clean_pref TEXT := LOWER(COALESCE(NULLIF(BTRIM(p_preferred_delivery), ''), 'email'));
  v_existing public.user_profiles%ROWTYPE;
  v_wa_verified BOOLEAN := FALSE;
  v_saved public.user_profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_clean_name IS NULL OR char_length(v_clean_name) < 2 OR char_length(v_clean_name) > 100 THEN
    RAISE EXCEPTION 'INVALID_FULL_NAME';
  END IF;

  IF v_clean_email IS NULL OR v_clean_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' THEN
    RAISE EXCEPTION 'INVALID_EMAIL_FORMAT';
  END IF;

  IF v_clean_wa IS NOT NULL AND v_clean_wa !~ '^\+[1-9][0-9]{6,14}$' THEN
    RAISE EXCEPTION 'INVALID_WHATSAPP_NUMBER';
  END IF;

  IF v_clean_pref NOT IN ('email', 'whatsapp') THEN
    RAISE EXCEPTION 'INVALID_DELIVERY_PREFERENCE';
  END IF;

  SELECT LOWER(TRIM(COALESCE(email, '')))
  INTO v_current_email
  FROM auth.users
  WHERE id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  -- Prevent impersonating CEO or Founder accounts when changing email
  IF v_clean_email <> v_current_email AND v_clean_email IN (
    'skinbeauty.support@gmail.com',
    'jenakanhucharan20@gmail.com'
  ) THEN
    RAISE EXCEPTION 'EMAIL_RESERVED';
  END IF;

  -- Prevent duplicate email across accounts
  IF v_clean_email <> v_current_email AND EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE LOWER(TRIM(COALESCE(u.email, ''))) = v_clean_email
      AND u.id <> v_uid
  ) THEN
    RAISE EXCEPTION 'EMAIL_ALREADY_IN_USE';
  END IF;

  SELECT * INTO v_existing FROM public.user_profiles WHERE user_id = v_uid;
  IF FOUND AND v_clean_wa IS NOT NULL AND v_existing.whatsapp_number = v_clean_wa THEN
    v_wa_verified := v_existing.whatsapp_verified;
  ELSE
    v_wa_verified := FALSE;
  END IF;

  -- Update auth.users directly without triggering confirmation email link,
  -- preserving active login session cleanly.
  UPDATE auth.users
  SET
    email = v_clean_email,
    email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
    email_change = '',
    email_change_token_new = '',
    raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
      'name', v_clean_name,
      'full_name', v_clean_name,
      'whatsapp_number', v_clean_wa,
      'preferred_report_delivery', v_clean_pref
    ),
    updated_at = NOW()
  WHERE id = v_uid;

  IF v_clean_email <> v_current_email THEN
    UPDATE auth.identities
    SET
      identity_data = COALESCE(identity_data, '{}'::jsonb) || jsonb_build_object(
        'email', v_clean_email,
        'email_verified', TRUE
      ),
      updated_at = NOW()
    WHERE user_id = v_uid
      AND provider = 'email';
  END IF;

  INSERT INTO public.user_profiles (
    user_id,
    full_name,
    email,
    whatsapp_number,
    whatsapp_verified,
    preferred_report_delivery,
    updated_at
  )
  VALUES (
    v_uid,
    v_clean_name,
    v_clean_email,
    v_clean_wa,
    v_wa_verified,
    v_clean_pref,
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email,
    whatsapp_number = EXCLUDED.whatsapp_number,
    whatsapp_verified = EXCLUDED.whatsapp_verified,
    preferred_report_delivery = EXCLUDED.preferred_report_delivery,
    updated_at = NOW()
  RETURNING * INTO v_saved;

  RETURN jsonb_build_object(
    'userId', v_saved.user_id::text,
    'fullName', v_saved.full_name,
    'email', v_saved.email,
    'whatsappNumber', v_saved.whatsapp_number,
    'whatsappVerified', v_saved.whatsapp_verified,
    'preferredReportDelivery', v_saved.preferred_report_delivery,
    'updatedAt', v_saved.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_own_user_profile(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_own_user_profile(TEXT, TEXT, TEXT, TEXT) TO authenticated;
