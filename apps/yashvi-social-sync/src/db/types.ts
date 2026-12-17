export type AccountProvider = 'instagram' | 'youtube';
export type AccountStatus = 'connected' | 'expired' | 'revoked' | 'error';

export type MediaStatus =
  | 'detected'
  | 'queued'
  | 'uploading'
  | 'uploaded'
  | 'failed'
  | 'skipped_duplicate'
  | 'media_unavailable';

export type UploadStatus =
  | 'queued'
  | 'uploading'
  | 'published'
  | 'scheduled'
  | 'failed'
  | 'retrying';

export type PrivacyStatus = 'private' | 'unlisted' | 'public';

export type SyncRunType = 'cron' | 'manual' | 'migration' | 'test_connection';
export type SyncRunStatus =
  | 'running'
  | 'success'
  | 'partial'
  | 'failed'
  | 'paused'
  | 'skipped';

export type MigrationStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface ConnectedAccountRow {
  id: number;
  provider: AccountProvider;
  external_account_id: string;
  username: string | null;
  display_name: string | null;
  account_type: string | null;
  avatar_url: string | null;
  scopes: string[];
  encrypted_access_token: string;
  encrypted_refresh_token: string | null;
  token_expires_at: string | null;
  token_issued_at: string | null;
  last_refreshed_at: string | null;
  status: AccountStatus;
  last_error: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface SafeConnectedAccount {
  id: number;
  provider: AccountProvider;
  externalAccountId: string;
  username: string | null;
  displayName: string | null;
  accountType: string | null;
  avatarUrl: string | null;
  scopes: string[];
  tokenExpiresAt: string | null;
  lastRefreshedAt: string | null;
  status: AccountStatus;
  lastError: string | null;
  metadata: Record<string, unknown>;
  updatedAt: string;
}

export interface InstagramMediaRow {
  id: number;
  ig_media_id: string;
  media_type: string;
  media_product_type: string | null;
  caption: string | null;
  permalink: string;
  media_url: string | null;
  thumbnail_url: string | null;
  ig_timestamp: string;
  username: string | null;
  detected_source: 'realtime_sync' | 'historical_import';
  status: MediaStatus;
  failure_reason: string | null;
  raw_payload: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface YoutubeUploadRow {
  id: number;
  instagram_media_id: number;
  ig_media_id: string;
  youtube_video_id: string | null;
  title: string;
  description: string;
  privacy_status: PrivacyStatus;
  publish_at: string | null;
  status: UploadStatus;
  attempt_count: number;
  max_attempts: number;
  next_retry_at: string | null;
  error_message: string | null;
  error_code: string | null;
  source: 'auto_sync' | 'historical_migration' | 'manual';
  uploaded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SyncLogRow {
  id: number;
  run_type: SyncRunType;
  execution_id: string | null;
  status: SyncRunStatus;
  reels_detected: number;
  shorts_published: number;
  duplicates_prevented: number;
  failures_count: number;
  details: Record<string, unknown>;
  error_message: string | null;
  started_at: string;
  completed_at: string | null;
  duration_ms: number | null;
}

export interface AutomationSettingsRow {
  id: number;
  auto_publish_enabled: boolean;
  automation_paused: boolean;
  sync_frequency_minutes: 15 | 30 | 60 | 1440;
  default_youtube_privacy: PrivacyStatus;
  title_template: string;
  description_template: string;
  max_daily_uploads: number;
  retry_failed_uploads: boolean;
  max_retry_attempts: number;
  migration_interval_hours: number;
  migration_batch_size: number;
  failure_webhook_url: string | null;
  notification_email: string | null;
  last_successful_sync_at: string | null;
  next_scheduled_sync_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ScheduledMigrationRow {
  id: number;
  instagram_media_id: number;
  ig_media_id: string;
  scheduled_for: string;
  youtube_privacy: PrivacyStatus;
  custom_title: string | null;
  custom_description: string | null;
  use_youtube_native_schedule: boolean;
  status: MigrationStatus;
  youtube_video_id: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}
