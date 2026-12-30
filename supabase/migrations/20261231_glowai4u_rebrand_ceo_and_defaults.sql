-- GlowAi4U Additive Rebranding & CEO Support Email Migration
-- Preserves all existing tables, columns, RPC names, user records, credits, and Member IDs.

-- 1. Update server-verified CEO & Admin helpers to recognize glowai4u.support@gmail.com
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
      AND LOWER(TRIM(COALESCE(u.email, ''))) = 'glowai4u.support@gmail.com'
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
    WHERE u.id = (SELECT auth.uid())
      AND (u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL)
      AND LOWER(TRIM(COALESCE(u.email, ''))) IN (
        'jenakanhucharan20@gmail.com',
        'glowai4u.support@gmail.com'
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_skinbeauty_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_skinbeauty_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_skinbeauty_user_privileges(p_uid UUID)
RETURNS TABLE(is_founder BOOLEAN, is_ceo BOOLEAN, unlimited_access BOOLEAN, user_email TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT
    ((u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL) AND LOWER(TRIM(COALESCE(u.email, ''))) = 'jenakanhucharan20@gmail.com') AS is_founder,
    ((u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL) AND LOWER(TRIM(COALESCE(u.email, ''))) = 'glowai4u.support@gmail.com') AS is_ceo,
    ((u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL) AND LOWER(TRIM(COALESCE(u.email, ''))) IN ('jenakanhucharan20@gmail.com', 'glowai4u.support@gmail.com')) AS unlimited_access,
    LOWER(TRIM(COALESCE(u.email, ''))) AS user_email
  FROM auth.users u
  WHERE u.id = p_uid;
$$;

REVOKE ALL ON FUNCTION public.get_skinbeauty_user_privileges(UUID) FROM PUBLIC, anon, authenticated;

-- 2. Update profile/credit sync & registration triggers to recognize glowai4u.support@gmail.com
CREATE OR REPLACE FUNCTION public.sync_credit_account_from_user_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := COALESCE(NEW.user_id, NEW.id);
  v_email TEXT;
  v_role TEXT := 'customer';
BEGIN
  IF pg_trigger_depth() > 1 OR v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT LOWER(TRIM(COALESCE(email, ''))) INTO v_email FROM auth.users WHERE id = v_uid;
  IF v_email = 'glowai4u.support@gmail.com' THEN
    v_role := 'ceo';
  ELSIF v_email = 'jenakanhucharan20@gmail.com' THEN
    v_role := 'founder';
  END IF;

  INSERT INTO public.user_credit_accounts (
    user_id, plan, basic_credits, advanced_credits, free_allowance_version, role, account_status, created_at, updated_at
  )
  VALUES (
    v_uid,
    COALESCE(NULLIF(BTRIM(NEW.plan), ''), 'free'),
    GREATEST(0, COALESCE(NEW.basic_credits, 2)),
    GREATEST(0, COALESCE(NEW.advanced_credits, 2)),
    COALESCE(NEW.free_allowance_version, 2),
    v_role,
    COALESCE(NULLIF(BTRIM(NEW.account_status), ''), 'active'),
    COALESCE(NEW.created_at, NOW()),
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    plan = CASE
      WHEN TG_OP = 'UPDATE' AND (
        NEW.plan IS DISTINCT FROM OLD.plan OR NEW.subscription_plan IS DISTINCT FROM OLD.subscription_plan
      ) THEN COALESCE(NULLIF(BTRIM(NEW.plan), ''), 'free')
      ELSE public.user_credit_accounts.plan
    END,
    basic_credits = CASE
      WHEN TG_OP = 'UPDATE' AND NEW.basic_credits IS DISTINCT FROM OLD.basic_credits
        THEN GREATEST(0, NEW.basic_credits)
      ELSE public.user_credit_accounts.basic_credits
    END,
    advanced_credits = CASE
      WHEN TG_OP = 'UPDATE' AND NEW.advanced_credits IS DISTINCT FROM OLD.advanced_credits
        THEN GREATEST(0, NEW.advanced_credits)
      ELSE public.user_credit_accounts.advanced_credits
    END,
    free_allowance_version = GREATEST(
      public.user_credit_accounts.free_allowance_version,
      COALESCE(NEW.free_allowance_version, 2)
    ),
    account_status = CASE
      WHEN TG_OP = 'UPDATE' AND NEW.account_status IS DISTINCT FROM OLD.account_status
        THEN COALESCE(NULLIF(BTRIM(NEW.account_status), ''), 'active')
      ELSE public.user_credit_accounts.account_status
    END,
    updated_at = NOW();

  RETURN NEW;
END;
$$;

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
  v_ceo BOOLEAN := v_verified AND v_email = 'glowai4u.support@gmail.com';
  v_unlimited BOOLEAN := v_founder OR v_ceo;
  v_basic INTEGER := CASE WHEN v_unlimited THEN 999999 ELSE 2 END;
  v_adv INTEGER := CASE WHEN v_unlimited THEN 999999 ELSE 2 END;
  v_inserted_id UUID;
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
    v_basic,
    v_adv,
    2
  )
  ON CONFLICT (id) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NOT NULL THEN
    INSERT INTO public.credit_grants (
      user_id, idempotency_key, grant_type,
      basic_credits_delta, advanced_credits_delta,
      basic_credits_after, advanced_credits_after,
      free_allowance_version, notes
    )
    VALUES (
      NEW.id,
      'signup_initial:' || NEW.id::text,
      CASE WHEN v_unlimited THEN 'privileged_init' ELSE 'signup_initial' END,
      v_basic,
      v_adv,
      v_basic,
      v_adv,
      2,
      CASE WHEN v_unlimited THEN 'Initial privileged account provisioning' ELSE 'Initial 2 Basic + 2 Advanced signup allowance' END
    )
    ON CONFLICT (user_id, idempotency_key) DO NOTHING;
  ELSE
    UPDATE public.user_profiles
    SET email = v_email,
        full_name = COALESCE(NULLIF(COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', ''), ''), full_name),
        updated_at = NOW()
    WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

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
  v_basic INTEGER;
  v_adv INTEGER;
  v_inserted_id UUID;
  v_profile public.user_profiles;
BEGIN
  IF v_role = 'service_role' AND p_user_id IS NOT NULL THEN
    v_uid := p_user_id;
  ELSE
    v_uid := (SELECT auth.uid());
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
    v_ceo := v_verified AND (p_is_ceo OR v_auth_email = 'glowai4u.support@gmail.com');
  ELSE
    v_founder := v_verified AND v_auth_email = 'jenakanhucharan20@gmail.com';
    v_ceo := v_verified AND v_auth_email = 'glowai4u.support@gmail.com';
  END IF;
  v_unlimited := v_founder OR v_ceo;
  v_basic := CASE WHEN v_unlimited THEN 999999 ELSE 2 END;
  v_adv := CASE WHEN v_unlimited THEN 999999 ELSE 2 END;

  INSERT INTO public.user_profiles (
    id, email, full_name, plan, basic_credits, advanced_credits, free_allowance_version
  )
  VALUES (
    v_uid,
    v_auth_email,
    COALESCE(NULLIF(TRIM(COALESCE(p_full_name, '')), ''), NULLIF(v_meta_name, ''), SPLIT_PART(v_auth_email, '@', 1)),
    CASE WHEN v_founder THEN 'founder' WHEN v_ceo THEN 'premium' ELSE 'free' END,
    v_basic,
    v_adv,
    2
  )
  ON CONFLICT (id) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NOT NULL THEN
    INSERT INTO public.credit_grants (
      user_id, idempotency_key, grant_type,
      basic_credits_delta, advanced_credits_delta,
      basic_credits_after, advanced_credits_after,
      free_allowance_version, notes
    )
    VALUES (
      v_uid,
      'signup_initial:' || v_uid::text,
      CASE WHEN v_unlimited THEN 'privileged_init' ELSE 'signup_initial' END,
      v_basic,
      v_adv,
      v_basic,
      v_adv,
      2,
      CASE WHEN v_unlimited THEN 'Initial privileged account provisioning' ELSE 'Initial 2 Basic + 2 Advanced signup allowance' END
    )
    ON CONFLICT (user_id, idempotency_key) DO NOTHING;
  END IF;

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

REVOKE ALL ON FUNCTION public.ensure_user_profile(UUID, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_user_profile(UUID, TEXT, BOOLEAN, BOOLEAN) TO authenticated, service_role;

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
  v_uid UUID := CASE WHEN v_role = 'service_role' AND p_user_id IS NOT NULL THEN p_user_id ELSE (SELECT auth.uid()) END;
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

  SELECT * INTO v_profile
  FROM public.user_profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    v_profile := public.ensure_user_profile(
      v_uid,
      NULL,
      v_role = 'service_role' AND p_is_privileged,
      FALSE
    );
    SELECT * INTO v_profile
    FROM public.user_profiles
    WHERE id = v_uid
    FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'USER_NOT_FOUND');
  END IF;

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
      p_is_privileged OR v_auth_email IN ('jenakanhucharan20@gmail.com', 'glowai4u.support@gmail.com')
    );
  ELSE
    v_unlimited := v_verified AND v_auth_email IN ('jenakanhucharan20@gmail.com', 'glowai4u.support@gmail.com');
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

REVOKE ALL ON FUNCTION public.consume_credit_and_record_analysis(
  TEXT, UUID, TEXT, TEXT, JSONB, TEXT, JSONB, JSONB, JSONB, JSONB, TEXT, JSONB, TEXT, TEXT, BOOLEAN, UUID, BOOLEAN
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_credit_and_record_analysis(
  TEXT, UUID, TEXT, TEXT, JSONB, TEXT, JSONB, JSONB, JSONB, JSONB, TEXT, JSONB, TEXT, TEXT, BOOLEAN, UUID, BOOLEAN
) TO authenticated, service_role;

-- 3. Update review metadata trigger & column defaults to GlowAi4U Member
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

  IF btrim(COALESCE(NEW.author_name, '')) = ''
     OR NEW.author_name IN ('Skinbeauty4u Member', 'GlowAi4U Member') THEN
    NEW.author_name := LEFT(
      COALESCE(
        NULLIF(btrim(v_meta_name), ''),
        NULLIF(SPLIT_PART(v_email, '@', 1), ''),
        'GlowAi4U Member'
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

DO $$
BEGIN
  IF to_regclass('public.user_reviews') IS NOT NULL THEN
    ALTER TABLE public.user_reviews
      ALTER COLUMN author_name SET DEFAULT 'GlowAi4U Member';
  END IF;

  IF to_regclass('public.website_settings') IS NOT NULL THEN
    ALTER TABLE public.website_settings
      ALTER COLUMN contact_email SET DEFAULT 'glowai4u.support@gmail.com';

    UPDATE public.website_settings
    SET contact_email = 'glowai4u.support@gmail.com',
        updated_at = NOW()
    WHERE id = 'default'
      AND LOWER(TRIM(contact_email)) = 'skinbeauty.support@gmail.com';
  END IF;

  IF to_regclass('public.subscription_plans') IS NOT NULL THEN
    UPDATE public.subscription_plans
    SET description = 'For first-time users to experience GlowAi4U (4 total AI analyses).',
        updated_at = NOW()
    WHERE id = 'free'
      AND description ILIKE '%SKINBEAUTY4U%';
  END IF;
END;
$$;
