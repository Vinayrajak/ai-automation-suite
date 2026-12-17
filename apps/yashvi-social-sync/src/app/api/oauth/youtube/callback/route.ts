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
import { getAuthenticatedSession } from '@/lib/password';
import {
  exchangeGoogleCode,
  fetchYouTubeChannelIdentity,
} from '@/lib/youtube';

export async function GET(request: Request) {
  const baseUrl = getAppBaseUrl();
  const redirectTarget = new URL('/', baseUrl);
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const errorParam = url.searchParams.get('error');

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
      `Google authorization cancelled or denied: ${errorParam}`
    );
    return clearStateCookie(NextResponse.redirect(redirectTarget));
  }

  const cookieStore = await cookies();
  const cookieNonce = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value;
  const validState = await verifyOAuthStateToken(state, cookieNonce, 'youtube');

  if (!validState || !code) {
    redirectTarget.searchParams.set(
      'error',
      'Invalid or expired Google OAuth state. Please retry connecting YouTube.'
    );
    return clearStateCookie(NextResponse.redirect(redirectTarget));
  }

  try {
    await ensureSchema();
    const tokens = await exchangeGoogleCode(code);
    const channel = await fetchYouTubeChannelIdentity(tokens.accessToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + tokens.expiresInSeconds * 1000);

    await upsertConnectedAccount({
      provider: 'youtube',
      externalAccountId: channel.channelId,
      username: channel.customUrl,
      displayName: channel.title,
      accountType: 'YOUTUBE_CHANNEL',
      avatarUrl: channel.thumbnailUrl,
      scopes: tokens.scopes,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      tokenExpiresAt: expiresAt,
      tokenIssuedAt: now,
      metadata: {
        subscriberCount: channel.subscriberCount,
        videoCount: channel.videoCount,
      },
    });

    redirectTarget.searchParams.set('connected', `youtube:${channel.title}`);
    return clearStateCookie(NextResponse.redirect(redirectTarget));
  } catch (error) {
    console.error('YouTube OAuth callback error:', error);
    redirectTarget.searchParams.set('error', sanitizeErrorMessage(error));
    return clearStateCookie(NextResponse.redirect(redirectTarget));
  }
}
