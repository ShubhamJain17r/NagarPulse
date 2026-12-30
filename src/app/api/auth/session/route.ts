import { NextResponse } from 'next/server';
import { getSessionOperator } from '@/lib/auth';

export async function GET(request: Request): Promise<NextResponse> {
  const operator = getSessionOperator(request);
  if (!operator) {
    return NextResponse.json(
      { authenticated: false, operator: null },
      { status: 200 }
    );
  }

  return NextResponse.json(
    {
      authenticated: true,
      operator: {
        id: operator.id,
        username: operator.username,
        role: operator.role,
        name: operator.name,
        isDemoOperator: operator.isDemoOperator,
      },
    },
    { status: 200 }
  );
}
