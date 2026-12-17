import { NextResponse } from 'next/server';
import { ensureSchema } from '@/db';
import { cancelScheduledMigration } from '@/db/repository';
import { sanitizeErrorMessage } from '@/lib/http';
import { getAuthenticatedSession } from '@/lib/password';

export async function POST(request: Request) {
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureSchema();
    const body = (await request.json()) as { id?: number };
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: 'Invalid migration id.' }, { status: 400 });
    }

    await cancelScheduledMigration(id);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Cancel migration error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error) },
      { status: 500 }
    );
  }
}
