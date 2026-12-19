-- Private per-user bucket for original AI Skin & Hair assessment photographs.
-- Apply in Supabase SQL Editor or via `supabase db push`.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'analysis-images',
  'analysis-images',
  FALSE,
  8388608,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = FALSE,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Users can upload own analysis images" ON storage.objects;
CREATE POLICY "Users can upload own analysis images"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'analysis-images'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Users can read own analysis images" ON storage.objects;
CREATE POLICY "Users can read own analysis images"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'analysis-images'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Users can delete own analysis images" ON storage.objects;
CREATE POLICY "Users can delete own analysis images"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'analysis-images'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );
