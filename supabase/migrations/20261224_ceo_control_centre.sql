-- Skinbeauty4u Private CEO Control Centre Migration
-- Non-destructive extension of existing tables + strict server-side CEO RLS & atomic RPCs.
-- Apply in Supabase Dashboard SQL Editor or via `supabase db push`.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Extend user_credit_accounts with explicit role and account_status columns
ALTER TABLE public.user_credit_accounts
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'customer',
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.user_credit_accounts'::regclass
      AND conname = 'user_credit_accounts_role_check'
  ) THEN
    ALTER TABLE public.user_credit_accounts
      ADD CONSTRAINT user_credit_accounts_role_check
      CHECK (role IN ('customer', 'founder', 'ceo'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.user_credit_accounts'::regclass
      AND conname = 'user_credit_accounts_account_status_check'
  ) THEN
    ALTER TABLE public.user_credit_accounts
      ADD CONSTRAINT user_credit_accounts_account_status_check
      CHECK (account_status IN ('active', 'suspended'));
  END IF;
END
$$;

-- Ensure existing authorized CEO & Founder identities have authoritative roles provisioned
INSERT INTO public.user_credit_accounts (
  user_id,
  plan,
  basic_credits,
  advanced_credits,
  free_allowance_version,
  role,
  account_status
)
SELECT
  u.id,
  CASE
    WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'skinbeauty.support@gmail.com' THEN 'premium'
    WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'jenakanhucharan20@gmail.com' THEN 'founder'
    ELSE 'free'
  END,
  999999,
  999999,
  2,
  CASE
    WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'skinbeauty.support@gmail.com' THEN 'ceo'
    WHEN LOWER(TRIM(COALESCE(u.email, ''))) = 'jenakanhucharan20@gmail.com' THEN 'founder'
    ELSE 'customer'
  END,
  'active'
FROM auth.users u
WHERE LOWER(TRIM(COALESCE(u.email, ''))) IN (
  'skinbeauty.support@gmail.com',
  'jenakanhucharan20@gmail.com'
)
ON CONFLICT (user_id) DO UPDATE
SET
  role = EXCLUDED.role,
  plan = CASE
    WHEN EXCLUDED.role = 'ceo' THEN 'premium'
    WHEN EXCLUDED.role = 'founder' THEN 'founder'
    ELSE public.user_credit_accounts.plan
  END,
  basic_credits = GREATEST(public.user_credit_accounts.basic_credits, 999999),
  advanced_credits = GREATEST(public.user_credit_accounts.advanced_credits, 999999),
  updated_at = NOW();

-- 2. Strict server-verified CEO identity + role + active status check
-- Checks BOTH confirmed email in auth.users AND explicit `role = 'ceo'` + `account_status = 'active'` in user_credit_accounts.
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
    JOIN public.user_credit_accounts a ON a.user_id = u.id
    WHERE u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL
      AND LOWER(TRIM(COALESCE(u.email, ''))) = 'skinbeauty.support@gmail.com'
      AND a.role = 'ceo'
      AND a.account_status = 'active'
  );
$$;

REVOKE ALL ON FUNCTION public.is_skinbeauty_ceo() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_skinbeauty_ceo() TO authenticated;

-- 3. Extend contact_enquiries with CEO message-management columns
ALTER TABLE public.contact_enquiries
  ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.contact_enquiries
  ADD COLUMN IF NOT EXISTS response_status TEXT NOT NULL DEFAULT 'new'
    CHECK (response_status IN ('new', 'in_progress', 'resolved', 'archived'));

ALTER TABLE public.contact_enquiries
  ADD COLUMN IF NOT EXISTS admin_response_note TEXT NULL;

ALTER TABLE public.contact_enquiries
  ADD COLUMN IF NOT EXISTS responded_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.contact_enquiries
  ADD COLUMN IF NOT EXISTS responded_at TIMESTAMPTZ NULL;

ALTER TABLE public.contact_enquiries
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DROP POLICY IF EXISTS "CEO can read all contact enquiries" ON public.contact_enquiries;
CREATE POLICY "CEO can read all contact enquiries"
  ON public.contact_enquiries
  FOR SELECT
  TO authenticated
  USING (public.is_skinbeauty_ceo());

DROP POLICY IF EXISTS "CEO can update contact enquiries" ON public.contact_enquiries;
CREATE POLICY "CEO can update contact enquiries"
  ON public.contact_enquiries
  FOR UPDATE
  TO authenticated
  USING (public.is_skinbeauty_ceo())
  WITH CHECK (public.is_skinbeauty_ceo());

-- Ensure CEO policy also covers user_profiles, user_analyses, credit_grants cleanly
DO $$
BEGIN
  IF to_regclass('public.user_profiles') IS NOT NULL THEN
    ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "CEO reads all profiles" ON public.user_profiles;
    CREATE POLICY "CEO reads all profiles"
      ON public.user_profiles
      FOR SELECT
      TO authenticated
      USING (public.is_skinbeauty_ceo());
  END IF;

  IF to_regclass('public.user_analyses') IS NOT NULL THEN
    DROP POLICY IF EXISTS "CEO reads all user analyses" ON public.user_analyses;
    CREATE POLICY "CEO reads all user analyses"
      ON public.user_analyses
      FOR SELECT
      TO authenticated
      USING (public.is_skinbeauty_ceo());
  END IF;

  IF to_regclass('public.credit_grants') IS NOT NULL THEN
    DROP POLICY IF EXISTS "CEO reads all credit grants" ON public.credit_grants;
    CREATE POLICY "CEO reads all credit grants"
      ON public.credit_grants
      FOR SELECT
      TO authenticated
      USING (public.is_skinbeauty_ceo());
  END IF;
END
$$;

-- Grant CEO SELECT access on existing user-scoped tables via RLS
DROP POLICY IF EXISTS "CEO reads all credit accounts" ON public.user_credit_accounts;
CREATE POLICY "CEO reads all credit accounts"
  ON public.user_credit_accounts
  FOR SELECT
  TO authenticated
  USING (public.is_skinbeauty_ceo());

DROP POLICY IF EXISTS "CEO reads all credit transactions" ON public.credit_transactions;
CREATE POLICY "CEO reads all credit transactions"
  ON public.credit_transactions
  FOR SELECT
  TO authenticated
  USING (public.is_skinbeauty_ceo());

DROP POLICY IF EXISTS "CEO reads all analysis records" ON public.analysis_records;
CREATE POLICY "CEO reads all analysis records"
  ON public.analysis_records
  FOR SELECT
  TO authenticated
  USING (public.is_skinbeauty_ceo());

-- 4. Payment Records (real transactions & manual UPI consultancy verification; zero fabricated rows)
CREATE TABLE IF NOT EXISTS public.payment_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reference_code TEXT NOT NULL UNIQUE,
  plan_id TEXT NOT NULL CHECK (plan_id IN ('free', 'starter', 'progress', 'premium', 'consultancy_report')),
  payment_type TEXT NOT NULL CHECK (payment_type IN ('subscription', 'consultancy_report', 'credit_pack', 'manual_upi')),
  amount_inr INTEGER NOT NULL CHECK (amount_inr >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  payment_method TEXT NOT NULL DEFAULT 'upi_manual',
  verification_status TEXT NOT NULL DEFAULT 'pending_manual_verification'
    CHECK (verification_status IN ('pending_manual_verification', 'verified', 'failed', 'refunded')),
  gateway_status TEXT NOT NULL DEFAULT 'manual_review_required',
  notes TEXT NULL,
  verified_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_records_user_created
  ON public.payment_records (user_id, created_at DESC);

ALTER TABLE public.payment_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_records FROM anon, authenticated;
GRANT SELECT ON public.payment_records TO authenticated;

DROP POLICY IF EXISTS "Users read own payment records" ON public.payment_records;
CREATE POLICY "Users read own payment records"
  ON public.payment_records
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "CEO manages all payment records" ON public.payment_records;
CREATE POLICY "CEO manages all payment records"
  ON public.payment_records
  FOR SELECT
  TO authenticated
  USING (public.is_skinbeauty_ceo());

-- 5. User Subscriptions (authoritative plan lifecycle)
CREATE TABLE IF NOT EXISTS public.user_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL DEFAULT 'free'
    CHECK (plan_id IN ('free', 'starter', 'progress', 'premium', 'founder')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'trialing', 'past_due', 'cancelled', 'expired')),
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'one_time', 'manual')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_period_end TIMESTAMPTZ NULL,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_subscriptions FROM anon, authenticated;
GRANT SELECT ON public.user_subscriptions TO authenticated;

DROP POLICY IF EXISTS "Users read own subscription" ON public.user_subscriptions;
CREATE POLICY "Users read own subscription"
  ON public.user_subscriptions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "CEO reads all subscriptions" ON public.user_subscriptions;
CREATE POLICY "CEO reads all subscriptions"
  ON public.user_subscriptions
  FOR SELECT
  TO authenticated
  USING (public.is_skinbeauty_ceo());

-- 6. Website Management Settings (publicly readable configuration; strictly CEO-editable)
CREATE TABLE IF NOT EXISTS public.website_settings (
  id TEXT PRIMARY KEY CHECK (id = 'default'),
  announcement_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  announcement_text TEXT NOT NULL DEFAULT '',
  maintenance_notice_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_notice_text TEXT NOT NULL DEFAULT '',
  homepage_notice_text TEXT NOT NULL DEFAULT '',
  about_tagline TEXT NOT NULL DEFAULT 'YOUR SKIN, YOUR HAIR, OUR SCIENCE',
  about_intro_note TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT 'skinbeauty.support@gmail.com',
  support_hours TEXT NOT NULL DEFAULT 'Mon-Sat, 10:00 AM - 6:00 PM IST',
  public_reviews_visible BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.website_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.website_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.website_settings FROM anon, authenticated;
GRANT SELECT ON public.website_settings TO anon, authenticated;

DROP POLICY IF EXISTS "Public reads website settings" ON public.website_settings;
CREATE POLICY "Public reads website settings"
  ON public.website_settings
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- 7. Immutable CEO Audit Logs (append-only via SECURITY DEFINER RPC; readable only by CEO)
CREATE TABLE IF NOT EXISTS public.ceo_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  actor_email TEXT NOT NULL,
  action_type TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NULL,
  reason TEXT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ceo_audit_logs_created
  ON public.ceo_audit_logs (created_at DESC);

ALTER TABLE public.ceo_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ceo_audit_logs FROM anon, authenticated;
GRANT SELECT ON public.ceo_audit_logs TO authenticated;

DROP POLICY IF EXISTS "CEO reads audit logs" ON public.ceo_audit_logs;
CREATE POLICY "CEO reads audit logs"
  ON public.ceo_audit_logs
  FOR SELECT
  TO authenticated
  USING (public.is_skinbeauty_ceo());

-- 8. CEO Control Centre Atomic SECURITY DEFINER RPCs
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
      COALESCE(NULLIF(BTRIM(u.raw_user_meta_data ->> 'name'), ''), SPLIT_PART(COALESCE(u.email, ''), '@', 1), 'Member') AS name,
      COALESCE(u.email, '') AS email,
      (u.email_confirmed_at IS NOT NULL) AS email_verified,
      COALESCE(a.plan, 'free') AS plan,
      COALESCE(a.role, 'customer') AS role,
      COALESCE(a.account_status, 'active') AS account_status,
      COALESCE(a.basic_credits, 2) AS basic_credits,
      COALESCE(a.advanced_credits, 2) AS advanced_credits,
      u.created_at AS created_at,
      u.last_sign_in_at AS last_sign_in_at,
      (SELECT COUNT(*) FROM public.analysis_records ar WHERE ar.user_id = u.id) AS total_analyses,
      (SELECT MAX(ar.created_at) FROM public.analysis_records ar WHERE ar.user_id = u.id) AS last_analysis_at
    FROM auth.users u
    LEFT JOIN public.user_credit_accounts a ON a.user_id = u.id
    ORDER BY u.created_at DESC
  ) t;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.ceo_list_users() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ceo_list_users() TO authenticated;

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

REVOKE ALL ON FUNCTION public.ceo_update_user_status(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ceo_update_user_status(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.ceo_adjust_user_credits(
  p_target_user_id UUID,
  p_credit_tier TEXT,
  p_action TEXT,
  p_amount INTEGER,
  p_reason TEXT,
  p_idempotency_key TEXT DEFAULT NULL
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
  clean_idem TEXT := NULLIF(BTRIM(COALESCE(p_idempotency_key, '')), '');
  acct public.user_credit_accounts%ROWTYPE;
  prev_bal INTEGER;
  new_bal INTEGER;
  delta INTEGER;
  tx_type TEXT;
  tx_status TEXT := 'completed';
  tx_id UUID;
BEGIN
  IF NOT public.is_skinbeauty_ceo() THEN
    RAISE EXCEPTION 'CEO_ACCESS_REQUIRED';
  END IF;

  IF p_credit_tier NOT IN ('basic', 'advanced') THEN
    RAISE EXCEPTION 'INVALID_CREDIT_TIER';
  END IF;

  IF p_action NOT IN ('add', 'deduct', 'refund') THEN
    RAISE EXCEPTION 'INVALID_CREDIT_ACTION';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 500 THEN
    RAISE EXCEPTION 'INVALID_CREDIT_AMOUNT';
  END IF;

  IF clean_reason IS NULL THEN
    RAISE EXCEPTION 'REASON_REQUIRED';
  END IF;

  IF clean_idem IS NOT NULL THEN
    SELECT id INTO tx_id
    FROM public.credit_transactions
    WHERE user_id = p_target_user_id
      AND idempotency_key = clean_idem
    LIMIT 1;
    IF tx_id IS NOT NULL THEN
      SELECT * INTO acct FROM public.user_credit_accounts WHERE user_id = p_target_user_id;
      RETURN jsonb_build_object(
        'replayed', TRUE,
        'transactionId', tx_id::text,
        'basicCredits', COALESCE(acct.basic_credits, 0),
        'advancedCredits', COALESCE(acct.advanced_credits, 0)
      );
    END IF;
  END IF;

  INSERT INTO public.user_credit_accounts (
    user_id, plan, basic_credits, advanced_credits, free_allowance_version
  )
  VALUES (p_target_user_id, 'free', 2, 2, 2)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO acct
  FROM public.user_credit_accounts
  WHERE user_id = p_target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_ACCOUNT_NOT_FOUND';
  END IF;

  prev_bal := CASE WHEN p_credit_tier = 'basic' THEN acct.basic_credits ELSE acct.advanced_credits END;

  IF p_action = 'deduct' THEN
    IF prev_bal < p_amount THEN
      RAISE EXCEPTION 'INSUFFICIENT_CREDITS_FOR_DEDUCTION';
    END IF;
    delta := -p_amount;
    new_bal := prev_bal - p_amount;
    tx_type := 'charge';
  ELSIF p_action = 'refund' THEN
    delta := p_amount;
    new_bal := prev_bal + p_amount;
    tx_type := 'refund';
    tx_status := 'refunded';
  ELSE
    delta := p_amount;
    new_bal := prev_bal + p_amount;
    tx_type := 'allocation';
  END IF;

  IF p_credit_tier = 'basic' THEN
    UPDATE public.user_credit_accounts
    SET basic_credits = new_bal, updated_at = NOW()
    WHERE user_id = p_target_user_id;
  ELSE
    UPDATE public.user_credit_accounts
    SET advanced_credits = new_bal, updated_at = NOW()
    WHERE user_id = p_target_user_id;
  END IF;

  SELECT u.email INTO actor_email FROM auth.users u WHERE u.id = actor_id;

  INSERT INTO public.credit_transactions (
    user_id,
    idempotency_key,
    credit_tier,
    transaction_type,
    credit_amount,
    previous_balance,
    new_balance,
    status,
    reason,
    metadata
  )
  VALUES (
    p_target_user_id,
    clean_idem,
    p_credit_tier,
    tx_type,
    delta,
    prev_bal,
    new_bal,
    tx_status,
    'CEO adjustment (' || p_action || '): ' || clean_reason,
    jsonb_build_object(
      'adjustedByUserId', actor_id::text,
      'adjustedByEmail', COALESCE(actor_email, 'skinbeauty.support@gmail.com'),
      'ceoAction', p_action
    )
  )
  RETURNING id INTO tx_id;

  INSERT INTO public.ceo_audit_logs (
    actor_user_id, actor_email, action_type, target_type, target_id, reason, details
  )
  VALUES (
    actor_id,
    COALESCE(actor_email, 'skinbeauty.support@gmail.com'),
    'credit_' || p_action,
    'credit_account',
    p_target_user_id::text,
    clean_reason,
    jsonb_build_object(
      'creditTier', p_credit_tier,
      'amount', p_amount,
      'previousBalance', prev_bal,
      'newBalance', new_bal,
      'transactionId', tx_id::text
    )
  );

  RETURN jsonb_build_object(
    'replayed', FALSE,
    'transactionId', tx_id::text,
    'basicCredits', CASE WHEN p_credit_tier = 'basic' THEN new_bal ELSE acct.basic_credits END,
    'advancedCredits', CASE WHEN p_credit_tier = 'advanced' THEN new_bal ELSE acct.advanced_credits END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ceo_adjust_user_credits(UUID, TEXT, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ceo_adjust_user_credits(UUID, TEXT, TEXT, INTEGER, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.ceo_update_enquiry(
  p_enquiry_id UUID,
  p_is_read BOOLEAN,
  p_response_status TEXT,
  p_admin_response_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  actor_id UUID := auth.uid();
  actor_email TEXT;
  updated_row public.contact_enquiries%ROWTYPE;
BEGIN
  IF NOT public.is_skinbeauty_ceo() THEN
    RAISE EXCEPTION 'CEO_ACCESS_REQUIRED';
  END IF;

  IF p_response_status NOT IN ('new', 'in_progress', 'resolved', 'archived') THEN
    RAISE EXCEPTION 'INVALID_RESPONSE_STATUS';
  END IF;

  SELECT u.email INTO actor_email FROM auth.users u WHERE u.id = actor_id;

  UPDATE public.contact_enquiries
  SET
    is_read = COALESCE(p_is_read, is_read),
    response_status = p_response_status,
    admin_response_note = NULLIF(BTRIM(COALESCE(p_admin_response_note, '')), ''),
    responded_by = actor_id,
    responded_at = CASE WHEN p_response_status IN ('resolved', 'in_progress') THEN NOW() ELSE responded_at END,
    updated_at = NOW()
  WHERE id = p_enquiry_id
  RETURNING * INTO updated_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ENQUIRY_NOT_FOUND';
  END IF;

  INSERT INTO public.ceo_audit_logs (
    actor_user_id, actor_email, action_type, target_type, target_id, reason, details
  )
  VALUES (
    actor_id,
    COALESCE(actor_email, 'skinbeauty.support@gmail.com'),
    'enquiry_updated',
    'contact_enquiry',
    p_enquiry_id::text,
    'Updated enquiry status to ' || p_response_status,
    jsonb_build_object('isRead', updated_row.is_read, 'responseStatus', updated_row.response_status)
  );

  RETURN row_to_json(updated_row)::jsonb;
END;
$$;

REVOKE ALL ON FUNCTION public.ceo_update_enquiry(UUID, BOOLEAN, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ceo_update_enquiry(UUID, BOOLEAN, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.ceo_update_payment_record(
  p_payment_id UUID,
  p_verification_status TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  actor_id UUID := auth.uid();
  actor_email TEXT;
  updated_row public.payment_records%ROWTYPE;
BEGIN
  IF NOT public.is_skinbeauty_ceo() THEN
    RAISE EXCEPTION 'CEO_ACCESS_REQUIRED';
  END IF;

  IF p_verification_status NOT IN ('pending_manual_verification', 'verified', 'failed', 'refunded') THEN
    RAISE EXCEPTION 'INVALID_VERIFICATION_STATUS';
  END IF;

  SELECT u.email INTO actor_email FROM auth.users u WHERE u.id = actor_id;

  UPDATE public.payment_records
  SET
    verification_status = p_verification_status,
    gateway_status = CASE
      WHEN p_verification_status = 'verified' THEN 'manually_verified'
      WHEN p_verification_status = 'refunded' THEN 'refunded'
      WHEN p_verification_status = 'failed' THEN 'verification_failed'
      ELSE 'manual_review_required'
    END,
    notes = COALESCE(NULLIF(BTRIM(COALESCE(p_notes, '')), ''), notes),
    verified_by = actor_id,
    verified_at = CASE WHEN p_verification_status = 'verified' THEN NOW() ELSE verified_at END,
    updated_at = NOW()
  WHERE id = p_payment_id
  RETURNING * INTO updated_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_RECORD_NOT_FOUND';
  END IF;

  INSERT INTO public.ceo_audit_logs (
    actor_user_id, actor_email, action_type, target_type, target_id, reason, details
  )
  VALUES (
    actor_id,
    COALESCE(actor_email, 'skinbeauty.support@gmail.com'),
    'payment_status_updated',
    'payment_record',
    p_payment_id::text,
    COALESCE(NULLIF(BTRIM(COALESCE(p_notes, '')), ''), 'Payment status changed to ' || p_verification_status),
    jsonb_build_object('verificationStatus', p_verification_status, 'amountInr', updated_row.amount_inr)
  );

  RETURN row_to_json(updated_row)::jsonb;
END;
$$;

REVOKE ALL ON FUNCTION public.ceo_update_payment_record(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ceo_update_payment_record(UUID, TEXT, TEXT) TO authenticated;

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
  clean_reason TEXT := COALESCE(NULLIF(BTRIM(COALESCE(p_reason, '')), ''), 'CEO subscription update');
  sub_row public.user_subscriptions%ROWTYPE;
BEGIN
  IF NOT public.is_skinbeauty_ceo() THEN
    RAISE EXCEPTION 'CEO_ACCESS_REQUIRED';
  END IF;

  IF p_plan_id NOT IN ('free', 'starter', 'progress', 'premium', 'founder') THEN
    RAISE EXCEPTION 'INVALID_PLAN_ID';
  END IF;

  IF p_status NOT IN ('active', 'trialing', 'past_due', 'cancelled', 'expired') THEN
    RAISE EXCEPTION 'INVALID_SUBSCRIPTION_STATUS';
  END IF;

  SELECT u.email INTO actor_email FROM auth.users u WHERE u.id = actor_id;

  INSERT INTO public.user_subscriptions (
    user_id, plan_id, status, billing_cycle, updated_by, updated_at
  )
  VALUES (
    p_target_user_id,
    p_plan_id,
    p_status,
    CASE WHEN p_plan_id = 'free' THEN 'manual' ELSE 'monthly' END,
    actor_id,
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    plan_id = EXCLUDED.plan_id,
    status = EXCLUDED.status,
    updated_by = actor_id,
    updated_at = NOW()
  RETURNING * INTO sub_row;

  UPDATE public.user_credit_accounts
  SET
    plan = CASE WHEN p_status IN ('cancelled', 'expired') THEN 'free' ELSE p_plan_id END,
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
    jsonb_build_object('planId', p_plan_id, 'status', p_status)
  );

  RETURN row_to_json(sub_row)::jsonb;
END;
$$;

REVOKE ALL ON FUNCTION public.ceo_update_subscription(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ceo_update_subscription(UUID, TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.ceo_update_website_settings(
  p_announcement_enabled BOOLEAN,
  p_announcement_text TEXT,
  p_maintenance_notice_enabled BOOLEAN,
  p_maintenance_notice_text TEXT,
  p_homepage_notice_text TEXT,
  p_about_tagline TEXT,
  p_about_intro_note TEXT,
  p_contact_email TEXT,
  p_support_hours TEXT,
  p_public_reviews_visible BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  actor_id UUID := auth.uid();
  actor_email TEXT;
  updated_row public.website_settings%ROWTYPE;
BEGIN
  IF NOT public.is_skinbeauty_ceo() THEN
    RAISE EXCEPTION 'CEO_ACCESS_REQUIRED';
  END IF;

  SELECT u.email INTO actor_email FROM auth.users u WHERE u.id = actor_id;

  INSERT INTO public.website_settings (id)
  VALUES ('default')
  ON CONFLICT (id) DO NOTHING;

  UPDATE public.website_settings
  SET
    announcement_enabled = COALESCE(p_announcement_enabled, announcement_enabled),
    announcement_text = COALESCE(BTRIM(p_announcement_text), announcement_text),
    maintenance_notice_enabled = COALESCE(p_maintenance_notice_enabled, maintenance_notice_enabled),
    maintenance_notice_text = COALESCE(BTRIM(p_maintenance_notice_text), maintenance_notice_text),
    homepage_notice_text = COALESCE(BTRIM(p_homepage_notice_text), homepage_notice_text),
    about_tagline = COALESCE(NULLIF(BTRIM(p_about_tagline), ''), about_tagline),
    about_intro_note = COALESCE(BTRIM(p_about_intro_note), about_intro_note),
    contact_email = COALESCE(NULLIF(BTRIM(p_contact_email), ''), contact_email),
    support_hours = COALESCE(NULLIF(BTRIM(p_support_hours), ''), support_hours),
    public_reviews_visible = COALESCE(p_public_reviews_visible, public_reviews_visible),
    updated_by = actor_id,
    updated_at = NOW()
  WHERE id = 'default'
  RETURNING * INTO updated_row;

  INSERT INTO public.ceo_audit_logs (
    actor_user_id, actor_email, action_type, target_type, target_id, reason, details
  )
  VALUES (
    actor_id,
    COALESCE(actor_email, 'skinbeauty.support@gmail.com'),
    'website_settings_updated',
    'website_settings',
    'default',
    'Updated public website controls',
    jsonb_build_object(
      'announcementEnabled', updated_row.announcement_enabled,
      'maintenanceNoticeEnabled', updated_row.maintenance_notice_enabled,
      'publicReviewsVisible', updated_row.public_reviews_visible
    )
  );

  RETURN row_to_json(updated_row)::jsonb;
END;
$$;

REVOKE ALL ON FUNCTION public.ceo_update_website_settings(BOOLEAN, TEXT, BOOLEAN, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ceo_update_website_settings(BOOLEAN, TEXT, BOOLEAN, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.ceo_log_audit_event(
  p_action_type TEXT,
  p_target_type TEXT,
  p_target_id TEXT DEFAULT NULL,
  p_reason TEXT DEFAULT NULL,
  p_details JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  actor_id UUID := auth.uid();
  actor_email TEXT;
  inserted_row public.ceo_audit_logs%ROWTYPE;
BEGIN
  IF NOT public.is_skinbeauty_ceo() THEN
    RAISE EXCEPTION 'CEO_ACCESS_REQUIRED';
  END IF;

  SELECT u.email INTO actor_email FROM auth.users u WHERE u.id = actor_id;

  INSERT INTO public.ceo_audit_logs (
    actor_user_id, actor_email, action_type, target_type, target_id, reason, details
  )
  VALUES (
    actor_id,
    COALESCE(actor_email, 'skinbeauty.support@gmail.com'),
    p_action_type,
    p_target_type,
    p_target_id,
    p_reason,
    COALESCE(p_details, '{}'::jsonb)
  )
  RETURNING * INTO inserted_row;

  RETURN row_to_json(inserted_row)::jsonb;
END;
$$;

REVOKE ALL ON FUNCTION public.ceo_log_audit_event(TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ceo_log_audit_event(TEXT, TEXT, TEXT, TEXT, JSONB) TO authenticated;

-- 9. Extend ensure_user_credit_account to return authoritative role & account_status
CREATE OR REPLACE FUNCTION public.ensure_user_credit_account()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_priv RECORD;
  v_acc public.user_credit_accounts%ROWTYPE;
  v_inserted BOOLEAN := FALSE;
  v_effective_ceo BOOLEAN := FALSE;
  v_effective_unlimited BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_priv FROM public.get_skinbeauty_user_privileges(v_uid);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Authenticated user not found';
  END IF;

  INSERT INTO public.user_credit_accounts (
    user_id, plan, basic_credits, advanced_credits, free_allowance_version, role, account_status
  )
  VALUES (
    v_uid,
    CASE
      WHEN v_priv.is_founder THEN 'founder'
      WHEN v_priv.is_ceo THEN 'premium'
      ELSE 'free'
    END,
    CASE WHEN v_priv.unlimited_access THEN 999999 ELSE 2 END,
    CASE WHEN v_priv.unlimited_access THEN 999999 ELSE 2 END,
    2,
    CASE
      WHEN v_priv.is_founder THEN 'founder'
      WHEN v_priv.is_ceo THEN 'ceo'
      ELSE 'customer'
    END,
    'active'
  )
  ON CONFLICT (user_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  SELECT * INTO v_acc
  FROM public.user_credit_accounts
  WHERE user_id = v_uid
  FOR UPDATE;

  IF v_inserted AND NOT v_priv.unlimited_access THEN
    INSERT INTO public.credit_transactions (
      user_id, credit_tier, transaction_type, credit_amount, previous_balance, new_balance, status, reason
    ) VALUES
      (v_uid, 'basic', 'allocation', 2, 0, 2, 'completed', 'Initial Free Plan Basic AI Analysis credits'),
      (v_uid, 'advanced', 'allocation', 2, 0, 2, 'completed', 'Initial Free Plan Advanced AI Analysis credits');
  END IF;

  IF v_priv.is_founder AND (v_acc.plan <> 'founder' OR v_acc.basic_credits < 999999 OR v_acc.advanced_credits < 999999) THEN
    UPDATE public.user_credit_accounts
    SET plan = 'founder', basic_credits = 999999, advanced_credits = 999999, updated_at = NOW()
    WHERE user_id = v_uid
    RETURNING * INTO v_acc;
  ELSIF v_priv.is_ceo AND v_acc.role = 'ceo' AND (v_acc.plan <> 'premium' OR v_acc.basic_credits < 999999 OR v_acc.advanced_credits < 999999) THEN
    UPDATE public.user_credit_accounts
    SET plan = 'premium', basic_credits = 999999, advanced_credits = 999999, updated_at = NOW()
    WHERE user_id = v_uid
    RETURNING * INTO v_acc;
  ELSIF NOT v_priv.unlimited_access AND v_acc.plan = 'free' AND v_acc.free_allowance_version < 2 THEN
    UPDATE public.user_credit_accounts
    SET basic_credits = LEAST(2, GREATEST(0, v_acc.basic_credits) + 1),
        advanced_credits = LEAST(2, GREATEST(0, v_acc.advanced_credits) + 1),
        free_allowance_version = 2,
        updated_at = NOW()
    WHERE user_id = v_uid
    RETURNING * INTO v_acc;
  END IF;

  v_effective_ceo := COALESCE(v_priv.is_ceo, FALSE) AND v_acc.role = 'ceo' AND v_acc.account_status = 'active';
  v_effective_unlimited := (COALESCE(v_priv.is_founder, FALSE) OR v_effective_ceo) AND v_acc.account_status = 'active';

  RETURN jsonb_build_object(
    'user_id', v_acc.user_id,
    'plan', v_acc.plan,
    'role', v_acc.role,
    'account_status', v_acc.account_status,
    'basic_credits', CASE WHEN v_effective_unlimited THEN 999999 ELSE v_acc.basic_credits END,
    'advanced_credits', CASE WHEN v_effective_unlimited THEN 999999 ELSE v_acc.advanced_credits END,
    'is_founder', COALESCE(v_priv.is_founder, FALSE) AND v_acc.account_status = 'active',
    'is_ceo', v_effective_ceo,
    'unlimited_access', v_effective_unlimited
  );
END;
$$;
