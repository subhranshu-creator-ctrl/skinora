-- Skinbeauty4u Unique Member ID (SB4U-XXXXXX), Immutability, Backfill & Dual-Login Support
-- Non-destructive migration reusing public.user_profiles, existing Supabase Auth UUIDs,
-- and existing user_credit_accounts / ceo_list_users architecture.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Add member_id column cleanly to public.user_profiles
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS member_id TEXT NULL;

ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_member_id_check;

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_member_id_check
  CHECK (member_id IS NULL OR member_id ~ '^SB4U-[A-Z0-9]{6}$');

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_profiles_member_id
  ON public.user_profiles (member_id)
  WHERE member_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_profiles_member_id_upper
  ON public.user_profiles (UPPER(member_id))
  WHERE member_id IS NOT NULL;

-- 2. Cryptographically random uppercase alphanumeric generator: SB4U-XXXXXX
CREATE OR REPLACE FUNCTION public.generate_skinbeauty_member_id()
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_chars CONSTANT TEXT := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  v_bytes BYTEA := gen_random_bytes(6);
  v_code TEXT := '';
  i INT;
  v_idx INT;
BEGIN
  FOR i IN 0..5 LOOP
    v_idx := (get_byte(v_bytes, i) % 36) + 1;
    v_code := v_code || substr(v_chars, v_idx, 1);
  END LOOP;
  RETURN 'SB4U-' || v_code;
END;
$$;

-- Collision-safe allocator checking existing user_profiles rows
CREATE OR REPLACE FUNCTION public.allocate_unique_member_id()
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_candidate TEXT;
  v_exists BOOLEAN;
  v_attempt INT := 0;
BEGIN
  LOOP
    v_attempt := v_attempt + 1;
    v_candidate := public.generate_skinbeauty_member_id();
    SELECT EXISTS(
      SELECT 1 FROM public.user_profiles WHERE member_id = v_candidate
    ) INTO v_exists;
    IF NOT v_exists THEN
      RETURN v_candidate;
    END IF;
    IF v_attempt >= 32 THEN
      RAISE EXCEPTION 'Unable to allocate unique Skinbeauty4u Member ID after 32 attempts';
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_skinbeauty_member_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.allocate_unique_member_id() FROM PUBLIC, anon, authenticated;

-- 3. Safely backfill any auth.users missing a profile and assign permanent Member IDs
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
  COALESCE(a.plan, 'free'),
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
ON CONFLICT (user_id) DO NOTHING;

DO $$
DECLARE
  v_row RECORD;
  v_candidate TEXT;
  v_attempts INT;
BEGIN
  FOR v_row IN
    SELECT user_id
    FROM public.user_profiles
    WHERE member_id IS NULL
    ORDER BY created_at ASC
  LOOP
    v_attempts := 0;
    LOOP
      v_attempts := v_attempts + 1;
      v_candidate := public.generate_skinbeauty_member_id();
      BEGIN
        UPDATE public.user_profiles
        SET member_id = v_candidate,
            updated_at = NOW()
        WHERE user_id = v_row.user_id
          AND member_id IS NULL;
        EXIT;
      EXCEPTION WHEN unique_violation THEN
        IF v_attempts >= 32 THEN
          RAISE;
        END IF;
      END;
    END LOOP;
  END LOOP;
END;
$$;

-- 4. Trigger enforcing automatic Member ID creation & strict immutability on updates
CREATE OR REPLACE FUNCTION public.enforce_user_profile_member_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.member_id IS NULL OR NEW.member_id !~ '^SB4U-[A-Z0-9]{6}$' THEN
      NEW.member_id := public.allocate_unique_member_id();
    ELSE
      NEW.member_id := UPPER(TRIM(NEW.member_id));
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.member_id IS NOT NULL AND OLD.member_id ~ '^SB4U-[A-Z0-9]{6}$' THEN
      NEW.member_id := OLD.member_id;
    ELSIF NEW.member_id IS NULL OR NEW.member_id !~ '^SB4U-[A-Z0-9]{6}$' THEN
      NEW.member_id := public.allocate_unique_member_id();
    ELSE
      NEW.member_id := UPPER(TRIM(NEW.member_id));
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_user_profiles_enforce_member_id ON public.user_profiles;
CREATE TRIGGER tr_user_profiles_enforce_member_id
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_user_profile_member_id();

-- Ensure auth.users registration trigger handles unique_violation collision safely on member_id
CREATE OR REPLACE FUNCTION public.handle_auth_user_created()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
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
  v_candidate_id TEXT;
  v_attempts INT := 0;
BEGIN
  IF v_email = '' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.user_credit_accounts (
    user_id, plan, basic_credits, advanced_credits, free_allowance_version, role, account_status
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

  LOOP
    v_attempts := v_attempts + 1;
    v_candidate_id := public.generate_skinbeauty_member_id();
    BEGIN
      INSERT INTO public.user_profiles (
        user_id,
        member_id,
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
        v_candidate_id,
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
        member_id = COALESCE(public.user_profiles.member_id, EXCLUDED.member_id),
        email_verified = (public.user_profiles.email_verified OR EXCLUDED.email_verified),
        updated_at = NOW();
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      -- Collision on member_id only; retry with fresh random ID
      IF v_attempts >= 32 THEN
        RAISE;
      END IF;
    END;
  END LOOP;

  RETURN NEW;
END;
$$;

-- 5. Update self-profile RPCs to include permanent member_id & registration date
CREATE OR REPLACE FUNCTION public.get_own_user_profile()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_u auth.users%ROWTYPE;
  v_row public.user_profiles%ROWTYPE;
  v_candidate_id TEXT;
  v_attempts INT := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_row FROM public.user_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    SELECT * INTO v_u FROM auth.users WHERE id = v_uid;
    IF NOT FOUND THEN
      RETURN NULL;
    END IF;
    LOOP
      v_attempts := v_attempts + 1;
      v_candidate_id := public.generate_skinbeauty_member_id();
      BEGIN
        INSERT INTO public.user_profiles (
          user_id, member_id, full_name, email, registered_at, email_verified, created_at, updated_at
        )
        VALUES (
          v_uid,
          v_candidate_id,
          COALESCE(
            NULLIF(BTRIM(v_u.raw_user_meta_data ->> 'full_name'), ''),
            NULLIF(BTRIM(v_u.raw_user_meta_data ->> 'name'), ''),
            SPLIT_PART(COALESCE(v_u.email, ''), '@', 1),
            'Member'
          ),
          LOWER(TRIM(COALESCE(v_u.email, ''))),
          COALESCE(v_u.created_at, NOW()),
          (v_u.email_confirmed_at IS NOT NULL),
          COALESCE(v_u.created_at, NOW()),
          NOW()
        )
        ON CONFLICT (user_id) DO NOTHING
        RETURNING * INTO v_row;
        SELECT * INTO v_row FROM public.user_profiles WHERE user_id = v_uid;
        EXIT;
      EXCEPTION WHEN unique_violation THEN
        IF v_attempts >= 32 THEN
          RAISE;
        END IF;
      END;
    END LOOP;
  ELSIF v_row.member_id IS NULL THEN
    UPDATE public.user_profiles
    SET member_id = public.allocate_unique_member_id(),
        updated_at = NOW()
    WHERE user_id = v_uid
    RETURNING * INTO v_row;
  END IF;

  RETURN jsonb_build_object(
    'userId', v_row.user_id::text,
    'memberId', v_row.member_id,
    'fullName', v_row.full_name,
    'email', v_row.email,
    'whatsappNumber', v_row.whatsapp_number,
    'whatsappVerified', v_row.whatsapp_verified,
    'preferredReportDelivery', v_row.preferred_report_delivery,
    'registeredAt', COALESCE(v_row.registered_at, v_row.created_at),
    'updatedAt', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_own_user_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_own_user_profile() TO authenticated;

CREATE OR REPLACE FUNCTION public.update_own_user_profile(
  p_full_name TEXT,
  p_email TEXT,
  p_whatsapp_number TEXT DEFAULT NULL,
  p_preferred_delivery TEXT DEFAULT 'email'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_current_email TEXT;
  v_clean_name TEXT := NULLIF(BTRIM(COALESCE(p_full_name, '')), '');
  v_clean_email TEXT := LOWER(NULLIF(BTRIM(COALESCE(p_email, '')), ''));
  v_clean_wa TEXT := NULLIF(BTRIM(COALESCE(p_whatsapp_number, '')), '');
  v_clean_pref TEXT := LOWER(COALESCE(NULLIF(BTRIM(p_preferred_delivery), ''), 'email'));
  v_existing public.user_profiles%ROWTYPE;
  v_wa_verified BOOLEAN := FALSE;
  v_saved public.user_profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_clean_name IS NULL OR char_length(v_clean_name) < 2 OR char_length(v_clean_name) > 100 THEN
    RAISE EXCEPTION 'INVALID_FULL_NAME';
  END IF;

  IF v_clean_email IS NULL OR v_clean_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' THEN
    RAISE EXCEPTION 'INVALID_EMAIL_FORMAT';
  END IF;

  IF v_clean_wa IS NOT NULL AND v_clean_wa !~ '^\+[1-9][0-9]{6,14}$' THEN
    RAISE EXCEPTION 'INVALID_WHATSAPP_NUMBER';
  END IF;

  IF v_clean_pref NOT IN ('email', 'whatsapp') THEN
    RAISE EXCEPTION 'INVALID_DELIVERY_PREFERENCE';
  END IF;

  SELECT LOWER(TRIM(COALESCE(email, '')))
  INTO v_current_email
  FROM auth.users
  WHERE id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  IF v_clean_email <> v_current_email AND v_clean_email IN (
    'skinbeauty.support@gmail.com',
    'jenakanhucharan20@gmail.com'
  ) THEN
    RAISE EXCEPTION 'EMAIL_RESERVED';
  END IF;

  IF v_clean_email <> v_current_email AND EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE LOWER(TRIM(COALESCE(u.email, ''))) = v_clean_email
      AND u.id <> v_uid
  ) THEN
    RAISE EXCEPTION 'EMAIL_ALREADY_IN_USE';
  END IF;

  SELECT * INTO v_existing FROM public.user_profiles WHERE user_id = v_uid;
  IF FOUND AND v_clean_wa IS NOT NULL AND v_existing.whatsapp_number = v_clean_wa THEN
    v_wa_verified := v_existing.whatsapp_verified;
  ELSE
    v_wa_verified := FALSE;
  END IF;

  UPDATE auth.users
  SET
    email = v_clean_email,
    email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
    email_change = '',
    email_change_token_new = '',
    raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
      'name', v_clean_name,
      'full_name', v_clean_name,
      'whatsapp_number', v_clean_wa,
      'preferred_report_delivery', v_clean_pref
    ),
    updated_at = NOW()
  WHERE id = v_uid;

  IF v_clean_email <> v_current_email THEN
    UPDATE auth.identities
    SET
      identity_data = COALESCE(identity_data, '{}'::jsonb) || jsonb_build_object(
        'email', v_clean_email,
        'email_verified', TRUE
      ),
      updated_at = NOW()
    WHERE user_id = v_uid
      AND provider = 'email';
  END IF;

  INSERT INTO public.user_profiles (
    user_id,
    member_id,
    full_name,
    email,
    whatsapp_number,
    whatsapp_verified,
    preferred_report_delivery,
    updated_at
  )
  VALUES (
    v_uid,
    COALESCE(v_existing.member_id, public.allocate_unique_member_id()),
    v_clean_name,
    v_clean_email,
    v_clean_wa,
    v_wa_verified,
    v_clean_pref,
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email,
    whatsapp_number = EXCLUDED.whatsapp_number,
    whatsapp_verified = EXCLUDED.whatsapp_verified,
    preferred_report_delivery = EXCLUDED.preferred_report_delivery,
    updated_at = NOW()
  RETURNING * INTO v_saved;

  RETURN jsonb_build_object(
    'userId', v_saved.user_id::text,
    'memberId', v_saved.member_id,
    'fullName', v_saved.full_name,
    'email', v_saved.email,
    'whatsappNumber', v_saved.whatsapp_number,
    'whatsappVerified', v_saved.whatsapp_verified,
    'preferredReportDelivery', v_saved.preferred_report_delivery,
    'registeredAt', COALESCE(v_saved.registered_at, v_saved.created_at),
    'updatedAt', v_saved.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_own_user_profile(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_own_user_profile(TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 6. Strictly backend-only resolution function for Member ID -> Email authentication
-- NEVER executable by anon or authenticated clients (ONLY service_role).
CREATE OR REPLACE FUNCTION public.resolve_member_id_for_auth(p_member_id TEXT)
RETURNS TABLE(email TEXT, account_status TEXT, member_id TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    LOWER(TRIM(p.email)) AS email,
    p.account_status,
    p.member_id
  FROM public.user_profiles p
  WHERE UPPER(TRIM(COALESCE(p.member_id, ''))) = UPPER(TRIM(COALESCE(p_member_id, '')))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.resolve_member_id_for_auth(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_member_id_for_auth(TEXT) TO service_role;

-- 7. Upgrade ceo_list_users() to include authoritative permanent member_id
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
      p.member_id AS member_id,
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
