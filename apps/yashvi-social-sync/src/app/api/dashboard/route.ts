import { NextResponse } from 'next/server';
import {
  ensureSchema,
  isDatabaseConfigured,
  isLocalFallbackEnabled,
  isStorageReady,
} from '@/db';
import { getDashboardSnapshot, getSafeApiCredentials } from '@/db/repository';
import type { AutomationSettingsRow } from '@/db/types';
import { getAppBaseUrl } from '@/lib/formatting';
import { sanitizeErrorMessage } from '@/lib/http';
import { isInstagramConfigured } from '@/lib/instagram';
import { getAuthenticatedSession } from '@/lib/password';
import { isYouTubeConfigured } from '@/lib/youtube';

const FALLBACK_SETTINGS: AutomationSettingsRow = {
  id: 1,
  auto_publish_enabled: false,
  automation_paused: false,
  sync_frequency_minutes: 15,
  default_youtube_privacy: 'private',
  title_template: '{caption_line} #Shorts',
  description_template:
    '{caption}\n\nOriginal Instagram Reel: {permalink}\n#Shorts',
  max_daily_uploads: 5,
  retry_failed_uploads: true,
  max_retry_attempts: 3,
  migration_interval_hours: 24,
  migration_batch_size: 1,
  failure_webhook_url: null,
  notification_email: null,
  last_successful_sync_at: null,
  next_scheduled_sync_at: null,
  created_at: new Date(0).toISOString(),
  updated_at: new Date(0).toISOString(),
};

export async function GET(request: Request) {
  void request.url;
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [instagramAppConfigured, youtubeAppConfigured] = await Promise.all([
    isInstagramConfigured(),
    isYouTubeConfigured(),
  ]);

  const baseConfigStatus = {
    databaseConfigured: isDatabaseConfigured(),
    localFallbackActive: isLocalFallbackEnabled(),
    instagramAppConfigured,
    youtubeAppConfigured,
    encryptionConfigured: Boolean(process.env.ENCRYPTION_KEY?.trim()),
    cronSecretConfigured: Boolean(process.env.CRON_SECRET?.trim()),
    appUrl: getAppBaseUrl(),
  };

  if (!isStorageReady()) {
    return NextResponse.json({
      databaseConfigured: false,
      localFallbackActive: false,
      accounts: [],
      settings: FALLBACK_SETTINGS,
      metrics: {
        totalReelsDetected: 0,
        totalShortsPublished: 0,
        failedUploads: 0,
        pendingUploads: 0,
        duplicatesPrevented: 0,
        unavailableMedia: 0,
        pendingMigrations: 0,
        completedMigrations: 0,
        failedMigrations: 0,
      },
      recentMedia: [],
      recentLogs: [],
      apiCredentials: [],
      configStatus: baseConfigStatus,
    });
  }

  try {
    await ensureSchema();
    const [snapshot, apiCredentials] = await Promise.all([
      getDashboardSnapshot(),
      getSafeApiCredentials(),
    ]);

    return NextResponse.json({
      databaseConfigured: isDatabaseConfigured(),
      localFallbackActive: isLocalFallbackEnabled(),
      ...snapshot,
      apiCredentials,
      configStatus: baseConfigStatus,
    });
  } catch (error) {
    console.error('Dashboard snapshot error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error) },
      { status: 500 }
    );
  }
}
