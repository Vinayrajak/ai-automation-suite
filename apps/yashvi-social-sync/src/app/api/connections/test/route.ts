import { NextResponse } from 'next/server';
import { createSyncLog, finishSyncLog } from '@/db/repository';
import { sanitizeErrorMessage } from '@/lib/http';
import { getAuthenticatedSession } from '@/lib/password';
import { testAccountConnections } from '@/lib/sync-engine';

export async function POST() {
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startedAtMs = Date.now();
  try {
    const syncLog = await createSyncLog({ runType: 'test_connection' });
    const results = await testAccountConnections();
    const bothOk = results.instagram.ok && results.youtube.ok;

    await finishSyncLog({
      id: syncLog.id,
      status: bothOk ? 'success' : 'partial',
      reelsDetected: 0,
      shortsPublished: 0,
      duplicatesPrevented: 0,
      failuresCount: (results.instagram.ok ? 0 : 1) + (results.youtube.ok ? 0 : 1),
      details: results,
      startedAtMs,
    });

    return NextResponse.json({ ok: true, results });
  } catch (error) {
    console.error('Test connections error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error) },
      { status: 500 }
    );
  }
}
