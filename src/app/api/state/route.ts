import { NextResponse } from 'next/server';
import { CityCode } from '@/engine';
import { getDb } from '@/db/client';
import { getMunicipalState, getPublicState } from '@/db/repository';
import { requireOperator } from '@/lib/auth';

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
    const db = await getDb();
    const ref = url.searchParams.get('ref') ?? undefined;
    const publicState = await getPublicState(db, ref);
    return NextResponse.json(publicState, { status: 200 });
  }

  const auth = requireOperator(request);
  if (!auth.ok) {
    return auth.response;
  }

  const db = await getDb();
  const cityCode = parseCityParam(url.searchParams.get('city'));
  const municipalState = await getMunicipalState(db, cityCode);
  return NextResponse.json(municipalState, { status: 200 });
}
