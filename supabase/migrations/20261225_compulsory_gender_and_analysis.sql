-- Skinbeauty4u Compulsory Gender Support for Registration, Profile Completion & AI Analysis
-- 1. Adds nullable `gender` column (`CHECK (gender IS NULL OR gender IN ('male', 'female'))`) to public.user_profiles.
-- 2. Preserves ALL existing user accounts, UUIDs, and permanent `member_id` values without guessing gender.
-- 3. Saves `gender` atomically on new user registrations from auth.users metadata when provided.
-- 4. Exposes `gender` cleanly inside get_own_user_profile(), update_own_user_profile(), and ceo_list_users().

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS gender TEXT NULL;

ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_gender_check;

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_gender_check
  CHECK (gender IS NULL OR gender IN ('male', 'female'));

CREATE INDEX IF NOT EXISTS idx_user_profiles_gender
  ON public.user_profiles (gender)
  WHERE gender IS NOT NULL;

-- Update handle_auth_user_created() to capture validated gender from Supabase signUp metadata cleanly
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
  v_raw_gender TEXT := LOWER(TRIM(COALESCE(NEW.raw_user_meta_data ->> 'gender', '')));
  v_gender TEXT := CASE
    WHEN v_raw_gender IN ('male', 'female') THEN v_raw_gender
    ELSE NULL
  END;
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
        gender,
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
        v_gender,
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
        gender = COALESCE(public.user_profiles.gender, EXCLUDED.gender),
        email_verified = (public.user_profiles.email_verified OR EXCLUDED.email_verified),
        updated_at = NOW();
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempts >= 32 THEN
        RAISE;
      END IF;
    END;
  END LOOP;

  RETURN NEW;
END;
$$;

-- Update get_own_user_profile() to return saved gender & completion state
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
  v_meta_gender TEXT;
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
    v_meta_gender := LOWER(TRIM(COALESCE(v_u.raw_user_meta_data ->> 'gender', '')));
    LOOP
      v_attempts := v_attempts + 1;
      v_candidate_id := public.generate_skinbeauty_member_id();
      BEGIN
        INSERT INTO public.user_profiles (
          user_id, member_id, full_name, email, gender, registered_at, email_verified, created_at, updated_at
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
          CASE WHEN v_meta_gender IN ('male', 'female') THEN v_meta_gender ELSE NULL END,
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
    'gender', v_row.gender,
    'requiresGenderCompletion', (v_row.gender IS NULL),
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

-- Update profile RPC to validate and save gender without modifying Member ID
DROP FUNCTION IF EXISTS public.update_own_user_profile(TEXT, TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.update_own_user_profile(
  p_full_name TEXT,
  p_email TEXT,
  p_whatsapp_number TEXT DEFAULT NULL,
  p_preferred_delivery TEXT DEFAULT 'email',
  p_gender TEXT DEFAULT NULL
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
  v_clean_gender TEXT := NULLIF(LOWER(BTRIM(COALESCE(p_gender, ''))), '');
  v_existing public.user_profiles%ROWTYPE;
  v_resolved_gender TEXT;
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

  IF v_clean_gender IS NOT NULL AND v_clean_gender NOT IN ('male', 'female') THEN
    RAISE EXCEPTION 'INVALID_GENDER';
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
  v_resolved_gender := COALESCE(v_clean_gender, v_existing.gender);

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
      'gender', v_resolved_gender,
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
    gender,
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
    v_resolved_gender,
    v_clean_wa,
    v_wa_verified,
    v_clean_pref,
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email,
    gender = COALESCE(EXCLUDED.gender, public.user_profiles.gender),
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
    'gender', v_saved.gender,
    'requiresGenderCompletion', (v_saved.gender IS NULL),
    'whatsappNumber', v_saved.whatsapp_number,
    'whatsappVerified', v_saved.whatsapp_verified,
    'preferredReportDelivery', v_saved.preferred_report_delivery,
    'registeredAt', COALESCE(v_saved.registered_at, v_saved.created_at),
    'updatedAt', v_saved.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_own_user_profile(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_own_user_profile(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- Include gender in CEO user management listing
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
      p.gender AS gender,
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
