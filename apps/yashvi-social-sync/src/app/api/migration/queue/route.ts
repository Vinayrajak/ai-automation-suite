import { NextResponse } from 'next/server';
import { ensureSchema } from '@/db';
import { queueHistoricalMigrations } from '@/db/repository';
import type { PrivacyStatus } from '@/db/types';
import { sanitizeErrorMessage } from '@/lib/http';
import { getAuthenticatedSession } from '@/lib/password';

const VALID_PRIVACY = new Set<PrivacyStatus>(['private', 'unlisted', 'public']);

export async function POST(request: Request) {
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      igMediaIds?: string[];
      startAt?: string;
      intervalHours?: number;
      privacy?: PrivacyStatus;
      useYouTubeNativeSchedule?: boolean;
    };

    const igMediaIds = Array.isArray(body.igMediaIds)
      ? [...new Set(body.igMediaIds.filter((id) => typeof id === 'string' && id.trim()))]
      : [];

    if (igMediaIds.length === 0) {
      return NextResponse.json(
        { error: 'Select at least one Instagram Reel to queue.' },
        { status: 400 }
      );
    }

    const startMs = body.startAt ? Date.parse(body.startAt) : Date.now() + 5 * 60_000;
    if (!Number.isFinite(startMs)) {
      return NextResponse.json(
        { error: 'Invalid startAt datetime.' },
        { status: 400 }
      );
    }

    const intervalHours = Math.min(
      168,
      Math.max(1, Math.trunc(body.intervalHours ?? 24))
    );
    const privacy: PrivacyStatus = VALID_PRIVACY.has(body.privacy ?? 'private')
      ? (body.privacy as PrivacyStatus)
      : 'private';
    const useNativeSchedule = Boolean(body.useYouTubeNativeSchedule ?? true);

    await ensureSchema();
    const summary = await queueHistoricalMigrations({
      igMediaIds,
      startMs,
      intervalHours,
      privacy,
      useNativeSchedule,
    });

    return NextResponse.json({ ok: true, ...summary });
  } catch (error) {
    console.error('Queue historical migration error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error) },
      { status: 500 }
    );
  }
}
