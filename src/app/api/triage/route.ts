import { NextResponse } from 'next/server';
import { classifyIncidentWithGemini } from '@/engine';
import { checkRateLimit } from '@/lib/rate-limit';
import { readBoundedJsonBody, validateUploadedImage } from '@/lib/upload';
import { TriageRequestSchema } from '@/lib/validation';

export async function POST(request: Request): Promise<NextResponse> {
  const rateLimit = checkRateLimit(request, 'triage');
  if (!rateLimit.allowed) {
    return rateLimit.response;
  }

  const bodyResult = await readBoundedJsonBody(request);
  if (!bodyResult.ok) {
    return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status });
  }

  const parsed = TriageRequestSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid triage payload', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { title, description, language, addressLabel, imageDataUrl, imageBase64, imageMime } =
    parsed.data;

  const rawImage =
    (imageDataUrl?.trim() ? imageDataUrl : undefined) ??
    (imageBase64?.trim() ? imageBase64 : undefined);
  let validatedImage:
    | { mime: string; base64: string; sizeBytes: number; dataUrl: string }
    | undefined;

  if (rawImage) {
    const imgCheck = validateUploadedImage(rawImage, imageMime);
    if (!imgCheck.ok) {
      return NextResponse.json({ error: imgCheck.error }, { status: imgCheck.status });
    }
    validatedImage = imgCheck;
  }

  const result = await classifyIncidentWithGemini({
    title,
    description,
    language,
    addressLabel,
    imageBase64: validatedImage?.base64,
    imageMimeType: validatedImage?.mime,
  });

  return NextResponse.json(
    {
      triage: result.triage,
      classificationSource: result.classificationSource,
      model: result.model,
      ...(result.fallbackReason ? { fallbackReason: result.fallbackReason } : {}),
    },
    { status: 200 }
  );
}
