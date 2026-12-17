import fs from 'node:fs';
import path from 'node:path';
import type {
  AccountProvider,
  AccountStatus,
  AutomationSettingsRow,
  ConnectedAccountRow,
  InstagramMediaRow,
  MediaStatus,
  MigrationStatus,
  PrivacyStatus,
  ScheduledMigrationRow,
  SyncLogRow,
  SyncRunStatus,
  SyncRunType,
  UploadStatus,
  YoutubeUploadRow,
} from './types';

export interface LocalApiCredentialRecord {
  provider: AccountProvider;
  client_id: string;
  encrypted_client_secret: string;
  redirect_uri: string | null;
  updated_at: string;
}

export interface LocalStoreData {
  nextId: number;
  accounts: ConnectedAccountRow[];
  settings: AutomationSettingsRow;
  media: InstagramMediaRow[];
  uploads: YoutubeUploadRow[];
  syncLogs: SyncLogRow[];
  migrations: ScheduledMigrationRow[];
  apiCredentials: LocalApiCredentialRecord[];
}

function getLocalStorePath(): string {
  return path.join(process.cwd(), '.yashvi-local-data.json');
}

function defaultSettings(): AutomationSettingsRow {
  const now = new Date().toISOString();
  return {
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
    created_at: now,
    updated_at: now,
  };
}

function emptyStore(): LocalStoreData {
  return {
    nextId: 1,
    accounts: [],
    settings: defaultSettings(),
    media: [],
    uploads: [],
    syncLogs: [],
    migrations: [],
    apiCredentials: [],
  };
}

export function readLocalStore(): LocalStoreData {
  const storePath = getLocalStorePath();
  if (!fs.existsSync(storePath)) {
    return emptyStore();
  }
  try {
    const raw = fs.readFileSync(storePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
    return {
      nextId: typeof parsed.nextId === 'number' ? parsed.nextId : 1,
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      settings: parsed.settings ?? defaultSettings(),
      media: Array.isArray(parsed.media) ? parsed.media : [],
      uploads: Array.isArray(parsed.uploads) ? parsed.uploads : [],
      syncLogs: Array.isArray(parsed.syncLogs) ? parsed.syncLogs : [],
      migrations: Array.isArray(parsed.migrations) ? parsed.migrations : [],
      apiCredentials: Array.isArray(parsed.apiCredentials)
        ? parsed.apiCredentials
        : [],
    };
  } catch {
    return emptyStore();
  }
}

export function writeLocalStore(data: LocalStoreData): void {
  if (process.env.VERCEL || process.env.NETLIFY) {
    throw new Error('Local file storage is disabled in serverless cloud runtimes.');
  }
  const storePath = getLocalStorePath();
  fs.writeFileSync(storePath, JSON.stringify(data, null, 2), 'utf8');
}

export function allocateLocalId(store: LocalStoreData): number {
  const id = store.nextId;
  store.nextId += 1;
  return id;
}

export function clearLocalSyncLockState(): void {
  localSyncLockHeld = false;
}

let localSyncLockHeld = false;

export function tryAcquireLocalSyncLock(): boolean {
  if (localSyncLockHeld) return false;
  localSyncLockHeld = true;
  return true;
}

export function releaseLocalSyncLock(): void {
  localSyncLockHeld = false;
}

export type {
  AccountProvider,
  AccountStatus,
  AutomationSettingsRow,
  ConnectedAccountRow,
  InstagramMediaRow,
  MediaStatus,
  MigrationStatus,
  PrivacyStatus,
  ScheduledMigrationRow,
  SyncLogRow,
  SyncRunStatus,
  SyncRunType,
  UploadStatus,
  YoutubeUploadRow,
};
