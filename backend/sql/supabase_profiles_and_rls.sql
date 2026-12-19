-- SKINBEAUTY Supabase User Profiles & Row Level Security (RLS)
-- Run this SQL in Supabase SQL Editor (Project: kjweccrnrldmhbemnbjc).

CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL DEFAULT 'free',
  basic_credits INTEGER NOT NULL DEFAULT 2,
  advanced_credits INTEGER NOT NULL DEFAULT 2,
  free_allowance_version INTEGER NOT NULL DEFAULT 2,
  skin_type TEXT,
  hair_type TEXT,
  primary_goal TEXT,
  concern_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own profile" ON public.user_profiles;
CREATE POLICY "Users can view own profile"
  ON public.user_profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.user_profiles;
CREATE POLICY "Users can insert own profile"
  ON public.user_profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.user_profiles;
CREATE POLICY "Users can update own profile"
  ON public.user_profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Automatically provision profile row when a new Supabase auth.users record is created
-- Normal users receive exact free credits (2 Basic + 2 Advanced); Founder and CEO accounts receive unlimited access.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  normalized_email TEXT := LOWER(TRIM(COALESCE(NEW.email, '')));
  is_founder BOOLEAN := normalized_email = 'jenakanhucharan20@gmail.com';
  is_ceo BOOLEAN := normalized_email = 'skinbeauty.support@gmail.com';
  has_unlimited BOOLEAN := is_founder OR is_ceo;
BEGIN
  INSERT INTO public.user_profiles (id, email, full_name, plan, basic_credits, advanced_credits, free_allowance_version)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', ''),
    CASE
      WHEN is_founder THEN 'founder'
      WHEN is_ceo THEN 'premium'
      ELSE 'free'
    END,
    CASE WHEN has_unlimited THEN 999999 ELSE 2 END,
    CASE WHEN has_unlimited THEN 999999 ELSE 2 END,
    2
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.user_profiles.full_name),
        plan = CASE
          WHEN LOWER(TRIM(COALESCE(EXCLUDED.email, ''))) = 'jenakanhucharan20@gmail.com' THEN 'founder'
          WHEN LOWER(TRIM(COALESCE(EXCLUDED.email, ''))) = 'skinbeauty.support@gmail.com' THEN 'premium'
          ELSE public.user_profiles.plan
        END,
        basic_credits = CASE
          WHEN LOWER(TRIM(COALESCE(EXCLUDED.email, ''))) IN ('jenakanhucharan20@gmail.com', 'skinbeauty.support@gmail.com') THEN 999999
          ELSE public.user_profiles.basic_credits
        END,
        advanced_credits = CASE
          WHEN LOWER(TRIM(COALESCE(EXCLUDED.email, ''))) IN ('jenakanhucharan20@gmail.com', 'skinbeauty.support@gmail.com') THEN 999999
          ELSE public.user_profiles.advanced_credits
        END,
        updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Prevent clients from tampering with subscription plans or credit balances directly via Supabase REST
REVOKE UPDATE (plan, basic_credits, advanced_credits, free_allowance_version) ON public.user_profiles FROM authenticated, anon;

-- Idempotent one-time migration for existing Supabase Free Plan user_profiles (preserves used credits & paid plans)
ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS free_allowance_version INTEGER NOT NULL DEFAULT 1;
UPDATE public.user_profiles
SET
  basic_credits = CASE
    WHEN LOWER(TRIM(COALESCE(email, ''))) IN ('jenakanhucharan20@gmail.com', 'skinbeauty.support@gmail.com') THEN 999999
    WHEN plan = 'free' THEN LEAST(2, GREATEST(0, basic_credits) + 1)
    ELSE basic_credits
  END,
  advanced_credits = CASE
    WHEN LOWER(TRIM(COALESCE(email, ''))) IN ('jenakanhucharan20@gmail.com', 'skinbeauty.support@gmail.com') THEN 999999
    WHEN plan = 'free' THEN LEAST(2, GREATEST(0, advanced_credits) + 1)
    ELSE advanced_credits
  END,
  plan = CASE
    WHEN LOWER(TRIM(COALESCE(email, ''))) = 'jenakanhucharan20@gmail.com' THEN 'founder'
    WHEN LOWER(TRIM(COALESCE(email, ''))) = 'skinbeauty.support@gmail.com' THEN 'premium'
    ELSE plan
  END,
  free_allowance_version = 2,
  updated_at = NOW()
WHERE free_allowance_version < 2;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Enforce RLS isolation on private analysis & image tables when hosted on Supabase
ALTER TABLE IF EXISTS public.user_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.analysis_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.skin_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.hair_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.analysis_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Own consents only" ON public.user_consents;
CREATE POLICY "Own consents only"
  ON public.user_consents
  FOR ALL
  TO authenticated
  USING (user_id IN (SELECT id FROM public.users WHERE external_user_id = auth.uid()::text))
  WITH CHECK (user_id IN (SELECT id FROM public.users WHERE external_user_id = auth.uid()::text));

DROP POLICY IF EXISTS "Own images only" ON public.analysis_images;
CREATE POLICY "Own images only"
  ON public.analysis_images
  FOR ALL
  TO authenticated
  USING (user_id IN (SELECT id FROM public.users WHERE external_user_id = auth.uid()::text))
  WITH CHECK (user_id IN (SELECT id FROM public.users WHERE external_user_id = auth.uid()::text));

DROP POLICY IF EXISTS "Own skin analyses only" ON public.skin_analyses;
CREATE POLICY "Own skin analyses only"
  ON public.skin_analyses
  FOR ALL
  TO authenticated
  USING (user_id IN (SELECT id FROM public.users WHERE external_user_id = auth.uid()::text))
  WITH CHECK (user_id IN (SELECT id FROM public.users WHERE external_user_id = auth.uid()::text));

DROP POLICY IF EXISTS "Own hair analyses only" ON public.hair_analyses;
CREATE POLICY "Own hair analyses only"
  ON public.hair_analyses
  FOR ALL
  TO authenticated
  USING (user_id IN (SELECT id FROM public.users WHERE external_user_id = auth.uid()::text))
  WITH CHECK (user_id IN (SELECT id FROM public.users WHERE external_user_id = auth.uid()::text));

DROP POLICY IF EXISTS "Own recommendations only" ON public.recommendations;
CREATE POLICY "Own recommendations only"
  ON public.recommendations
  FOR ALL
  TO authenticated
  USING (user_id IN (SELECT id FROM public.users WHERE external_user_id = auth.uid()::text))
  WITH CHECK (user_id IN (SELECT id FROM public.users WHERE external_user_id = auth.uid()::text));

DROP POLICY IF EXISTS "Own history only" ON public.analysis_history;
CREATE POLICY "Own history only"
  ON public.analysis_history
  FOR ALL
  TO authenticated
  USING (user_id IN (SELECT id FROM public.users WHERE external_user_id = auth.uid()::text))
  WITH CHECK (user_id IN (SELECT id FROM public.users WHERE external_user_id = auth.uid()::text));
