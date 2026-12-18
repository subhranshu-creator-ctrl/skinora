-- SKINBEAUTY Supabase User Profiles & Row Level Security (RLS)
-- Run this SQL in Supabase SQL Editor (Project: kjweccrnrldmhbemnbjc).

CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL DEFAULT 'free',
  basic_credits INTEGER NOT NULL DEFAULT 1,
  advanced_credits INTEGER NOT NULL DEFAULT 1,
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
-- Normal users receive exact free credits (1 Basic + 1 Advanced); Founder receives unlimited access.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  is_founder BOOLEAN := LOWER(COALESCE(NEW.email, '')) = 'jenakanhucharan20@gmail.com';
BEGIN
  INSERT INTO public.user_profiles (id, email, full_name, plan, basic_credits, advanced_credits)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', ''),
    CASE WHEN is_founder THEN 'founder' ELSE 'free' END,
    CASE WHEN is_founder THEN 999999 ELSE 1 END,
    CASE WHEN is_founder THEN 999999 ELSE 1 END
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.user_profiles.full_name),
        updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Prevent clients from tampering with subscription plans or credit balances directly via Supabase REST
REVOKE UPDATE (plan, basic_credits, advanced_credits) ON public.user_profiles FROM authenticated, anon;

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
