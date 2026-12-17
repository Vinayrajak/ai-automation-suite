import { NextResponse } from 'next/server';
import { sanitizeErrorMessage } from '@/lib/http';
import { getAuthenticatedSession } from '@/lib/password';
import { runSyncCycle } from '@/lib/sync-engine';

export const maxDuration = 300;

export async function POST(request: Request) {
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      bypassPause?: boolean;
    };
    const summary = await runSyncCycle({
      runType: 'manual',
      bypassPause: Boolean(body.bypassPause),
    });
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    console.error('Manual sync run error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error) },
      { status: 500 }
    );
  }
}
