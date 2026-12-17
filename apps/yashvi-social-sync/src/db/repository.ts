import {
  isDatabaseConfigured,
  isLocalFallbackEnabled,
  query,
  withTransaction,
} from './index';
import {
  allocateLocalId,
  readLocalStore,
  writeLocalStore,
} from './local-store';
import { decryptSecret, encryptSecret } from '@/lib/crypto';
import type {
  AccountProvider,
  AccountStatus,
  AutomationSettingsRow,
  ConnectedAccountRow,
  InstagramMediaRow,
  MediaStatus,
  MigrationStatus,
  PrivacyStatus,
  SafeConnectedAccount,
  ScheduledMigrationRow,
  SyncLogRow,
  SyncRunStatus,
  SyncRunType,
  UploadStatus,
  YoutubeUploadRow,
} from './types';
import type { InstagramMediaItem } from '@/lib/instagram';

export function toSafeAccount(row: ConnectedAccountRow): SafeConnectedAccount {
  return {
    id: row.id,
    provider: row.provider,
    externalAccountId: row.external_account_id,
    username: row.username,
    displayName: row.display_name,
    accountType: row.account_type,
    avatarUrl: row.avatar_url,
    scopes: row.scopes ?? [],
    tokenExpiresAt: row.token_expires_at,
    lastRefreshedAt: row.last_refreshed_at,
    status: row.status,
    lastError: row.last_error,
    metadata: row.metadata ?? {},
    updatedAt: row.updated_at,
  };
}

export async function getConnectedAccounts(): Promise<SafeConnectedAccount[]> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    return [...store.accounts]
      .sort((a, b) => a.provider.localeCompare(b.provider))
      .map(toSafeAccount);
  }
  const res = await query<ConnectedAccountRow>(
    'SELECT * FROM connected_accounts ORDER BY provider ASC'
  );
  return res.rows.map(toSafeAccount);
}

export async function getAccountWithTokens(provider: AccountProvider): Promise<{
  row: ConnectedAccountRow;
  accessToken: string;
  refreshToken: string | null;
} | null> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const row = store.accounts.find((a) => a.provider === provider);
    if (!row) return null;
    return {
      row,
      accessToken: decryptSecret(row.encrypted_access_token),
      refreshToken: row.encrypted_refresh_token
        ? decryptSecret(row.encrypted_refresh_token)
        : null,
    };
  }

  const res = await query<ConnectedAccountRow>(
    'SELECT * FROM connected_accounts WHERE provider = $1 LIMIT 1',
    [provider]
  );
  const row = res.rows[0];
  if (!row) return null;

  return {
    row,
    accessToken: decryptSecret(row.encrypted_access_token),
    refreshToken: row.encrypted_refresh_token
      ? decryptSecret(row.encrypted_refresh_token)
      : null,
  };
}

export async function upsertConnectedAccount(input: {
  provider: AccountProvider;
  externalAccountId: string;
  username: string | null;
  displayName: string | null;
  accountType: string | null;
  avatarUrl: string | null;
  scopes: string[];
  accessToken: string;
  refreshToken?: string | null;
  tokenExpiresAt: Date | null;
  tokenIssuedAt?: Date | null;
  metadata?: Record<string, unknown>;
}): Promise<SafeConnectedAccount> {
  const encryptedAccess = encryptSecret(input.accessToken);
  const encryptedRefresh = input.refreshToken
    ? encryptSecret(input.refreshToken)
    : null;

  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    const idx = store.accounts.findIndex((a) => a.provider === input.provider);
    const existing = idx >= 0 ? store.accounts[idx] : null;
    const row: ConnectedAccountRow = {
      id: existing?.id ?? allocateLocalId(store),
      provider: input.provider,
      external_account_id: input.externalAccountId,
      username: input.username,
      display_name: input.displayName,
      account_type: input.accountType,
      avatar_url: input.avatarUrl,
      scopes: input.scopes,
      encrypted_access_token: encryptedAccess,
      encrypted_refresh_token:
        encryptedRefresh ?? existing?.encrypted_refresh_token ?? null,
      token_expires_at: input.tokenExpiresAt
        ? input.tokenExpiresAt.toISOString()
        : null,
      token_issued_at:
        input.tokenIssuedAt?.toISOString() ?? existing?.token_issued_at ?? nowIso,
      last_refreshed_at: nowIso,
      status: 'connected',
      last_error: null,
      metadata: input.metadata ?? {},
      created_at: existing?.created_at ?? nowIso,
      updated_at: nowIso,
    };
    if (idx >= 0) {
      store.accounts[idx] = row;
    } else {
      store.accounts.push(row);
    }
    writeLocalStore(store);
    return toSafeAccount(row);
  }

  const res = await query<ConnectedAccountRow>(
    `INSERT INTO connected_accounts (
      provider, external_account_id, username, display_name, account_type,
      avatar_url, scopes, encrypted_access_token, encrypted_refresh_token,
      token_expires_at, token_issued_at, last_refreshed_at, status, last_error, metadata
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9,
      $10, COALESCE($11, NOW()), NOW(), 'connected', NULL, $12::jsonb
    )
    ON CONFLICT (provider) DO UPDATE SET
      external_account_id = EXCLUDED.external_account_id,
      username = EXCLUDED.username,
      display_name = EXCLUDED.display_name,
      account_type = EXCLUDED.account_type,
      avatar_url = EXCLUDED.avatar_url,
      scopes = EXCLUDED.scopes,
      encrypted_access_token = EXCLUDED.encrypted_access_token,
      encrypted_refresh_token = COALESCE(EXCLUDED.encrypted_refresh_token, connected_accounts.encrypted_refresh_token),
      token_expires_at = EXCLUDED.token_expires_at,
      token_issued_at = COALESCE(EXCLUDED.token_issued_at, connected_accounts.token_issued_at),
      last_refreshed_at = NOW(),
      status = 'connected',
      last_error = NULL,
      metadata = EXCLUDED.metadata
    RETURNING *`,
    [
      input.provider,
      input.externalAccountId,
      input.username,
      input.displayName,
      input.accountType,
      input.avatarUrl,
      input.scopes,
      encryptedAccess,
      encryptedRefresh,
      input.tokenExpiresAt ? input.tokenExpiresAt.toISOString() : null,
      input.tokenIssuedAt ? input.tokenIssuedAt.toISOString() : null,
      JSON.stringify(input.metadata ?? {}),
    ]
  );

  return toSafeAccount(res.rows[0]);
}

export async function updateAccountToken(
  provider: AccountProvider,
  accessToken: string,
  expiresAt: Date | null
): Promise<void> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const acc = store.accounts.find((a) => a.provider === provider);
    if (!acc) return;
    const nowIso = new Date().toISOString();
    acc.encrypted_access_token = encryptSecret(accessToken);
    acc.token_expires_at = expiresAt ? expiresAt.toISOString() : null;
    acc.last_refreshed_at = nowIso;
    acc.status = 'connected';
    acc.last_error = null;
    acc.updated_at = nowIso;
    writeLocalStore(store);
    return;
  }

  await query(
    `UPDATE connected_accounts
     SET encrypted_access_token = $2,
         token_expires_at = $3,
         last_refreshed_at = NOW(),
         status = 'connected',
         last_error = NULL
     WHERE provider = $1`,
    [provider, encryptSecret(accessToken), expiresAt ? expiresAt.toISOString() : null]
  );
}

export async function updateAccountStatus(
  provider: AccountProvider,
  status: AccountStatus,
  lastError: string | null
): Promise<void> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const acc = store.accounts.find((a) => a.provider === provider);
    if (!acc) return;
    acc.status = status;
    acc.last_error = lastError;
    acc.updated_at = new Date().toISOString();
    writeLocalStore(store);
    return;
  }

  await query(
    `UPDATE connected_accounts
     SET status = $2, last_error = $3
     WHERE provider = $1`,
    [provider, status, lastError]
  );
}

export async function deleteConnectedAccount(provider: AccountProvider): Promise<void> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    store.accounts = store.accounts.filter((a) => a.provider !== provider);
    writeLocalStore(store);
    return;
  }
  await query('DELETE FROM connected_accounts WHERE provider = $1', [provider]);
}

export async function getAutomationSettings(): Promise<AutomationSettingsRow> {
  if (isLocalFallbackEnabled()) {
    return readLocalStore().settings;
  }
  await query(
    'INSERT INTO automation_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING'
  );
  const res = await query<AutomationSettingsRow>(
    'SELECT * FROM automation_settings WHERE id = 1'
  );
  return res.rows[0];
}

export type AutomationSettingsPatch = Partial<{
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
}>;

export async function updateAutomationSettings(
  patch: AutomationSettingsPatch
): Promise<AutomationSettingsRow> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const cleanPatch = Object.fromEntries(
      Object.entries(patch).filter(([, v]) => v !== undefined)
    ) as AutomationSettingsPatch;
    store.settings = {
      ...store.settings,
      ...cleanPatch,
      updated_at: new Date().toISOString(),
    };
    writeLocalStore(store);
    return store.settings;
  }

  await getAutomationSettings();

  const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
  if (entries.length === 0) {
    return getAutomationSettings();
  }

  const setClauses: string[] = [];
  const values: unknown[] = [];
  entries.forEach(([key, val], idx) => {
    setClauses.push(`${key} = $${idx + 1}`);
    values.push(val);
  });

  const res = await query<AutomationSettingsRow>(
    `UPDATE automation_settings SET ${setClauses.join(', ')} WHERE id = 1 RETURNING *`,
    values
  );
  return res.rows[0];
}

export async function upsertInstagramMedia(
  item: InstagramMediaItem,
  detectedSource: 'realtime_sync' | 'historical_import'
): Promise<{ row: InstagramMediaRow; isNew: boolean }> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    const existing = store.media.find((m) => m.ig_media_id === item.id);
    if (existing) {
      existing.caption = item.caption ?? existing.caption;
      existing.permalink = item.permalink;
      existing.media_url = item.media_url ?? existing.media_url;
      existing.thumbnail_url = item.thumbnail_url ?? existing.thumbnail_url;
      existing.username = item.username ?? existing.username;
      existing.raw_payload = item as unknown as Record<string, unknown>;
      existing.updated_at = nowIso;
      writeLocalStore(store);
      return { row: existing, isNew: false };
    }

    const initialStatus: MediaStatus = item.media_url
      ? 'detected'
      : 'media_unavailable';
    const failureReason = item.media_url
      ? null
      : 'Instagram API omitted media_url (likely licensed/copyrighted Instagram audio or restricted download).';

    const row: InstagramMediaRow = {
      id: allocateLocalId(store),
      ig_media_id: item.id,
      media_type: item.media_type,
      media_product_type: item.media_product_type ?? null,
      caption: item.caption ?? null,
      permalink: item.permalink,
      media_url: item.media_url ?? null,
      thumbnail_url: item.thumbnail_url ?? null,
      ig_timestamp: new Date(item.timestamp).toISOString(),
      username: item.username ?? null,
      detected_source: detectedSource,
      status: initialStatus,
      failure_reason: failureReason,
      raw_payload: item as unknown as Record<string, unknown>,
      created_at: nowIso,
      updated_at: nowIso,
    };
    store.media.push(row);
    writeLocalStore(store);
    return { row, isNew: true };
  }

  return withTransaction(async (client) => {
    const existing = await client.query<InstagramMediaRow>(
      'SELECT * FROM instagram_media WHERE ig_media_id = $1 LIMIT 1',
      [item.id]
    );

    if (existing.rows[0]) {
      const current = existing.rows[0];
      const updated = await client.query<InstagramMediaRow>(
        `UPDATE instagram_media
         SET caption = COALESCE($2, caption),
             permalink = $3,
             media_url = COALESCE($4, media_url),
             thumbnail_url = COALESCE($5, thumbnail_url),
             username = COALESCE($6, username),
             raw_payload = $7::jsonb
         WHERE id = $1
         RETURNING *`,
        [
          current.id,
          item.caption ?? null,
          item.permalink,
          item.media_url ?? null,
          item.thumbnail_url ?? null,
          item.username ?? null,
          JSON.stringify(item),
        ]
      );
      return { row: updated.rows[0], isNew: false };
    }

    const initialStatus: MediaStatus = item.media_url
      ? 'detected'
      : 'media_unavailable';
    const failureReason = item.media_url
      ? null
      : 'Instagram API omitted media_url (likely licensed/copyrighted Instagram audio or restricted download).';

    const inserted = await client.query<InstagramMediaRow>(
      `INSERT INTO instagram_media (
        ig_media_id, media_type, media_product_type, caption, permalink,
        media_url, thumbnail_url, ig_timestamp, username, detected_source,
        status, failure_reason, raw_payload
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9, $10,
        $11, $12, $13::jsonb
      )
      RETURNING *`,
      [
        item.id,
        item.media_type,
        item.media_product_type ?? null,
        item.caption ?? null,
        item.permalink,
        item.media_url ?? null,
        item.thumbnail_url ?? null,
        new Date(item.timestamp).toISOString(),
        item.username ?? null,
        detectedSource,
        initialStatus,
        failureReason,
        JSON.stringify(item),
      ]
    );

    return { row: inserted.rows[0], isNew: true };
  });
}

export async function getInstagramMediaById(
  id: number
): Promise<InstagramMediaRow | null> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    return store.media.find((m) => m.id === id) ?? null;
  }
  const res = await query<InstagramMediaRow>(
    'SELECT * FROM instagram_media WHERE id = $1 LIMIT 1',
    [id]
  );
  return res.rows[0] ?? null;
}

export async function updateInstagramMediaStatus(
  id: number,
  status: MediaStatus,
  failureReason: string | null = null,
  freshMediaUrl?: string | null
): Promise<void> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const row = store.media.find((m) => m.id === id);
    if (!row) return;
    row.status = status;
    row.failure_reason = failureReason;
    if (freshMediaUrl) row.media_url = freshMediaUrl;
    row.updated_at = new Date().toISOString();
    writeLocalStore(store);
    return;
  }

  await query(
    `UPDATE instagram_media
     SET status = $2,
         failure_reason = $3,
         media_url = COALESCE($4, media_url)
     WHERE id = $1`,
    [id, status, failureReason, freshMediaUrl ?? null]
  );
}

export async function getYoutubeUploadStatusByIgMediaId(igMediaId: string): Promise<{
  status: UploadStatus;
  youtube_video_id: string | null;
} | null> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const found = store.uploads.find((u) => u.ig_media_id === igMediaId);
    if (!found) return null;
    return { status: found.status, youtube_video_id: found.youtube_video_id };
  }
  const res = await query<{ status: UploadStatus; youtube_video_id: string | null }>(
    'SELECT status, youtube_video_id FROM youtube_uploads WHERE ig_media_id = $1 LIMIT 1',
    [igMediaId]
  );
  return res.rows[0] ?? null;
}

export async function getDueRetryUploads(limit = 3): Promise<YoutubeUploadRow[]> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const nowMs = Date.now();
    return store.uploads
      .filter(
        (u) =>
          u.status === 'retrying' &&
          (!u.next_retry_at || new Date(u.next_retry_at).getTime() <= nowMs) &&
          u.attempt_count < u.max_attempts
      )
      .sort((a, b) => a.updated_at.localeCompare(b.updated_at))
      .slice(0, limit);
  }
  const res = await query<YoutubeUploadRow>(
    `SELECT u.*
     FROM youtube_uploads u
     JOIN instagram_media m ON m.id = u.instagram_media_id
     WHERE u.status = 'retrying'
       AND (u.next_retry_at IS NULL OR u.next_retry_at <= NOW())
       AND u.attempt_count < u.max_attempts
     ORDER BY u.updated_at ASC
     LIMIT $1`,
    [limit]
  );
  return res.rows;
}

export async function getDueScheduledMigrations(
  batchSize: number
): Promise<ScheduledMigrationRow[]> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const nowMs = Date.now();
    return store.migrations
      .filter(
        (mig) =>
          mig.status === 'pending' &&
          (mig.use_youtube_native_schedule ||
            new Date(mig.scheduled_for).getTime() <= nowMs)
      )
      .sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for))
      .slice(0, batchSize);
  }

  const res = await query<ScheduledMigrationRow>(
    `SELECT * FROM scheduled_migrations
     WHERE status = 'pending'
       AND (
         use_youtube_native_schedule = TRUE
         OR scheduled_for <= NOW()
       )
     ORDER BY scheduled_for ASC
     LIMIT $1`,
    [batchSize]
  );
  return res.rows;
}

/**
 * Database-backed idempotency claim.
 * Returns the claimed upload row if we are allowed to proceed, or null if it already exists / was published.
 */
export async function claimUploadSlot(input: {
  instagramMediaId: number;
  igMediaId: string;
  title: string;
  description: string;
  privacyStatus: PrivacyStatus;
  publishAt: string | null;
  maxAttempts: number;
  source: 'auto_sync' | 'historical_migration' | 'manual';
}): Promise<{ claimed: boolean; uploadRow: YoutubeUploadRow; duplicate: boolean }> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    const existing = store.uploads.find((u) => u.ig_media_id === input.igMediaId);
    if (existing) {
      if (
        existing.status === 'published' ||
        existing.status === 'scheduled' ||
        existing.status === 'uploading' ||
        existing.youtube_video_id
      ) {
        return { claimed: false, uploadRow: existing, duplicate: true };
      }
      if (
        existing.status === 'queued' ||
        (existing.status === 'retrying' &&
          (!existing.next_retry_at ||
            new Date(existing.next_retry_at).getTime() <= Date.now()))
      ) {
        existing.status = 'uploading';
        existing.title = input.title;
        existing.description = input.description;
        existing.privacy_status = input.privacyStatus;
        existing.publish_at = input.publishAt;
        existing.attempt_count += 1;
        existing.updated_at = nowIso;
        writeLocalStore(store);
        return { claimed: true, uploadRow: existing, duplicate: false };
      }
      return { claimed: false, uploadRow: existing, duplicate: false };
    }

    const row: YoutubeUploadRow = {
      id: allocateLocalId(store),
      instagram_media_id: input.instagramMediaId,
      ig_media_id: input.igMediaId,
      youtube_video_id: null,
      title: input.title,
      description: input.description,
      privacy_status: input.privacyStatus,
      publish_at: input.publishAt,
      status: 'uploading',
      attempt_count: 1,
      max_attempts: input.maxAttempts,
      next_retry_at: null,
      error_message: null,
      error_code: null,
      source: input.source,
      uploaded_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    store.uploads.push(row);
    writeLocalStore(store);
    return { claimed: true, uploadRow: row, duplicate: false };
  }

  return withTransaction(async (client) => {
    const existing = await client.query<YoutubeUploadRow>(
      'SELECT * FROM youtube_uploads WHERE ig_media_id = $1 FOR UPDATE',
      [input.igMediaId]
    );

    if (existing.rows[0]) {
      const row = existing.rows[0];
      if (
        row.status === 'published' ||
        row.status === 'scheduled' ||
        row.status === 'uploading' ||
        row.youtube_video_id
      ) {
        return { claimed: false, uploadRow: row, duplicate: true };
      }

      if (
        row.status === 'queued' ||
        (row.status === 'retrying' &&
          (!row.next_retry_at || new Date(row.next_retry_at).getTime() <= Date.now()))
      ) {
        const updated = await client.query<YoutubeUploadRow>(
          `UPDATE youtube_uploads
           SET status = 'uploading',
               title = $2,
               description = $3,
               privacy_status = $4,
               publish_at = $5,
               attempt_count = attempt_count + 1
           WHERE id = $1
           RETURNING *`,
          [
            row.id,
            input.title,
            input.description,
            input.privacyStatus,
            input.publishAt,
          ]
        );
        return { claimed: true, uploadRow: updated.rows[0], duplicate: false };
      }

      return { claimed: false, uploadRow: row, duplicate: false };
    }

    const inserted = await client.query<YoutubeUploadRow>(
      `INSERT INTO youtube_uploads (
        instagram_media_id, ig_media_id, title, description,
        privacy_status, publish_at, status, attempt_count, max_attempts, source
      ) VALUES ($1, $2, $3, $4, $5, $6, 'uploading', 1, $7, $8)
      RETURNING *`,
      [
        input.instagramMediaId,
        input.igMediaId,
        input.title,
        input.description,
        input.privacyStatus,
        input.publishAt,
        input.maxAttempts,
        input.source,
      ]
    );

    return { claimed: true, uploadRow: inserted.rows[0], duplicate: false };
  });
}

export async function ensureQueuedUploadRow(input: {
  instagramMediaId: number;
  igMediaId: string;
  title: string;
  description: string;
  privacyStatus: PrivacyStatus;
  maxAttempts: number;
  source: 'auto_sync' | 'historical_migration' | 'manual';
}): Promise<void> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    if (store.uploads.some((u) => u.ig_media_id === input.igMediaId)) return;
    const nowIso = new Date().toISOString();
    store.uploads.push({
      id: allocateLocalId(store),
      instagram_media_id: input.instagramMediaId,
      ig_media_id: input.igMediaId,
      youtube_video_id: null,
      title: input.title,
      description: input.description,
      privacy_status: input.privacyStatus,
      publish_at: null,
      status: 'queued',
      attempt_count: 0,
      max_attempts: input.maxAttempts,
      next_retry_at: null,
      error_message: null,
      error_code: null,
      source: input.source,
      uploaded_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    });
    writeLocalStore(store);
    return;
  }

  await query(
    `INSERT INTO youtube_uploads (
      instagram_media_id, ig_media_id, title, description,
      privacy_status, status, attempt_count, max_attempts, source
    ) VALUES ($1, $2, $3, $4, $5, 'queued', 0, $6, $7)
    ON CONFLICT (ig_media_id) DO NOTHING`,
    [
      input.instagramMediaId,
      input.igMediaId,
      input.title,
      input.description,
      input.privacyStatus,
      input.maxAttempts,
      input.source,
    ]
  );
}

export async function markUploadSucceeded(input: {
  uploadId: number;
  instagramMediaId: number;
  youtubeVideoId: string;
  status: 'published' | 'scheduled';
  privacyStatus: PrivacyStatus;
  publishAt: string | null;
}): Promise<void> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    const upload = store.uploads.find((u) => u.id === input.uploadId);
    if (upload) {
      upload.youtube_video_id = input.youtubeVideoId;
      upload.status = input.status;
      upload.privacy_status = input.privacyStatus;
      upload.publish_at = input.publishAt;
      upload.error_message = null;
      upload.error_code = null;
      upload.next_retry_at = null;
      upload.uploaded_at = nowIso;
      upload.updated_at = nowIso;
    }
    const media = store.media.find((m) => m.id === input.instagramMediaId);
    if (media) {
      media.status = 'uploaded';
      media.failure_reason = null;
      media.updated_at = nowIso;
    }
    writeLocalStore(store);
    return;
  }

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE youtube_uploads
       SET youtube_video_id = $2,
           status = $3,
           privacy_status = $4,
           publish_at = $5,
           error_message = NULL,
           error_code = NULL,
           next_retry_at = NULL,
           uploaded_at = NOW()
       WHERE id = $1`,
      [
        input.uploadId,
        input.youtubeVideoId,
        input.status,
        input.privacyStatus,
        input.publishAt,
      ]
    );
    await client.query(
      `UPDATE instagram_media
       SET status = 'uploaded', failure_reason = NULL
       WHERE id = $1`,
      [input.instagramMediaId]
    );
  });
}

export async function markUploadFailed(input: {
  uploadId: number;
  instagramMediaId: number;
  status: 'retrying' | 'failed';
  nextRetryAt: Date | null;
  errorMessage: string;
  errorCode?: string;
}): Promise<void> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    const upload = store.uploads.find((u) => u.id === input.uploadId);
    if (upload) {
      upload.status = input.status;
      upload.next_retry_at = input.nextRetryAt
        ? input.nextRetryAt.toISOString()
        : null;
      upload.error_message = input.errorMessage;
      upload.error_code = input.errorCode ?? null;
      upload.updated_at = nowIso;
    }
    const media = store.media.find((m) => m.id === input.instagramMediaId);
    if (media) {
      media.status = 'failed';
      media.failure_reason = input.errorMessage;
      media.updated_at = nowIso;
    }
    writeLocalStore(store);
    return;
  }

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE youtube_uploads
       SET status = $2,
           next_retry_at = $3,
           error_message = $4,
           error_code = $5
       WHERE id = $1`,
      [
        input.uploadId,
        input.status,
        input.nextRetryAt ? input.nextRetryAt.toISOString() : null,
        input.errorMessage,
        input.errorCode ?? null,
      ]
    );
    await client.query(
      `UPDATE instagram_media
       SET status = 'failed', failure_reason = $2
       WHERE id = $1`,
      [input.instagramMediaId, input.errorMessage]
    );
  });
}

export async function retryFailedUpload(igMediaId: string): Promise<void> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const upload = store.uploads.find(
      (u) => u.ig_media_id === igMediaId && u.status === 'failed'
    );
    if (upload) {
      const nowIso = new Date().toISOString();
      upload.status = 'retrying';
      upload.next_retry_at = nowIso;
      upload.max_attempts = Math.max(
        upload.max_attempts,
        upload.attempt_count + 2
      );
      upload.error_message = null;
      upload.updated_at = nowIso;
      writeLocalStore(store);
    }
    return;
  }

  await query(
    `UPDATE youtube_uploads
     SET status = 'retrying',
         next_retry_at = NOW(),
         max_attempts = GREATEST(max_attempts, attempt_count + 2),
         error_message = NULL
     WHERE ig_media_id = $1 AND status = 'failed'`,
    [igMediaId]
  );
}

export async function countUploadsLast24Hours(): Promise<number> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const cutoff = Date.now() - 24 * 60 * 60_000;
    return store.uploads.filter(
      (u) =>
        (u.status === 'published' || u.status === 'scheduled') &&
        u.uploaded_at &&
        new Date(u.uploaded_at).getTime() >= cutoff
    ).length;
  }

  const res = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM youtube_uploads
     WHERE uploaded_at >= NOW() - INTERVAL '24 hours'
       AND status IN ('published', 'scheduled')`
  );
  return Number(res.rows[0]?.count ?? '0');
}

export async function createSyncLog(input: {
  runType: SyncRunType;
  executionId?: string | null;
}): Promise<SyncLogRow> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const row: SyncLogRow = {
      id: allocateLocalId(store),
      run_type: input.runType,
      execution_id: input.executionId ?? null,
      status: 'running',
      reels_detected: 0,
      shorts_published: 0,
      duplicates_prevented: 0,
      failures_count: 0,
      details: {},
      error_message: null,
      started_at: new Date().toISOString(),
      completed_at: null,
      duration_ms: null,
    };
    store.syncLogs.push(row);
    writeLocalStore(store);
    return row;
  }

  const res = await query<SyncLogRow>(
    `INSERT INTO sync_logs (run_type, execution_id, status)
     VALUES ($1, $2, 'running')
     RETURNING *`,
    [input.runType, input.executionId ?? null]
  );
  return res.rows[0];
}

export async function finishSyncLog(input: {
  id: number;
  status: SyncRunStatus;
  reelsDetected: number;
  shortsPublished: number;
  duplicatesPrevented: number;
  failuresCount: number;
  details?: Record<string, unknown>;
  errorMessage?: string | null;
  startedAtMs: number;
}): Promise<SyncLogRow> {
  const durationMs = Math.max(0, Date.now() - input.startedAtMs);

  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const row = store.syncLogs.find((l) => l.id === input.id);
    if (!row) {
      throw new Error(`Sync log ${input.id} not found.`);
    }
    row.status = input.status;
    row.reels_detected = input.reelsDetected;
    row.shorts_published = input.shortsPublished;
    row.duplicates_prevented = input.duplicatesPrevented;
    row.failures_count = input.failuresCount;
    row.details = input.details ?? {};
    row.error_message = input.errorMessage ?? null;
    row.completed_at = new Date().toISOString();
    row.duration_ms = durationMs;
    writeLocalStore(store);
    return row;
  }

  const res = await query<SyncLogRow>(
    `UPDATE sync_logs
     SET status = $2,
         reels_detected = $3,
         shorts_published = $4,
         duplicates_prevented = $5,
         failures_count = $6,
         details = $7::jsonb,
         error_message = $8,
         completed_at = NOW(),
         duration_ms = $9
     WHERE id = $1
     RETURNING *`,
    [
      input.id,
      input.status,
      input.reelsDetected,
      input.shortsPublished,
      input.duplicatesPrevented,
      input.failuresCount,
      JSON.stringify(input.details ?? {}),
      input.errorMessage ?? null,
      durationMs,
    ]
  );
  return res.rows[0];
}

export async function getDashboardSnapshot() {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const recentMedia = [...store.media]
      .sort((a, b) => b.ig_timestamp.localeCompare(a.ig_timestamp))
      .slice(0, 25)
      .map((m) => {
        const u = store.uploads.find((up) => up.instagram_media_id === m.id);
        return {
          ...m,
          youtube_video_id: u?.youtube_video_id ?? null,
          upload_status: u?.status ?? null,
          upload_error: u?.error_message ?? null,
          upload_privacy: u?.privacy_status ?? null,
          publish_at: u?.publish_at ?? null,
          attempt_count: u?.attempt_count ?? null,
        };
      });

    const recentLogs = [...store.syncLogs]
      .sort((a, b) => b.started_at.localeCompare(a.started_at))
      .slice(0, 20);

    return {
      accounts: [...store.accounts]
        .sort((a, b) => a.provider.localeCompare(b.provider))
        .map(toSafeAccount),
      settings: store.settings,
      metrics: {
        totalReelsDetected: store.media.length,
        totalShortsPublished: store.uploads.filter(
          (u) => u.status === 'published' || u.status === 'scheduled'
        ).length,
        failedUploads: store.uploads.filter((u) => u.status === 'failed').length,
        pendingUploads: store.uploads.filter(
          (u) =>
            u.status === 'queued' ||
            u.status === 'uploading' ||
            u.status === 'retrying'
        ).length,
        duplicatesPrevented: store.syncLogs.reduce(
          (sum, log) => sum + (log.duplicates_prevented ?? 0),
          0
        ),
        unavailableMedia: store.media.filter(
          (m) => m.status === 'media_unavailable'
        ).length,
        pendingMigrations: store.migrations.filter(
          (m) => m.status === 'pending'
        ).length,
        completedMigrations: store.migrations.filter(
          (m) => m.status === 'completed'
        ).length,
        failedMigrations: store.migrations.filter((m) => m.status === 'failed')
          .length,
      },
      recentMedia,
      recentLogs,
    };
  }

  const [accounts, settings, countsRes, recentMediaRes, recentLogsRes, migrationCountsRes] =
    await Promise.all([
      getConnectedAccounts(),
      getAutomationSettings(),
      query<{
        total_reels: string;
        total_published: string;
        failed_uploads: string;
        pending_uploads: string;
        duplicates_prevented: string;
        unavailable_media: string;
      }>(`
        SELECT
          (SELECT COUNT(*)::text FROM instagram_media) AS total_reels,
          (SELECT COUNT(*)::text FROM youtube_uploads WHERE status IN ('published', 'scheduled')) AS total_published,
          (SELECT COUNT(*)::text FROM youtube_uploads WHERE status = 'failed') AS failed_uploads,
          (SELECT COUNT(*)::text FROM youtube_uploads WHERE status IN ('queued', 'uploading', 'retrying')) AS pending_uploads,
          COALESCE((SELECT SUM(duplicates_prevented)::text FROM sync_logs), '0') AS duplicates_prevented,
          (SELECT COUNT(*)::text FROM instagram_media WHERE status = 'media_unavailable') AS unavailable_media
      `),
      query<
        InstagramMediaRow & {
          youtube_video_id: string | null;
          upload_status: UploadStatus | null;
          upload_error: string | null;
          upload_privacy: PrivacyStatus | null;
          publish_at: string | null;
          attempt_count: number | null;
        }
      >(`
        SELECT
          m.*,
          u.youtube_video_id,
          u.status AS upload_status,
          u.error_message AS upload_error,
          u.privacy_status AS upload_privacy,
          u.publish_at,
          u.attempt_count
        FROM instagram_media m
        LEFT JOIN youtube_uploads u ON u.instagram_media_id = m.id
        ORDER BY m.ig_timestamp DESC
        LIMIT 25
      `),
      query<SyncLogRow>(
        'SELECT * FROM sync_logs ORDER BY started_at DESC LIMIT 20'
      ),
      query<{ pending: string; completed: string; failed: string }>(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'pending')::text AS pending,
          COUNT(*) FILTER (WHERE status = 'completed')::text AS completed,
          COUNT(*) FILTER (WHERE status = 'failed')::text AS failed
        FROM scheduled_migrations
      `),
    ]);

  const counts = countsRes.rows[0];
  const migCounts = migrationCountsRes.rows[0];

  return {
    accounts,
    settings,
    metrics: {
      totalReelsDetected: Number(counts?.total_reels ?? '0'),
      totalShortsPublished: Number(counts?.total_published ?? '0'),
      failedUploads: Number(counts?.failed_uploads ?? '0'),
      pendingUploads: Number(counts?.pending_uploads ?? '0'),
      duplicatesPrevented: Number(counts?.duplicates_prevented ?? '0'),
      unavailableMedia: Number(counts?.unavailable_media ?? '0'),
      pendingMigrations: Number(migCounts?.pending ?? '0'),
      completedMigrations: Number(migCounts?.completed ?? '0'),
      failedMigrations: Number(migCounts?.failed ?? '0'),
    },
    recentMedia: recentMediaRes.rows,
    recentLogs: recentLogsRes.rows,
  };
}

export async function getMigrationQueue() {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    return [...store.migrations]
      .map((sm) => {
        const m = store.media.find((item) => item.id === sm.instagram_media_id);
        if (!m) return null;
        return {
          ...sm,
          caption: m.caption,
          permalink: m.permalink,
          thumbnail_url: m.thumbnail_url,
          ig_timestamp: m.ig_timestamp,
          media_status: m.status,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort((a, b) => {
        const rank = (s: MigrationStatus) =>
          s === 'processing' ? 0 : s === 'pending' ? 1 : 2;
        const diff = rank(a.status) - rank(b.status);
        return diff !== 0 ? diff : a.scheduled_for.localeCompare(b.scheduled_for);
      })
      .slice(0, 200);
  }

  const res = await query<
    ScheduledMigrationRow & {
      caption: string | null;
      permalink: string;
      thumbnail_url: string | null;
      ig_timestamp: string;
      media_status: MediaStatus;
    }
  >(`
    SELECT
      sm.*,
      m.caption,
      m.permalink,
      m.thumbnail_url,
      m.ig_timestamp,
      m.status AS media_status
    FROM scheduled_migrations sm
    JOIN instagram_media m ON m.id = sm.instagram_media_id
    ORDER BY
      CASE sm.status WHEN 'processing' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END,
      sm.scheduled_for ASC
    LIMIT 200
  `);
  return res.rows;
}

export async function queueHistoricalMigrations(input: {
  igMediaIds: string[];
  startMs: number;
  intervalHours: number;
  privacy: PrivacyStatus;
  useNativeSchedule: boolean;
}): Promise<{
  queued: number;
  skippedDuplicate: number;
  skippedUnavailable: number;
}> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    let queued = 0;
    let skippedDuplicate = 0;
    let skippedUnavailable = 0;
    const idSet = new Set(input.igMediaIds);

    const mediaRows = store.media
      .filter((m) => idSet.has(m.ig_media_id))
      .sort((a, b) => a.ig_timestamp.localeCompare(b.ig_timestamp));

    for (const media of mediaRows) {
      if (!media.media_url || media.status === 'media_unavailable') {
        skippedUnavailable += 1;
        continue;
      }

      const existingUpload = store.uploads.find(
        (u) => u.ig_media_id === media.ig_media_id
      );
      if (
        existingUpload &&
        (existingUpload.status === 'published' ||
          existingUpload.status === 'scheduled' ||
          existingUpload.status === 'uploading')
      ) {
        skippedDuplicate += 1;
        continue;
      }

      const scheduledFor = new Date(
        input.startMs + queued * input.intervalHours * 60 * 60_000
      ).toISOString();

      const existingMig = store.migrations.find(
        (sm) => sm.ig_media_id === media.ig_media_id
      );
      if (existingMig) {
        if (existingMig.status === 'cancelled' || existingMig.status === 'failed') {
          existingMig.scheduled_for = scheduledFor;
          existingMig.youtube_privacy = input.privacy;
          existingMig.use_youtube_native_schedule = input.useNativeSchedule;
          existingMig.status = 'pending';
          existingMig.error_message = null;
          existingMig.updated_at = nowIso;
          queued += 1;
          if (media.status === 'detected') media.status = 'queued';
        } else {
          skippedDuplicate += 1;
        }
      } else {
        store.migrations.push({
          id: allocateLocalId(store),
          instagram_media_id: media.id,
          ig_media_id: media.ig_media_id,
          scheduled_for: scheduledFor,
          youtube_privacy: input.privacy,
          custom_title: null,
          custom_description: null,
          use_youtube_native_schedule: input.useNativeSchedule,
          status: 'pending',
          youtube_video_id: null,
          error_message: null,
          created_at: nowIso,
          updated_at: nowIso,
        });
        queued += 1;
        if (media.status === 'detected') media.status = 'queued';
      }
    }

    writeLocalStore(store);
    return { queued, skippedDuplicate, skippedUnavailable };
  }

  return withTransaction(async (client) => {
    let queued = 0;
    let skippedDuplicate = 0;
    let skippedUnavailable = 0;

    const mediaRows = await client.query<InstagramMediaRow>(
      `SELECT * FROM instagram_media
       WHERE ig_media_id = ANY($1::text[])
       ORDER BY ig_timestamp ASC`,
      [input.igMediaIds]
    );

    for (const media of mediaRows.rows) {
      if (!media.media_url || media.status === 'media_unavailable') {
        skippedUnavailable += 1;
        continue;
      }

      const existingUpload = await client.query<YoutubeUploadRow>(
        'SELECT status FROM youtube_uploads WHERE ig_media_id = $1 LIMIT 1',
        [media.ig_media_id]
      );
      if (
        existingUpload.rows[0] &&
        (existingUpload.rows[0].status === 'published' ||
          existingUpload.rows[0].status === 'scheduled' ||
          existingUpload.rows[0].status === 'uploading')
      ) {
        skippedDuplicate += 1;
        continue;
      }

      const scheduledFor = new Date(
        input.startMs + queued * input.intervalHours * 60 * 60_000
      ).toISOString();

      const res = await client.query(
        `INSERT INTO scheduled_migrations (
          instagram_media_id, ig_media_id, scheduled_for,
          youtube_privacy, use_youtube_native_schedule, status
        ) VALUES ($1, $2, $3, $4, $5, 'pending')
        ON CONFLICT (ig_media_id) DO UPDATE SET
          scheduled_for = EXCLUDED.scheduled_for,
          youtube_privacy = EXCLUDED.youtube_privacy,
          use_youtube_native_schedule = EXCLUDED.use_youtube_native_schedule,
          status = CASE
            WHEN scheduled_migrations.status IN ('cancelled', 'failed') THEN 'pending'
            ELSE scheduled_migrations.status
          END,
          error_message = NULL
        WHERE scheduled_migrations.status IN ('cancelled', 'failed')
        RETURNING id`,
        [
          media.id,
          media.ig_media_id,
          scheduledFor,
          input.privacy,
          input.useNativeSchedule,
        ]
      );

      if (res.rowCount && res.rowCount > 0) {
        queued += 1;
        await client.query(
          `UPDATE instagram_media SET status = 'queued' WHERE id = $1 AND status = 'detected'`,
          [media.id]
        );
      } else {
        skippedDuplicate += 1;
      }
    }

    return { queued, skippedDuplicate, skippedUnavailable };
  });
}

export async function cancelScheduledMigration(id: number): Promise<void> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const row = store.migrations.find(
      (sm) => sm.id === id && sm.status === 'pending'
    );
    if (row) {
      row.status = 'cancelled';
      row.updated_at = new Date().toISOString();
      writeLocalStore(store);
    }
    return;
  }

  await query(
    `UPDATE scheduled_migrations
     SET status = 'cancelled'
     WHERE id = $1 AND status = 'pending'`,
    [id]
  );
}

export async function updateMigrationStatus(
  id: number,
  status: MigrationStatus,
  youtubeVideoId?: string | null,
  errorMessage?: string | null
): Promise<void> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const row = store.migrations.find((m) => m.id === id);
    if (!row) return;
    row.status = status;
    if (youtubeVideoId !== undefined && youtubeVideoId !== null) {
      row.youtube_video_id = youtubeVideoId;
    }
    row.error_message = errorMessage ?? null;
    row.updated_at = new Date().toISOString();
    writeLocalStore(store);
    return;
  }

  await query(
    `UPDATE scheduled_migrations
     SET status = $2,
         youtube_video_id = COALESCE($3, youtube_video_id),
         error_message = $4
     WHERE id = $1`,
    [id, status, youtubeVideoId ?? null, errorMessage ?? null]
  );
}

export interface ApiCredentialRow {
  provider: AccountProvider;
  client_id: string;
  encrypted_client_secret: string;
  redirect_uri: string | null;
  updated_at: string;
}

export async function getApiCredential(provider: AccountProvider): Promise<{
  clientId: string;
  clientSecret: string;
  redirectUri: string | null;
} | null> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const row = store.apiCredentials.find((c) => c.provider === provider);
    if (!row) return null;
    return {
      clientId: row.client_id,
      clientSecret: decryptSecret(row.encrypted_client_secret),
      redirectUri: row.redirect_uri,
    };
  }

  const res = await query<ApiCredentialRow>(
    'SELECT * FROM api_credentials WHERE provider = $1 LIMIT 1',
    [provider]
  );
  const row = res.rows[0];
  if (!row) return null;

  return {
    clientId: row.client_id,
    clientSecret: decryptSecret(row.encrypted_client_secret),
    redirectUri: row.redirect_uri,
  };
}

export async function getSafeApiCredentials(): Promise<
  Array<{
    provider: AccountProvider;
    clientId: string;
    hasSecret: boolean;
    redirectUri: string | null;
    updatedAt: string;
  }>
> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    return [...store.apiCredentials]
      .sort((a, b) => a.provider.localeCompare(b.provider))
      .map((row) => ({
        provider: row.provider,
        clientId: row.client_id,
        hasSecret: true,
        redirectUri: row.redirect_uri,
        updatedAt: row.updated_at,
      }));
  }

  const res = await query<ApiCredentialRow>(
    'SELECT provider, client_id, redirect_uri, updated_at FROM api_credentials ORDER BY provider ASC'
  );
  return res.rows.map((row) => ({
    provider: row.provider,
    clientId: row.client_id,
    hasSecret: true,
    redirectUri: row.redirect_uri,
    updatedAt: row.updated_at,
  }));
}

export async function upsertApiCredential(input: {
  provider: AccountProvider;
  clientId: string;
  clientSecret?: string | null;
  redirectUri?: string | null;
}): Promise<void> {
  const cleanClientId = input.clientId.trim();
  const cleanSecret = input.clientSecret?.trim() ?? '';
  const cleanRedirect = input.redirectUri?.trim() || null;

  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    const existing = store.apiCredentials.find(
      (c) => c.provider === input.provider
    );
    const encrypted = cleanSecret
      ? encryptSecret(cleanSecret)
      : existing?.encrypted_client_secret;
    if (!encrypted) {
      throw new Error('Client/App Secret is required.');
    }
    const nowIso = new Date().toISOString();
    if (existing) {
      existing.client_id = cleanClientId;
      existing.encrypted_client_secret = encrypted;
      existing.redirect_uri = cleanRedirect;
      existing.updated_at = nowIso;
    } else {
      store.apiCredentials.push({
        provider: input.provider,
        client_id: cleanClientId,
        encrypted_client_secret: encrypted,
        redirect_uri: cleanRedirect,
        updated_at: nowIso,
      });
    }
    writeLocalStore(store);
    return;
  }

  let encrypted = cleanSecret ? encryptSecret(cleanSecret) : '';
  if (!encrypted) {
    const existing = await query<ApiCredentialRow>(
      'SELECT encrypted_client_secret FROM api_credentials WHERE provider = $1 LIMIT 1',
      [input.provider]
    );
    encrypted = existing.rows[0]?.encrypted_client_secret ?? '';
  }
  if (!encrypted) {
    throw new Error('Client/App Secret is required.');
  }

  await query(
    `INSERT INTO api_credentials (provider, client_id, encrypted_client_secret, redirect_uri)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (provider) DO UPDATE SET
       client_id = EXCLUDED.client_id,
       encrypted_client_secret = EXCLUDED.encrypted_client_secret,
       redirect_uri = EXCLUDED.redirect_uri`,
    [input.provider, cleanClientId, encrypted, cleanRedirect]
  );
}

export async function deleteApiCredential(
  provider: AccountProvider
): Promise<void> {
  if (isLocalFallbackEnabled()) {
    const store = readLocalStore();
    store.apiCredentials = store.apiCredentials.filter(
      (c) => c.provider !== provider
    );
    writeLocalStore(store);
    return;
  }

  await query('DELETE FROM api_credentials WHERE provider = $1', [provider]);
}

/**
 * After connecting a real PostgreSQL database via UI, copy any locally stored
 * API credentials and connected accounts into PostgreSQL.
 */
export async function syncLocalStoreIntoPostgres(): Promise<{
  credentialsMigrated: number;
  accountsMigrated: number;
}> {
  if (!isDatabaseConfigured()) {
    return { credentialsMigrated: 0, accountsMigrated: 0 };
  }
  const store = readLocalStore();
  let credentialsMigrated = 0;
  let accountsMigrated = 0;

  for (const cred of store.apiCredentials) {
    await query(
      `INSERT INTO api_credentials (provider, client_id, encrypted_client_secret, redirect_uri)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (provider) DO UPDATE SET
         client_id = EXCLUDED.client_id,
         encrypted_client_secret = EXCLUDED.encrypted_client_secret,
         redirect_uri = EXCLUDED.redirect_uri`,
      [
        cred.provider,
        cred.client_id,
        cred.encrypted_client_secret,
        cred.redirect_uri,
      ]
    );
    credentialsMigrated += 1;
  }

  for (const acc of store.accounts) {
    await query(
      `INSERT INTO connected_accounts (
        provider, external_account_id, username, display_name, account_type,
        avatar_url, scopes, encrypted_access_token, encrypted_refresh_token,
        token_expires_at, token_issued_at, last_refreshed_at, status, last_error, metadata
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9,
        $10, $11, $12, $13, $14, $15::jsonb
      )
      ON CONFLICT (provider) DO UPDATE SET
        external_account_id = EXCLUDED.external_account_id,
        username = EXCLUDED.username,
        display_name = EXCLUDED.display_name,
        account_type = EXCLUDED.account_type,
        avatar_url = EXCLUDED.avatar_url,
        scopes = EXCLUDED.scopes,
        encrypted_access_token = EXCLUDED.encrypted_access_token,
        encrypted_refresh_token = COALESCE(EXCLUDED.encrypted_refresh_token, connected_accounts.encrypted_refresh_token),
        token_expires_at = EXCLUDED.token_expires_at,
        status = EXCLUDED.status,
        last_error = EXCLUDED.last_error,
        metadata = EXCLUDED.metadata`,
      [
        acc.provider,
        acc.external_account_id,
        acc.username,
        acc.display_name,
        acc.account_type,
        acc.avatar_url,
        acc.scopes,
        acc.encrypted_access_token,
        acc.encrypted_refresh_token,
        acc.token_expires_at,
        acc.token_issued_at,
        acc.last_refreshed_at,
        acc.status,
        acc.last_error,
        JSON.stringify(acc.metadata ?? {}),
      ]
    );
    accountsMigrated += 1;
  }

  return { credentialsMigrated, accountsMigrated };
}
