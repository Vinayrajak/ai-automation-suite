import { NextResponse } from 'next/server';
import { ensureSchema } from '@/db';
import { retryFailedUpload } from '@/db/repository';
import { sanitizeErrorMessage } from '@/lib/http';
import { getAuthenticatedSession } from '@/lib/password';

export async function POST(request: Request) {
  const session = await getAuthenticatedSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureSchema();
    const body = (await request.json()) as { igMediaId?: string };
    const igMediaId = body.igMediaId?.trim();
    if (!igMediaId) {
      return NextResponse.json({ error: 'igMediaId is required.' }, { status: 400 });
    }

    await retryFailedUpload(igMediaId);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Retry upload error:', error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error) },
      { status: 500 }
    );
  }
}
