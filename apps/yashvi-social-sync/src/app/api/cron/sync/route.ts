import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { sanitizeErrorMessage } from '@/lib/http';
import { verifyCronAuthorization } from '@/lib/password';
import { runSyncCycle } from '@/lib/sync-engine';

export const maxDuration = 300;

async function handleCron(request: Request) {
  if (!verifyCronAuthorization(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const executionId =
    request.headers.get('x-vercel-schedule-execution-id') ??
    request.headers.get('x-github-run-id') ??
    crypto.randomUUID();

  try {
    const summary = await runSyncCycle({
      runType: 'cron',
      executionId,
      bypassPause: false,
    });

    return NextResponse.json({
      ok: summary.status !== 'failed',
      executionId,
      summary,
    });
  } catch (error) {
    console.error('Cron sync error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error), executionId },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  return handleCron(request);
}

export async function GET(request: Request) {
  return handleCron(request);
}
