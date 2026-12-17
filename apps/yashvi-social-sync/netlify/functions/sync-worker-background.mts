import type { Config, Context } from '@netlify/functions';
import { isDatabaseConfigured } from '../../src/db';
import { runSyncCycle } from '../../src/lib/sync-engine';

export default async function handler(req: Request, context: Context) {
  const expected =
    (typeof Netlify !== 'undefined' ? Netlify.env.get('CRON_SECRET') : undefined)?.trim() ||
    process.env.CRON_SECRET?.trim();
  const provided =
    req.headers.get('x-cron-secret')?.trim() ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();

  if (!expected || provided !== expected) {
    return new Response('Unauthorized', { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    console.warn('Scheduled sync skipped: DATABASE_URL / NETLIFY_DB_URL not configured.');
    return new Response('Database not configured', { status: 200 });
  }

  const executionId = `netlify-bg-${context.requestId}`;
  const result = await runSyncCycle({
    runType: 'cron',
    executionId,
  });

  console.log('Netlify background sync completed:', JSON.stringify(result));
  return new Response('OK', { status: 200 });
}

export const config: Config = {
  background: true,
};
