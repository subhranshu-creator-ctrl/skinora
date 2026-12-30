-- Skinbeauty4u Automatic User Registration & Login Activity Tracking Migration
-- Permanent Supabase source of truth backed by auth.users triggers, strict RLS,
-- and SECURITY DEFINER CEO management RPCs.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Extend public.user_profiles cleanly with lifecycle & activity tracking columns
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'suspended')),
  ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS login_count INTEGER NOT NULL DEFAULT 0
    CHECK (login_count >= 0),
  ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_user_profiles_registered_at
  ON public.user_profiles (registered_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_profiles_last_login_at
  ON public.user_profiles (last_login_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_profiles_sub_status
  ON public.user_profiles (subscription_plan, account_status);

-- Backfill existing auth.users + user_credit_accounts safely without creating duplicates
INSERT INTO public.user_profiles (
  user_id,
  full_name,
  email,
  account_status,
  subscription_plan,
  registered_at,
  last_login_at,
  last_activity_at,
  login_count,
  email_verified,
  whatsapp_number,
  whatsapp_verified,
  preferred_report_delivery,
  created_at,
  updated_at
)
SELECT
  u.id,
  COALESCE(
    NULLIF(BTRIM(u.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(BTRIM(u.raw_user_meta_data ->> 'name'), ''),
    SPLIT_PART(COALESCE(u.email, ''), '@', 1),
    'Member'
  ),
  LOWER(TRIM(COALESCE(u.email, ''))),
  COALESCE(a.account_status, 'active'),
  COALESCE(
    a.plan,
    CASE
      WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'skinbeauty.support@gmail.com' THEN 'premium'
      WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'jenakanhucharan20@gmail.com' THEN 'founder'
      ELSE 'free'
    END
  ),
  u.created_at,
  u.last_sign_in_at,
  COALESCE(u.last_sign_in_at, u.created_at),
  CASE WHEN u.last_sign_in_at IS NOT NULL THEN 1 ELSE 0 END,
  (u.email_confirmed_at IS NOT NULL),
  NULLIF(BTRIM(COALESCE(u.raw_user_meta_data ->> 'whatsapp_number', '')), ''),
  FALSE,
  CASE
    WHEN (u.raw_user_meta_data ->> 'preferred_report_delivery') = 'whatsapp' THEN 'whatsapp'
    ELSE 'email'
  END,
  u.created_at,
  NOW()
FROM auth.users u
LEFT JOIN public.user_credit_accounts a ON a.user_id = u.id
WHERE u.email IS NOT NULL
ON CONFLICT (user_id) DO UPDATE
SET
  registered_at = COALESCE(public.user_profiles.registered_at, EXCLUDED.registered_at),
  last_login_at = COALESCE(public.user_profiles.last_login_at, EXCLUDED.last_login_at),
  last_activity_at = GREATEST(
    COALESCE(public.user_profiles.last_activity_at, EXCLUDED.registered_at),
    COALESCE(EXCLUDED.last_login_at, EXCLUDED.registered_at)
  ),
  email_verified = (public.user_profiles.email_verified OR EXCLUDED.email_verified),
  account_status = COALESCE(EXCLUDED.account_status, public.user_profiles.account_status),
  subscription_plan = COALESCE(NULLIF(BTRIM(EXCLUDED.subscription_plan), ''), public.user_profiles.subscription_plan),
  plan = COALESCE(NULLIF(BTRIM(EXCLUDED.subscription_plan), ''), public.user_profiles.plan),
  updated_at = NOW();

-- 2. Automatic Registration Trigger on auth.users AFTER INSERT
-- Guarantees every newly registered user gets:
--   - public.user_profiles record
--   - public.user_credit_accounts record with default plan & initial credits
--   - Initial credit ledger allocation entries (for non-unlimited accounts)
-- Atomically within the Supabase Auth signup transaction; zero manual admin entry.
CREATE OR REPLACE FUNCTION public.handle_auth_user_created()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_email TEXT := LOWER(TRIM(COALESCE(NEW.email, '')));
  v_name TEXT := COALESCE(
    NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'name'), ''),
    NULLIF(SPLIT_PART(v_email, '@', 1), ''),
    'Member'
  );
  v_is_founder BOOLEAN := (v_email = 'jenakanhucharan20@gmail.com');
  v_is_ceo BOOLEAN := (v_email = 'skinbeauty.support@gmail.com');
  v_unlimited BOOLEAN := (v_is_founder OR v_is_ceo);
  v_plan TEXT := CASE
    WHEN v_is_founder THEN 'founder'
    WHEN v_is_ceo THEN 'premium'
    ELSE 'free'
  END;
  v_role TEXT := CASE
    WHEN v_is_founder THEN 'founder'
    WHEN v_is_ceo THEN 'ceo'
    ELSE 'customer'
  END;
  v_inserted_credits BOOLEAN := FALSE;
BEGIN
  IF v_email = '' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.user_credit_accounts (
    user_id,
    plan,
    basic_credits,
    advanced_credits,
    free_allowance_version,
    role,
    account_status
  )
  VALUES (
    NEW.id,
    v_plan,
    CASE WHEN v_unlimited THEN 999999 ELSE 2 END,
    CASE WHEN v_unlimited THEN 999999 ELSE 2 END,
    2,
    v_role,
    'active'
  )
  ON CONFLICT (user_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted_credits = ROW_COUNT;

  IF v_inserted_credits AND NOT v_unlimited THEN
    INSERT INTO public.credit_transactions (
      user_id, credit_tier, transaction_type, credit_amount, previous_balance, new_balance, status, reason
    ) VALUES
      (NEW.id, 'basic', 'allocation', 2, 0, 2, 'completed', 'Initial Free Plan Basic AI Analysis credits on registration'),
      (NEW.id, 'advanced', 'allocation', 2, 0, 2, 'completed', 'Initial Free Plan Advanced AI Analysis credits on registration');
  END IF;

  INSERT INTO public.user_profiles (
    user_id,
    full_name,
    email,
    account_status,
    subscription_plan,
    registered_at,
    last_login_at,
    last_activity_at,
    login_count,
    email_verified,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    v_name,
    v_email,
    'active',
    v_plan,
    COALESCE(NEW.created_at, NOW()),
    NEW.last_sign_in_at,
    COALESCE(NEW.last_sign_in_at, NEW.created_at, NOW()),
    CASE WHEN NEW.last_sign_in_at IS NOT NULL THEN 1 ELSE 0 END,
    (NEW.email_confirmed_at IS NOT NULL),
    COALESCE(NEW.created_at, NOW()),
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    full_name = COALESCE(NULLIF(BTRIM(public.user_profiles.full_name), ''), EXCLUDED.full_name),
    email = EXCLUDED.email,
    email_verified = (public.user_profiles.email_verified OR EXCLUDED.email_verified),
    updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_skinbeauty_auth_user_created ON auth.users;
CREATE TRIGGER tr_skinbeauty_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_auth_user_created();

-- 3. Automatic Successful Login & Verification Trigger on auth.users AFTER UPDATE
-- Fires ONLY when Supabase Auth records a successful sign-in (`last_sign_in_at` advances)
-- or email/profile metadata updates. Failed logins never modify `last_sign_in_at`.
CREATE OR REPLACE FUNCTION public.handle_auth_user_updated()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_email TEXT := LOWER(TRIM(COALESCE(NEW.email, '')));
  v_name TEXT := COALESCE(
    NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'name'), ''),
    NULLIF(SPLIT_PART(v_email, '@', 1), ''),
    'Member'
  );
  v_login_advanced BOOLEAN := (
    NEW.last_sign_in_at IS NOT NULL
    AND (OLD.last_sign_in_at IS NULL OR NEW.last_sign_in_at > OLD.last_sign_in_at)
  );
BEGIN
  IF v_email = '' THEN
    RETURN NEW;
  END IF;

  UPDATE public.user_profiles
  SET
    email = v_email,
    full_name = COALESCE(NULLIF(BTRIM(v_name), ''), full_name),
    email_verified = (NEW.email_confirmed_at IS NOT NULL),
    last_login_at = CASE
      WHEN v_login_advanced THEN NEW.last_sign_in_at
      ELSE last_login_at
    END,
    last_activity_at = CASE
      WHEN v_login_advanced THEN GREATEST(COALESCE(last_activity_at, NEW.created_at), NEW.last_sign_in_at)
      ELSE last_activity_at
    END,
    login_count = CASE
      WHEN v_login_advanced THEN COALESCE(login_count, 0) + 1
      ELSE login_count
    END,
    updated_at = NOW()
  WHERE user_id = NEW.id;

  IF NOT FOUND THEN
    INSERT INTO public.user_profiles (
      user_id,
      full_name,
      email,
      account_status,
      subscription_plan,
      registered_at,
      last_login_at,
      last_activity_at,
      login_count,
      email_verified,
      created_at,
      updated_at
    )
    VALUES (
      NEW.id,
      v_name,
      v_email,
      'active',
      'free',
      COALESCE(NEW.created_at, NOW()),
      NEW.last_sign_in_at,
      COALESCE(NEW.last_sign_in_at, NEW.created_at, NOW()),
      CASE WHEN NEW.last_sign_in_at IS NOT NULL THEN 1 ELSE 0 END,
      (NEW.email_confirmed_at IS NOT NULL),
      COALESCE(NEW.created_at, NOW()),
      NOW()
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_skinbeauty_auth_user_updated ON auth.users;
CREATE TRIGGER tr_skinbeauty_auth_user_updated
  AFTER UPDATE OF last_sign_in_at, email_confirmed_at, email, raw_user_meta_data ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_auth_user_updated();

-- 4. Trusted Server RPC for Recording Verified Login Activity
-- Called from authenticated server endpoints after sign-in/callback verification.
-- Deduplicates burst calls within 2 seconds cleanly and syncs current plan/status.
CREATE OR REPLACE FUNCTION public.record_successful_login()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_u auth.users%ROWTYPE;
  v_acc public.user_credit_accounts%ROWTYPE;
  v_prof public.user_profiles%ROWTYPE;
  v_name TEXT;
  v_email TEXT;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_u FROM auth.users WHERE id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  v_email := LOWER(TRIM(COALESCE(v_u.email, '')));
  v_name := COALESCE(
    NULLIF(BTRIM(v_u.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(BTRIM(v_u.raw_user_meta_data ->> 'name'), ''),
    NULLIF(SPLIT_PART(v_email, '@', 1), ''),
    'Member'
  );

  SELECT * INTO v_acc FROM public.user_credit_accounts WHERE user_id = v_uid;

  INSERT INTO public.user_profiles (
    user_id,
    full_name,
    email,
    account_status,
    subscription_plan,
    registered_at,
    last_login_at,
    last_activity_at,
    login_count,
    email_verified,
    created_at,
    updated_at
  )
  VALUES (
    v_uid,
    v_name,
    v_email,
    COALESCE(v_acc.account_status, 'active'),
    COALESCE(v_acc.plan, 'free'),
    COALESCE(v_u.created_at, v_now),
    v_now,
    v_now,
    1,
    (v_u.email_confirmed_at IS NOT NULL),
    COALESCE(v_u.created_at, v_now),
    v_now
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    full_name = COALESCE(NULLIF(BTRIM(public.user_profiles.full_name), ''), EXCLUDED.full_name),
    email = EXCLUDED.email,
    account_status = COALESCE(v_acc.account_status, public.user_profiles.account_status),
    subscription_plan = COALESCE(v_acc.plan, public.user_profiles.subscription_plan),
    email_verified = (v_u.email_confirmed_at IS NOT NULL),
    last_login_at = v_now,
    last_activity_at = v_now,
    login_count = CASE
      WHEN public.user_profiles.last_login_at IS NULL
        OR v_now - public.user_profiles.last_login_at > INTERVAL '2 seconds'
      THEN COALESCE(public.user_profiles.login_count, 0) + 1
      ELSE public.user_profiles.login_count
    END,
    updated_at = v_now
  RETURNING * INTO v_prof;

  IF COALESCE(v_acc.role, '') = 'ceo' AND v_prof.account_status = 'active' THEN
    INSERT INTO public.ceo_audit_logs (
      actor_user_id, actor_email, action_type, target_type, target_id, reason, details
    )
    VALUES (
      v_uid,
      v_email,
      'ceo_login',
      'session',
      v_uid::text,
      'CEO authenticated session logged in',
      jsonb_build_object('loginCount', v_prof.login_count)
    );
  END IF;

  RETURN jsonb_build_object(
    'userId', v_prof.user_id::text,
    'accountStatus', v_prof.account_status,
    'subscriptionPlan', v_prof.subscription_plan,
    'lastLoginAt', v_prof.last_login_at,
    'loginCount', v_prof.login_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_successful_login() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_successful_login() TO authenticated;

-- 5. Keep ceo_update_user_status synced across both user_credit_accounts AND user_profiles
CREATE OR REPLACE FUNCTION public.ceo_update_user_status(
  p_target_user_id UUID,
  p_account_status TEXT,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  actor_id UUID := auth.uid();
  actor_email TEXT;
  clean_reason TEXT := NULLIF(BTRIM(COALESCE(p_reason, '')), '');
  target_email TEXT;
  target_role TEXT;
BEGIN
  IF NOT public.is_skinbeauty_ceo() THEN
    RAISE EXCEPTION 'CEO_ACCESS_REQUIRED';
  END IF;

  IF p_account_status NOT IN ('active', 'suspended') THEN
    RAISE EXCEPTION 'INVALID_ACCOUNT_STATUS';
  END IF;

  IF clean_reason IS NULL THEN
    RAISE EXCEPTION 'REASON_REQUIRED';
  END IF;

  SELECT u.email INTO actor_email FROM auth.users u WHERE u.id = actor_id;
  SELECT u.email, COALESCE(a.role, 'customer')
  INTO target_email, target_role
  FROM auth.users u
  LEFT JOIN public.user_credit_accounts a ON a.user_id = u.id
  WHERE u.id = p_target_user_id;

  IF target_email IS NULL THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  IF target_role = 'ceo' AND p_account_status = 'suspended' THEN
    RAISE EXCEPTION 'CANNOT_SUSPEND_CEO';
  END IF;

  INSERT INTO public.user_credit_accounts (
    user_id, plan, basic_credits, advanced_credits, free_allowance_version, role, account_status
  )
  VALUES (
    p_target_user_id, 'free', 2, 2, 2, target_role, p_account_status
  )
  ON CONFLICT (user_id) DO UPDATE
  SET account_status = EXCLUDED.account_status,
      updated_at = NOW();

  UPDATE public.user_profiles
  SET account_status = p_account_status,
      updated_at = NOW()
  WHERE user_id = p_target_user_id;

  INSERT INTO public.ceo_audit_logs (
    actor_user_id, actor_email, action_type, target_type, target_id, reason, details
  )
  VALUES (
    actor_id,
    COALESCE(actor_email, 'skinbeauty.support@gmail.com'),
    CASE WHEN p_account_status = 'suspended' THEN 'user_suspended' ELSE 'user_reactivated' END,
    'user',
    p_target_user_id::text,
    clean_reason,
    jsonb_build_object('targetEmail', target_email, 'newStatus', p_account_status)
  );

  RETURN jsonb_build_object(
    'userId', p_target_user_id::text,
    'accountStatus', p_account_status
  );
END;
$$;

-- 6. Upgrade ceo_list_users() to return complete authoritative profile + registration + login tracking
CREATE OR REPLACE FUNCTION public.ceo_list_users()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  result JSONB;
BEGIN
  IF NOT public.is_skinbeauty_ceo() THEN
    RAISE EXCEPTION 'CEO_ACCESS_REQUIRED';
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO result
  FROM (
    SELECT
      u.id::text AS id,
      COALESCE(
        NULLIF(BTRIM(p.full_name), ''),
        NULLIF(BTRIM(u.raw_user_meta_data ->> 'full_name'), ''),
        NULLIF(BTRIM(u.raw_user_meta_data ->> 'name'), ''),
        SPLIT_PART(COALESCE(u.email, ''), '@', 1),
        'Member'
      ) AS name,
      COALESCE(p.email, LOWER(TRIM(COALESCE(u.email, '')))) AS email,
      (u.email_confirmed_at IS NOT NULL OR COALESCE(p.email_verified, FALSE)) AS email_verified,
      COALESCE(a.plan, p.subscription_plan, 'free') AS plan,
      COALESCE(a.role, 'customer') AS role,
      COALESCE(a.account_status, p.account_status, 'active') AS account_status,
      COALESCE(a.basic_credits, 2) AS basic_credits,
      COALESCE(a.advanced_credits, 2) AS advanced_credits,
      COALESCE(p.registered_at, u.created_at) AS registered_at,
      u.created_at AS created_at,
      GREATEST(p.last_login_at, u.last_sign_in_at) AS last_login_at,
      GREATEST(p.last_login_at, u.last_sign_in_at) AS last_sign_in_at,
      GREATEST(p.last_activity_at, p.last_login_at, u.last_sign_in_at) AS last_activity_at,
      COALESCE(p.login_count, CASE WHEN u.last_sign_in_at IS NOT NULL THEN 1 ELSE 0 END) AS login_count,
      p.whatsapp_number AS whatsapp_number,
      COALESCE(p.preferred_report_delivery, 'email') AS preferred_report_delivery,
      (SELECT COUNT(*) FROM public.analysis_records ar WHERE ar.user_id = u.id) AS total_analyses,
      (SELECT MAX(ar.created_at) FROM public.analysis_records ar WHERE ar.user_id = u.id) AS last_analysis_at
    FROM auth.users u
    LEFT JOIN public.user_profiles p ON p.user_id = u.id
    LEFT JOIN public.user_credit_accounts a ON a.user_id = u.id
    ORDER BY COALESCE(p.registered_at, u.created_at) DESC
  ) t;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.ceo_list_users() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ceo_list_users() TO authenticated;
