import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { lookupIncidentByReference } from '@/db/repository';
import { checkRateLimit } from '@/lib/rate-limit';
import { LookupRefSchema } from '@/lib/validation';

export async function GET(request: Request): Promise<NextResponse> {
  const rateLimit = checkRateLimit(request, 'lookup');
  if (!rateLimit.allowed) {
    return rateLimit.response;
  }

  const url = new URL(request.url);
  const rawRef = url.searchParams.get('ref') ?? '';
  const parsed = LookupRefSchema.safeParse(rawRef);

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid reference code format. Expected e.g. NP-LKO-7F3K9M.' },
      { status: 400 }
    );
  }

  const db = await getDb();
  const result = await lookupIncidentByReference(db, parsed.data);
  if (!result) {
    return NextResponse.json(
      { error: 'Incident reference code not found' },
      { status: 404 }
    );
  }

  return NextResponse.json(result, { status: 200 });
}
