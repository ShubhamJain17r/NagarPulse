import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { resolveIncident } from '@/db/repository';
import { requireOperator } from '@/lib/auth';
import { publishSseEvent } from '@/lib/sse-bus';
import { readOptionalBoundedJsonBody } from '@/lib/upload';
import { ResolveIncidentSchema } from '@/lib/validation';

export async function POST(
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

  const bodyResult = await readOptionalBoundedJsonBody(request, 32 * 1024);
  if (!bodyResult.ok) {
    return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status });
  }

  const parsed = ResolveIncidentSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid resolution payload', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const note = parsed.data.resolutionNote ?? parsed.data.note ?? '';
  const db = await getDb();
  const resolved = await resolveIncident(
    db,
    id.trim(),
    { id: auth.operator.id, role: auth.operator.role },
    note
  );

  if (!resolved) {
    return NextResponse.json({ error: 'Incident not found' }, { status: 404 });
  }

  publishSseEvent('incident_resolved', {
    id: resolved.incident.id,
    cityCode: resolved.incident.cityCode,
    clusterId: resolved.incident.clusterId,
    clusterStatus: resolved.cluster?.status ?? null,
    remainingCount: resolved.cluster?.corroborationCount ?? 0,
  });

  return NextResponse.json(resolved, { status: 200 });
}
