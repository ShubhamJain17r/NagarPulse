import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { recordOperatorLoginAudit } from '@/db/repository';
import {
  authenticateCredentials,
  buildSessionCookieHeader,
  createSessionToken,
} from '@/lib/auth';
import { checkRateLimit } from '@/lib/rate-limit';
import { readBoundedJsonBody } from '@/lib/upload';
import { LoginSchema } from '@/lib/validation';

export async function POST(request: Request): Promise<NextResponse> {
  const rateLimit = checkRateLimit(request, 'login');
  if (!rateLimit.allowed) {
    return rateLimit.response;
  }

  const bodyResult = await readBoundedJsonBody(request, 16 * 1024);
  if (!bodyResult.ok) {
    return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status });
  }

  const parsed = LoginSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid login payload', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const operator = authenticateCredentials(parsed.data.username, parsed.data.password);
  if (!operator) {
    return NextResponse.json(
      { error: 'Invalid username or password' },
      { status: 401 }
    );
  }

  const token = createSessionToken(operator);
  if (!token) {
    return NextResponse.json(
      { error: 'Session signing unavailable: SESSION_SECRET not configured' },
      { status: 503 }
    );
  }

  const db = await getDb();
  await recordOperatorLoginAudit(db, { id: operator.id, role: operator.role });

  const response = NextResponse.json(
    {
      authenticated: true,
      operator,
    },
    { status: 200 }
  );
  response.headers.set('Set-Cookie', buildSessionCookieHeader(token));
  return response;
}
