-- Skinbeauty4u Persistent Credit Accounts, Transaction Ledger & Atomic Reservation RPCs
-- Apply cleanly in Supabase Dashboard SQL Editor or via `supabase db push`.
-- Fixes ephemeral credit balances and enforces ACID concurrency + duplicate prevention.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Authoritative Credit Balance Table (one row per Supabase auth user)
CREATE TABLE IF NOT EXISTS public.user_credit_accounts (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'free'
    CHECK (plan IN ('free', 'starter', 'progress', 'premium', 'founder')),
  basic_credits INTEGER NOT NULL DEFAULT 2 CHECK (basic_credits >= 0),
  advanced_credits INTEGER NOT NULL DEFAULT 2 CHECK (advanced_credits >= 0),
  free_allowance_version INTEGER NOT NULL DEFAULT 2,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Immutable Financial Credit Transaction Ledger
CREATE TABLE IF NOT EXISTS public.credit_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  analysis_id UUID NULL,
  idempotency_key TEXT NULL,
  credit_tier TEXT NULL CHECK (credit_tier IS NULL OR credit_tier IN ('basic', 'advanced')),
  transaction_type TEXT NULL
    CHECK (transaction_type IS NULL OR transaction_type IN ('allocation', 'purchase', 'reservation', 'charge', 'release', 'refund')),
  credit_amount INTEGER NULL,
  previous_balance INTEGER NULL CHECK (previous_balance IS NULL OR previous_balance >= 0),
  new_balance INTEGER NULL CHECK (new_balance IS NULL OR new_balance >= 0),
  status TEXT NULL
    CHECK (status IS NULL OR status IN ('pending', 'completed', 'released', 'refunded', 'failed')),
  reason TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Compatibility upgrade if 20261219 created credit_transactions first with tier/delta columns
DO $$
BEGIN
  IF to_regclass('public.credit_transactions') IS NOT NULL THEN
    ALTER TABLE public.credit_transactions ALTER COLUMN idempotency_key DROP NOT NULL;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'credit_transactions' AND column_name = 'tier'
    ) THEN
      ALTER TABLE public.credit_transactions ALTER COLUMN tier DROP NOT NULL;
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'credit_transactions' AND column_name = 'delta'
    ) THEN
      ALTER TABLE public.credit_transactions ALTER COLUMN delta DROP NOT NULL;
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'credit_transactions' AND column_name = 'basic_credits_after'
    ) THEN
      ALTER TABLE public.credit_transactions ALTER COLUMN basic_credits_after DROP NOT NULL;
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'credit_transactions' AND column_name = 'advanced_credits_after'
    ) THEN
      ALTER TABLE public.credit_transactions ALTER COLUMN advanced_credits_after DROP NOT NULL;
    END IF;
    ALTER TABLE public.credit_transactions DROP CONSTRAINT IF EXISTS credit_transactions_delta_check;
  END IF;
END
$$;

ALTER TABLE public.credit_transactions
  ADD COLUMN IF NOT EXISTS analysis_id UUID NULL,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT NULL,
  ADD COLUMN IF NOT EXISTS credit_tier TEXT NULL,
  ADD COLUMN IF NOT EXISTS transaction_type TEXT NULL,
  ADD COLUMN IF NOT EXISTS credit_amount INTEGER NULL,
  ADD COLUMN IF NOT EXISTS previous_balance INTEGER NULL,
  ADD COLUMN IF NOT EXISTS new_balance INTEGER NULL,
  ADD COLUMN IF NOT EXISTS status TEXT NULL,
  ADD COLUMN IF NOT EXISTS reason TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'credit_transactions' AND column_name = 'tier'
  ) THEN
    EXECUTE $q$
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
         OR status IS NULL
    $q$;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_credit_tx_user_created
  ON public.credit_transactions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_credit_tx_user_analysis
  ON public.credit_transactions (user_id, analysis_id)
  WHERE analysis_id IS NOT NULL;

-- Database-level duplicate prevention for active/completed idempotency keys
CREATE UNIQUE INDEX IF NOT EXISTS uq_credit_tx_active_idempotency
  ON public.credit_transactions (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL
    AND status IN ('pending', 'completed')
    AND transaction_type IN ('reservation', 'charge');

-- Prevent charging, releasing, or refunding the same analysis_id twice
CREATE UNIQUE INDEX IF NOT EXISTS uq_credit_tx_analysis_type
  ON public.credit_transactions (user_id, analysis_id, transaction_type)
  WHERE analysis_id IS NOT NULL
    AND transaction_type IN ('reservation', 'charge', 'release', 'refund');

-- 3. Internal-only Reservation Guard Tokens (never readable or writable by clients)
CREATE TABLE IF NOT EXISTS public.credit_reservation_tokens (
  transaction_id UUID PRIMARY KEY REFERENCES public.credit_transactions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Durable User-Scoped Analysis Records (supports idempotent replay across serverless instances)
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

-- RLS Policies (Users can ONLY read their own balance & transactions; NEVER mutate credits directly)
ALTER TABLE public.user_credit_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_reservation_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analysis_records ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_credit_accounts FROM anon, authenticated;
REVOKE ALL ON public.credit_transactions FROM anon, authenticated;
REVOKE ALL ON public.credit_reservation_tokens FROM anon, authenticated;
REVOKE ALL ON public.analysis_records FROM anon, authenticated;

GRANT SELECT ON public.user_credit_accounts TO authenticated;
GRANT SELECT ON public.credit_transactions TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.analysis_records TO authenticated;

DROP POLICY IF EXISTS "Users read own credit account" ON public.user_credit_accounts;
CREATE POLICY "Users read own credit account"
  ON public.user_credit_accounts
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users read own credit transactions" ON public.credit_transactions;
CREATE POLICY "Users read own credit transactions"
  ON public.credit_transactions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own analysis records" ON public.analysis_records;
CREATE POLICY "Users manage own analysis records"
  ON public.analysis_records
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Helper: verified server-side Founder/CEO privilege lookup from auth.users
CREATE OR REPLACE FUNCTION public.get_skinbeauty_user_privileges(p_uid UUID)
RETURNS TABLE(is_founder BOOLEAN, is_ceo BOOLEAN, unlimited_access BOOLEAN, user_email TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT
    (u.email_confirmed_at IS NOT NULL AND LOWER(TRIM(COALESCE(u.email, ''))) = 'jenakanhucharan20@gmail.com') AS is_founder,
    (u.email_confirmed_at IS NOT NULL AND LOWER(TRIM(COALESCE(u.email, ''))) = 'skinbeauty.support@gmail.com') AS is_ceo,
    (u.email_confirmed_at IS NOT NULL AND LOWER(TRIM(COALESCE(u.email, ''))) IN ('jenakanhucharan20@gmail.com', 'skinbeauty.support@gmail.com')) AS unlimited_access,
    LOWER(TRIM(COALESCE(u.email, ''))) AS user_email
  FROM auth.users u
  WHERE u.id = p_uid;
$$;

-- RPC 1: Ensure credit account exists & return authoritative balance
CREATE OR REPLACE FUNCTION public.ensure_user_credit_account()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_priv RECORD;
  v_prof RECORD;
  v_has_profile BOOLEAN := FALSE;
  v_acc public.user_credit_accounts%ROWTYPE;
  v_inserted BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_priv FROM public.get_skinbeauty_user_privileges(v_uid);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Authenticated user not found';
  END IF;

  IF to_regclass('public.user_profiles') IS NOT NULL THEN
    SELECT plan, basic_credits, advanced_credits, free_allowance_version
    INTO v_prof
    FROM public.user_profiles
    WHERE COALESCE(user_id, id) = v_uid
    LIMIT 1;
    v_has_profile := FOUND;
  END IF;

  INSERT INTO public.user_credit_accounts (
    user_id, plan, basic_credits, advanced_credits, free_allowance_version
  )
  VALUES (
    v_uid,
    CASE
      WHEN v_priv.is_founder THEN 'founder'
      WHEN v_priv.is_ceo THEN 'premium'
      WHEN v_has_profile AND COALESCE(NULLIF(BTRIM(v_prof.plan), ''), '') <> '' THEN v_prof.plan
      ELSE 'free'
    END,
    CASE
      WHEN v_priv.unlimited_access THEN 999999
      WHEN v_has_profile THEN GREATEST(0, COALESCE(v_prof.basic_credits, 2))
      ELSE 2
    END,
    CASE
      WHEN v_priv.unlimited_access THEN 999999
      WHEN v_has_profile THEN GREATEST(0, COALESCE(v_prof.advanced_credits, 2))
      ELSE 2
    END,
    CASE WHEN v_has_profile THEN COALESCE(v_prof.free_allowance_version, 2) ELSE 2 END
  )
  ON CONFLICT (user_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  SELECT * INTO v_acc
  FROM public.user_credit_accounts
  WHERE user_id = v_uid
  FOR UPDATE;

  IF v_inserted AND NOT v_priv.unlimited_access AND NOT v_has_profile THEN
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
  ELSIF v_priv.is_ceo AND (v_acc.plan <> 'premium' OR v_acc.basic_credits < 999999 OR v_acc.advanced_credits < 999999) THEN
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

  RETURN jsonb_build_object(
    'user_id', v_acc.user_id,
    'plan', v_acc.plan,
    'basic_credits', CASE WHEN v_priv.unlimited_access THEN 999999 ELSE v_acc.basic_credits END,
    'advanced_credits', CASE WHEN v_priv.unlimited_access THEN 999999 ELSE v_acc.advanced_credits END,
    'is_founder', COALESCE(v_priv.is_founder, FALSE),
    'is_ceo', COALESCE(v_priv.is_ceo, FALSE),
    'unlimited_access', COALESCE(v_priv.unlimited_access, FALSE)
  );
END;
$$;

-- RPC 2: Atomic row-locked credit reservation BEFORE AI execution
CREATE OR REPLACE FUNCTION public.reserve_analysis_credit(
  p_tier TEXT,
  p_analysis_id UUID,
  p_idempotency_key TEXT DEFAULT NULL,
  p_cost INTEGER DEFAULT 1,
  p_token_hash TEXT DEFAULT '',
  p_reason TEXT DEFAULT 'AI analysis credit reservation'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_priv RECORD;
  v_acc public.user_credit_accounts%ROWTYPE;
  v_existing public.credit_transactions%ROWTYPE;
  v_clean_idem TEXT := NULLIF(BTRIM(COALESCE(p_idempotency_key, '')), '');
  v_prev INTEGER := 0;
  v_new INTEGER := 0;
  v_tx_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_tier NOT IN ('basic', 'advanced') THEN
    RAISE EXCEPTION 'Invalid credit tier';
  END IF;
  IF p_cost IS NULL OR p_cost <= 0 THEN
    RAISE EXCEPTION 'Invalid credit cost';
  END IF;
  IF p_analysis_id IS NULL THEN
    RAISE EXCEPTION 'Analysis ID is required';
  END IF;

  PERFORM public.ensure_user_credit_account();
  SELECT * INTO v_priv FROM public.get_skinbeauty_user_privileges(v_uid);

  -- Strict row-level lock serializes all concurrent requests for this user
  SELECT * INTO v_acc
  FROM public.user_credit_accounts
  WHERE user_id = v_uid
  FOR UPDATE;

  -- Check idempotency key under row lock
  IF v_clean_idem IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.credit_transactions
    WHERE user_id = v_uid
      AND idempotency_key = v_clean_idem
      AND status IN ('pending', 'completed')
      AND transaction_type IN ('reservation', 'charge')
    ORDER BY created_at DESC
    LIMIT 1;

    IF FOUND THEN
      IF v_existing.status = 'completed' THEN
        RETURN jsonb_build_object(
          'ok', TRUE,
          'outcome', 'idempotent_completed',
          'transaction_id', v_existing.id,
          'analysis_id', v_existing.analysis_id,
          'previous_balance', v_existing.previous_balance,
          'new_balance', v_existing.new_balance,
          'basic_credits', CASE WHEN v_priv.unlimited_access THEN 999999 ELSE v_acc.basic_credits END,
          'advanced_credits', CASE WHEN v_priv.unlimited_access THEN 999999 ELSE v_acc.advanced_credits END
        );
      ELSE
        RETURN jsonb_build_object(
          'ok', FALSE,
          'outcome', 'in_progress_duplicate',
          'error_code', 'REQUEST_IN_PROGRESS',
          'transaction_id', v_existing.id,
          'analysis_id', v_existing.analysis_id,
          'basic_credits', CASE WHEN v_priv.unlimited_access THEN 999999 ELSE v_acc.basic_credits END,
          'advanced_credits', CASE WHEN v_priv.unlimited_access THEN 999999 ELSE v_acc.advanced_credits END
        );
      END IF;
    END IF;
  END IF;

  -- Unlimited Founder / CEO accounts never get charged
  IF v_priv.unlimited_access THEN
    INSERT INTO public.credit_transactions (
      user_id, analysis_id, idempotency_key, credit_tier, transaction_type,
      credit_amount, previous_balance, new_balance, status, reason,
      metadata
    ) VALUES (
      v_uid, p_analysis_id, v_clean_idem, p_tier, 'reservation',
      0, 999999, 999999, 'pending', COALESCE(NULLIF(BTRIM(p_reason), ''), 'Complimentary privileged access'),
      jsonb_build_object('unlimited', TRUE)
    )
    RETURNING id INTO v_tx_id;

    INSERT INTO public.credit_reservation_tokens (transaction_id, user_id, token_hash)
    VALUES (v_tx_id, v_uid, COALESCE(p_token_hash, ''));

    RETURN jsonb_build_object(
      'ok', TRUE,
      'outcome', 'reserved_unlimited',
      'transaction_id', v_tx_id,
      'analysis_id', p_analysis_id,
      'previous_balance', 999999,
      'new_balance', 999999,
      'basic_credits', 999999,
      'advanced_credits', 999999
    );
  END IF;

  v_prev := CASE WHEN p_tier = 'advanced' THEN v_acc.advanced_credits ELSE v_acc.basic_credits END;
  IF v_prev < p_cost THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'outcome', 'insufficient_credits',
      'error_code', 'QUOTA_EXHAUSTED',
      'previous_balance', v_prev,
      'new_balance', v_prev,
      'basic_credits', v_acc.basic_credits,
      'advanced_credits', v_acc.advanced_credits
    );
  END IF;

  v_new := v_prev - p_cost;
  IF p_tier = 'advanced' THEN
    UPDATE public.user_credit_accounts
    SET advanced_credits = v_new, updated_at = NOW()
    WHERE user_id = v_uid
    RETURNING * INTO v_acc;
  ELSE
    UPDATE public.user_credit_accounts
    SET basic_credits = v_new, updated_at = NOW()
    WHERE user_id = v_uid
    RETURNING * INTO v_acc;
  END IF;

  INSERT INTO public.credit_transactions (
    user_id, analysis_id, idempotency_key, credit_tier, transaction_type,
    credit_amount, previous_balance, new_balance, status, reason,
    metadata
  ) VALUES (
    v_uid, p_analysis_id, v_clean_idem, p_tier, 'reservation',
    -p_cost, v_prev, v_new, 'pending', COALESCE(NULLIF(BTRIM(p_reason), ''), 'AI analysis credit reservation'),
    jsonb_build_object('cost', p_cost)
  )
  RETURNING id INTO v_tx_id;

  INSERT INTO public.credit_reservation_tokens (transaction_id, user_id, token_hash)
  VALUES (v_tx_id, v_uid, COALESCE(p_token_hash, ''));

  RETURN jsonb_build_object(
    'ok', TRUE,
    'outcome', 'reserved',
    'transaction_id', v_tx_id,
    'analysis_id', p_analysis_id,
    'previous_balance', v_prev,
    'new_balance', v_new,
    'basic_credits', v_acc.basic_credits,
    'advanced_credits', v_acc.advanced_credits
  );
END;
$$;

-- RPC 3: Finalize reserved credit cleanly after AI succeeds & report persists
CREATE OR REPLACE FUNCTION public.finalize_analysis_credit(
  p_transaction_id UUID,
  p_analysis_id UUID,
  p_token TEXT,
  p_reason TEXT DEFAULT 'AI skin analysis completed'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_priv RECORD;
  v_tx public.credit_transactions%ROWTYPE;
  v_acc public.user_credit_accounts%ROWTYPE;
  v_tok_hash TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_priv FROM public.get_skinbeauty_user_privileges(v_uid);
  SELECT * INTO v_acc FROM public.user_credit_accounts WHERE user_id = v_uid FOR UPDATE;

  SELECT * INTO v_tx
  FROM public.credit_transactions
  WHERE id = p_transaction_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reservation transaction not found';
  END IF;

  IF v_tx.transaction_type = 'charge' AND v_tx.status = 'completed' THEN
    RETURN jsonb_build_object(
      'ok', TRUE,
      'outcome', 'already_finalized',
      'transaction_id', v_tx.id,
      'analysis_id', v_tx.analysis_id,
      'previous_balance', v_tx.previous_balance,
      'new_balance', v_tx.new_balance,
      'basic_credits', CASE WHEN v_priv.unlimited_access THEN 999999 ELSE v_acc.basic_credits END,
      'advanced_credits', CASE WHEN v_priv.unlimited_access THEN 999999 ELSE v_acc.advanced_credits END
    );
  END IF;

  SELECT token_hash INTO v_tok_hash
  FROM public.credit_reservation_tokens
  WHERE transaction_id = p_transaction_id AND user_id = v_uid;

  IF v_tok_hash IS NULL OR v_tok_hash <> encode(sha256(convert_to(COALESCE(p_token, ''), 'UTF8')), 'hex') THEN
    RAISE EXCEPTION 'Invalid reservation authorization token';
  END IF;

  UPDATE public.credit_transactions
  SET transaction_type = 'charge',
      status = 'completed',
      analysis_id = COALESCE(p_analysis_id, analysis_id),
      reason = COALESCE(NULLIF(BTRIM(p_reason), ''), reason),
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('finalized_at', NOW()),
      updated_at = NOW()
  WHERE id = p_transaction_id
  RETURNING * INTO v_tx;

  DELETE FROM public.credit_reservation_tokens WHERE transaction_id = p_transaction_id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'outcome', 'finalized',
    'transaction_id', v_tx.id,
    'analysis_id', v_tx.analysis_id,
    'previous_balance', v_tx.previous_balance,
    'new_balance', v_tx.new_balance,
    'basic_credits', CASE WHEN v_priv.unlimited_access THEN 999999 ELSE v_acc.basic_credits END,
    'advanced_credits', CASE WHEN v_priv.unlimited_access THEN 999999 ELSE v_acc.advanced_credits END
  );
END;
$$;

-- RPC 4: Compensating release/refund if AI fails, times out, or persistence rolls back
CREATE OR REPLACE FUNCTION public.release_analysis_credit(
  p_transaction_id UUID,
  p_analysis_id UUID DEFAULT NULL,
  p_token TEXT DEFAULT '',
  p_reason TEXT DEFAULT 'AI analysis failed — reserved credit released'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_priv RECORD;
  v_tx public.credit_transactions%ROWTYPE;
  v_acc public.user_credit_accounts%ROWTYPE;
  v_tok_hash TEXT;
  v_refund INTEGER;
  v_prev INTEGER;
  v_new INTEGER;
  v_rel_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_priv FROM public.get_skinbeauty_user_privileges(v_uid);
  SELECT * INTO v_acc FROM public.user_credit_accounts WHERE user_id = v_uid FOR UPDATE;

  SELECT * INTO v_tx
  FROM public.credit_transactions
  WHERE id = p_transaction_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reservation transaction not found';
  END IF;

  IF v_tx.status = 'released' THEN
    RETURN jsonb_build_object(
      'ok', TRUE,
      'outcome', 'already_released',
      'transaction_id', v_tx.id,
      'basic_credits', CASE WHEN v_priv.unlimited_access THEN 999999 ELSE v_acc.basic_credits END,
      'advanced_credits', CASE WHEN v_priv.unlimited_access THEN 999999 ELSE v_acc.advanced_credits END
    );
  END IF;

  SELECT token_hash INTO v_tok_hash
  FROM public.credit_reservation_tokens
  WHERE transaction_id = p_transaction_id AND user_id = v_uid;

  IF v_tok_hash IS NULL OR v_tok_hash <> encode(sha256(convert_to(COALESCE(p_token, ''), 'UTF8')), 'hex') THEN
    RAISE EXCEPTION 'Invalid reservation authorization token';
  END IF;

  v_refund := ABS(v_tx.credit_amount);

  IF v_refund > 0 AND NOT v_priv.unlimited_access THEN
    v_prev := CASE WHEN v_tx.credit_tier = 'advanced' THEN v_acc.advanced_credits ELSE v_acc.basic_credits END;
    v_new := v_prev + v_refund;
    IF v_tx.credit_tier = 'advanced' THEN
      UPDATE public.user_credit_accounts
      SET advanced_credits = v_new, updated_at = NOW()
      WHERE user_id = v_uid
      RETURNING * INTO v_acc;
    ELSE
      UPDATE public.user_credit_accounts
      SET basic_credits = v_new, updated_at = NOW()
      WHERE user_id = v_uid
      RETURNING * INTO v_acc;
    END IF;
  ELSE
    v_prev := 999999;
    v_new := 999999;
  END IF;

  UPDATE public.credit_transactions
  SET status = 'released',
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('released_at', NOW()),
      updated_at = NOW()
  WHERE id = p_transaction_id;

  INSERT INTO public.credit_transactions (
    user_id, analysis_id, idempotency_key, credit_tier, transaction_type,
    credit_amount, previous_balance, new_balance, status, reason,
    metadata
  ) VALUES (
    v_uid,
    COALESCE(p_analysis_id, v_tx.analysis_id),
    NULL,
    v_tx.credit_tier,
    'release',
    v_refund,
    v_prev,
    v_new,
    'completed',
    COALESCE(NULLIF(BTRIM(p_reason), ''), 'AI analysis failed — reserved credit released'),
    jsonb_build_object('released_reservation_id', p_transaction_id)
  )
  RETURNING id INTO v_rel_id;

  DELETE FROM public.credit_reservation_tokens WHERE transaction_id = p_transaction_id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'outcome', 'released',
    'transaction_id', v_rel_id,
    'released_reservation_id', p_transaction_id,
    'previous_balance', v_prev,
    'new_balance', v_new,
    'basic_credits', CASE WHEN v_priv.unlimited_access THEN 999999 ELSE v_acc.basic_credits END,
    'advanced_credits', CASE WHEN v_priv.unlimited_access THEN 999999 ELSE v_acc.advanced_credits END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_skinbeauty_user_privileges(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ensure_user_credit_account() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reserve_analysis_credit(TEXT, UUID, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.finalize_analysis_credit(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.release_analysis_credit(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.ensure_user_credit_account() TO authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_analysis_credit(TEXT, UUID, TEXT, INTEGER, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_analysis_credit(UUID, UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.release_analysis_credit(UUID, UUID, TEXT, TEXT) TO authenticated;
