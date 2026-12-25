-- Skinbeauty4u Dynamic Pricing & Subscription Plan Governance Migration
-- Stores authoritative plan definitions, immutable configuration/price history,
-- server-validated checkout calculations, and subscriber grandfathering guarantees.
-- Apply in Supabase Dashboard SQL Editor or via `supabase db push`.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 0. Safely relax hardcoded plan ID CHECK constraints so CEO-created plan slugs are supported
DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN
    SELECT conrelid::regclass AS table_name, conname
    FROM pg_constraint
    WHERE contype = 'c'
      AND conrelid IN (
        'public.user_credit_accounts'::regclass,
        'public.payment_records'::regclass,
        'public.user_subscriptions'::regclass
      )
      AND (
        pg_get_constraintdef(oid) LIKE '%''starter''%'
        OR pg_get_constraintdef(oid) LIKE '%''progress''%'
      )
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', rec.table_name, rec.conname);
  END LOOP;
END $$;

-- 1. Central Published Subscription Plans Table
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id TEXT PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9_-]{1,40}$'),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 60),
  description TEXT NOT NULL DEFAULT '',
  monthly_price_inr INTEGER NOT NULL CHECK (monthly_price_inr >= 0),
  yearly_price_inr INTEGER NULL CHECK (yearly_price_inr IS NULL OR yearly_price_inr >= 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  badge TEXT NULL,
  highlighted BOOLEAN NOT NULL DEFAULT FALSE,
  cta_label TEXT NOT NULL DEFAULT 'Choose Plan',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 10,
  basic_analyses_limit INTEGER NOT NULL DEFAULT 2 CHECK (basic_analyses_limit >= 0),
  advanced_analyses_limit INTEGER NOT NULL DEFAULT 2 CHECK (advanced_analyses_limit >= 0),
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_plans_active_order
  ON public.subscription_plans (is_active, sort_order ASC);

-- Seed initial catalog idempotently without overwriting live CEO changes
INSERT INTO public.subscription_plans (
  id,
  name,
  description,
  monthly_price_inr,
  yearly_price_inr,
  currency,
  badge,
  highlighted,
  cta_label,
  is_active,
  sort_order,
  basic_analyses_limit,
  advanced_analyses_limit,
  features,
  version
)
VALUES
  (
    'free',
    'Free',
    'For first-time users to experience SKINBEAUTY4U (4 total AI analyses).',
    0,
    NULL,
    'INR',
    NULL,
    FALSE,
    'Start Free',
    TRUE,
    1,
    2,
    2,
    '["2 Basic AI Skin Analyses","2 Advanced AI Skin Analyses","4 total AI analyses with separate usage tracking","Basic care insights","Initial concern identification"]'::jsonb,
    1
  ),
  (
    'starter',
    'Starter',
    'For users who want regular care guidance.',
    99,
    NULL,
    'INR',
    'MOST POPULAR',
    TRUE,
    'Choose Starter',
    TRUE,
    2,
    10,
    3,
    '["10 Basic AI analyses per month","3 Advanced AI analyses per month","Personalized basic care routine","Weekly care insights","Saved analysis history"]'::jsonb,
    1
  ),
  (
    'progress',
    'Progress',
    'For users who want to understand and monitor their progress.',
    349,
    NULL,
    'INR',
    NULL,
    FALSE,
    'Choose Progress',
    TRUE,
    3,
    30,
    10,
    '["30 Basic AI analyses per month","10 Advanced AI analyses per month","Personalized skin and hair care routines","Before-and-after progress calendar","Progress comparison insights","Personalized product suggestions","Weekly progress reports"]'::jsonb,
    1
  ),
  (
    'premium',
    'Premium',
    'For users who want a more comprehensive care experience.',
    749,
    NULL,
    'INR',
    NULL,
    FALSE,
    'Choose Premium',
    TRUE,
    4,
    40,
    25,
    '["40 Basic AI analyses per month","25 Advanced AI analyses per month","Advanced progress tracking","Detailed personalized care plans","Monthly progress report","Exclusive product discounts","1 product free on your first AI analysis"]'::jsonb,
    1
  )
ON CONFLICT (id) DO NOTHING;

-- 2. Immutable Price & Plan Configuration History Table
CREATE TABLE IF NOT EXISTS public.subscription_plan_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id TEXT NOT NULL REFERENCES public.subscription_plans(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  snapshot JSONB NOT NULL,
  migration_policy TEXT NOT NULL DEFAULT 'grandfather_existing'
    CHECK (migration_policy IN ('grandfather_existing', 'apply_on_renewal', 'immediate_migration')),
  change_reason TEXT NOT NULL,
  changed_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_by_email TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_plan_history_plan_created
  ON public.subscription_plan_history (plan_id, created_at DESC);

-- 3. Extend user_subscriptions & payment_records to lock agreed grandfathering terms
ALTER TABLE public.user_subscriptions
  ADD COLUMN IF NOT EXISTS agreed_monthly_price_inr INTEGER NULL,
  ADD COLUMN IF NOT EXISTS agreed_yearly_price_inr INTEGER NULL,
  ADD COLUMN IF NOT EXISTS agreed_billing_cycle TEXT NOT NULL DEFAULT 'monthly',
  ADD COLUMN IF NOT EXISTS agreed_plan_version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS agreed_features JSONB NULL,
  ADD COLUMN IF NOT EXISTS agreed_basic_limit INTEGER NULL,
  ADD COLUMN IF NOT EXISTS agreed_advanced_limit INTEGER NULL,
  ADD COLUMN IF NOT EXISTS grandfathered BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.payment_records
  ADD COLUMN IF NOT EXISTS billing_cycle TEXT NOT NULL DEFAULT 'monthly',
  ADD COLUMN IF NOT EXISTS plan_version INTEGER NOT NULL DEFAULT 1;

-- Backfill agreed terms on any existing subscriptions safely
UPDATE public.user_subscriptions s
SET
  agreed_monthly_price_inr = COALESCE(s.agreed_monthly_price_inr, p.monthly_price_inr),
  agreed_yearly_price_inr = COALESCE(s.agreed_yearly_price_inr, p.yearly_price_inr),
  agreed_features = COALESCE(s.agreed_features, p.features),
  agreed_basic_limit = COALESCE(s.agreed_basic_limit, p.basic_analyses_limit),
  agreed_advanced_limit = COALESCE(s.agreed_advanced_limit, p.advanced_analyses_limit)
FROM public.subscription_plans p
WHERE s.plan_id = p.id
  AND s.agreed_monthly_price_inr IS NULL;

-- 4. Strict Row-Level Security
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plan_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.subscription_plans FROM anon, authenticated;
REVOKE ALL ON public.subscription_plan_history FROM anon, authenticated;

GRANT SELECT ON public.subscription_plans TO anon, authenticated;
GRANT SELECT ON public.subscription_plan_history TO authenticated;

DROP POLICY IF EXISTS "Public reads active subscription plans" ON public.subscription_plans;
CREATE POLICY "Public reads active subscription plans"
  ON public.subscription_plans
  FOR SELECT
  TO anon, authenticated
  USING (is_active = TRUE OR public.is_skinbeauty_ceo());

DROP POLICY IF EXISTS "CEO reads subscription plan history" ON public.subscription_plan_history;
CREATE POLICY "CEO reads subscription plan history"
  ON public.subscription_plan_history
  FOR SELECT
  TO authenticated
  USING (public.is_skinbeauty_ceo());

-- 5. Atomic CEO Pricing & Plan Publish RPC
CREATE OR REPLACE FUNCTION public.ceo_save_subscription_plan(
  p_id TEXT,
  p_name TEXT,
  p_description TEXT,
  p_monthly_price_inr INTEGER,
  p_yearly_price_inr INTEGER,
  p_badge TEXT,
  p_highlighted BOOLEAN,
  p_cta_label TEXT,
  p_is_active BOOLEAN,
  p_sort_order INTEGER,
  p_basic_analyses_limit INTEGER,
  p_advanced_analyses_limit INTEGER,
  p_features JSONB,
  p_migration_policy TEXT,
  p_change_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  actor_id UUID := auth.uid();
  actor_email TEXT;
  clean_id TEXT := LOWER(BTRIM(COALESCE(p_id, '')));
  clean_name TEXT := BTRIM(COALESCE(p_name, ''));
  clean_reason TEXT := NULLIF(BTRIM(COALESCE(p_change_reason, '')), '');
  clean_policy TEXT := COALESCE(NULLIF(BTRIM(p_migration_policy), ''), 'grandfather_existing');
  existing_plan public.subscription_plans%ROWTYPE;
  has_existing BOOLEAN := FALSE;
  next_version INTEGER := 1;
  saved_plan public.subscription_plans%ROWTYPE;
BEGIN
  IF NOT public.is_skinbeauty_ceo() THEN
    RAISE EXCEPTION 'CEO_ACCESS_REQUIRED';
  END IF;

  IF clean_id !~ '^[a-z0-9][a-z0-9_-]{1,40}$' THEN
    RAISE EXCEPTION 'INVALID_PLAN_SLUG';
  END IF;

  IF char_length(clean_name) < 2 OR char_length(clean_name) > 60 THEN
    RAISE EXCEPTION 'INVALID_PLAN_NAME';
  END IF;

  IF p_monthly_price_inr IS NULL OR p_monthly_price_inr < 0 THEN
    RAISE EXCEPTION 'INVALID_MONTHLY_PRICE';
  END IF;

  IF p_yearly_price_inr IS NOT NULL AND p_yearly_price_inr < 0 THEN
    RAISE EXCEPTION 'INVALID_YEARLY_PRICE';
  END IF;

  IF p_basic_analyses_limit IS NULL OR p_basic_analyses_limit < 0
     OR p_advanced_analyses_limit IS NULL OR p_advanced_analyses_limit < 0 THEN
    RAISE EXCEPTION 'INVALID_ANALYSIS_LIMITS';
  END IF;

  IF clean_reason IS NULL THEN
    RAISE EXCEPTION 'REASON_REQUIRED';
  END IF;

  IF clean_policy NOT IN ('grandfather_existing', 'apply_on_renewal', 'immediate_migration') THEN
    RAISE EXCEPTION 'INVALID_MIGRATION_POLICY';
  END IF;

  SELECT u.email INTO actor_email FROM auth.users u WHERE u.id = actor_id;

  SELECT * INTO existing_plan
  FROM public.subscription_plans
  WHERE id = clean_id
  FOR UPDATE;

  has_existing := FOUND;

  IF has_existing THEN
    next_version := existing_plan.version + 1;

    -- Save previous version snapshot before updating
    INSERT INTO public.subscription_plan_history (
      plan_id,
      version,
      snapshot,
      migration_policy,
      change_reason,
      changed_by,
      changed_by_email
    )
    VALUES (
      existing_plan.id,
      existing_plan.version,
      row_to_json(existing_plan)::jsonb,
      clean_policy,
      clean_reason,
      actor_id,
      actor_email
    );

    UPDATE public.subscription_plans
    SET
      name = clean_name,
      description = COALESCE(BTRIM(p_description), ''),
      monthly_price_inr = p_monthly_price_inr,
      yearly_price_inr = p_yearly_price_inr,
      badge = NULLIF(BTRIM(COALESCE(p_badge, '')), ''),
      highlighted = COALESCE(p_highlighted, FALSE),
      cta_label = COALESCE(NULLIF(BTRIM(p_cta_label), ''), 'Choose ' || clean_name),
      is_active = COALESCE(p_is_active, TRUE),
      sort_order = COALESCE(p_sort_order, existing_plan.sort_order),
      basic_analyses_limit = p_basic_analyses_limit,
      advanced_analyses_limit = p_advanced_analyses_limit,
      features = COALESCE(p_features, '[]'::jsonb),
      version = next_version,
      updated_by = actor_id,
      updated_at = NOW()
    WHERE id = clean_id
    RETURNING * INTO saved_plan;

    -- Migrate active subscribers ONLY if explicitly chosen by CEO
    IF clean_policy = 'immediate_migration' THEN
      UPDATE public.user_subscriptions
      SET
        agreed_monthly_price_inr = saved_plan.monthly_price_inr,
        agreed_yearly_price_inr = saved_plan.yearly_price_inr,
        agreed_plan_version = saved_plan.version,
        agreed_features = saved_plan.features,
        agreed_basic_limit = saved_plan.basic_analyses_limit,
        agreed_advanced_limit = saved_plan.advanced_analyses_limit,
        grandfathered = FALSE,
        updated_by = actor_id,
        updated_at = NOW()
      WHERE plan_id = clean_id
        AND status IN ('active', 'trialing');
    END IF;
  ELSE
    INSERT INTO public.subscription_plans (
      id,
      name,
      description,
      monthly_price_inr,
      yearly_price_inr,
      currency,
      badge,
      highlighted,
      cta_label,
      is_active,
      sort_order,
      basic_analyses_limit,
      advanced_analyses_limit,
      features,
      version,
      updated_by
    )
    VALUES (
      clean_id,
      clean_name,
      COALESCE(BTRIM(p_description), ''),
      p_monthly_price_inr,
      p_yearly_price_inr,
      'INR',
      NULLIF(BTRIM(COALESCE(p_badge, '')), ''),
      COALESCE(p_highlighted, FALSE),
      COALESCE(NULLIF(BTRIM(p_cta_label), ''), 'Choose ' || clean_name),
      COALESCE(p_is_active, TRUE),
      COALESCE(p_sort_order, 10),
      p_basic_analyses_limit,
      p_advanced_analyses_limit,
      COALESCE(p_features, '[]'::jsonb),
      1,
      actor_id
    )
    RETURNING * INTO saved_plan;

    INSERT INTO public.subscription_plan_history (
      plan_id,
      version,
      snapshot,
      migration_policy,
      change_reason,
      changed_by,
      changed_by_email
    )
    VALUES (
      saved_plan.id,
      1,
      row_to_json(saved_plan)::jsonb,
      clean_policy,
      clean_reason,
      actor_id,
      actor_email
    );
  END IF;

  INSERT INTO public.ceo_audit_logs (
    actor_user_id,
    actor_email,
    action_type,
    target_type,
    target_id,
    reason,
    details
  )
  VALUES (
    actor_id,
    COALESCE(actor_email, 'skinbeauty.support@gmail.com'),
    CASE WHEN has_existing THEN 'subscription_plan_updated' ELSE 'subscription_plan_created' END,
    'subscription_plan',
    saved_plan.id,
    clean_reason,
    jsonb_build_object(
      'version', saved_plan.version,
      'monthlyPriceInr', saved_plan.monthly_price_inr,
      'yearlyPriceInr', saved_plan.yearly_price_inr,
      'isActive', saved_plan.is_active,
      'migrationPolicy', clean_policy,
      'previousMonthlyPriceInr', CASE WHEN has_existing THEN existing_plan.monthly_price_inr ELSE NULL END,
      'previousYearlyPriceInr', CASE WHEN has_existing THEN existing_plan.yearly_price_inr ELSE NULL END
    )
  );

  RETURN row_to_json(saved_plan)::jsonb;
END;
$$;

REVOKE ALL ON FUNCTION public.ceo_save_subscription_plan(
  TEXT, TEXT, TEXT, INTEGER, INTEGER, TEXT, BOOLEAN, TEXT, BOOLEAN, INTEGER, INTEGER, INTEGER, JSONB, TEXT, TEXT
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ceo_save_subscription_plan(
  TEXT, TEXT, TEXT, INTEGER, INTEGER, TEXT, BOOLEAN, TEXT, BOOLEAN, INTEGER, INTEGER, INTEGER, JSONB, TEXT, TEXT
) TO authenticated;

-- 6. Server-Validated Checkout Order RPC (NEVER trusts client prices)
CREATE OR REPLACE FUNCTION public.create_server_validated_checkout(
  p_plan_id TEXT,
  p_billing_cycle TEXT DEFAULT 'monthly',
  p_payment_method TEXT DEFAULT 'upi_manual',
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_plan public.subscription_plans%ROWTYPE;
  v_sub public.user_subscriptions%ROWTYPE;
  v_has_sub BOOLEAN := FALSE;
  v_amount_inr INTEGER;
  v_plan_version INTEGER;
  v_ref TEXT;
  v_payment public.payment_records%ROWTYPE;
  v_cycle TEXT := LOWER(BTRIM(COALESCE(p_billing_cycle, 'monthly')));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_cycle NOT IN ('monthly', 'yearly') THEN
    RAISE EXCEPTION 'INVALID_BILLING_CYCLE';
  END IF;

  SELECT * INTO v_plan
  FROM public.subscription_plans
  WHERE id = LOWER(BTRIM(COALESCE(p_plan_id, '')))
    AND is_active = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PLAN_NOT_FOUND_OR_INACTIVE';
  END IF;

  -- Check if user already holds an active grandfathered subscription for the SAME plan
  SELECT * INTO v_sub
  FROM public.user_subscriptions
  WHERE user_id = v_uid
    AND plan_id = v_plan.id
    AND status IN ('active', 'trialing')
    AND grandfathered = TRUE;
  v_has_sub := FOUND;

  IF v_cycle = 'yearly' THEN
    IF v_has_sub AND v_sub.agreed_yearly_price_inr IS NOT NULL THEN
      v_amount_inr := v_sub.agreed_yearly_price_inr;
      v_plan_version := v_sub.agreed_plan_version;
    ELSIF v_plan.yearly_price_inr IS NOT NULL THEN
      v_amount_inr := v_plan.yearly_price_inr;
      v_plan_version := v_plan.version;
    ELSE
      RAISE EXCEPTION 'YEARLY_BILLING_NOT_AVAILABLE_FOR_PLAN';
    END IF;
  ELSE
    IF v_has_sub AND v_sub.agreed_monthly_price_inr IS NOT NULL THEN
      v_amount_inr := v_sub.agreed_monthly_price_inr;
      v_plan_version := v_sub.agreed_plan_version;
    ELSE
      v_amount_inr := v_plan.monthly_price_inr;
      v_plan_version := v_plan.version;
    END IF;
  END IF;

  v_ref := 'SB4U-' || TO_CHAR(NOW(), 'YYMMDD') || '-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.payment_records (
    user_id,
    reference_code,
    plan_id,
    payment_type,
    amount_inr,
    currency,
    payment_method,
    verification_status,
    gateway_status,
    billing_cycle,
    plan_version,
    notes
  )
  VALUES (
    v_uid,
    v_ref,
    v_plan.id,
    'subscription',
    v_amount_inr,
    'INR',
    COALESCE(NULLIF(BTRIM(p_payment_method), ''), 'upi_manual'),
    CASE WHEN v_amount_inr = 0 THEN 'verified' ELSE 'pending_manual_verification' END,
    CASE WHEN v_amount_inr = 0 THEN 'free_tier_confirmed' ELSE 'awaiting_payment_verification' END,
    v_cycle,
    v_plan_version,
    NULLIF(BTRIM(COALESCE(p_notes, '')), '')
  )
  RETURNING * INTO v_payment;

  RETURN jsonb_build_object(
    'payment', row_to_json(v_payment)::jsonb,
    'planName', v_plan.name,
    'serverCalculatedAmountInr', v_amount_inr,
    'billingCycle', v_cycle,
    'planVersion', v_plan_version,
    'grandfatheredApplied', v_has_sub
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_server_validated_checkout(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_server_validated_checkout(TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 7. Upgrade ceo_update_subscription so dynamic plans & agreed grandfathering terms snapshot automatically
CREATE OR REPLACE FUNCTION public.ceo_update_subscription(
  p_target_user_id UUID,
  p_plan_id TEXT,
  p_status TEXT,
  p_reason TEXT DEFAULT 'CEO subscription update'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  actor_id UUID := auth.uid();
  actor_email TEXT;
  clean_plan_id TEXT := LOWER(BTRIM(COALESCE(p_plan_id, '')));
  clean_reason TEXT := COALESCE(NULLIF(BTRIM(COALESCE(p_reason, '')), ''), 'CEO subscription update');
  target_plan public.subscription_plans%ROWTYPE;
  sub_row public.user_subscriptions%ROWTYPE;
BEGIN
  IF NOT public.is_skinbeauty_ceo() THEN
    RAISE EXCEPTION 'CEO_ACCESS_REQUIRED';
  END IF;

  IF p_status NOT IN ('active', 'trialing', 'past_due', 'cancelled', 'expired') THEN
    RAISE EXCEPTION 'INVALID_SUBSCRIPTION_STATUS';
  END IF;

  IF clean_plan_id <> 'founder' THEN
    SELECT * INTO target_plan
    FROM public.subscription_plans
    WHERE id = clean_plan_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'INVALID_PLAN_ID';
    END IF;
  END IF;

  SELECT u.email INTO actor_email FROM auth.users u WHERE u.id = actor_id;

  INSERT INTO public.user_subscriptions (
    user_id,
    plan_id,
    status,
    billing_cycle,
    agreed_monthly_price_inr,
    agreed_yearly_price_inr,
    agreed_billing_cycle,
    agreed_plan_version,
    agreed_features,
    agreed_basic_limit,
    agreed_advanced_limit,
    grandfathered,
    updated_by,
    updated_at
  )
  VALUES (
    p_target_user_id,
    clean_plan_id,
    p_status,
    CASE WHEN clean_plan_id = 'free' THEN 'manual' ELSE 'monthly' END,
    COALESCE(target_plan.monthly_price_inr, 0),
    target_plan.yearly_price_inr,
    'monthly',
    COALESCE(target_plan.version, 1),
    COALESCE(target_plan.features, '[]'::jsonb),
    COALESCE(target_plan.basic_analyses_limit, 2),
    COALESCE(target_plan.advanced_analyses_limit, 2),
    TRUE,
    actor_id,
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    plan_id = EXCLUDED.plan_id,
    status = EXCLUDED.status,
    agreed_monthly_price_inr = EXCLUDED.agreed_monthly_price_inr,
    agreed_yearly_price_inr = EXCLUDED.agreed_yearly_price_inr,
    agreed_plan_version = EXCLUDED.agreed_plan_version,
    agreed_features = EXCLUDED.agreed_features,
    agreed_basic_limit = EXCLUDED.agreed_basic_limit,
    agreed_advanced_limit = EXCLUDED.agreed_advanced_limit,
    grandfathered = TRUE,
    updated_by = actor_id,
    updated_at = NOW()
  RETURNING * INTO sub_row;

  UPDATE public.user_credit_accounts
  SET
    plan = CASE WHEN p_status IN ('cancelled', 'expired') THEN 'free' ELSE clean_plan_id END,
    updated_at = NOW()
  WHERE user_id = p_target_user_id;

  INSERT INTO public.ceo_audit_logs (
    actor_user_id, actor_email, action_type, target_type, target_id, reason, details
  )
  VALUES (
    actor_id,
    COALESCE(actor_email, 'skinbeauty.support@gmail.com'),
    'subscription_updated',
    'user_subscription',
    p_target_user_id::text,
    clean_reason,
    jsonb_build_object(
      'planId', clean_plan_id,
      'status', p_status,
      'agreedMonthlyPriceInr', COALESCE(target_plan.monthly_price_inr, 0),
      'planVersion', COALESCE(target_plan.version, 1)
    )
  );

  RETURN row_to_json(sub_row)::jsonb;
END;
$$;
