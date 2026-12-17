import { NextResponse } from 'next/server';
import { getAuthenticatedSession } from '@/lib/password';

export async function GET(request: Request) {
  void request.url;
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({
    authenticated: true,
    email: session.email,
    expiresAt: new Date(session.exp * 1000).toISOString(),
  });
}
