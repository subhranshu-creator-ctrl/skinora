-- SKINBEAUTY4U Production Migration: Auditable Credit Grants & One-Time Existing User Initialization
-- Safe & idempotent: never overwrites existing user_profiles balances, never resets credits on login,
-- and records the approved fresh 2+2 launch reset cleanly in an auditable credit_grants ledger.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Auditable Credit Grants Ledger (complements credit_transactions which enforces delta <= 0)
CREATE TABLE IF NOT EXISTS public.credit_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  grant_type TEXT NOT NULL CHECK (
    grant_type IN (
      'signup_initial',
      'launch_reset_backfill',
      'upgrade_allowance',
      'manual_adjustment',
      'privileged_init'
    )
  ),
  basic_credits_delta INTEGER NOT NULL CHECK (basic_credits_delta >= 0),
  advanced_credits_delta INTEGER NOT NULL CHECK (advanced_credits_delta >= 0),
  basic_credits_after INTEGER NOT NULL CHECK (basic_credits_after >= 0),
  advanced_credits_after INTEGER NOT NULL CHECK (advanced_credits_after >= 0),
  free_allowance_version INTEGER NOT NULL DEFAULT 2,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_credit_grants_user_created
  ON public.credit_grants (user_id, created_at DESC);

ALTER TABLE public.credit_grants ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.credit_grants FROM anon, authenticated;
GRANT SELECT ON public.credit_grants TO authenticated;

DROP POLICY IF EXISTS "Users can view own credit grants" ON public.credit_grants;
CREATE POLICY "Users can view own credit grants"
  ON public.credit_grants
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- 2. Harden handle_new_user() to log initial signup grants once without ever resetting existing balances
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
    -- Update identity metadata only; NEVER reset existing credits!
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

-- 3. Harden ensure_user_profile() to record signup_initial grants once and never reset balances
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
    v_ceo := v_verified AND (p_is_ceo OR v_auth_email = 'skinbeauty.support@gmail.com');
  ELSE
    v_founder := v_verified AND v_auth_email = 'jenakanhucharan20@gmail.com';
    v_ceo := v_verified AND v_auth_email = 'skinbeauty.support@gmail.com';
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

-- 4. Update consume_credit_and_record_analysis() so custom FOUNDER_EMAIL/CEO_EMAIL via service_role isn't downgraded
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

REVOKE ALL ON FUNCTION public.consume_credit_and_record_analysis(
  TEXT, UUID, TEXT, TEXT, JSONB, TEXT, JSONB, JSONB, JSONB, JSONB, TEXT, JSONB, TEXT, TEXT, BOOLEAN, UUID, BOOLEAN
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_credit_and_record_analysis(
  TEXT, UUID, TEXT, TEXT, JSONB, TEXT, JSONB, JSONB, JSONB, JSONB, TEXT, JSONB, TEXT, TEXT, BOOLEAN, UUID, BOOLEAN
) TO authenticated, service_role;

-- 5. Safe One-Time Initialization of Existing Supabase Auth Users (Approved 2+2 Launch Reset)
-- Never alters existing user_profiles rows; inserts only missing profiles and logs auditable grants.
WITH newly_initialized AS (
  INSERT INTO public.user_profiles (
    id, email, full_name, plan, basic_credits, advanced_credits, free_allowance_version
  )
  SELECT
    u.id,
    LOWER(TRIM(COALESCE(u.email, ''))),
    COALESCE(
      NULLIF(TRIM(COALESCE(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')), ''),
      SPLIT_PART(LOWER(TRIM(COALESCE(u.email, ''))), '@', 1)
    ),
    CASE
      WHEN (u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL)
        AND LOWER(TRIM(COALESCE(u.email, ''))) = 'jenakanhucharan20@gmail.com' THEN 'founder'
      WHEN (u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL)
        AND LOWER(TRIM(COALESCE(u.email, ''))) = 'skinbeauty.support@gmail.com' THEN 'premium'
      ELSE 'free'
    END,
    CASE
      WHEN (u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL)
        AND LOWER(TRIM(COALESCE(u.email, ''))) IN ('jenakanhucharan20@gmail.com', 'skinbeauty.support@gmail.com') THEN 999999
      ELSE 2
    END,
    CASE
      WHEN (u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL)
        AND LOWER(TRIM(COALESCE(u.email, ''))) IN ('jenakanhucharan20@gmail.com', 'skinbeauty.support@gmail.com') THEN 999999
      ELSE 2
    END,
    2
  FROM auth.users u
  LEFT JOIN public.user_profiles p ON p.id = u.id
  WHERE p.id IS NULL
  ON CONFLICT (id) DO NOTHING
  RETURNING id, plan, basic_credits, advanced_credits, free_allowance_version
)
INSERT INTO public.credit_grants (
  user_id, idempotency_key, grant_type,
  basic_credits_delta, advanced_credits_delta,
  basic_credits_after, advanced_credits_after,
  free_allowance_version, notes
)
SELECT
  n.id,
  'launch_reset_v2:' || n.id::text,
  CASE WHEN n.plan IN ('founder', 'premium') THEN 'privileged_init' ELSE 'launch_reset_backfill' END,
  n.basic_credits,
  n.advanced_credits,
  n.basic_credits,
  n.advanced_credits,
  n.free_allowance_version,
  CASE
    WHEN n.plan IN ('founder', 'premium') THEN 'One-time initialization: verified privileged unlimited account'
    ELSE 'One-time owner-approved fresh 2+2 launch reset allowance'
  END
FROM newly_initialized n
ON CONFLICT (user_id, idempotency_key) DO NOTHING;

-- 6. Preserve confirmed historical JSON analyses for existing real accounts (without deducting from fresh 2+2 reset)
INSERT INTO public.user_analyses (
  id, user_id, analysis_type, tier, focus, status, categories, summary, detected_concerns,
  markers, recommendations, suggested_routine, recommended_products_note, image_retained, created_at, completed_at
)
SELECT
  v.id, v.user_id, v.analysis_type, v.tier, v.focus, v.status, v.categories, v.summary, v.detected_concerns,
  v.markers, v.recommendations, v.suggested_routine, v.recommended_products_note, v.image_retained, v.created_at, v.completed_at
FROM (
  VALUES
    (
      '53a5290a-fec4-4405-ab9e-97631bba31c2'::uuid,
      '57b3fe78-22a1-4281-aee9-0d06c12464ad'::uuid,
      'skin', 'basic', 'skin-and-hair', 'completed',
      '["Skin condition","Acne and pimples","Dark spots and pigmentation","Wrinkles and fine lines","Skin texture","Hair and scalp"]'::jsonb,
      'This informational assessment provides a cosmetic overview of visible skin and hair characteristics for personal-care guidance only, never a medical diagnosis. The visual evaluation indicates balanced surface shine with some areas of uneven pigmentation and moderate hair density.',
      '["Uneven skin tone and dark spots","Excess surface shine characteristic of oily skin","Moderate hair density and thinning appearance"]'::jsonb,
      '[{"index":"01","label":"Pigmentation","value":"Mild unevenness in skin tone observed."},{"index":"02","label":"Skin Texture","value":"Visible sebum activity contributing to shine."},{"index":"03","label":"Hair Appearance","value":"Hair strands show moderate density across the scalp."}]'::jsonb,
      '["Incorporate a gentle brightening serum containing ingredients like Vitamin C or niacinamide to address pigmentation.","Use a balancing, oil-controlling cleanser daily to manage excess surface oil without over-drying.","Apply lightweight, non-comedogenic hydration and daily sun protection to support overall skin clarity."]'::jsonb,
      '[{"phase":"Morning Routine","steps":["Gentle foaming cleanser","Oil-free moisturizer with SPF"]},{"phase":"Evening Routine","steps":["Balancing cleanser","Targeted brightening serum"]}]'::jsonb,
      'Explore SKINBEAUTY Products featuring niacinamide serums and lightweight, oil-balancing moisturizers tailored for your personal-care goals.',
      FALSE, '2026-12-18T19:56:37.864Z'::timestamptz, '2026-12-18T19:56:37.864Z'::timestamptz
    ),
    (
      '3ca49582-e1c1-4ce5-b9f7-abf24038ee9a'::uuid,
      '482e2ca3-e55e-4296-acff-cd252dc107b5'::uuid,
      'skin', 'basic', 'facial-skin', 'completed',
      '["Skin condition","Dark spots and pigmentation","Skin texture"]'::jsonb,
      'This informational assessment evaluates visible facial skin characteristics under indoor lighting for personal-care guidance only, without medical diagnosis. Observations show generally balanced tone with some minor areas of uneven texture and mild shadow regions.',
      '["Mild uneven skin tone","Minor textural variations","Periorbital shadowing"]'::jsonb,
      '[{"index":"01","label":"Skin condition","value":"Generally balanced barrier with normal appearance"},{"index":"02","label":"Dark spots and pigmentation","value":"Mild tonal variance observed across facial zones"},{"index":"03","label":"Skin texture","value":"Generally smooth surface with slight textural irregularities"}]'::jsonb,
      '["Incorporate a gentle, hydrating cleanser to maintain skin balance daily.","Apply a broad-spectrum daily sunscreen to protect against environmental stressors.","Consider lightweight moisturizing formulations to support overall skin hydration and texture."]'::jsonb,
      '[{"phase":"Morning Routine","steps":["Gentle hydrating cleanser","Lightweight moisturizer","Broad-spectrum SPF 30+"]},{"phase":"Evening Routine","steps":["Gentle cleanser to remove impurities","Nourishing or barrier-supportive moisturizer"]}]'::jsonb,
      'Explore SKINBEAUTY Products featuring gentle hydrating cleansers, daily sun protection, and balanced moisturizers for daily care.',
      FALSE, '2026-12-19T16:57:21.344Z'::timestamptz, '2026-12-19T16:57:21.344Z'::timestamptz
    ),
    (
      '5e89f0e2-d0cf-4d5f-a7d5-1d12c8203e55'::uuid,
      '482e2ca3-e55e-4296-acff-cd252dc107b5'::uuid,
      'skin', 'advanced', 'facial-skin', 'completed',
      '["Skin condition","Dark spots and pigmentation","Skin texture"]'::jsonb,
      'This informational assessment evaluates visible facial characteristics captured under indoor lighting. The overall skin surface appears balanced with subtle texture variations around the upper cheek and perioral zones.',
      '["Mild surface texture variation","Subtle uneven skin tone"]'::jsonb,
      '[{"index":"01","label":"Forehead Zone","value":"Balanced surface appearance with even light reflection."},{"index":"02","label":"Cheek Zone","value":"Moderate clarity with slight textural unevenness observed."},{"index":"03","label":"Perioral Zone","value":"Minor pigmentation variations around the upper lip area."},{"index":"04","label":"Nose Zone","value":"Clear appearance with minimal visible pore definition."},{"index":"05","label":"Jawline Zone","value":"Stable contour definition with uniform tone distribution."}]'::jsonb,
      '["Incorporate a gentle daily cleanser to maintain skin clarity without disrupting the natural moisture barrier.","Apply a broad-spectrum daily sunscreen to protect against environmental stressors and pigment variation.","Use a lightweight hydrating moisturizer containing niacinamide to support an even skin tone and smooth texture."]'::jsonb,
      '[{"phase":"Morning Routine","steps":["Gentle hydrating cleanser","Broad-spectrum SPF 30+ sunscreen"]},{"phase":"Evening Routine","steps":["Gentle cleanser to remove daily impurities","Niacinamide-infused lightweight moisturizer"]}]'::jsonb,
      'Explore SKINBEAUTY Products featuring niacinamide and lightweight hydrators to support balanced texture and tone.',
      FALSE, '2026-12-19T17:02:08.182Z'::timestamptz, '2026-12-19T17:02:08.182Z'::timestamptz
    )
) AS v (
  id, user_id, analysis_type, tier, focus, status, categories, summary, detected_concerns,
  markers, recommendations, suggested_routine, recommended_products_note, image_retained, created_at, completed_at
)
WHERE EXISTS (SELECT 1 FROM public.user_profiles up WHERE up.id = v.user_id)
ON CONFLICT (id) DO NOTHING;
