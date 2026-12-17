import { NextResponse } from 'next/server';
import {
  createOAuthStateToken,
  getOAuthStateCookieOptions,
  OAUTH_STATE_COOKIE_NAME,
} from '@/lib/auth';
import { getAuthenticatedSession } from '@/lib/password';
import { buildInstagramAuthUrl } from '@/lib/instagram';
import { getAppBaseUrl } from '@/lib/formatting';

export async function GET(request: Request) {
  void request.url;
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.redirect(new URL('/login', getAppBaseUrl()));
  }

  try {
    const { state, nonce } = await createOAuthStateToken('instagram');
    const authUrl = await buildInstagramAuthUrl(state);
    const response = NextResponse.redirect(authUrl);
    response.cookies.set(
      OAUTH_STATE_COOKIE_NAME,
      nonce,
      getOAuthStateCookieOptions()
    );
    return response;
  } catch (error) {
    console.error('Instagram OAuth start error:', error);
    const redirectUrl = new URL('/', getAppBaseUrl());
    redirectUrl.searchParams.set(
      'error',
      error instanceof Error ? error.message : 'Failed to start Instagram OAuth.'
    );
    return NextResponse.redirect(redirectUrl);
  }
}
