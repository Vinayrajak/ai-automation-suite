export const EMBEDDED_MIGRATIONS = {
  '001_initial_schema': `-- Yashvi Social Sync — Initial PostgreSQL Schema
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS connected_accounts (
  id BIGSERIAL PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('instagram', 'youtube')),
  external_account_id TEXT NOT NULL,
  username TEXT,
  display_name TEXT,
  account_type TEXT,
  avatar_url TEXT,
  scopes TEXT[] NOT NULL DEFAULT '{}',
  encrypted_access_token TEXT NOT NULL,
  encrypted_refresh_token TEXT,
  token_expires_at TIMESTAMPTZ,
  token_issued_at TIMESTAMPTZ,
  last_refreshed_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'expired', 'revoked', 'error')),
  last_error TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT connected_accounts_provider_unique UNIQUE (provider)
);

CREATE TABLE IF NOT EXISTS instagram_media (
  id BIGSERIAL PRIMARY KEY,
  ig_media_id TEXT NOT NULL,
  media_type TEXT NOT NULL,
  media_product_type TEXT,
  caption TEXT,
  permalink TEXT NOT NULL,
  media_url TEXT,
  thumbnail_url TEXT,
  ig_timestamp TIMESTAMPTZ NOT NULL,
  username TEXT,
  detected_source TEXT NOT NULL DEFAULT 'realtime_sync' CHECK (detected_source IN ('realtime_sync', 'historical_import')),
  status TEXT NOT NULL DEFAULT 'detected' CHECK (
    status IN (
      'detected',
      'queued',
      'uploading',
      'uploaded',
      'failed',
      'skipped_duplicate',
      'media_unavailable'
    )
  ),
  failure_reason TEXT,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT instagram_media_ig_media_id_unique UNIQUE (ig_media_id)
);

CREATE INDEX IF NOT EXISTS idx_instagram_media_status_ts
  ON instagram_media (status, ig_timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_instagram_media_ig_timestamp
  ON instagram_media (ig_timestamp DESC);

CREATE TABLE IF NOT EXISTS youtube_uploads (
  id BIGSERIAL PRIMARY KEY,
  instagram_media_id BIGINT NOT NULL REFERENCES instagram_media(id) ON DELETE CASCADE,
  ig_media_id TEXT NOT NULL,
  youtube_video_id TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  privacy_status TEXT NOT NULL DEFAULT 'private' CHECK (privacy_status IN ('private', 'unlisted', 'public')),
  publish_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (
    status IN ('queued', 'uploading', 'published', 'scheduled', 'failed', 'retrying')
  ),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts >= 1),
  next_retry_at TIMESTAMPTZ,
  error_message TEXT,
  error_code TEXT,
  source TEXT NOT NULL DEFAULT 'auto_sync' CHECK (source IN ('auto_sync', 'historical_migration', 'manual')),
  uploaded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT youtube_uploads_ig_media_id_unique UNIQUE (ig_media_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_youtube_uploads_video_id_unique
  ON youtube_uploads (youtube_video_id)
  WHERE youtube_video_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_youtube_uploads_status_retry
  ON youtube_uploads (status, next_retry_at)
  WHERE status IN ('queued', 'failed', 'retrying');

CREATE INDEX IF NOT EXISTS idx_youtube_uploads_uploaded_at
  ON youtube_uploads (uploaded_at DESC)
  WHERE uploaded_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS sync_logs (
  id BIGSERIAL PRIMARY KEY,
  run_type TEXT NOT NULL CHECK (run_type IN ('cron', 'manual', 'migration', 'test_connection')),
  execution_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('running', 'success', 'partial', 'failed', 'paused', 'skipped')),
  reels_detected INTEGER NOT NULL DEFAULT 0,
  shorts_published INTEGER NOT NULL DEFAULT 0,
  duplicates_prevented INTEGER NOT NULL DEFAULT 0,
  failures_count INTEGER NOT NULL DEFAULT 0,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  duration_ms INTEGER
);

CREATE INDEX IF NOT EXISTS idx_sync_logs_started_at
  ON sync_logs (started_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_logs_execution_id_unique
  ON sync_logs (execution_id)
  WHERE execution_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS automation_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  auto_publish_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  automation_paused BOOLEAN NOT NULL DEFAULT FALSE,
  sync_frequency_minutes INTEGER NOT NULL DEFAULT 15 CHECK (sync_frequency_minutes IN (15, 30, 60, 1440)),
  default_youtube_privacy TEXT NOT NULL DEFAULT 'private' CHECK (default_youtube_privacy IN ('private', 'unlisted', 'public')),
  title_template TEXT NOT NULL DEFAULT '{caption_line} #Shorts',
  description_template TEXT NOT NULL DEFAULT E'{caption}\\n\\nOriginal Instagram Reel: {permalink}\\n#Shorts',
  max_daily_uploads INTEGER NOT NULL DEFAULT 5 CHECK (max_daily_uploads BETWEEN 1 AND 100),
  retry_failed_uploads BOOLEAN NOT NULL DEFAULT TRUE,
  max_retry_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_retry_attempts BETWEEN 1 AND 10),
  migration_interval_hours INTEGER NOT NULL DEFAULT 24 CHECK (migration_interval_hours BETWEEN 1 AND 168),
  migration_batch_size INTEGER NOT NULL DEFAULT 1 CHECK (migration_batch_size BETWEEN 1 AND 10),
  failure_webhook_url TEXT,
  notification_email TEXT,
  last_successful_sync_at TIMESTAMPTZ,
  next_scheduled_sync_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO automation_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS scheduled_migrations (
  id BIGSERIAL PRIMARY KEY,
  instagram_media_id BIGINT NOT NULL REFERENCES instagram_media(id) ON DELETE CASCADE,
  ig_media_id TEXT NOT NULL,
  scheduled_for TIMESTAMPTZ NOT NULL,
  youtube_privacy TEXT NOT NULL DEFAULT 'private' CHECK (youtube_privacy IN ('private', 'unlisted', 'public')),
  custom_title TEXT,
  custom_description TEXT,
  use_youtube_native_schedule BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'cancelled')),
  youtube_video_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT scheduled_migrations_ig_media_id_unique UNIQUE (ig_media_id)
);

CREATE INDEX IF NOT EXISTS idx_scheduled_migrations_status_for
  ON scheduled_migrations (status, scheduled_for ASC)
  WHERE status IN ('pending', 'processing');

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_connected_accounts_updated_at ON connected_accounts;
CREATE TRIGGER trg_connected_accounts_updated_at
  BEFORE UPDATE ON connected_accounts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_instagram_media_updated_at ON instagram_media;
CREATE TRIGGER trg_instagram_media_updated_at
  BEFORE UPDATE ON instagram_media
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_youtube_uploads_updated_at ON youtube_uploads;
CREATE TRIGGER trg_youtube_uploads_updated_at
  BEFORE UPDATE ON youtube_uploads
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_automation_settings_updated_at ON automation_settings;
CREATE TRIGGER trg_automation_settings_updated_at
  BEFORE UPDATE ON automation_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_scheduled_migrations_updated_at ON scheduled_migrations;
CREATE TRIGGER trg_scheduled_migrations_updated_at
  BEFORE UPDATE ON scheduled_migrations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();`,

  '002_api_credentials': `CREATE TABLE IF NOT EXISTS api_credentials (
  provider TEXT PRIMARY KEY CHECK (provider IN ('instagram', 'youtube')),
  client_id TEXT NOT NULL,
  encrypted_client_secret TEXT NOT NULL,
  redirect_uri TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_api_credentials_updated_at ON api_credentials;
CREATE TRIGGER trg_api_credentials_updated_at
  BEFORE UPDATE ON api_credentials
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();`,
} as const;
