-- SKINBEAUTY Contact Enquiries Table & Row-Level Security Policies
-- Apply non-destructively via Supabase SQL Editor or `supabase db push`.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.contact_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NULL,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 100),
  email TEXT NOT NULL CHECK (char_length(btrim(email)) BETWEEN 5 AND 160),
  category TEXT NOT NULL CHECK (
    category IN (
      'General Enquiry',
      'AI Skin Analysis',
      'AI Hair Analysis',
      'Account & Login',
      'Subscription & Payment',
      'Technical Support',
      'Other'
    )
  ),
  message TEXT NOT NULL CHECK (char_length(btrim(message)) BETWEEN 10 AND 2500),
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'emailed', 'email_failed', 'resolved')),
  content_digest TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contact_enquiries_created_at
  ON public.contact_enquiries (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_contact_enquiries_digest_created
  ON public.contact_enquiries (content_digest, created_at DESC)
  WHERE content_digest IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_contact_enquiries_user_id
  ON public.contact_enquiries (user_id)
  WHERE user_id IS NOT NULL;

ALTER TABLE public.contact_enquiries ENABLE ROW LEVEL SECURITY;

-- Prevent unauthorized public/anonymous access to private enquiries and admin records.
REVOKE ALL ON public.contact_enquiries FROM anon, authenticated;
GRANT INSERT ON public.contact_enquiries TO anon, authenticated;
GRANT SELECT ON public.contact_enquiries TO authenticated;

-- Allow validated guest and authenticated enquiry inserts without exposing table reads to anon.
DROP POLICY IF EXISTS "Allow validated contact enquiry inserts" ON public.contact_enquiries;
CREATE POLICY "Allow validated contact enquiry inserts"
  ON public.contact_enquiries
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    char_length(btrim(name)) BETWEEN 2 AND 100
    AND char_length(btrim(email)) BETWEEN 5 AND 160
    AND char_length(btrim(message)) BETWEEN 10 AND 2500
    AND status IN ('received', 'emailed', 'email_failed')
  );

-- Authenticated users may read only their own linked enquiries (never guest or other users' rows).
DROP POLICY IF EXISTS "Authenticated users read own contact enquiries" ON public.contact_enquiries;
CREATE POLICY "Authenticated users read own contact enquiries"
  ON public.contact_enquiries
  FOR SELECT
  TO authenticated
  USING (user_id IS NOT NULL AND auth.uid()::text = user_id);
