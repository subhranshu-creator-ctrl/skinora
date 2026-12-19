-- SKINBEAUTY PostgreSQL / Supabase Schema
-- Covers all 8 required tables with strict foreign-key ownership and access controls.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_user_id TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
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

-- 2. user_consents
CREATE TABLE IF NOT EXISTS user_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  image_processing_consent BOOLEAN NOT NULL DEFAULT FALSE,
  image_retention_consent BOOLEAN NOT NULL DEFAULT FALSE,
  consent_version TEXT NOT NULL DEFAULT '1.0',
  retention_days INTEGER NOT NULL DEFAULT 30,
  ip_hash TEXT,
  consented_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_user_consents_user_id ON user_consents(user_id);

-- 3. model_versions
CREATE TABLE IF NOT EXISTS model_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_name TEXT NOT NULL,
  architecture TEXT NOT NULL,
  domain TEXT NOT NULL CHECK (domain IN ('skin', 'hair', 'shared')),
  task TEXT NOT NULL,
  version TEXT NOT NULL,
  weights_path TEXT NOT NULL,
  dataset_used TEXT,
  training_status TEXT NOT NULL,
  deployment_status TEXT NOT NULL,
  evaluation_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (model_name, version)
);

-- 4. analysis_images (private storage metadata; never publicly exposed)
CREATE TABLE IF NOT EXISTS analysis_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  analysis_domain TEXT NOT NULL CHECK (analysis_domain IN ('skin', 'hair')),
  capture_mode TEXT,
  storage_key TEXT UNIQUE NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  sha256_hash TEXT NOT NULL,
  quality_report JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  retention_expires_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_analysis_images_user_id ON analysis_images(user_id);

-- 5. skin_analyses
CREATE TABLE IF NOT EXISTS skin_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  image_id UUID REFERENCES analysis_images(id) ON DELETE SET NULL,
  tier TEXT NOT NULL DEFAULT 'basic',
  quality_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  face_regions JSONB NOT NULL DEFAULT '{}'::jsonb,
  colorimetry_cielab JSONB NOT NULL DEFAULT '{}'::jsonb,
  module_outputs JSONB NOT NULL DEFAULT '{}'::jsonb,
  detected_concerns JSONB NOT NULL DEFAULT '[]'::jsonb,
  confidence_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_skin_analyses_user_id ON skin_analyses(user_id);

-- 6. hair_analyses
CREATE TABLE IF NOT EXISTS hair_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  image_id UUID REFERENCES analysis_images(id) ON DELETE SET NULL,
  tier TEXT NOT NULL DEFAULT 'basic',
  capture_mode TEXT NOT NULL DEFAULT 'general_hair',
  quality_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  module_outputs JSONB NOT NULL DEFAULT '{}'::jsonb,
  detected_concerns JSONB NOT NULL DEFAULT '[]'::jsonb,
  confidence_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  density_allowed BOOLEAN NOT NULL DEFAULT FALSE,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_hair_analyses_user_id ON hair_analyses(user_id);

-- 7. recommendations
CREATE TABLE IF NOT EXISTS recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  analysis_id UUID NOT NULL,
  domain TEXT NOT NULL CHECK (domain IN ('skin', 'hair')),
  morning_routine JSONB NOT NULL DEFAULT '[]'::jsonb,
  evening_routine JSONB NOT NULL DEFAULT '[]'::jsonb,
  weekly_routine JSONB NOT NULL DEFAULT '[]'::jsonb,
  type_specific JSONB NOT NULL DEFAULT '[]'::jsonb,
  concern_specific JSONB NOT NULL DEFAULT '[]'::jsonb,
  disclaimer TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_recommendations_user_id ON recommendations(user_id);

-- 8. analysis_history
CREATE TABLE IF NOT EXISTS analysis_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  domain TEXT NOT NULL CHECK (domain IN ('skin', 'hair')),
  analysis_record_id UUID NOT NULL,
  image_id UUID REFERENCES analysis_images(id) ON DELETE SET NULL,
  recommendation_id UUID REFERENCES recommendations(id) ON DELETE SET NULL,
  tier TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_analysis_history_user_id_created ON analysis_history(user_id, created_at DESC);
