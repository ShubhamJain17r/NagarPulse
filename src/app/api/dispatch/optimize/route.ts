import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { optimizeAndPersistDispatch } from '@/db/repository';
import { requireOperator } from '@/lib/auth';
import { publishSseEvent } from '@/lib/sse-bus';
import { readOptionalBoundedJsonBody } from '@/lib/upload';
import { OptimizeDispatchSchema } from '@/lib/validation';

export async function POST(request: Request): Promise<NextResponse> {
  const auth = requireOperator(request);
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
      { error: 'Invalid dispatch optimization payload', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const result = await optimizeAndPersistDispatch(db, parsed.data.cityCode, {
    id: auth.operator.id,
    role: auth.operator.role,
  });

  publishSseEvent('dispatch_optimized', {
    cityCode: parsed.data.cityCode,
    runId: result.dispatchRun.id,
    dispatchedClusterIds: result.dispatchedClusterIds,
    savingsPct: result.dispatchRun.savingsPct,
  });

  return NextResponse.json(result, { status: 200 });
}
