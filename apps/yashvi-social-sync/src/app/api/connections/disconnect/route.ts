import { NextResponse } from 'next/server';
import { ensureSchema } from '@/db';
import {
  deleteConnectedAccount,
  getAccountWithTokens,
} from '@/db/repository';
import type { AccountProvider } from '@/db/types';
import { sanitizeErrorMessage } from '@/lib/http';
import { getAuthenticatedSession } from '@/lib/password';
import { revokeGoogleToken } from '@/lib/youtube';

export async function POST(request: Request) {
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureSchema();
    const body = (await request.json()) as { provider?: string };
    const provider = body.provider as AccountProvider | undefined;

    if (provider !== 'instagram' && provider !== 'youtube') {
      return NextResponse.json(
        { error: 'provider must be "instagram" or "youtube".' },
        { status: 400 }
      );
    }

    const existing = await getAccountWithTokens(provider);
    let revocationNote = 'Disconnected local encrypted credentials.';

    if (existing && provider === 'youtube') {
      const tokenToRevoke = existing.refreshToken ?? existing.accessToken;
      try {
        await revokeGoogleToken(tokenToRevoke);
        revocationNote = 'Revoked YouTube OAuth token with Google and cleared local credentials.';
      } catch (revokeErr) {
        console.error('Google token revocation warning:', revokeErr);
        revocationNote = `Cleared local YouTube credentials (Google revocation warning: ${sanitizeErrorMessage(revokeErr)}).`;
      }
    }

    await deleteConnectedAccount(provider);
    return NextResponse.json({ ok: true, provider, note: revocationNote });
  } catch (error) {
    console.error('Disconnect account error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error) },
      { status: 500 }
    );
  }
}
