import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { resetDemoDispatch } from '@/db/repository';
import { requireAdmin } from '@/lib/auth';
import { publishSseEvent } from '@/lib/sse-bus';
import { readOptionalBoundedJsonBody } from '@/lib/upload';
import { OptimizeDispatchSchema } from '@/lib/validation';

export async function POST(request: Request): Promise<NextResponse> {
  const auth = requireAdmin(request);
  if (!auth.ok) {
    return auth.response;
  }

  const bodyResult = await readOptionalBoundedJsonBody(request, 16 * 1024);
  if (!bodyResult.ok) {
    return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status });
  }

  const parsed = OptimizeDispatchSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid dispatch reset payload', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const reset = await resetDemoDispatch(db, parsed.data.cityCode, {
    id: auth.operator.id,
    role: auth.operator.role,
  });

  publishSseEvent('dispatch_reset', {
    cityCode: parsed.data.cityCode,
    resetClusters: reset.resetClusters,
    resetIncidents: reset.resetIncidents,
  });

  return NextResponse.json(reset, { status: 200 });
}
