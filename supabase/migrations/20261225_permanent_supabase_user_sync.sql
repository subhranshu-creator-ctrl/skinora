-- Skinbeauty4u Permanent Registered User Source-of-Truth & Recovery Migration
-- 1. Ensures public.user_profiles and public.user_credit_accounts retain ALL registered users permanently.
-- 2. Backfills and recovers every existing auth.users row (including previously unsynced or unconfirmed registrations).
-- 3. Guarantees login activity updates NEVER alter registered_at / created_at and NEVER duplicate rows.
-- 4. Guarantees logging out, browser closure, or session expiration NEVER removes or hides user records.
-- 5. Upgrades ceo_list_users() to self-heal missing profile rows and return ALL users newest-first.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Ensure required profile & lifecycle columns exist cleanly (idempotent across earlier migration states)
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS basic_credits INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS advanced_credits INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS free_allowance_version INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS member_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS gender TEXT NULL,
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS login_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS whatsapp_number TEXT NULL,
  ADD COLUMN IF NOT EXISTS whatsapp_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS preferred_report_delivery TEXT NOT NULL DEFAULT 'email';

ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_gender_check;
ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_gender_check
  CHECK (gender IS NULL OR gender IN ('male', 'female'));

ALTER TABLE public.user_credit_accounts
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'customer',
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active';

-- Backfill user_id from id on user_profiles if any row only had legacy id
UPDATE public.user_profiles
SET user_id = id
WHERE user_id IS NULL AND id IS NOT NULL;

-- Backfill/recover ALL existing auth.users into public.user_credit_accounts without resetting existing user_profiles credits/plans
INSERT INTO public.user_credit_accounts (
  user_id,
  plan,
  basic_credits,
  advanced_credits,
  free_allowance_version,
  role,
  account_status,
  created_at,
  updated_at
)
SELECT
  u.id,
  CASE
    WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'jenakanhucharan20@gmail.com' THEN 'founder'
    WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'skinbeauty.support@gmail.com' THEN 'premium'
    ELSE COALESCE(NULLIF(BTRIM(p.plan), ''), NULLIF(BTRIM(p.subscription_plan), ''), 'free')
  END,
  CASE
    WHEN LOWER(TRIM(COALESCE(u.email, ''))) IN ('jenakanhucharan20@gmail.com', 'skinbeauty.support@gmail.com') THEN 999999
    ELSE GREATEST(0, COALESCE(p.basic_credits, 2))
  END,
  CASE
    WHEN LOWER(TRIM(COALESCE(u.email, ''))) IN ('jenakanhucharan20@gmail.com', 'skinbeauty.support@gmail.com') THEN 999999
    ELSE GREATEST(0, COALESCE(p.advanced_credits, 2))
  END,
  COALESCE(p.free_allowance_version, 2),
  CASE
    WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'jenakanhucharan20@gmail.com' THEN 'founder'
    WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'skinbeauty.support@gmail.com' THEN 'ceo'
    ELSE 'customer'
  END,
  COALESCE(NULLIF(BTRIM(p.account_status), ''), 'active'),
  COALESCE(p.created_at, u.created_at, NOW()),
  NOW()
FROM auth.users u
LEFT JOIN public.user_profiles p ON COALESCE(p.user_id, p.id) = u.id
WHERE u.email IS NOT NULL
ON CONFLICT (user_id) DO UPDATE
SET
  role = CASE
    WHEN LOWER(TRIM(COALESCE((SELECT email FROM auth.users WHERE id = public.user_credit_accounts.user_id), ''))) = 'skinbeauty.support@gmail.com' THEN 'ceo'
    WHEN LOWER(TRIM(COALESCE((SELECT email FROM auth.users WHERE id = public.user_credit_accounts.user_id), ''))) = 'jenakanhucharan20@gmail.com' THEN 'founder'
    ELSE public.user_credit_accounts.role
  END,
  updated_at = NOW();

-- Backfill/recover ALL existing auth.users into public.user_profiles safely (preserving existing credits, plans & Member IDs)
INSERT INTO public.user_profiles (
  id,
  user_id,
  member_id,
  full_name,
  email,
  gender,
  account_status,
  plan,
  subscription_plan,
  basic_credits,
  advanced_credits,
  free_allowance_version,
  registered_at,
  last_login_at,
  last_activity_at,
  login_count,
  email_verified,
  created_at,
  updated_at
)
SELECT
  u.id,
  u.id,
  NULL, -- trigger tr_user_profiles_enforce_member_id allocates unique SB4U-XXXXXX cleanly
  COALESCE(
    NULLIF(BTRIM(u.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(BTRIM(u.raw_user_meta_data ->> 'name'), ''),
    SPLIT_PART(COALESCE(u.email, ''), '@', 1),
    'Member'
  ),
  LOWER(TRIM(COALESCE(u.email, ''))),
  CASE
    WHEN LOWER(TRIM(COALESCE(u.raw_user_meta_data ->> 'gender', ''))) IN ('male', 'female')
      THEN LOWER(TRIM(u.raw_user_meta_data ->> 'gender'))
    ELSE NULL
  END,
  COALESCE(a.account_status, 'active'),
  COALESCE(
    NULLIF(BTRIM(a.plan), ''),
    CASE
      WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'skinbeauty.support@gmail.com' THEN 'premium'
      WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'jenakanhucharan20@gmail.com' THEN 'founder'
      ELSE 'free'
    END
  ),
  COALESCE(
    NULLIF(BTRIM(a.plan), ''),
    CASE
      WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'skinbeauty.support@gmail.com' THEN 'premium'
      WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'jenakanhucharan20@gmail.com' THEN 'founder'
      ELSE 'free'
    END
  ),
  COALESCE(a.basic_credits, 2),
  COALESCE(a.advanced_credits, 2),
  COALESCE(a.free_allowance_version, 2),
  COALESCE(u.created_at, NOW()),
  u.last_sign_in_at,
  COALESCE(u.last_sign_in_at, u.created_at, NOW()),
  CASE WHEN u.last_sign_in_at IS NOT NULL THEN 1 ELSE 0 END,
  (u.email_confirmed_at IS NOT NULL),
  COALESCE(u.created_at, NOW()),
  NOW()
FROM auth.users u
LEFT JOIN public.user_credit_accounts a ON a.user_id = u.id
WHERE u.email IS NOT NULL
ON CONFLICT (user_id) DO UPDATE
SET
  full_name = COALESCE(NULLIF(BTRIM(public.user_profiles.full_name), ''), EXCLUDED.full_name),
  email = EXCLUDED.email,
  gender = COALESCE(public.user_profiles.gender, EXCLUDED.gender),
  registered_at = COALESCE(public.user_profiles.registered_at, EXCLUDED.registered_at),
  last_login_at = COALESCE(public.user_profiles.last_login_at, EXCLUDED.last_login_at),
  email_verified = (public.user_profiles.email_verified OR EXCLUDED.email_verified),
  account_status = COALESCE(EXCLUDED.account_status, public.user_profiles.account_status),
  subscription_plan = COALESCE(NULLIF(BTRIM(public.user_profiles.plan), ''), EXCLUDED.subscription_plan, public.user_profiles.subscription_plan),
  updated_at = NOW();

-- Ensure Member ID generation exists for any profile row still NULL
UPDATE public.user_profiles
SET updated_at = NOW()
WHERE member_id IS NULL;

-- Ensure CEO & Self-Service RLS policies allow reading without failing on missing policies
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users read own profile" ON public.user_profiles;
CREATE POLICY "Users read own profile"
  ON public.user_profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = COALESCE(user_id, id));

DROP POLICY IF EXISTS "CEO reads all profiles" ON public.user_profiles;
CREATE POLICY "CEO reads all profiles"
  ON public.user_profiles
  FOR SELECT
  TO authenticated
  USING (public.is_skinbeauty_ceo());

-- Self-healing CEO list RPC:
-- 1) Verifies CEO authorization via is_skinbeauty_ceo()
-- 2) Auto-recovers any auth.users missing user_credit_accounts / user_profiles (preserving any existing credits)
-- 3) Returns ALL registered users permanently ordered by registration date/time DESC (newest first)
CREATE OR REPLACE FUNCTION public.ceo_list_users()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  result JSONB;
BEGIN
  IF NOT public.is_skinbeauty_ceo() THEN
    RAISE EXCEPTION 'CEO_ACCESS_REQUIRED';
  END IF;

  INSERT INTO public.user_credit_accounts (
    user_id, plan, basic_credits, advanced_credits, free_allowance_version, role, account_status, created_at, updated_at
  )
  SELECT
    u.id,
    CASE
      WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'jenakanhucharan20@gmail.com' THEN 'founder'
      WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'skinbeauty.support@gmail.com' THEN 'premium'
      ELSE COALESCE(NULLIF(BTRIM(p.plan), ''), NULLIF(BTRIM(p.subscription_plan), ''), 'free')
    END,
    CASE
      WHEN LOWER(TRIM(COALESCE(u.email, ''))) IN ('jenakanhucharan20@gmail.com', 'skinbeauty.support@gmail.com') THEN 999999
      ELSE GREATEST(0, COALESCE(p.basic_credits, 2))
    END,
    CASE
      WHEN LOWER(TRIM(COALESCE(u.email, ''))) IN ('jenakanhucharan20@gmail.com', 'skinbeauty.support@gmail.com') THEN 999999
      ELSE GREATEST(0, COALESCE(p.advanced_credits, 2))
    END,
    COALESCE(p.free_allowance_version, 2),
    CASE
      WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'jenakanhucharan20@gmail.com' THEN 'founder'
      WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'skinbeauty.support@gmail.com' THEN 'ceo'
      ELSE 'customer'
    END,
    COALESCE(NULLIF(BTRIM(p.account_status), ''), 'active'),
    COALESCE(p.created_at, u.created_at, NOW()),
    NOW()
  FROM auth.users u
  LEFT JOIN public.user_profiles p ON COALESCE(p.user_id, p.id) = u.id
  WHERE u.email IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.user_credit_accounts a WHERE a.user_id = u.id)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_profiles (
    id,
    user_id,
    full_name,
    email,
    gender,
    account_status,
    plan,
    subscription_plan,
    basic_credits,
    advanced_credits,
    free_allowance_version,
    registered_at,
    last_login_at,
    last_activity_at,
    login_count,
    email_verified,
    created_at,
    updated_at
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
    CASE
      WHEN LOWER(TRIM(COALESCE(u.raw_user_meta_data ->> 'gender', ''))) IN ('male', 'female')
        THEN LOWER(TRIM(u.raw_user_meta_data ->> 'gender'))
      ELSE NULL
    END,
    COALESCE(a.account_status, 'active'),
    COALESCE(a.plan, 'free'),
    COALESCE(a.plan, 'free'),
    COALESCE(a.basic_credits, 2),
    COALESCE(a.advanced_credits, 2),
    COALESCE(a.free_allowance_version, 2),
    COALESCE(u.created_at, NOW()),
    u.last_sign_in_at,
    COALESCE(u.last_sign_in_at, u.created_at, NOW()),
    CASE WHEN u.last_sign_in_at IS NOT NULL THEN 1 ELSE 0 END,
    (u.email_confirmed_at IS NOT NULL),
    COALESCE(u.created_at, NOW()),
    NOW()
  FROM auth.users u
  LEFT JOIN public.user_credit_accounts a ON a.user_id = u.id
  WHERE u.email IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.user_profiles p WHERE COALESCE(p.user_id, p.id) = u.id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO result
  FROM (
    SELECT
      u.id::text AS id,
      p.member_id AS member_id,
      COALESCE(
        NULLIF(BTRIM(p.full_name), ''),
        NULLIF(BTRIM(u.raw_user_meta_data ->> 'full_name'), ''),
        NULLIF(BTRIM(u.raw_user_meta_data ->> 'name'), ''),
        SPLIT_PART(COALESCE(u.email, ''), '@', 1),
        'Member'
      ) AS name,
      COALESCE(NULLIF(BTRIM(p.email), ''), LOWER(TRIM(COALESCE(u.email, '')))) AS email,
      COALESCE(
        p.gender,
        CASE
          WHEN LOWER(TRIM(COALESCE(u.raw_user_meta_data ->> 'gender', ''))) IN ('male', 'female')
            THEN LOWER(TRIM(u.raw_user_meta_data ->> 'gender'))
          ELSE NULL
        END
      ) AS gender,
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
    LEFT JOIN public.user_profiles p ON COALESCE(p.user_id, p.id) = u.id
    LEFT JOIN public.user_credit_accounts a ON a.user_id = u.id
    WHERE u.email IS NOT NULL
    ORDER BY COALESCE(p.registered_at, u.created_at) DESC, u.created_at DESC
  ) t;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.ceo_list_users() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ceo_list_users() TO authenticated;
