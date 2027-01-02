import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { simulateDispatchForCity } from '@/db/repository';
import { requireOperator } from '@/lib/auth';
import { readOptionalBoundedJsonBody } from '@/lib/upload';
import { SimulateDispatchSchema } from '@/lib/validation';

export async function POST(request: Request): Promise<NextResponse> {
  const auth = requireOperator(request);
  if (!auth.ok) {
    return auth.response;
  }

  const bodyResult = await readOptionalBoundedJsonBody(request, 16 * 1024);
  if (!bodyResult.ok) {
    return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status });
  }

  const parsed = SimulateDispatchSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid simulation payload', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const result = await simulateDispatchForCity(db, parsed.data.cityCode, {
    demandMultiplier: parsed.data.demandMultiplier,
    disabledVehicleIds: parsed.data.disabledVehicleIds,
    extraRapidVans: parsed.data.extraRapidVans,
  });

  return NextResponse.json(result, { status: 200 });
}
