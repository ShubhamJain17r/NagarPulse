import { NextResponse } from 'next/server';
import { buildClearSessionCookieHeader } from '@/lib/auth';

export async function POST(): Promise<NextResponse> {
  const response = NextResponse.json({ authenticated: false }, { status: 200 });
  response.headers.set('Set-Cookie', buildClearSessionCookieHeader());
  return response;
}
