-- GlowAi4U Additive PWA Onboarding, Preferences & Subscription Lifecycle Migration
-- Strictly additive & backward-compatible: never drops existing tables or resets data.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS skin_age INTEGER NULL CHECK (skin_age IS NULL OR (skin_age BETWEEN 13 AND 110)),
  ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS onboarding_step INTEGER NOT NULL DEFAULT 1 CHECK (onboarding_step BETWEEN 1 AND 19),
  ADD COLUMN IF NOT EXISTS routine_reminders_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS preferred_language TEXT NOT NULL DEFAULT 'English';

-- Extend save_user_concerns RPC to persist onboarding metadata cleanly inside user_profiles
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
  v_age INTEGER := NULL;
  v_step INTEGER := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF (p_concerns ? 'age') AND NULLIF(TRIM(COALESCE(p_concerns ->> 'age', '')), '') ~ '^[0-9]+$' THEN
    v_age := LEAST(110, GREATEST(13, (p_concerns ->> 'age')::INTEGER));
  END IF;

  IF (p_concerns ? 'onboardingStep') AND NULLIF(TRIM(COALESCE(p_concerns ->> 'onboardingStep', '')), '') ~ '^[0-9]+$' THEN
    v_step := LEAST(19, GREATEST(1, (p_concerns ->> 'onboardingStep')::INTEGER));
  END IF;

  UPDATE public.user_profiles
  SET concerns = p_concerns,
      skin_type = COALESCE(NULLIF(TRIM(COALESCE(p_concerns ->> 'skinType', '')), ''), skin_type),
      hair_type = COALESCE(NULLIF(TRIM(COALESCE(p_concerns ->> 'hairType', '')), ''), hair_type),
      primary_goal = COALESCE(NULLIF(TRIM(COALESCE(p_concerns ->> 'primaryGoal', '')), ''), primary_goal),
      concern_notes = COALESCE(NULLIF(TRIM(COALESCE(p_concerns ->> 'notes', '')), ''), concern_notes),
      skin_age = COALESCE(v_age, skin_age),
      onboarding_completed = COALESCE((p_concerns ->> 'onboardingCompleted')::BOOLEAN, onboarding_completed),
      onboarding_step = COALESCE(v_step, onboarding_step),
      routine_reminders_enabled = COALESCE((p_concerns ->> 'routineRemindersEnabled')::BOOLEAN, routine_reminders_enabled),
      preferred_language = COALESCE(NULLIF(TRIM(COALESCE(p_concerns ->> 'language', '')), ''), preferred_language),
      updated_at = NOW()
  WHERE id = v_uid
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

-- User self-service subscription lifecycle RPC: cancel, reactivate, restore, status/expiry check
CREATE OR REPLACE FUNCTION public.manage_user_subscription(
  p_action TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_sub public.user_subscriptions;
  v_latest_verified_payment public.payment_records;
  v_clean_action TEXT := LOWER(BTRIM(COALESCE(p_action, 'status')));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF v_clean_action NOT IN ('status', 'cancel', 'reactivate', 'restore') THEN
    RAISE EXCEPTION 'INVALID_SUBSCRIPTION_ACTION' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_sub
  FROM public.user_subscriptions
  WHERE user_id = v_uid;

  -- Enforce real period expiry automatically
  IF v_sub.id IS NOT NULL
     AND v_sub.status = 'active'
     AND v_sub.current_period_end IS NOT NULL
     AND v_sub.current_period_end < NOW() THEN
    UPDATE public.user_subscriptions
    SET status = CASE WHEN cancel_at_period_end THEN 'cancelled' ELSE 'expired' END,
        updated_at = NOW()
    WHERE id = v_sub.id
    RETURNING * INTO v_sub;
  END IF;

  IF v_clean_action = 'cancel' THEN
    IF v_sub.id IS NULL THEN
      RETURN jsonb_build_object('ok', FALSE, 'message', 'No active paid subscription found to cancel.', 'subscription', NULL);
    END IF;
    UPDATE public.user_subscriptions
    SET cancel_at_period_end = TRUE,
        updated_at = NOW()
    WHERE id = v_sub.id
    RETURNING * INTO v_sub;
    RETURN jsonb_build_object('ok', TRUE, 'message', 'Auto-renewal cancelled. Your current period stays active until expiry.', 'subscription', to_jsonb(v_sub));
  END IF;

  IF v_clean_action = 'reactivate' THEN
    IF v_sub.id IS NULL THEN
      RETURN jsonb_build_object('ok', FALSE, 'message', 'No existing subscription record found.', 'subscription', NULL);
    END IF;
    UPDATE public.user_subscriptions
    SET cancel_at_period_end = FALSE,
        status = CASE
          WHEN current_period_end IS NULL OR current_period_end >= NOW() THEN 'active'
          ELSE status
        END,
        updated_at = NOW()
    WHERE id = v_sub.id
    RETURNING * INTO v_sub;
    RETURN jsonb_build_object('ok', TRUE, 'message', 'Subscription renewal reactivated.', 'subscription', to_jsonb(v_sub));
  END IF;

  IF v_clean_action = 'restore' THEN
    SELECT * INTO v_latest_verified_payment
    FROM public.payment_records
    WHERE user_id = v_uid
      AND verification_status = 'verified'
    ORDER BY created_at DESC
    LIMIT 1;

    RETURN jsonb_build_object(
      'ok', v_sub.id IS NOT NULL OR v_latest_verified_payment.id IS NOT NULL,
      'message', CASE
        WHEN v_sub.id IS NOT NULL THEN 'Verified subscription entitlements synchronized from database.'
        WHEN v_latest_verified_payment.id IS NOT NULL THEN 'Latest verified payment found and synced.'
        ELSE 'No verified paid purchases found for this account.'
      END,
      'subscription', CASE WHEN v_sub.id IS NOT NULL THEN to_jsonb(v_sub) ELSE NULL END,
      'latestVerifiedPayment', CASE WHEN v_latest_verified_payment.id IS NOT NULL THEN to_jsonb(v_latest_verified_payment) ELSE NULL END
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'message', 'Subscription status checked.',
    'subscription', CASE WHEN v_sub.id IS NOT NULL THEN to_jsonb(v_sub) ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.manage_user_subscription(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manage_user_subscription(TEXT) TO authenticated;
