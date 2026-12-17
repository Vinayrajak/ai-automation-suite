import { NextResponse } from 'next/server';
import {
  configureDatabaseUrl,
  isCloudServerlessRuntime,
  isDatabaseConfigured,
} from '@/db';
import { syncLocalStoreIntoPostgres } from '@/db/repository';
import { sanitizeErrorMessage } from '@/lib/http';
import { getAuthenticatedSession } from '@/lib/password';

export async function POST(request: Request) {
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (isCloudServerlessRuntime()) {
    return NextResponse.json(
      {
        error:
          'In cloud hosting, add DATABASE_URL in Netlify/Vercel Environment Variables and trigger a redeploy.',
      },
      { status: 400 }
    );
  }

  try {
    const body = (await request.json()) as { databaseUrl?: string };
    const databaseUrl = body.databaseUrl?.trim() ?? '';
    if (!databaseUrl) {
      return NextResponse.json(
        { error: 'Please paste your PostgreSQL DATABASE_URL connection string.' },
        { status: 400 }
      );
    }

    const migrationResult = await configureDatabaseUrl(databaseUrl);
    const migratedLocal = await syncLocalStoreIntoPostgres().catch(() => ({
      credentialsMigrated: 0,
      accountsMigrated: 0,
    }));

    return NextResponse.json({
      ok: true,
      databaseConfigured: isDatabaseConfigured(),
      migrationResult,
      migratedLocal,
    });
  } catch (error) {
    console.error('Configure DATABASE_URL error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error) },
      { status: 400 }
    );
  }
}
