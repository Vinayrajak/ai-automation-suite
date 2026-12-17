import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { ensureSchema } from '@/db';
import { upsertConnectedAccount } from '@/db/repository';
import {
  getOAuthStateCookieOptions,
  OAUTH_STATE_COOKIE_NAME,
  verifyOAuthStateToken,
} from '@/lib/auth';
import { getAppBaseUrl } from '@/lib/formatting';
import { sanitizeErrorMessage } from '@/lib/http';
import {
  exchangeInstagramCode,
  fetchInstagramProfile,
} from '@/lib/instagram';
import { getAuthenticatedSession } from '@/lib/password';

export async function GET(request: Request) {
  const baseUrl = getAppBaseUrl();
  const redirectTarget = new URL('/', baseUrl);
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const errorParam = url.searchParams.get('error');
  const errorReason = url.searchParams.get('error_reason');

  const clearStateCookie = (res: NextResponse) => {
    res.cookies.set(OAUTH_STATE_COOKIE_NAME, '', getOAuthStateCookieOptions(0));
    return res;
  };

  const session = await getAuthenticatedSession();
  if (!session) {
    return clearStateCookie(NextResponse.redirect(new URL('/login', baseUrl)));
  }

  if (errorParam) {
    redirectTarget.searchParams.set(
      'error',
      `Instagram authorization cancelled or denied: ${errorReason ?? errorParam}`
    );
    return clearStateCookie(NextResponse.redirect(redirectTarget));
  }

  const cookieStore = await cookies();
  const cookieNonce = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value;
  const validState = await verifyOAuthStateToken(state, cookieNonce, 'instagram');

  if (!validState || !code) {
    redirectTarget.searchParams.set(
      'error',
      'Invalid or expired Instagram OAuth state. Please retry connecting Instagram.'
    );
    return clearStateCookie(NextResponse.redirect(redirectTarget));
  }

  try {
    await ensureSchema();
    const tokenBundle = await exchangeInstagramCode(code);
    const profile = await fetchInstagramProfile(tokenBundle.accessToken);
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + tokenBundle.expiresInSeconds * 1000
    );

    await upsertConnectedAccount({
      provider: 'instagram',
      externalAccountId: profile.userId || tokenBundle.userId,
      username: profile.username,
      displayName: profile.name ?? profile.username,
      accountType: profile.accountType,
      avatarUrl: profile.profilePictureUrl,
      scopes: tokenBundle.scopes,
      accessToken: tokenBundle.accessToken,
      refreshToken: null,
      tokenExpiresAt: expiresAt,
      tokenIssuedAt: now,
      metadata: {
        igNodeId: profile.id,
        userId: profile.userId,
      },
    });

    redirectTarget.searchParams.set(
      'connected',
      `instagram:${profile.username}`
    );
    return clearStateCookie(NextResponse.redirect(redirectTarget));
  } catch (error) {
    console.error('Instagram OAuth callback error:', error);
    redirectTarget.searchParams.set('error', sanitizeErrorMessage(error));
    return clearStateCookie(NextResponse.redirect(redirectTarget));
  }
}
