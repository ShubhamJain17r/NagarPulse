import crypto from 'node:crypto';
import { NextResponse } from 'next/server';

export const SESSION_COOKIE_NAME = 'nagarpulse_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const DEV_FALLBACK_SESSION_SECRET = 'nagarpulse-up-dev-demo-session-secret-2026';

export type OperatorRole = 'dispatcher' | 'admin';

export interface OperatorUser {
  id: string;
  username: string;
  role: OperatorRole;
  name: string;
  isDemoOperator: boolean;
}

export interface SessionPayload extends OperatorUser {
  iat: number;
  exp: number;
}

interface StoredOperatorCredential {
  username: string;
  password: string;
  role: OperatorRole;
  name: string;
  isDemoOperator: boolean;
}

const DEFAULT_DEMO_OPERATORS: StoredOperatorCredential[] = [
  {
    username: 'dispatcher',
    password: 'NagarPulse@2026',
    role: 'dispatcher',
    name: 'Lucknow Control Room Dispatcher',
    isDemoOperator: true,
  },
  {
    username: 'admin',
    password: 'AdminPulse@2026',
    role: 'admin',
    name: 'Municipal Commissioner Admin',
    isDemoOperator: true,
  },
];

function getConfiguredOperators(): StoredOperatorCredential[] {
  const raw = process.env.OPERATOR_CREDENTIALS_JSON?.trim();
  if (!raw) {
    return DEFAULT_DEMO_OPERATORS;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_DEMO_OPERATORS;
    const valid: StoredOperatorCredential[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as Record<string, unknown>).username === 'string' &&
        typeof (item as Record<string, unknown>).password === 'string' &&
        ((item as Record<string, unknown>).role === 'dispatcher' ||
          (item as Record<string, unknown>).role === 'admin')
      ) {
        const rec = item as Record<string, unknown>;
        valid.push({
          username: String(rec.username).trim(),
          password: String(rec.password),
          role: rec.role as OperatorRole,
          name:
            typeof rec.name === 'string' && rec.name.trim().length > 0
              ? rec.name.trim()
              : String(rec.username).trim(),
          isDemoOperator:
            typeof rec.isDemoOperator === 'boolean' ? rec.isDemoOperator : false,
        });
      }
    }
    return valid.length > 0 ? valid : DEFAULT_DEMO_OPERATORS;
  } catch {
    return DEFAULT_DEMO_OPERATORS;
  }
}

/**
 * Resolves the HMAC-SHA256 signing secret.
 * Fail-closed policy: in `NODE_ENV === 'production'`, `SESSION_SECRET` (>= 16 chars)
 * is strictly required unless `ALLOW_DEMO_SESSION_SECRET === 'true'`.
 */
export function getSessionSecret(): string | null {
  const configured = process.env.SESSION_SECRET?.trim() ?? '';
  if (configured.length >= 16) {
    return configured;
  }

  if (process.env.NODE_ENV === 'production') {
    if (process.env.ALLOW_DEMO_SESSION_SECRET === 'true') {
      return DEV_FALLBACK_SESSION_SECRET;
    }
    return null;
  }

  return DEV_FALLBACK_SESSION_SECRET;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function authenticateCredentials(
  username: string,
  password: string
): OperatorUser | null {
  const normalizedUsername = username.trim();
  if (!normalizedUsername || !password) return null;

  const operators = getConfiguredOperators();
  for (const op of operators) {
    if (
      op.username === normalizedUsername &&
      timingSafeStringEqual(password, op.password)
    ) {
      return {
        id: op.username,
        username: op.username,
        role: op.role,
        name: op.name,
        isDemoOperator: op.isDemoOperator,
      };
    }
  }
  return null;
}

export function createSessionToken(
  operator: OperatorUser,
  nowMs: number = Date.now()
): string | null {
  const secret = getSessionSecret();
  if (!secret) return null;

  const payload: SessionPayload = {
    ...operator,
    iat: nowMs,
    exp: nowMs + SESSION_TTL_MS,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signatureB64 = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');

  return `${payloadB64}.${signatureB64}`;
}

export function verifySessionToken(
  token: string,
  nowMs: number = Date.now()
): SessionPayload | null {
  const secret = getSessionSecret();
  if (!secret) return null;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx === token.length - 1) {
    return null;
  }

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64 || sigB64.includes('.')) {
    return null;
  }

  const expectedSigB64 = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSigB64, 'utf8');
  if (sigBuf.length !== expectedBuf.length) {
    return null;
  }
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as SessionPayload;

    if (
      !parsed ||
      typeof parsed.id !== 'string' ||
      typeof parsed.username !== 'string' ||
      (parsed.role !== 'dispatcher' && parsed.role !== 'admin') ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= nowMs
    ) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function extractSessionCookie(request: Request): string | null {
  // Support NextRequest.cookies if present
  const maybeNextReq = request as Request & {
    cookies?: { get: (name: string) => { value?: string } | undefined };
  };
  const fromNextCookies = maybeNextReq.cookies?.get?.(SESSION_COOKIE_NAME)?.value;
  if (fromNextCookies) {
    return fromNextCookies;
  }

  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = pair.slice(0, eqIdx).trim();
    if (name === SESSION_COOKIE_NAME) {
      const rawVal = pair.slice(eqIdx + 1).trim();
      try {
        return decodeURIComponent(rawVal);
      } catch {
        return rawVal;
      }
    }
  }
  return null;
}

export function getSessionOperator(request: Request): SessionPayload | null {
  const token = extractSessionCookie(request);
  if (!token) return null;
  return verifySessionToken(token);
}

export function buildSessionCookieHeader(token: string): string {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (process.env.NODE_ENV === 'production') {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearSessionCookieHeader(): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (process.env.NODE_ENV === 'production') {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export type OperatorAuthResult =
  | { ok: true; operator: SessionPayload }
  | { ok: false; response: NextResponse };

export function requireOperator(
  request: Request,
  allowedRoles?: OperatorRole[]
): OperatorAuthResult {
  const operator = getSessionOperator(request);
  if (!operator) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(operator.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Forbidden: insufficient operator role' },
        { status: 403 }
      ),
    };
  }

  return { ok: true, operator };
}

export function requireAdmin(request: Request): OperatorAuthResult {
  return requireOperator(request, ['admin']);
}
