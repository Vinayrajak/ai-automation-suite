import { NextResponse } from 'next/server';
import {
  createOAuthStateToken,
  getOAuthStateCookieOptions,
  OAUTH_STATE_COOKIE_NAME,
} from '@/lib/auth';
import { getAppBaseUrl } from '@/lib/formatting';
import { getAuthenticatedSession } from '@/lib/password';
import { buildGoogleAuthUrl } from '@/lib/youtube';

export async function GET(request: Request) {
  void request.url;
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.redirect(new URL('/login', getAppBaseUrl()));
  }

  try {
    const { state, nonce } = await createOAuthStateToken('youtube');
    const authUrl = await buildGoogleAuthUrl(state);
    const response = NextResponse.redirect(authUrl);
    response.cookies.set(
      OAUTH_STATE_COOKIE_NAME,
      nonce,
      getOAuthStateCookieOptions()
    );
    return response;
  } catch (error) {
    console.error('YouTube OAuth start error:', error);
    const redirectUrl = new URL('/', getAppBaseUrl());
    redirectUrl.searchParams.set(
      'error',
      error instanceof Error ? error.message : 'Failed to start YouTube OAuth.'
    );
    return NextResponse.redirect(redirectUrl);
  }
}
