import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { verifyAndOverrideIncident } from '@/db/repository';
import { requireOperator } from '@/lib/auth';
import { publishSseEvent } from '@/lib/sse-bus';
import { readBoundedJsonBody } from '@/lib/upload';
import { VerifyIncidentSchema } from '@/lib/validation';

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

  const bodyResult = await readBoundedJsonBody(request, 32 * 1024);
  if (!bodyResult.ok) {
    return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status });
  }

  const parsed = VerifyIncidentSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid verification payload', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const updated = await verifyAndOverrideIncident(db, id.trim(), parsed.data, {
    id: auth.operator.id,
    role: auth.operator.role,
  });

  if (!updated) {
    return NextResponse.json({ error: 'Incident not found' }, { status: 404 });
  }

  publishSseEvent('incident_verified', {
    id: updated.incident.id,
    cityCode: updated.incident.cityCode,
    category: updated.incident.category,
    severity: updated.incident.severity,
    urgencyScore: updated.incident.urgencyScore,
    clusterId: updated.incident.clusterId,
    hasImage: updated.incident.hasImage,
  });

  return NextResponse.json(updated, { status: 200 });
}
