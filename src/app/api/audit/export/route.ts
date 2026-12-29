import { NextResponse } from 'next/server';
import { CityCode } from '@/engine';
import { getDb } from '@/db/client';
import { exportAuditLogs } from '@/db/repository';
import { requireAdmin } from '@/lib/auth';

function parseCityParam(raw: string | null): CityCode | 'ALL' {
  if (raw === 'LKO' || raw === 'VNS' || raw === 'KNU') {
    return raw;
  }
  return 'ALL';
}

export async function GET(request: Request): Promise<NextResponse> {
  const auth = requireAdmin(request);
  if (!auth.ok) {
    return auth.response;
  }

  const url = new URL(request.url);
  const cityCode = parseCityParam(url.searchParams.get('city'));

  const db = await getDb();
  const logs = await exportAuditLogs(db, cityCode);

  return NextResponse.json(
    {
      cityCode,
      count: logs.length,
      exportedAt: new Date().toISOString(),
      logs,
    },
    { status: 200 }
  );
}
