import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { getIncidentImage } from '@/db/repository';
import { requireOperator } from '@/lib/auth';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = requireOperator(request);
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!id || id.trim().length === 0) {
    return NextResponse.json({ error: 'Incident ID is required' }, { status: 400 });
  }

  const db = await getDb();
  const image = await getIncidentImage(db, id.trim());
  if (!image) {
    return NextResponse.json({ error: 'Incident image not found' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(image.bytes), {
    status: 200,
    headers: {
      'Content-Type': image.mime,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=300',
    },
  });
}
