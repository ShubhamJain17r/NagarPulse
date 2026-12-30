import { NextResponse } from 'next/server';
import { CityCode } from '@/engine';
import { getDb } from '@/db/client';
import { getMunicipalState, getPublicState } from '@/db/repository';
import { requireOperator } from '@/lib/auth';
import { checkRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

function parseCityParam(raw: string | null): CityCode | 'ALL' {
  if (raw === 'LKO' || raw === 'VNS' || raw === 'KNU') {
    return raw;
  }
  return 'ALL';
}

export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const view = url.searchParams.get('view');

  if (view === 'public') {
    const rawRef = url.searchParams.get('ref')?.trim();
    const ref = rawRef && rawRef.length > 0 ? rawRef : undefined;
    if (ref) {
      const rateLimit = checkRateLimit(request, 'lookup');
      if (!rateLimit.allowed) {
        return rateLimit.response;
      }
    }
    const db = await getDb();
    const publicState = await getPublicState(db, ref);
    return NextResponse.json(publicState, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const auth = requireOperator(request);
  if (!auth.ok) {
    return auth.response;
  }

  const db = await getDb();
  const cityCode = parseCityParam(url.searchParams.get('city'));
  const municipalState = await getMunicipalState(db, cityCode);
  return NextResponse.json(municipalState, {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}
