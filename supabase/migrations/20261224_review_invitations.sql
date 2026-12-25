-- Skinbeauty4u Dashboard Review Invitations & Row-Level Security Policies
-- Apply non-destructively via Supabase Dashboard SQL Editor or `supabase db push`.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.review_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  triggered_by_analysis_id TEXT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'dismissed', 'submitted')),
  dismissed_at TIMESTAMPTZ NULL,
  submitted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_review_invitations_user_status
  ON public.review_invitations (user_id, status);

ALTER TABLE public.review_invitations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.review_invitations FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.review_invitations TO authenticated;

DROP POLICY IF EXISTS "Users read own review invitation" ON public.review_invitations;
CREATE POLICY "Users read own review invitation"
  ON public.review_invitations
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own review invitation" ON public.review_invitations;
CREATE POLICY "Users insert own review invitation"
  ON public.review_invitations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND status IN ('pending', 'dismissed', 'submitted')
  );

DROP POLICY IF EXISTS "Users update own review invitation" ON public.review_invitations;
CREATE POLICY "Users update own review invitation"
  ON public.review_invitations
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND status IN ('pending', 'dismissed', 'submitted')
  );
