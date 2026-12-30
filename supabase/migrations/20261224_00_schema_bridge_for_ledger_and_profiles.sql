-- Skinbeauty4u Schema Bridge & Prerequisite Unification Migration
-- Purpose:
--   Safely bridges the earlier 20261219/20261226 schema (user_profiles keyed by `id`,
--   credit_transactions with `tier`/`delta`, `user_analyses`, `credit_grants`) with the
--   20261224/20261225 platform architecture (`user_credit_accounts`, `analysis_records`,
--   `user_profiles.user_id`, `credit_transactions` ledger columns, bidirectional sync triggers).
--
-- Safety guarantees:
--   - Idempotent & safe to re-run multiple times.
--   - Never drops existing tables, user records, credit balances, plans, or transaction history.
--   - Never resets existing users' credits during backfill.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. Unify public.user_profiles (`id` PK from 20261219 + `user_id` UNIQUE from 20261224/20261225)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL DEFAULT '',
  full_name TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL DEFAULT 'free',
  subscription_plan TEXT NOT NULL DEFAULT 'free',
  account_status TEXT NOT NULL DEFAULT 'active',
  basic_credits INTEGER NOT NULL DEFAULT 2 CHECK (basic_credits >= 0),
  advanced_credits INTEGER NOT NULL DEFAULT 2 CHECK (advanced_credits >= 0),
  free_allowance_version INTEGER NOT NULL DEFAULT 2,
  concerns JSONB,
  skin_type TEXT,
  hair_type TEXT,
  primary_goal TEXT,
  concern_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS basic_credits INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS advanced_credits INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS free_allowance_version INTEGER NOT NULL DEFAULT 2;

-- Backfill user_id from existing id without touching credits or plans
UPDATE public.user_profiles
SET user_id = id
WHERE user_id IS NULL AND id IS NOT NULL;

UPDATE public.user_profiles
SET id = user_id
WHERE id IS NULL AND user_id IS NOT NULL;

UPDATE public.user_profiles
SET subscription_plan = COALESCE(NULLIF(BTRIM(plan), ''), subscription_plan, 'free')
WHERE subscription_plan IS DISTINCT FROM COALESCE(NULLIF(BTRIM(plan), ''), subscription_plan, 'free')
  AND plan IS NOT NULL
  AND BTRIM(plan) <> ''
  AND BTRIM(plan) <> 'free'
  AND subscription_plan = 'free';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.user_profiles
    WHERE user_id IS NULL
  ) THEN
    ALTER TABLE public.user_profiles
      ALTER COLUMN user_id SET NOT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.user_profiles'::regclass
      AND conname = 'user_profiles_user_id_fkey'
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'user_profiles'
      AND indexdef ~* 'CREATE UNIQUE INDEX .* ON public\.user_profiles USING .* \(user_id\)'
  ) THEN
    CREATE UNIQUE INDEX uq_user_profiles_user_id
      ON public.user_profiles (user_id);
  END IF;
END
$$;

-- Keep `id` <-> `user_id` and `plan` <-> `subscription_plan` aligned on every write
CREATE OR REPLACE FUNCTION public.sync_user_profiles_identity_and_plan()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.id IS NULL AND NEW.user_id IS NOT NULL THEN
    NEW.id := NEW.user_id;
  ELSIF NEW.user_id IS NULL AND NEW.id IS NOT NULL THEN
    NEW.user_id := NEW.id;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.plan := COALESCE(NULLIF(BTRIM(NEW.plan), ''), NULLIF(BTRIM(NEW.subscription_plan), ''), 'free');
    NEW.subscription_plan := COALESCE(NULLIF(BTRIM(NEW.subscription_plan), ''), NEW.plan, 'free');
  ELSE
    IF NEW.plan IS DISTINCT FROM OLD.plan AND NEW.subscription_plan IS NOT DISTINCT FROM OLD.subscription_plan THEN
      NEW.subscription_plan := COALESCE(NULLIF(BTRIM(NEW.plan), ''), 'free');
    ELSIF NEW.subscription_plan IS DISTINCT FROM OLD.subscription_plan AND NEW.plan IS NOT DISTINCT FROM OLD.plan THEN
      NEW.plan := COALESCE(NULLIF(BTRIM(NEW.subscription_plan), ''), 'free');
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS a_tr_user_profiles_sync_identity ON public.user_profiles;
CREATE TRIGGER a_tr_user_profiles_sync_identity
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_user_profiles_identity_and_plan();

-- ============================================================================
-- 2. Create public.user_credit_accounts (preserving original schema & constraints)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_credit_accounts (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'free',
  basic_credits INTEGER NOT NULL DEFAULT 2 CHECK (basic_credits >= 0),
  advanced_credits INTEGER NOT NULL DEFAULT 2 CHECK (advanced_credits >= 0),
  free_allowance_version INTEGER NOT NULL DEFAULT 2,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'founder', 'ceo')),
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_credit_accounts
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'customer',
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active';

-- Backfill ALL auth.users into user_credit_accounts, preserving existing user_profiles credits/plans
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
ON CONFLICT (user_id) DO NOTHING;

-- Bidirectional credit/plan/status synchronization triggers (depth-guarded)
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
  IF v_email = 'skinbeauty.support@gmail.com' THEN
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

DROP TRIGGER IF EXISTS tr_user_profiles_sync_credits ON public.user_profiles;
CREATE TRIGGER tr_user_profiles_sync_credits
  AFTER INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_credit_account_from_user_profile();

CREATE OR REPLACE FUNCTION public.sync_user_profile_from_credit_account()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() > 1 OR NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;

  UPDATE public.user_profiles
  SET
    plan = COALESCE(NULLIF(BTRIM(NEW.plan), ''), plan),
    subscription_plan = COALESCE(NULLIF(BTRIM(NEW.plan), ''), subscription_plan),
    basic_credits = GREATEST(0, COALESCE(NEW.basic_credits, basic_credits)),
    advanced_credits = GREATEST(0, COALESCE(NEW.advanced_credits, advanced_credits)),
    free_allowance_version = GREATEST(free_allowance_version, COALESCE(NEW.free_allowance_version, 2)),
    account_status = COALESCE(NULLIF(BTRIM(NEW.account_status), ''), account_status),
    updated_at = NOW()
  WHERE COALESCE(user_id, id) = NEW.user_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_credit_accounts_sync_profile ON public.user_credit_accounts;
CREATE TRIGGER tr_credit_accounts_sync_profile
  AFTER INSERT OR UPDATE ON public.user_credit_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_user_profile_from_credit_account();

-- ============================================================================
-- 3. Unify public.credit_transactions (compatible with both 20261219 & 20261224 ledgers)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.credit_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  idempotency_key TEXT NULL,
  analysis_id UUID NULL,
  tier TEXT NULL,
  delta INTEGER NULL,
  basic_credits_after INTEGER NULL CHECK (basic_credits_after IS NULL OR basic_credits_after >= 0),
  advanced_credits_after INTEGER NULL CHECK (advanced_credits_after IS NULL OR advanced_credits_after >= 0),
  is_privileged BOOLEAN NOT NULL DEFAULT FALSE,
  credit_tier TEXT NULL CHECK (credit_tier IS NULL OR credit_tier IN ('basic', 'advanced')),
  transaction_type TEXT NULL CHECK (transaction_type IS NULL OR transaction_type IN ('allocation', 'purchase', 'reservation', 'charge', 'release', 'refund')),
  credit_amount INTEGER NULL,
  previous_balance INTEGER NULL CHECK (previous_balance IS NULL OR previous_balance >= 0),
  new_balance INTEGER NULL CHECK (new_balance IS NULL OR new_balance >= 0),
  status TEXT NULL CHECK (status IS NULL OR status IN ('pending', 'completed', 'released', 'refunded', 'failed')),
  reason TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF to_regclass('public.credit_transactions') IS NOT NULL THEN
    ALTER TABLE public.credit_transactions ALTER COLUMN idempotency_key DROP NOT NULL;
    ALTER TABLE public.credit_transactions ALTER COLUMN tier DROP NOT NULL;
    ALTER TABLE public.credit_transactions ALTER COLUMN delta DROP NOT NULL;
    ALTER TABLE public.credit_transactions ALTER COLUMN basic_credits_after DROP NOT NULL;
    ALTER TABLE public.credit_transactions ALTER COLUMN advanced_credits_after DROP NOT NULL;
    ALTER TABLE public.credit_transactions DROP CONSTRAINT IF EXISTS credit_transactions_delta_check;
  END IF;
END
$$;

ALTER TABLE public.credit_transactions
  ADD COLUMN IF NOT EXISTS credit_tier TEXT NULL,
  ADD COLUMN IF NOT EXISTS transaction_type TEXT NULL,
  ADD COLUMN IF NOT EXISTS credit_amount INTEGER NULL,
  ADD COLUMN IF NOT EXISTS previous_balance INTEGER NULL,
  ADD COLUMN IF NOT EXISTS new_balance INTEGER NULL,
  ADD COLUMN IF NOT EXISTS status TEXT NULL,
  ADD COLUMN IF NOT EXISTS reason TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

UPDATE public.credit_transactions
SET
  credit_tier = COALESCE(credit_tier, tier),
  transaction_type = COALESCE(transaction_type, 'charge'),
  credit_amount = COALESCE(credit_amount, delta, 0),
  new_balance = COALESCE(
    new_balance,
    CASE
      WHEN COALESCE(credit_tier, tier) = 'advanced' THEN advanced_credits_after
      ELSE basic_credits_after
    END,
    0
  ),
  previous_balance = COALESCE(
    previous_balance,
    GREATEST(
      0,
      COALESCE(
        new_balance,
        CASE
          WHEN COALESCE(credit_tier, tier) = 'advanced' THEN advanced_credits_after
          ELSE basic_credits_after
        END,
        0
      ) - COALESCE(credit_amount, delta, 0)
    )
  ),
  status = COALESCE(status, 'completed'),
  reason = COALESCE(
    NULLIF(reason, ''),
    CASE
      WHEN COALESCE(is_privileged, FALSE) THEN 'Complimentary privileged access'
      ELSE 'AI ' || COALESCE(credit_tier, tier, 'basic') || ' analysis completed'
    END
  ),
  updated_at = COALESCE(updated_at, created_at, NOW())
WHERE credit_tier IS NULL
   OR transaction_type IS NULL
   OR credit_amount IS NULL
   OR status IS NULL;

CREATE OR REPLACE FUNCTION public.sync_credit_transactions_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tier TEXT;
  v_amt INTEGER;
  v_new INTEGER;
BEGIN
  v_tier := COALESCE(NULLIF(BTRIM(NEW.credit_tier), ''), NULLIF(BTRIM(NEW.tier), ''), 'basic');
  NEW.credit_tier := v_tier;
  NEW.tier := v_tier;

  v_amt := COALESCE(NEW.credit_amount, NEW.delta, 0);
  NEW.credit_amount := v_amt;
  NEW.delta := COALESCE(NEW.delta, v_amt);

  NEW.transaction_type := COALESCE(NULLIF(BTRIM(NEW.transaction_type), ''), 'charge');
  NEW.status := COALESCE(NULLIF(BTRIM(NEW.status), ''), 'completed');

  v_new := COALESCE(
    NEW.new_balance,
    CASE WHEN v_tier = 'advanced' THEN NEW.advanced_credits_after ELSE NEW.basic_credits_after END,
    0
  );
  NEW.new_balance := GREATEST(0, v_new);
  NEW.previous_balance := GREATEST(0, COALESCE(NEW.previous_balance, v_new - v_amt));

  IF v_tier = 'advanced' THEN
    NEW.advanced_credits_after := COALESCE(NEW.advanced_credits_after, NEW.new_balance);
    NEW.basic_credits_after := COALESCE(NEW.basic_credits_after, 0);
  ELSE
    NEW.basic_credits_after := COALESCE(NEW.basic_credits_after, NEW.new_balance);
    NEW.advanced_credits_after := COALESCE(NEW.advanced_credits_after, 0);
  END IF;

  NEW.reason := COALESCE(NULLIF(BTRIM(NEW.reason), ''), 'AI ' || v_tier || ' credit ' || NEW.transaction_type);
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS a_tr_credit_transactions_sync_columns ON public.credit_transactions;
CREATE TRIGGER a_tr_credit_transactions_sync_columns
  BEFORE INSERT OR UPDATE ON public.credit_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_credit_transactions_columns();

-- ============================================================================
-- 4. Create public.analysis_records & mirror existing public.user_analyses rows
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.analysis_records (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  idempotency_key TEXT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('basic', 'advanced')),
  focus TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_analysis_records_user_idem
  ON public.analysis_records (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_analysis_records_user_created
  ON public.analysis_records (user_id, created_at DESC);

DO $$
BEGIN
  IF to_regclass('public.user_analyses') IS NOT NULL THEN
    INSERT INTO public.analysis_records (id, user_id, tier, focus, payload, created_at)
    SELECT
      ua.id,
      ua.user_id,
      ua.tier,
      ua.focus,
      jsonb_build_object(
        'id', ua.id::text,
        'userId', ua.user_id::text,
        'analysisType', ua.analysis_type,
        'tier', ua.tier,
        'focus', ua.focus,
        'status', ua.status,
        'transactionId', ua.transaction_id::text,
        'categories', ua.categories,
        'summary', ua.summary,
        'detectedConcerns', ua.detected_concerns,
        'markers', ua.markers,
        'recommendations', ua.recommendations,
        'suggestedRoutine', ua.suggested_routine,
        'recommendedProductsNote', ua.recommended_products_note,
        'advancedReport', ua.advanced_report,
        'imageStorageKey', ua.image_storage_key,
        'imageMimeType', ua.image_mime_type,
        'imageRetained', ua.image_retained,
        'createdAt', ua.created_at,
        'completedAt', COALESCE(ua.completed_at, ua.created_at)
      ),
      ua.created_at
    FROM public.user_analyses ua
    ON CONFLICT (id) DO NOTHING;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.mirror_user_analysis_to_records()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.analysis_records (id, user_id, tier, focus, payload, created_at)
  VALUES (
    NEW.id,
    NEW.user_id,
    NEW.tier,
    NEW.focus,
    jsonb_build_object(
      'id', NEW.id::text,
      'userId', NEW.user_id::text,
      'analysisType', NEW.analysis_type,
      'tier', NEW.tier,
      'focus', NEW.focus,
      'status', NEW.status,
      'transactionId', NEW.transaction_id::text,
      'categories', NEW.categories,
      'summary', NEW.summary,
      'detectedConcerns', NEW.detected_concerns,
      'markers', NEW.markers,
      'recommendations', NEW.recommendations,
      'suggestedRoutine', NEW.suggested_routine,
      'recommendedProductsNote', NEW.recommended_products_note,
      'advancedReport', NEW.advanced_report,
      'imageStorageKey', NEW.image_storage_key,
      'imageMimeType', NEW.image_mime_type,
      'imageRetained', NEW.image_retained,
      'createdAt', NEW.created_at,
      'completedAt', COALESCE(NEW.completed_at, NEW.created_at)
    ),
    COALESCE(NEW.created_at, NOW())
  )
  ON CONFLICT (id) DO UPDATE
  SET
    tier = EXCLUDED.tier,
    focus = EXCLUDED.focus,
    payload = EXCLUDED.payload;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.user_analyses') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS tr_user_analyses_mirror_to_records ON public.user_analyses;
    CREATE TRIGGER tr_user_analyses_mirror_to_records
      AFTER INSERT OR UPDATE ON public.user_analyses
      FOR EACH ROW
      EXECUTE FUNCTION public.mirror_user_analysis_to_records();
  END IF;
END
$$;
