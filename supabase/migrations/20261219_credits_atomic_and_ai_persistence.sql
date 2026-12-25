-- SKINBEAUTY4U Production Migration: Permanent Credits, Atomic Transactions, Idempotency & RLS
-- Apply this migration in Supabase SQL Editor or via `supabase db push`.
-- Safe & idempotent for existing accounts: never resets existing users' remaining credits.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. User Profiles & Lifetime Credit Balance
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL DEFAULT 'free',
  basic_credits INTEGER NOT NULL DEFAULT 2,
  advanced_credits INTEGER NOT NULL DEFAULT 2,
  free_allowance_version INTEGER NOT NULL DEFAULT 2,
  concerns JSONB,
  skin_type TEXT,
  hair_type TEXT,
  primary_goal TEXT,
  concern_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure columns & non-negative constraints exist on upgrades
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS free_allowance_version INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS concerns JSONB;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'user_profiles_basic_credits_nonneg' AND conrelid = 'public.user_profiles'::regclass
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_basic_credits_nonneg CHECK (basic_credits >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'user_profiles_advanced_credits_nonneg' AND conrelid = 'public.user_profiles'::regclass
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_advanced_credits_nonneg CHECK (advanced_credits >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'user_profiles_plan_valid' AND conrelid = 'public.user_profiles'::regclass
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_plan_valid CHECK (plan IN ('free', 'starter', 'progress', 'premium', 'founder'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_user_profiles_email_lower ON public.user_profiles (LOWER(email));

-- 2. Persistent User Analyses Table (replaces ephemeral JSON file storage on serverless deployments)
CREATE TABLE IF NOT EXISTS public.user_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  analysis_type TEXT NOT NULL DEFAULT 'skin' CHECK (analysis_type IN ('skin', 'hair')),
  tier TEXT NOT NULL CHECK (tier IN ('basic', 'advanced')),
  focus TEXT NOT NULL CHECK (focus IN ('skin-and-hair', 'facial-skin', 'hair-and-scalp')),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'failed')),
  categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  summary TEXT NOT NULL,
  detected_concerns JSONB NOT NULL DEFAULT '[]'::jsonb,
  markers JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
  suggested_routine JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommended_products_note TEXT NOT NULL DEFAULT '',
  advanced_report JSONB,
  image_storage_key TEXT,
  image_mime_type TEXT,
  image_retained BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

ALTER TABLE public.user_analyses
  ADD COLUMN IF NOT EXISTS analysis_type TEXT NOT NULL DEFAULT 'skin',
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed',
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_user_analyses_user_created ON public.user_analyses (user_id, created_at DESC);

-- 3. Immutable Credit Transaction & Idempotency Ledger
CREATE TABLE IF NOT EXISTS public.credit_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  analysis_id UUID REFERENCES public.user_analyses(id) ON DELETE SET NULL,
  tier TEXT NOT NULL CHECK (tier IN ('basic', 'advanced')),
  delta INTEGER NOT NULL CHECK (delta <= 0),
  basic_credits_after INTEGER NOT NULL CHECK (basic_credits_after >= 0),
  advanced_credits_after INTEGER NOT NULL CHECK (advanced_credits_after >= 0),
  is_privileged BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, idempotency_key)
);

ALTER TABLE public.user_analyses
  ADD COLUMN IF NOT EXISTS transaction_id UUID REFERENCES public.credit_transactions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_credit_transactions_user_created ON public.credit_transactions (user_id, created_at DESC);

-- 4. Strict Row-Level Security & Column/Table Privileges
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_profiles FROM anon, authenticated;
GRANT SELECT ON public.user_profiles TO authenticated;

REVOKE ALL ON public.user_analyses FROM anon, authenticated;
GRANT SELECT, DELETE ON public.user_analyses TO authenticated;

REVOKE ALL ON public.credit_transactions FROM anon, authenticated;
GRANT SELECT ON public.credit_transactions TO authenticated;

DROP POLICY IF EXISTS "Users can view own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.user_profiles;
CREATE POLICY "Users can view own profile"
  ON public.user_profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can view own analyses" ON public.user_analyses;
DROP POLICY IF EXISTS "Users can delete own analyses" ON public.user_analyses;
CREATE POLICY "Users can view own analyses"
  ON public.user_analyses
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own analyses"
  ON public.user_analyses
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own credit transactions" ON public.credit_transactions;
CREATE POLICY "Users can view own credit transactions"
  ON public.credit_transactions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- 5. Signup Provision Trigger: 4 Lifetime Free Credits (2 Basic + 2 Advanced) ONCE on Creation
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_email TEXT := LOWER(TRIM(COALESCE(NEW.email, '')));
  v_verified BOOLEAN := (NEW.email_confirmed_at IS NOT NULL OR NEW.confirmed_at IS NOT NULL);
  v_founder BOOLEAN := v_verified AND v_email = 'jenakanhucharan20@gmail.com';
  v_ceo BOOLEAN := v_verified AND v_email = 'skinbeauty.support@gmail.com';
  v_unlimited BOOLEAN := v_founder OR v_ceo;
BEGIN
  INSERT INTO public.user_profiles (
    id, email, full_name, plan, basic_credits, advanced_credits, free_allowance_version
  )
  VALUES (
    NEW.id,
    v_email,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', ''),
    CASE
      WHEN v_founder THEN 'founder'
      WHEN v_ceo THEN 'premium'
      ELSE 'free'
    END,
    CASE WHEN v_unlimited THEN 999999 ELSE 2 END,
    CASE WHEN v_unlimited THEN 999999 ELSE 2 END,
    2
  )
  -- CRITICAL: Never reset existing user's basic_credits or advanced_credits on login/update!
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.user_profiles.full_name),
        updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 6. Idempotent Profile Loader (NEVER resets credits on login, logout, or refresh)
CREATE OR REPLACE FUNCTION public.ensure_user_profile(
  p_user_id UUID DEFAULT NULL,
  p_full_name TEXT DEFAULT NULL,
  p_is_founder BOOLEAN DEFAULT FALSE,
  p_is_ceo BOOLEAN DEFAULT FALSE
)
RETURNS public.user_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_role TEXT := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
  v_uid UUID;
  v_auth_email TEXT;
  v_verified BOOLEAN := FALSE;
  v_meta_name TEXT;
  v_founder BOOLEAN := FALSE;
  v_ceo BOOLEAN := FALSE;
  v_unlimited BOOLEAN := FALSE;
  v_profile public.user_profiles;
BEGIN
  IF v_role = 'service_role' AND p_user_id IS NOT NULL THEN
    v_uid := p_user_id;
  ELSE
    v_uid := auth.uid();
  END IF;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT
    LOWER(TRIM(COALESCE(u.email, ''))),
    (u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL),
    COALESCE(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')
  INTO v_auth_email, v_verified, v_meta_name
  FROM auth.users u
  WHERE u.id = v_uid;

  IF v_auth_email IS NULL THEN
    RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_role = 'service_role' THEN
    v_founder := v_verified AND (p_is_founder OR v_auth_email = 'jenakanhucharan20@gmail.com');
    v_ceo := v_verified AND (p_is_ceo OR v_auth_email = 'skinbeauty.support@gmail.com');
  ELSE
    v_founder := v_verified AND v_auth_email = 'jenakanhucharan20@gmail.com';
    v_ceo := v_verified AND v_auth_email = 'skinbeauty.support@gmail.com';
  END IF;
  v_unlimited := v_founder OR v_ceo;

  INSERT INTO public.user_profiles (
    id, email, full_name, plan, basic_credits, advanced_credits, free_allowance_version
  )
  VALUES (
    v_uid,
    v_auth_email,
    COALESCE(NULLIF(TRIM(COALESCE(p_full_name, '')), ''), NULLIF(v_meta_name, ''), SPLIT_PART(v_auth_email, '@', 1)),
    CASE WHEN v_founder THEN 'founder' WHEN v_ceo THEN 'premium' ELSE 'free' END,
    CASE WHEN v_unlimited THEN 999999 ELSE 2 END,
    CASE WHEN v_unlimited THEN 999999 ELSE 2 END,
    2
  )
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_profile
  FROM public.user_profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF v_founder AND (v_profile.plan <> 'founder' OR v_profile.basic_credits < 999999 OR v_profile.advanced_credits < 999999) THEN
    UPDATE public.user_profiles
    SET plan = 'founder',
        basic_credits = 999999,
        advanced_credits = 999999,
        email = v_auth_email,
        updated_at = NOW()
    WHERE id = v_uid
    RETURNING * INTO v_profile;
  ELSIF v_ceo AND (v_profile.plan <> 'premium' OR v_profile.basic_credits < 999999 OR v_profile.advanced_credits < 999999) THEN
    UPDATE public.user_profiles
    SET plan = 'premium',
        basic_credits = 999999,
        advanced_credits = 999999,
        email = v_auth_email,
        updated_at = NOW()
    WHERE id = v_uid
    RETURNING * INTO v_profile;
  ELSIF NOT v_unlimited AND v_profile.plan = 'founder' THEN
    UPDATE public.user_profiles
    SET plan = 'free',
        updated_at = NOW()
    WHERE id = v_uid
    RETURNING * INTO v_profile;
  ELSIF v_profile.email <> v_auth_email THEN
    UPDATE public.user_profiles
    SET email = v_auth_email,
        updated_at = NOW()
    WHERE id = v_uid
    RETURNING * INTO v_profile;
  END IF;

  RETURN v_profile;
END;
$$;

-- 7. Safe Concerns Updater (never touches credits or plan)
CREATE OR REPLACE FUNCTION public.save_user_concerns(
  p_concerns JSONB,
  p_user_id UUID DEFAULT NULL
)
RETURNS public.user_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
  v_uid UUID := CASE WHEN v_role = 'service_role' AND p_user_id IS NOT NULL THEN p_user_id ELSE auth.uid() END;
  v_profile public.user_profiles;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED' USING ERRCODE = '42501';
  END IF;

  UPDATE public.user_profiles
  SET concerns = p_concerns,
      skin_type = NULLIF(TRIM(COALESCE(p_concerns ->> 'skinType', '')), ''),
      hair_type = NULLIF(TRIM(COALESCE(p_concerns ->> 'hairType', '')), ''),
      primary_goal = NULLIF(TRIM(COALESCE(p_concerns ->> 'primaryGoal', '')), ''),
      concern_notes = NULLIF(TRIM(COALESCE(p_concerns ->> 'notes', '')), ''),
      updated_at = NOW()
  WHERE id = v_uid
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

-- 8. Atomic Idempotent Credit Deduction & Analysis Persistence RPC
-- Prevents race conditions via SELECT ... FOR UPDATE and prevents duplicate deductions via UNIQUE(user_id, idempotency_key).
CREATE OR REPLACE FUNCTION public.consume_credit_and_record_analysis(
  p_idempotency_key TEXT,
  p_analysis_id UUID,
  p_tier TEXT,
  p_focus TEXT,
  p_categories JSONB,
  p_summary TEXT,
  p_detected_concerns JSONB,
  p_markers JSONB,
  p_recommendations JSONB,
  p_suggested_routine JSONB,
  p_recommended_products_note TEXT,
  p_advanced_report JSONB,
  p_image_storage_key TEXT DEFAULT NULL,
  p_image_mime_type TEXT DEFAULT NULL,
  p_image_retained BOOLEAN DEFAULT TRUE,
  p_user_id UUID DEFAULT NULL,
  p_is_privileged BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_role TEXT := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
  v_uid UUID := CASE WHEN v_role = 'service_role' AND p_user_id IS NOT NULL THEN p_user_id ELSE auth.uid() END;
  v_idem TEXT := TRIM(COALESCE(p_idempotency_key, ''));
  v_existing_tx public.credit_transactions;
  v_existing_analysis public.user_analyses;
  v_profile public.user_profiles;
  v_auth_email TEXT;
  v_verified BOOLEAN := FALSE;
  v_unlimited BOOLEAN := FALSE;
  v_remaining INTEGER := 0;
  v_analysis_type TEXT := CASE WHEN p_focus = 'hair-and-scalp' THEN 'hair' ELSE 'skin' END;
  v_tx public.credit_transactions;
  v_new_analysis public.user_analyses;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED');
  END IF;

  IF p_tier NOT IN ('basic', 'advanced') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_TIER');
  END IF;

  IF v_idem = '' THEN
    v_idem := COALESCE(p_analysis_id::text, gen_random_uuid()::text);
  END IF;

  -- Ensure profile exists once without resetting existing balances
  v_profile := public.ensure_user_profile(v_uid, NULL, FALSE, FALSE);

  -- Lock profile row for this transaction to prevent simultaneous overspending
  SELECT * INTO v_profile
  FROM public.user_profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'USER_NOT_FOUND');
  END IF;

  -- Check idempotent replay after acquiring row lock
  SELECT * INTO v_existing_tx
  FROM public.credit_transactions
  WHERE user_id = v_uid AND idempotency_key = v_idem;

  IF FOUND THEN
    SELECT * INTO v_existing_analysis
    FROM public.user_analyses
    WHERE id = v_existing_tx.analysis_id AND user_id = v_uid;

    RETURN jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'profile', to_jsonb(v_profile),
      'analysis', to_jsonb(v_existing_analysis)
    );
  END IF;

  SELECT
    LOWER(TRIM(COALESCE(u.email, ''))),
    (u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL)
  INTO v_auth_email, v_verified
  FROM auth.users u
  WHERE u.id = v_uid;

  IF v_role = 'service_role' THEN
    v_unlimited := v_verified AND (
      p_is_privileged OR v_auth_email IN ('jenakanhucharan20@gmail.com', 'skinbeauty.support@gmail.com')
    );
  ELSE
    v_unlimited := v_verified AND v_auth_email IN ('jenakanhucharan20@gmail.com', 'skinbeauty.support@gmail.com');
  END IF;

  v_remaining := CASE WHEN p_tier = 'advanced' THEN v_profile.advanced_credits ELSE v_profile.basic_credits END;

  IF NOT v_unlimited AND v_remaining <= 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'QUOTA_EXHAUSTED',
      'profile', to_jsonb(v_profile)
    );
  END IF;

  IF NOT v_unlimited THEN
    UPDATE public.user_profiles
    SET
      basic_credits = CASE WHEN p_tier = 'basic' THEN basic_credits - 1 ELSE basic_credits END,
      advanced_credits = CASE WHEN p_tier = 'advanced' THEN advanced_credits - 1 ELSE advanced_credits END,
      updated_at = NOW()
    WHERE id = v_uid
      AND CASE WHEN p_tier = 'advanced' THEN advanced_credits ELSE basic_credits END >= 1
    RETURNING * INTO v_profile;

    IF NOT FOUND THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'QUOTA_EXHAUSTED',
        'profile', to_jsonb(v_profile)
      );
    END IF;
  END IF;

  INSERT INTO public.user_analyses (
    id, user_id, analysis_type, tier, focus, status, categories, summary, detected_concerns, markers,
    recommendations, suggested_routine, recommended_products_note, advanced_report,
    image_storage_key, image_mime_type, image_retained
  )
  VALUES (
    COALESCE(p_analysis_id, gen_random_uuid()),
    v_uid,
    v_analysis_type,
    p_tier,
    p_focus,
    'pending',
    COALESCE(p_categories, '[]'::jsonb),
    p_summary,
    COALESCE(p_detected_concerns, '[]'::jsonb),
    COALESCE(p_markers, '[]'::jsonb),
    COALESCE(p_recommendations, '[]'::jsonb),
    COALESCE(p_suggested_routine, '[]'::jsonb),
    COALESCE(p_recommended_products_note, ''),
    p_advanced_report,
    p_image_storage_key,
    p_image_mime_type,
    COALESCE(p_image_retained, TRUE)
  )
  RETURNING * INTO v_new_analysis;

  INSERT INTO public.credit_transactions (
    user_id, idempotency_key, analysis_id, tier, delta,
    basic_credits_after, advanced_credits_after, is_privileged
  )
  VALUES (
    v_uid,
    v_idem,
    v_new_analysis.id,
    p_tier,
    CASE WHEN v_unlimited THEN 0 ELSE -1 END,
    v_profile.basic_credits,
    v_profile.advanced_credits,
    v_unlimited
  )
  RETURNING * INTO v_tx;

  UPDATE public.user_analyses
  SET status = 'completed',
      transaction_id = v_tx.id,
      completed_at = NOW()
  WHERE id = v_new_analysis.id
  RETURNING * INTO v_new_analysis;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'profile', to_jsonb(v_profile),
    'analysis', to_jsonb(v_new_analysis)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_user_profile(UUID, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_user_profile(UUID, TEXT, BOOLEAN, BOOLEAN) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.save_user_concerns(JSONB, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_user_concerns(JSONB, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.consume_credit_and_record_analysis(
  TEXT, UUID, TEXT, TEXT, JSONB, TEXT, JSONB, JSONB, JSONB, JSONB, TEXT, JSONB, TEXT, TEXT, BOOLEAN, UUID, BOOLEAN
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_credit_and_record_analysis(
  TEXT, UUID, TEXT, TEXT, JSONB, TEXT, JSONB, JSONB, JSONB, JSONB, TEXT, JSONB, TEXT, TEXT, BOOLEAN, UUID, BOOLEAN
) TO authenticated, service_role;
