import type { Config } from '@netlify/functions';

export default async function handler(req: Request) {
  const { next_run } = (await req.json().catch(() => ({}))) as {
    next_run?: string;
  };
  const siteUrl =
    (typeof Netlify !== 'undefined' ? Netlify.env.get('URL') : undefined)?.trim() ||
    process.env.URL?.trim() ||
    process.env.APP_URL?.trim();
  const cronSecret =
    (typeof Netlify !== 'undefined' ? Netlify.env.get('CRON_SECRET') : undefined)?.trim() ||
    process.env.CRON_SECRET?.trim();

  if (!siteUrl || !cronSecret) {
    console.warn('Netlify scheduled cron skipped: URL or CRON_SECRET missing.');
    return;
  }

  const workerUrl = `${siteUrl.replace(/\/+$/, '')}/.netlify/functions/sync-worker-background`;
  const resp = await fetch(workerUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-cron-secret': cronSecret,
    },
    body: JSON.stringify({ triggeredAt: new Date().toISOString(), next_run }),
  });

  console.log('Triggered sync-worker-background:', resp.status, 'next_run:', next_run);
}

export const config: Config = {
  schedule: '*/15 * * * *',
};
