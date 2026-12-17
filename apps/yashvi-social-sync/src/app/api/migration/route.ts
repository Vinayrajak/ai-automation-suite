import { NextResponse } from 'next/server';
import { ensureSchema } from '@/db';
import { getMigrationQueue } from '@/db/repository';
import { sanitizeErrorMessage } from '@/lib/http';
import { getAuthenticatedSession } from '@/lib/password';

export async function GET(request: Request) {
  void request.url;
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureSchema();
    const queue = await getMigrationQueue();
    return NextResponse.json({ queue });
  } catch (error) {
    console.error('Get migration queue error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error) },
      { status: 500 }
    );
  }
}
