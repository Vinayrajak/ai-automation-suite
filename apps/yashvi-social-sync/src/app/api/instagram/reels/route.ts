import { NextResponse } from 'next/server';
import { ensureSchema, query } from '@/db';
import { upsertInstagramMedia } from '@/db/repository';
import type {
  InstagramMediaRow,
  MigrationStatus,
  UploadStatus,
} from '@/db/types';
import { sanitizeErrorMessage } from '@/lib/http';
import {
  fetchInstagramMediaPage,
  isInstagramReel,
} from '@/lib/instagram';
import { getAuthenticatedSession } from '@/lib/password';
import { ensureFreshInstagramToken } from '@/lib/sync-engine';

interface EnrichedMedia extends InstagramMediaRow {
  youtube_video_id: string | null;
  upload_status: UploadStatus | null;
  migration_status: MigrationStatus | null;
  migration_scheduled_for: string | null;
}

export async function GET(request: Request) {
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureSchema();
    const url = new URL(request.url);
    const source = url.searchParams.get('source') ?? 'db';
    const after = url.searchParams.get('after');
    const limit = Math.min(
      50,
      Math.max(1, Number(url.searchParams.get('limit') ?? '25'))
    );

    let nextCursor: string | null = null;
    let hasNextPage = false;
    let importedCount = 0;

    if (source === 'live') {
      const token = await ensureFreshInstagramToken();
      const page = await fetchInstagramMediaPage(token, { after, limit });
      const reels = page.items.filter(isInstagramReel);

      for (const reel of reels) {
        const { isNew } = await upsertInstagramMedia(reel, 'historical_import');
        if (isNew) importedCount += 1;
      }

      nextCursor = page.nextCursor;
      hasNextPage = page.hasNextPage;

      const igIds = reels.map((r) => r.id);
      if (igIds.length === 0) {
        return NextResponse.json({
          reels: [],
          importedCount,
          nextCursor,
          hasNextPage,
        });
      }

      const res = await query<EnrichedMedia>(
        `SELECT
           m.*,
           u.youtube_video_id,
           u.status AS upload_status,
           sm.status AS migration_status,
           sm.scheduled_for AS migration_scheduled_for
         FROM instagram_media m
         LEFT JOIN youtube_uploads u ON u.instagram_media_id = m.id
         LEFT JOIN scheduled_migrations sm ON sm.instagram_media_id = m.id
         WHERE m.ig_media_id = ANY($1::text[])
         ORDER BY m.ig_timestamp DESC`,
        [igIds]
      );

      return NextResponse.json({
        reels: res.rows,
        importedCount,
        nextCursor,
        hasNextPage,
      });
    }

    const res = await query<EnrichedMedia>(
      `SELECT
         m.*,
         u.youtube_video_id,
         u.status AS upload_status,
         sm.status AS migration_status,
         sm.scheduled_for AS migration_scheduled_for
       FROM instagram_media m
       LEFT JOIN youtube_uploads u ON u.instagram_media_id = m.id
       LEFT JOIN scheduled_migrations sm ON sm.instagram_media_id = m.id
       ORDER BY m.ig_timestamp DESC
       LIMIT 100`
    );

    return NextResponse.json({
      reels: res.rows,
      importedCount: 0,
      nextCursor: null,
      hasNextPage: false,
    });
  } catch (error) {
    console.error('Fetch Instagram Reels error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error) },
      { status: 500 }
    );
  }
}
