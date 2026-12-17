import type { PoolClient } from 'pg';
import { ensureSchema, getPool, isLocalFallbackEnabled } from '@/db';
import {
  releaseLocalSyncLock,
  tryAcquireLocalSyncLock,
} from '@/db/local-store';
import {
  claimUploadSlot,
  countUploadsLast24Hours,
  createSyncLog,
  finishSyncLog,
  getAccountWithTokens,
  getAutomationSettings,
  getDueRetryUploads,
  getDueScheduledMigrations,
  getInstagramMediaById,
  getYoutubeUploadStatusByIgMediaId,
  markUploadFailed,
  markUploadSucceeded,
  updateAccountStatus,
  updateAccountToken,
  updateAutomationSettings,
  updateInstagramMediaStatus,
  updateMigrationStatus,
  upsertInstagramMedia,
} from '@/db/repository';
import type {
  AutomationSettingsRow,
  InstagramMediaRow,
  PrivacyStatus,
  SyncRunType,
} from '@/db/types';
import {
  computeNextRetryAt,
  computeNextScheduledSync,
  formatShortsMetadata,
} from './formatting';
import { HttpRequestError, sanitizeErrorMessage } from './http';
import {
  fetchInstagramMediaPage,
  fetchInstagramProfile,
  fetchSingleInstagramMedia,
  isInstagramReel,
  refreshInstagramLongLivedToken,
} from './instagram';
import {
  downloadAndValidateReelVideo,
  fetchYouTubeChannelIdentity,
  refreshGoogleAccessToken,
  uploadVideoToYouTubeResumable,
} from './youtube';

const SYNC_LOCK_ID = 99104521;

export interface SyncExecutionSummary {
  status: 'success' | 'partial' | 'failed' | 'paused' | 'skipped';
  reelsDetected: number;
  shortsPublished: number;
  duplicatesPrevented: number;
  failuresCount: number;
  dailyUploadsUsed: number;
  dailyUploadLimit: number;
  autoPublishEnabled: boolean;
  notes: string[];
  errorMessage?: string;
}

async function sendFailureNotification(
  settings: AutomationSettingsRow,
  summary: SyncExecutionSummary,
  runType: SyncRunType
): Promise<void> {
  const webhookUrl = settings.failure_webhook_url?.trim();
  if (!webhookUrl) return;

  try {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        app: 'Yashvi Social Sync',
        event: 'sync_failure',
        runType,
        status: summary.status,
        failuresCount: summary.failuresCount,
        shortsPublished: summary.shortsPublished,
        errorMessage: summary.errorMessage ?? summary.notes.slice(0, 3).join(' | '),
        timestamp: new Date().toISOString(),
      }),
    });
  } catch {
    // Notification delivery failure must never crash the sync engine
  }
}

export async function ensureFreshInstagramToken(): Promise<string> {
  const account = await getAccountWithTokens('instagram');
  if (!account) {
    throw new Error('Instagram account is not connected.');
  }

  const expiresAtMs = account.row.token_expires_at
    ? new Date(account.row.token_expires_at).getTime()
    : null;
  const issuedAtMs = account.row.last_refreshed_at
    ? new Date(account.row.last_refreshed_at).getTime()
    : account.row.token_issued_at
      ? new Date(account.row.token_issued_at).getTime()
      : null;

  const now = Date.now();
  if (expiresAtMs && expiresAtMs <= now) {
    await updateAccountStatus(
      'instagram',
      'expired',
      'Instagram long-lived token expired. Reconnect Instagram in the dashboard.'
    );
    throw new Error('Instagram access token has expired. Please reconnect Instagram.');
  }

  // Meta rule: token must be at least 24 hours old before ig_refresh_token succeeds
  const twentyFourHoursMs = 24 * 60 * 60 * 1000;
  const twentyDaysMs = 20 * 24 * 60 * 60 * 1000;
  const isOlderThan24h = issuedAtMs ? now - issuedAtMs >= twentyFourHoursMs : false;
  const expiresSoon = expiresAtMs ? expiresAtMs - now <= twentyDaysMs : false;

  if (isOlderThan24h && expiresSoon) {
    try {
      const refreshed = await refreshInstagramLongLivedToken(account.accessToken);
      const nextExpiry = new Date(now + refreshed.expiresInSeconds * 1000);
      await updateAccountToken('instagram', refreshed.accessToken, nextExpiry);
      return refreshed.accessToken;
    } catch (error) {
      const msg = sanitizeErrorMessage(error);
      await updateAccountStatus('instagram', 'error', msg);
      throw new Error(`Instagram token refresh failed: ${msg}`);
    }
  }

  return account.accessToken;
}

export async function ensureFreshYouTubeToken(): Promise<string> {
  const account = await getAccountWithTokens('youtube');
  if (!account) {
    throw new Error('YouTube channel is not connected.');
  }

  const expiresAtMs = account.row.token_expires_at
    ? new Date(account.row.token_expires_at).getTime()
    : 0;
  const needsRefresh = !expiresAtMs || expiresAtMs <= Date.now() + 5 * 60_000;

  if (!needsRefresh) {
    return account.accessToken;
  }

  if (!account.refreshToken) {
    await updateAccountStatus(
      'youtube',
      'expired',
      'YouTube access token expired and no refresh_token was saved. Reconnect YouTube with consent.'
    );
    throw new Error(
      'YouTube access token expired and no refresh token is available. Reconnect YouTube.'
    );
  }

  try {
    const refreshed = await refreshGoogleAccessToken(account.refreshToken);
    const nextExpiry = new Date(Date.now() + refreshed.expiresInSeconds * 1000);
    await updateAccountToken('youtube', refreshed.accessToken, nextExpiry);
    return refreshed.accessToken;
  } catch (error) {
    const msg = sanitizeErrorMessage(error);
    await updateAccountStatus('youtube', 'expired', msg);
    throw new Error(`YouTube token refresh failed: ${msg}`);
  }
}

export async function testAccountConnections(): Promise<{
  instagram: { ok: boolean; detail: string };
  youtube: { ok: boolean; detail: string };
}> {
  await ensureSchema();

  let igResult = { ok: false, detail: 'Not connected' };
  try {
    const token = await ensureFreshInstagramToken();
    const profile = await fetchInstagramProfile(token);
    await updateAccountStatus('instagram', 'connected', null);
    igResult = {
      ok: true,
      detail: `Connected as @${profile.username} (${profile.accountType ?? 'Creator'})`,
    };
  } catch (error) {
    const msg = sanitizeErrorMessage(error);
    igResult = { ok: false, detail: msg };
  }

  let ytResult = { ok: false, detail: 'Not connected' };
  try {
    const token = await ensureFreshYouTubeToken();
    const channel = await fetchYouTubeChannelIdentity(token);
    await updateAccountStatus('youtube', 'connected', null);
    ytResult = {
      ok: true,
      detail: `Connected to ${channel.title} (${channel.channelId})`,
    };
  } catch (error) {
    const msg = sanitizeErrorMessage(error);
    ytResult = { ok: false, detail: msg };
  }

  return { instagram: igResult, youtube: ytResult };
}

async function resolvePlayableMediaUrl(
  media: InstagramMediaRow,
  igAccessToken: string
): Promise<{ mediaUrl: string | null; reason: string | null }> {
  if (media.media_url && media.media_url.trim().length > 0) {
    return { mediaUrl: media.media_url, reason: null };
  }

  // Try refreshing media node from Graph API in case URL appeared or updated
  try {
    const fresh = await fetchSingleInstagramMedia(igAccessToken, media.ig_media_id);
    if (fresh.media_url && fresh.media_url.trim().length > 0) {
      await updateInstagramMediaStatus(media.id, media.status, null, fresh.media_url);
      return { mediaUrl: fresh.media_url, reason: null };
    }
  } catch {
    // Fall through to unavailable explanation
  }

  const reason =
    'Instagram Graph API omitted media_url for this Reel (licensed/copyrighted Instagram audio or restricted download).';
  await updateInstagramMediaStatus(media.id, 'media_unavailable', reason);
  return { mediaUrl: null, reason };
}

async function processSingleReelUpload(params: {
  media: InstagramMediaRow;
  igAccessToken: string;
  ytAccessToken: string;
  settings: AutomationSettingsRow;
  privacyStatus: PrivacyStatus;
  publishAt: string | null;
  source: 'auto_sync' | 'historical_migration' | 'manual';
  customTitle?: string | null;
  customDescription?: string | null;
}): Promise<{
  outcome: 'uploaded' | 'duplicate' | 'unavailable' | 'failed';
  youtubeVideoId?: string;
  errorMessage?: string;
}> {
  const { media, igAccessToken, ytAccessToken, settings } = params;

  const playable = await resolvePlayableMediaUrl(media, igAccessToken);
  if (!playable.mediaUrl) {
    return { outcome: 'unavailable', errorMessage: playable.reason ?? undefined };
  }

  const formatted = formatShortsMetadata(media, settings, {
    customTitle: params.customTitle,
    customDescription: params.customDescription,
  });

  const claim = await claimUploadSlot({
    instagramMediaId: media.id,
    igMediaId: media.ig_media_id,
    title: formatted.title,
    description: formatted.description,
    privacyStatus: params.privacyStatus,
    publishAt: params.publishAt,
    maxAttempts: settings.max_retry_attempts,
    source: params.source,
  });

  if (!claim.claimed) {
    return { outcome: claim.duplicate ? 'duplicate' : 'failed' };
  }

  try {
    await updateInstagramMediaStatus(media.id, 'uploading', null);

    let video;
    try {
      video = await downloadAndValidateReelVideo(playable.mediaUrl);
    } catch (downloadErr) {
      // Signed Instagram CDN media_url can expire; re-fetch a fresh URL once if 403/410
      if (
        downloadErr instanceof HttpRequestError &&
        (downloadErr.status === 403 || downloadErr.status === 410)
      ) {
        const refreshedItem = await fetchSingleInstagramMedia(
          igAccessToken,
          media.ig_media_id
        );
        if (!refreshedItem.media_url) {
          throw new Error(
            'Instagram media_url expired and Graph API no longer returns a playable URL.'
          );
        }
        await updateInstagramMediaStatus(
          media.id,
          'uploading',
          null,
          refreshedItem.media_url
        );
        video = await downloadAndValidateReelVideo(refreshedItem.media_url);
      } else {
        throw downloadErr;
      }
    }

    const result = await uploadVideoToYouTubeResumable({
      accessToken: ytAccessToken,
      videoBuffer: video.buffer,
      contentType: video.contentType,
      title: formatted.title,
      description: formatted.description,
      privacyStatus: params.privacyStatus,
      publishAt: params.publishAt,
    });

    await markUploadSucceeded({
      uploadId: claim.uploadRow.id,
      instagramMediaId: media.id,
      youtubeVideoId: result.youtubeVideoId,
      status: result.status,
      privacyStatus: result.effectivePrivacy,
      publishAt: result.effectivePublishAt,
    });

    return { outcome: 'uploaded', youtubeVideoId: result.youtubeVideoId };
  } catch (error) {
    const message = sanitizeErrorMessage(error);
    const errorCode =
      error instanceof HttpRequestError ? error.code : undefined;
    const canRetry =
      settings.retry_failed_uploads &&
      claim.uploadRow.attempt_count < claim.uploadRow.max_attempts &&
      errorCode !== 'quotaExceeded' &&
      errorCode !== 'uploadLimitExceeded';

    await markUploadFailed({
      uploadId: claim.uploadRow.id,
      instagramMediaId: media.id,
      status: canRetry ? 'retrying' : 'failed',
      nextRetryAt: canRetry
        ? computeNextRetryAt(claim.uploadRow.attempt_count)
        : null,
      errorMessage: message,
      errorCode,
    });

    return { outcome: 'failed', errorMessage: message };
  }
}

export async function runSyncCycle(options: {
  runType: SyncRunType;
  executionId?: string | null;
  bypassPause?: boolean;
}): Promise<SyncExecutionSummary> {
  await ensureSchema();
  const startedAtMs = Date.now();
  const localMode = isLocalFallbackEnabled();
  let lockClient: PoolClient | null = null;
  let lockAcquired = false;

  if (localMode) {
    lockAcquired = tryAcquireLocalSyncLock();
  } else {
    const pool = getPool();
    lockClient = await pool.connect();
  }

  try {
    if (!localMode && lockClient) {
      const lockRes = await lockClient.query<{ acquired: boolean }>(
        'SELECT pg_try_advisory_lock($1) AS acquired',
        [SYNC_LOCK_ID]
      );
      lockAcquired = Boolean(lockRes.rows[0]?.acquired);
    }

    if (!lockAcquired) {
      const log = await createSyncLog({
        runType: options.runType,
        executionId: options.executionId,
      });
      await finishSyncLog({
        id: log.id,
        status: 'skipped',
        reelsDetected: 0,
        shortsPublished: 0,
        duplicatesPrevented: 0,
        failuresCount: 0,
        details: { reason: 'Another sync execution is currently in progress.' },
        startedAtMs,
      });
      return {
        status: 'skipped',
        reelsDetected: 0,
        shortsPublished: 0,
        duplicatesPrevented: 0,
        failuresCount: 0,
        dailyUploadsUsed: 0,
        dailyUploadLimit: 5,
        autoPublishEnabled: false,
        notes: ['Skipped because another sync run already holds the database lock.'],
      };
    }

    const syncLog = await createSyncLog({
      runType: options.runType,
      executionId: options.executionId,
    });

    const settings = await getAutomationSettings();
    const notes: string[] = [];

    if (settings.automation_paused && !options.bypassPause) {
      await finishSyncLog({
        id: syncLog.id,
        status: 'paused',
        reelsDetected: 0,
        shortsPublished: 0,
        duplicatesPrevented: 0,
        failuresCount: 0,
        details: { reason: 'Automation is paused by user.' },
        startedAtMs,
      });
      return {
        status: 'paused',
        reelsDetected: 0,
        shortsPublished: 0,
        duplicatesPrevented: 0,
        failuresCount: 0,
        dailyUploadsUsed: await countUploadsLast24Hours(),
        dailyUploadLimit: settings.max_daily_uploads,
        autoPublishEnabled: settings.auto_publish_enabled,
        notes: ['Automation is currently paused.'],
      };
    }

    let reelsDetected = 0;
    let shortsPublished = 0;
    let duplicatesPrevented = 0;
    let failuresCount = 0;

    try {
      const igAccessToken = await ensureFreshInstagramToken();
      const page = await fetchInstagramMediaPage(igAccessToken, { limit: 25 });
      const reels = page.items.filter(isInstagramReel);

      const newlyDetectedMedia: InstagramMediaRow[] = [];
      for (const reel of reels) {
        const { row, isNew } = await upsertInstagramMedia(reel, 'realtime_sync');
        if (isNew) {
          reelsDetected += 1;
          newlyDetectedMedia.push(row);
        } else {
          // Check if already uploaded or scheduled in youtube_uploads
          const existingUpload = await getYoutubeUploadStatusByIgMediaId(
            row.ig_media_id
          );
          if (
            existingUpload &&
            (existingUpload.status === 'published' ||
              existingUpload.status === 'scheduled')
          ) {
            duplicatesPrevented += 1;
          }
        }
      }

      if (!settings.auto_publish_enabled) {
        notes.push(
          'Auto Publish is OFF: newly detected Reels were saved to the database without publishing to YouTube.'
        );
      }

      let dailyUploadsUsed = await countUploadsLast24Hours();
      const ytAccount = await getAccountWithTokens('youtube');

      if (!ytAccount) {
        notes.push('YouTube channel is not connected; skipping upload phase.');
      } else {
        const ytAccessToken = await ensureFreshYouTubeToken();

        // 1) Process newly detected Reels if Auto Publish is explicitly enabled
        if (settings.auto_publish_enabled) {
          // Publish oldest-new-first for chronological consistency
          const toPublish = [...newlyDetectedMedia].reverse();
          for (const media of toPublish) {
            if (dailyUploadsUsed >= settings.max_daily_uploads) {
              notes.push(
                `Reached daily upload cap (${settings.max_daily_uploads}/24h); remaining Reels will wait.`
              );
              break;
            }
            const res = await processSingleReelUpload({
              media,
              igAccessToken,
              ytAccessToken,
              settings,
              privacyStatus: settings.default_youtube_privacy,
              publishAt: null,
              source: 'auto_sync',
            });
            if (res.outcome === 'uploaded') {
              shortsPublished += 1;
              dailyUploadsUsed += 1;
            } else if (res.outcome === 'duplicate') {
              duplicatesPrevented += 1;
            } else if (res.outcome === 'failed' || res.outcome === 'unavailable') {
              failuresCount += 1;
            }
          }
        }

        // 2) Retry eligible failed uploads if enabled
        if (settings.auto_publish_enabled && settings.retry_failed_uploads) {
          const retryRows = await getDueRetryUploads(3);

          for (const upload of retryRows) {
            if (dailyUploadsUsed >= settings.max_daily_uploads) break;
            const media = await getInstagramMediaById(upload.instagram_media_id);
            if (!media) continue;

            const res = await processSingleReelUpload({
              media,
              igAccessToken,
              ytAccessToken,
              settings,
              privacyStatus: upload.privacy_status,
              publishAt: upload.publish_at,
              source: upload.source,
            });
            if (res.outcome === 'uploaded') {
              shortsPublished += 1;
              dailyUploadsUsed += 1;
            } else if (res.outcome === 'duplicate') {
              duplicatesPrevented += 1;
            } else if (res.outcome === 'failed' || res.outcome === 'unavailable') {
              failuresCount += 1;
            }
          }
        }

        // 3) Process user-approved Historical Migrations
        const dueMigrations = await getDueScheduledMigrations(
          settings.migration_batch_size
        );

        for (const mig of dueMigrations) {
          if (dailyUploadsUsed >= settings.max_daily_uploads) {
            notes.push(
              `Reached daily upload cap (${settings.max_daily_uploads}/24h) during migration queue.`
            );
            break;
          }

          const media = await getInstagramMediaById(mig.instagram_media_id);
          if (!media) {
            await updateMigrationStatus(
              mig.id,
              'failed',
              null,
              'Associated Instagram media row not found.'
            );
            failuresCount += 1;
            continue;
          }

          await updateMigrationStatus(mig.id, 'processing');

          const publishAtIso =
            mig.use_youtube_native_schedule &&
            new Date(mig.scheduled_for).getTime() > Date.now() + 60_000
              ? new Date(mig.scheduled_for).toISOString()
              : null;

          const res = await processSingleReelUpload({
            media,
            igAccessToken,
            ytAccessToken,
            settings,
            privacyStatus: mig.youtube_privacy,
            publishAt: publishAtIso,
            source: 'historical_migration',
            customTitle: mig.custom_title,
            customDescription: mig.custom_description,
          });

          if (res.outcome === 'uploaded') {
            await updateMigrationStatus(
              mig.id,
              'completed',
              res.youtubeVideoId ?? null,
              null
            );
            shortsPublished += 1;
            dailyUploadsUsed += 1;
          } else if (res.outcome === 'duplicate') {
            await updateMigrationStatus(
              mig.id,
              'completed',
              null,
              'Already published earlier (duplicate prevented).'
            );
            duplicatesPrevented += 1;
          } else {
            await updateMigrationStatus(
              mig.id,
              'failed',
              null,
              res.errorMessage ?? 'Migration upload failed.'
            );
            failuresCount += 1;
          }
        }
      }

      const now = new Date();
      const nextSync = computeNextScheduledSync(settings.sync_frequency_minutes, now);
      await updateAutomationSettings({
        last_successful_sync_at: now.toISOString(),
        next_scheduled_sync_at: nextSync.toISOString(),
      });

      const finalStatus = failuresCount > 0 ? 'partial' : 'success';
      await finishSyncLog({
        id: syncLog.id,
        status: finalStatus,
        reelsDetected,
        shortsPublished,
        duplicatesPrevented,
        failuresCount,
        details: { notes },
        startedAtMs,
      });

      const summary: SyncExecutionSummary = {
        status: finalStatus,
        reelsDetected,
        shortsPublished,
        duplicatesPrevented,
        failuresCount,
        dailyUploadsUsed,
        dailyUploadLimit: settings.max_daily_uploads,
        autoPublishEnabled: settings.auto_publish_enabled,
        notes,
      };

      if (failuresCount > 0) {
        await sendFailureNotification(settings, summary, options.runType);
      }

      return summary;
    } catch (error) {
      const errorMessage = sanitizeErrorMessage(error);
      await finishSyncLog({
        id: syncLog.id,
        status: 'failed',
        reelsDetected,
        shortsPublished,
        duplicatesPrevented,
        failuresCount: failuresCount + 1,
        details: { notes },
        errorMessage,
        startedAtMs,
      });

      const summary: SyncExecutionSummary = {
        status: 'failed',
        reelsDetected,
        shortsPublished,
        duplicatesPrevented,
        failuresCount: failuresCount + 1,
        dailyUploadsUsed: await countUploadsLast24Hours().catch(() => 0),
        dailyUploadLimit: settings.max_daily_uploads,
        autoPublishEnabled: settings.auto_publish_enabled,
        notes,
        errorMessage,
      };

      await sendFailureNotification(settings, summary, options.runType);
      return summary;
    }
  } finally {
    if (localMode) {
      if (lockAcquired) {
        releaseLocalSyncLock();
      }
    } else if (lockClient) {
      if (lockAcquired) {
        await lockClient
          .query('SELECT pg_advisory_unlock($1)', [SYNC_LOCK_ID])
          .catch(() => undefined);
      }
      lockClient.release();
    }
  }
}
