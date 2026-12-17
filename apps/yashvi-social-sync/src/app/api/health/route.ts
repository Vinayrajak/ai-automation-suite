import { NextResponse } from 'next/server';
import { ensureSchema, getPool, isDatabaseConfigured } from '@/db';
import { isInstagramConfigured } from '@/lib/instagram';
import { isYouTubeConfigured } from '@/lib/youtube';

export async function GET(request: Request) {
  // Read request.url so Next.js 16 Cache Components keeps this route dynamic
  const url = new URL(request.url);
  const checkDb = url.searchParams.get('db') !== 'false';

  const [instagramConfigured, youtubeConfigured] = await Promise.all([
    isInstagramConfigured(),
    isYouTubeConfigured(),
  ]);

  const envStatus = {
    databaseConfigured: isDatabaseConfigured(),
    encryptionKeyConfigured: Boolean(process.env.ENCRYPTION_KEY?.trim()),
    sessionSecretConfigured: Boolean(process.env.SESSION_SECRET?.trim()),
    cronSecretConfigured: Boolean(process.env.CRON_SECRET?.trim()),
    instagramConfigured,
    youtubeConfigured,
  };

  let dbConnected = false;
  let dbError: string | null = null;

  if (checkDb && envStatus.databaseConfigured) {
    try {
      await ensureSchema();
      await getPool().query('SELECT 1');
      dbConnected = true;
    } catch (error) {
      console.error('Health check DB error:', error);
      dbError = error instanceof Error ? error.message : 'Database connection failed';
    }
  }

  const healthy =
    envStatus.databaseConfigured &&
    envStatus.encryptionKeyConfigured &&
    envStatus.sessionSecretConfigured &&
    envStatus.cronSecretConfigured &&
    (!checkDb || dbConnected);

  return NextResponse.json(
    {
      status: healthy ? 'ok' : 'degraded',
      service: 'yashvi-social-sync',
      timestamp: new Date().toISOString(),
      database: {
        configured: envStatus.databaseConfigured,
        connected: dbConnected,
        error: dbError,
      },
      integrations: {
        instagramConfigured: envStatus.instagramConfigured,
        youtubeConfigured: envStatus.youtubeConfigured,
      },
      security: {
        encryptionKeyConfigured: envStatus.encryptionKeyConfigured,
        sessionSecretConfigured: envStatus.sessionSecretConfigured,
        cronSecretConfigured: envStatus.cronSecretConfigured,
      },
    },
    { status: dbError ? 503 : 200 }
  );
}
