import { NextResponse } from 'next/server';
import { classifyIncidentWithGemini } from '@/engine';
import { getDb } from '@/db/client';
import { UP_CITIES } from '@/data/up-locations';
import { createIncidentIdempotent } from '@/db/repository';
import { checkRateLimit } from '@/lib/rate-limit';
import { publishSseEvent } from '@/lib/sse-bus';
import { readBoundedJsonBody, validateUploadedImage } from '@/lib/upload';
import { CreateIncidentSchema } from '@/lib/validation';

export async function POST(request: Request): Promise<NextResponse> {
  const rateLimit = checkRateLimit(request, 'incidents');
  if (!rateLimit.allowed) {
    return rateLimit.response;
  }

  const bodyResult = await readBoundedJsonBody(request);
  if (!bodyResult.ok) {
    return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status });
  }

  const parsed = CreateIncidentSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid incident payload', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const rawImage =
    (data.imageDataUrl?.trim() ? data.imageDataUrl : undefined) ??
    (data.imageBase64?.trim() ? data.imageBase64 : undefined);
  let validatedImage:
    | { mime: string; base64: string; sizeBytes: number; dataUrl: string }
    | undefined;

  if (rawImage) {
    const imgCheck = validateUploadedImage(rawImage, data.imageMime);
    if (!imgCheck.ok) {
      return NextResponse.json({ error: imgCheck.error }, { status: imgCheck.status });
    }
    validatedImage = imgCheck;
  }

  // Server-side triage authority: ignores any client-supplied severity, urgencyScore,
  // classificationSource, humanVerified, or aiConfidence.
  const triageResult = await classifyIncidentWithGemini({
    title: data.title,
    description: data.description,
    language: data.language,
    addressLabel: data.addressLabel,
    imageBase64: validatedImage?.base64,
    imageMimeType: validatedImage?.mime,
  });

  const db = await getDb();
  const created = await createIncidentIdempotent(db, {
    idempotencyKey: data.idempotencyKey,
    isPrivate: data.isPrivate,
    cityCode: data.cityCode,
    title: data.title,
    description: data.description,
    lat: data.lat,
    lng: data.lng,
    areaType: data.areaType,
    addressLabel: data.addressLabel,
    locationHierarchy: data.locationHierarchy ?? {
      district: UP_CITIES[data.cityCode].name,
      landmark: data.addressLabel,
    },
    reporterName: data.reporterName ?? null,
    reporterPhone: data.reporterPhone ?? null,
    language: data.language,
    triageResult,
    imageMime: validatedImage?.mime ?? null,
    imageSizeBytes: validatedImage?.sizeBytes ?? null,
    imageDataUrl: validatedImage?.dataUrl ?? null,
    isDemoData: false,
  });

  if (!created.isDuplicate) {
    publishSseEvent('incident_created', {
      id: created.incident.id,
      referenceCode: created.incident.referenceCode,
      cityCode: created.incident.cityCode,
      category: created.incident.category,
      severity: created.incident.severity,
      urgencyScore: created.incident.urgencyScore,
      clusterId: created.clusterId,
      hasImage: created.incident.hasImage,
      isPrivate: created.incident.isPrivate,
    });
  }

  return NextResponse.json(
    {
      id: created.incident.id,
      referenceCode: created.incident.referenceCode,
      status: created.incident.status,
      clusterId: created.clusterId,
      category: created.incident.category,
      severity: created.incident.severity,
      urgencyScore: created.incident.urgencyScore,
      classificationSource: created.classificationSource,
      triage: created.triage,
      isDuplicate: created.isDuplicate,
    },
    { status: created.isDuplicate ? 200 : 201 }
  );
}
