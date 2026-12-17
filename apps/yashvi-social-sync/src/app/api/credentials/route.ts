import { NextResponse } from 'next/server';
import {
  ensureSchema,
  isCloudServerlessRuntime,
  isDatabaseConfigured,
  isLocalFallbackEnabled,
  isStorageReady,
  persistLocalEnvEntries,
} from '@/db';
import {
  deleteApiCredential,
  getSafeApiCredentials,
  upsertApiCredential,
} from '@/db/repository';
import type { AccountProvider } from '@/db/types';
import { getAppBaseUrl } from '@/lib/formatting';
import { sanitizeErrorMessage } from '@/lib/http';
import { isInstagramConfigured } from '@/lib/instagram';
import { getAuthenticatedSession } from '@/lib/password';
import { isYouTubeConfigured } from '@/lib/youtube';

export async function GET(request: Request) {
  void request.url;
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [instagramConfigured, youtubeConfigured] = await Promise.all([
    isInstagramConfigured(),
    isYouTubeConfigured(),
  ]);

  const appUrl = getAppBaseUrl();
  const dbReady = isDatabaseConfigured();
  const localFallbackActive = isLocalFallbackEnabled();
  const canSaveCredentials = isStorageReady();

  let saved: Awaited<ReturnType<typeof getSafeApiCredentials>> = [];
  if (canSaveCredentials) {
    try {
      await ensureSchema();
      saved = await getSafeApiCredentials();
    } catch (error) {
      console.error('Load API credentials error:', error);
    }
  }

  return NextResponse.json({
    databaseConfigured: dbReady,
    localFallbackActive,
    canSaveCredentials,
    isVercelRuntime: isCloudServerlessRuntime(),
    appUrl,
    callbacks: {
      instagram: `${appUrl}/api/oauth/instagram/callback`,
      youtube: `${appUrl}/api/oauth/youtube/callback`,
    },
    envConfigured: {
      instagram: Boolean(
        process.env.INSTAGRAM_APP_ID?.trim() &&
          process.env.INSTAGRAM_APP_SECRET?.trim()
      ),
      youtube: Boolean(
        process.env.GOOGLE_CLIENT_ID?.trim() &&
          process.env.GOOGLE_CLIENT_SECRET?.trim()
      ),
    },
    effectiveConfigured: {
      instagram: instagramConfigured,
      youtube: youtubeConfigured,
    },
    saved,
  });
}

export async function POST(request: Request) {
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!isStorageReady()) {
    return NextResponse.json(
      {
        error:
          'Configure DATABASE_URL in Vercel Environment Variables first so API secrets can be stored encrypted in PostgreSQL.',
      },
      { status: 400 }
    );
  }

  try {
    await ensureSchema();
    const body = (await request.json()) as {
      provider?: string;
      clientId?: string;
      clientSecret?: string;
      redirectUri?: string;
    };

    const provider = body.provider as AccountProvider | undefined;
    if (provider !== 'instagram' && provider !== 'youtube') {
      return NextResponse.json(
        { error: 'provider must be "instagram" or "youtube".' },
        { status: 400 }
      );
    }

    const clientId = body.clientId?.trim() ?? '';
    const clientSecret = body.clientSecret?.trim() ?? '';
    if (!clientId) {
      return NextResponse.json(
        { error: 'Client/App ID is required.' },
        { status: 400 }
      );
    }

    await upsertApiCredential({
      provider,
      clientId,
      clientSecret: clientSecret || null,
      redirectUri: body.redirectUri?.trim() || null,
    });

    if (!isCloudServerlessRuntime()) {
      if (provider === 'instagram') {
        const envPatch: Record<string, string> = { INSTAGRAM_APP_ID: clientId };
        if (clientSecret) envPatch.INSTAGRAM_APP_SECRET = clientSecret;
        persistLocalEnvEntries(envPatch);
      } else {
        const envPatch: Record<string, string> = { GOOGLE_CLIENT_ID: clientId };
        if (clientSecret) envPatch.GOOGLE_CLIENT_SECRET = clientSecret;
        persistLocalEnvEntries(envPatch);
      }
    }

    return NextResponse.json({
      ok: true,
      provider,
      localFallbackActive: isLocalFallbackEnabled(),
    });
  } catch (error) {
    console.error('Save API credentials error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error) },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!isStorageReady()) {
    return NextResponse.json({ ok: true });
  }

  try {
    await ensureSchema();
    const url = new URL(request.url);
    const provider = url.searchParams.get('provider');
    if (provider !== 'instagram' && provider !== 'youtube') {
      return NextResponse.json(
        { error: 'provider query param must be instagram or youtube.' },
        { status: 400 }
      );
    }
    await deleteApiCredential(provider);

    if (!isCloudServerlessRuntime()) {
      if (provider === 'instagram') {
        persistLocalEnvEntries({
          INSTAGRAM_APP_ID: '',
          INSTAGRAM_APP_SECRET: '',
        });
      } else {
        persistLocalEnvEntries({
          GOOGLE_CLIENT_ID: '',
          GOOGLE_CLIENT_SECRET: '',
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Delete API credentials error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error) },
      { status: 500 }
    );
  }
}
