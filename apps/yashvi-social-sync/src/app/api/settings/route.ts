import { NextResponse } from 'next/server';
import { ensureSchema, isStorageReady } from '@/db';
import {
  getAutomationSettings,
  updateAutomationSettings,
} from '@/db/repository';
import type { PrivacyStatus } from '@/db/types';
import { computeNextScheduledSync } from '@/lib/formatting';
import { sanitizeErrorMessage } from '@/lib/http';
import { getAuthenticatedSession } from '@/lib/password';

const VALID_FREQUENCIES = new Set([15, 30, 60, 1440]);
const VALID_PRIVACY = new Set<PrivacyStatus>(['private', 'unlisted', 'public']);

export async function GET(request: Request) {
  void request.url;
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!isStorageReady()) {
    return NextResponse.json(
      {
        error:
          'DATABASE_URL is not configured yet. Add your Neon or Supabase Postgres connection string first.',
      },
      { status: 503 }
    );
  }

  try {
    await ensureSchema();
    const settings = await getAutomationSettings();
    return NextResponse.json({ settings });
  } catch (error) {
    console.error('Get settings error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error) },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!isStorageReady()) {
    return NextResponse.json(
      {
        error:
          'DATABASE_URL is not configured yet. Add your Neon or Supabase Postgres connection string first.',
      },
      { status: 503 }
    );
  }

  try {
    await ensureSchema();
    const body = (await request.json()) as Record<string, unknown>;
    const patch: Parameters<typeof updateAutomationSettings>[0] = {};

    if (typeof body.auto_publish_enabled === 'boolean') {
      patch.auto_publish_enabled = body.auto_publish_enabled;
    }
    if (typeof body.automation_paused === 'boolean') {
      patch.automation_paused = body.automation_paused;
    }
    if (typeof body.sync_frequency_minutes === 'number') {
      if (!VALID_FREQUENCIES.has(body.sync_frequency_minutes)) {
        return NextResponse.json(
          { error: 'sync_frequency_minutes must be 15, 30, 60, or 1440.' },
          { status: 400 }
        );
      }
      patch.sync_frequency_minutes = body.sync_frequency_minutes as 15 | 30 | 60 | 1440;
      patch.next_scheduled_sync_at = computeNextScheduledSync(
        body.sync_frequency_minutes
      ).toISOString();
    }
    if (typeof body.default_youtube_privacy === 'string') {
      if (!VALID_PRIVACY.has(body.default_youtube_privacy as PrivacyStatus)) {
        return NextResponse.json(
          { error: 'default_youtube_privacy must be private, unlisted, or public.' },
          { status: 400 }
        );
      }
      patch.default_youtube_privacy = body.default_youtube_privacy as PrivacyStatus;
    }
    if (typeof body.title_template === 'string') {
      patch.title_template = body.title_template.slice(0, 200);
    }
    if (typeof body.description_template === 'string') {
      patch.description_template = body.description_template.slice(0, 4000);
    }
    if (typeof body.max_daily_uploads === 'number') {
      const n = Math.trunc(body.max_daily_uploads);
      if (n < 1 || n > 100) {
        return NextResponse.json(
          { error: 'max_daily_uploads must be between 1 and 100.' },
          { status: 400 }
        );
      }
      patch.max_daily_uploads = n;
    }
    if (typeof body.retry_failed_uploads === 'boolean') {
      patch.retry_failed_uploads = body.retry_failed_uploads;
    }
    if (typeof body.max_retry_attempts === 'number') {
      const n = Math.trunc(body.max_retry_attempts);
      if (n < 1 || n > 10) {
        return NextResponse.json(
          { error: 'max_retry_attempts must be between 1 and 10.' },
          { status: 400 }
        );
      }
      patch.max_retry_attempts = n;
    }
    if (typeof body.migration_interval_hours === 'number') {
      const n = Math.trunc(body.migration_interval_hours);
      if (n < 1 || n > 168) {
        return NextResponse.json(
          { error: 'migration_interval_hours must be between 1 and 168.' },
          { status: 400 }
        );
      }
      patch.migration_interval_hours = n;
    }
    if (typeof body.migration_batch_size === 'number') {
      const n = Math.trunc(body.migration_batch_size);
      if (n < 1 || n > 10) {
        return NextResponse.json(
          { error: 'migration_batch_size must be between 1 and 10.' },
          { status: 400 }
        );
      }
      patch.migration_batch_size = n;
    }
    if (body.failure_webhook_url !== undefined) {
      const val =
        typeof body.failure_webhook_url === 'string'
          ? body.failure_webhook_url.trim()
          : '';
      if (val && !val.startsWith('https://')) {
        return NextResponse.json(
          { error: 'failure_webhook_url must start with https://' },
          { status: 400 }
        );
      }
      patch.failure_webhook_url = val || null;
    }
    if (body.notification_email !== undefined) {
      const val =
        typeof body.notification_email === 'string'
          ? body.notification_email.trim()
          : '';
      patch.notification_email = val || null;
    }

    const updated = await updateAutomationSettings(patch);
    return NextResponse.json({ ok: true, settings: updated });
  } catch (error) {
    console.error('Update settings error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error) },
      { status: 500 }
    );
  }
}
