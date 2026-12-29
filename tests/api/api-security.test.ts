import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getDb } from '@/db/client';
import { SESSION_COOKIE_NAME, getSessionSecret } from '@/lib/auth';
import { resetRateLimits } from '@/lib/rate-limit';
import { GET as auditExportGet } from '@/app/api/audit/export/route';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { GET as sessionGet } from '@/app/api/auth/session/route';
import { POST as dispatchOptimizePost } from '@/app/api/dispatch/optimize/route';
import { POST as dispatchResetPost } from '@/app/api/dispatch/reset/route';
import { GET as incidentImageGet } from '@/app/api/incidents/[id]/image/route';
import { POST as incidentResolvePost } from '@/app/api/incidents/[id]/resolve/route';
import { POST as incidentVerifyPost } from '@/app/api/incidents/[id]/verify/route';
import { GET as incidentLookupGet } from '@/app/api/incidents/lookup/route';
import { POST as incidentsPost } from '@/app/api/incidents/route';
import { GET as stateGet } from '@/app/api/state/route';
import { GET as streamGet } from '@/app/api/stream/route';

function extractCookiePair(setCookieHeader: string | null): string {
  if (!setCookieHeader) {
    throw new Error('Expected Set-Cookie header on login response');
  }
  const firstSegment = setCookieHeader.split(';')[0]?.trim();
  if (!firstSegment || !firstSegment.startsWith(`${SESSION_COOKIE_NAME}=`)) {
    throw new Error(`Unexpected Set-Cookie format: ${setCookieHeader}`);
  }
  return firstSegment;
}

async function loginAs(username: string, password: string): Promise<string> {
  const res = await loginPost(
    new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '10.0.0.50',
      },
      body: JSON.stringify({ username, password }),
    })
  );
  expect(res.status).toBe(200);
  return extractCookiePair(res.headers.get('set-cookie'));
}

describe('API Security — Authentication, RBAC, PII Stripping & Server-Side Authority', () => {
  beforeAll(async () => {
    process.env.PGLITE_DATA_DIR = 'memory://';
    process.env.AUTO_SEED_DEMO = 'true';
    await closeDb();
    await getDb();
  });

  beforeEach(() => {
    resetRateLimits();
  });

  afterAll(async () => {
    await closeDb();
  });

  it('returns 401 on all unauthenticated municipal endpoints', async () => {
    const idCtx = { params: Promise.resolve({ id: 'inc_lko_01' }) };

    const responses = await Promise.all([
      stateGet(new Request('http://localhost/api/state')),
      incidentImageGet(
        new Request('http://localhost/api/incidents/inc_lko_01/image'),
        idCtx
      ),
      incidentVerifyPost(
        new Request('http://localhost/api/incidents/inc_lko_01/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ severity: 'high' }),
        }),
        idCtx
      ),
      incidentResolvePost(
        new Request('http://localhost/api/incidents/inc_lko_01/resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ resolutionNote: 'Done' }),
        }),
        idCtx
      ),
      dispatchOptimizePost(
        new Request('http://localhost/api/dispatch/optimize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cityCode: 'LKO' }),
        })
      ),
      dispatchResetPost(
        new Request('http://localhost/api/dispatch/reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cityCode: 'LKO' }),
        })
      ),
      auditExportGet(new Request('http://localhost/api/audit/export')),
      streamGet(new Request('http://localhost/api/stream')),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(401);
    }
  });

  it('enforces dispatcher vs admin RBAC (403 for dispatcher on admin-only routes, 200 for admin)', async () => {
    const dispatcherCookie = await loginAs('dispatcher', 'NagarPulse@2026');
    const adminCookie = await loginAs('admin', 'AdminPulse@2026');

    const dispSession = await sessionGet(
      new Request('http://localhost/api/auth/session', {
        headers: { cookie: dispatcherCookie },
      })
    );
    const dispJson = (await dispSession.json()) as {
      authenticated: boolean;
      operator: { role: string };
    };
    expect(dispJson.authenticated).toBe(true);
    expect(dispJson.operator.role).toBe('dispatcher');

    // Dispatcher blocked with 403 on admin-only routes
    const dispResetRes = await dispatchResetPost(
      new Request('http://localhost/api/dispatch/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: dispatcherCookie },
        body: JSON.stringify({ cityCode: 'LKO' }),
      })
    );
    expect(dispResetRes.status).toBe(403);

    const dispAuditRes = await auditExportGet(
      new Request('http://localhost/api/audit/export', {
        headers: { cookie: dispatcherCookie },
      })
    );
    expect(dispAuditRes.status).toBe(403);

    // Dispatcher IS allowed on operational optimize endpoint
    const dispOptRes = await dispatchOptimizePost(
      new Request('http://localhost/api/dispatch/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: dispatcherCookie },
        body: JSON.stringify({ cityCode: 'LKO' }),
      })
    );
    expect(dispOptRes.status).toBe(200);

    // Admin succeeds on admin-only endpoints
    const adminAuditRes = await auditExportGet(
      new Request('http://localhost/api/audit/export?city=LKO', {
        headers: { cookie: adminCookie },
      })
    );
    expect(adminAuditRes.status).toBe(200);
    const auditBody = (await adminAuditRes.json()) as { count: number; logs: unknown[] };
    expect(auditBody.count).toBeGreaterThan(0);

    const adminResetRes = await dispatchResetPost(
      new Request('http://localhost/api/dispatch/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: adminCookie },
        body: JSON.stringify({ cityCode: 'LKO' }),
      })
    );
    expect(adminResetRes.status).toBe(200);

    // Logout clears session cookie
    const logoutRes = await logoutPost();
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('fails closed in production when SESSION_SECRET is unset unless ALLOW_DEMO_SESSION_SECRET=true', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevSecret = process.env.SESSION_SECRET;
    const prevAllow = process.env.ALLOW_DEMO_SESSION_SECRET;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      delete process.env.SESSION_SECRET;
      delete process.env.ALLOW_DEMO_SESSION_SECRET;
      expect(getSessionSecret()).toBeNull();

      process.env.ALLOW_DEMO_SESSION_SECRET = 'true';
      expect(getSessionSecret()).toBeTruthy();
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
      if (prevSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSecret;
      if (prevAllow === undefined) delete process.env.ALLOW_DEMO_SESSION_SECRET;
      else process.env.ALLOW_DEMO_SESSION_SECRET = prevAllow;
    }
  });

  it('strips all PII on GET /api/state?view=public and /api/incidents/lookup and masks isPrivate reports', async () => {
    const publicStateRes = await stateGet(
      new Request('http://localhost/api/state?view=public')
    );
    expect(publicStateRes.status).toBe(200);
    const publicBody = (await publicStateRes.json()) as {
      publicSummary: { totalOpen: number; activeClusters: number };
      locations: unknown[];
      incidents?: unknown;
      auditLogs?: unknown;
    };
    // 18 seeded total, 1 is isPrivate=true (inc_lko_07) -> 17 public open
    expect(publicBody.publicSummary.totalOpen).toBe(17);
    expect(publicBody.incidents).toBeUndefined();
    expect(publicBody.auditLogs).toBeUndefined();
    expect(JSON.stringify(publicBody)).not.toContain('reporterPhone');
    expect(JSON.stringify(publicBody)).not.toContain('reporterName');
    expect(JSON.stringify(publicBody)).not.toContain('9839011001');

    // Public non-private lookup (NP-LKO-7F3K9M)
    const visibleLookupRes = await incidentLookupGet(
      new Request('http://localhost/api/incidents/lookup?ref=NP-LKO-7F3K9M')
    );
    expect(visibleLookupRes.status).toBe(200);
    const visible = (await visibleLookupRes.json()) as Record<string, unknown>;
    expect(visible.referenceCode).toBe('NP-LKO-7F3K9M');
    expect(visible.isPrivate).toBe(false);
    expect(visible.title).toBeTruthy();
    expect(visible).not.toHaveProperty('reporterName');
    expect(visible).not.toHaveProperty('reporterPhone');
    expect(visible).not.toHaveProperty('aiReasoning');
    expect(visible).not.toHaveProperty('auditLogs');
    expect(visible).not.toHaveProperty('image_data_url');
    expect(visible).not.toHaveProperty('lat');
    expect(visible).not.toHaveProperty('lng');

    // Private report lookup (NP-LKO-8Q4Z2Y) returns status-only metadata
    const privateLookupRes = await incidentLookupGet(
      new Request('http://localhost/api/incidents/lookup?ref=NP-LKO-8Q4Z2Y')
    );
    expect(privateLookupRes.status).toBe(200);
    const priv = (await privateLookupRes.json()) as Record<string, unknown>;
    expect(priv.referenceCode).toBe('NP-LKO-8Q4Z2Y');
    expect(priv.isPrivate).toBe(true);
    expect(priv.status).toBeTruthy();
    expect(priv.cityCode).toBe('LKO');
    expect(priv).not.toHaveProperty('title');
    expect(priv).not.toHaveProperty('description');
    expect(priv).not.toHaveProperty('addressLabel');
    expect(priv).not.toHaveProperty('reporterName');
    expect(priv).not.toHaveProperty('reporterPhone');
    expect(priv).not.toHaveProperty('lat');
    expect(priv).not.toHaveProperty('lng');
  });

  it('ignores client-spoofed triage fields, generates high-entropy ref code, and supports idempotent replay', async () => {
    const payload = {
      idempotencyKey: 'api-idem-replay-key-01',
      cityCode: 'LKO',
      title: 'सड़क पर छोटा गड्ढा',
      description: 'सरकारी स्कूल के सामने सड़क में गहरा गड्ढा है',
      lat: 26.851,
      lng: 80.951,
      areaType: 'urban',
      addressLabel: 'Hazratganj School Road, Lucknow',
      reporterName: 'Private Citizen',
      reporterPhone: '+91-9999988888',
      language: 'hi',
      // Spoofed fields that MUST NOT be trusted by server
      severity: 'low',
      urgencyScore: 1,
      classificationSource: 'human-override',
      humanVerified: true,
      aiConfidence: 0.99,
    };

    const makeReq = () =>
      new Request('http://localhost/api/incidents', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.0.0.88',
        },
        body: JSON.stringify(payload),
      });

    const firstRes = await incidentsPost(makeReq());
    expect(firstRes.status).toBe(201);
    const firstJson = (await firstRes.json()) as {
      id: string;
      referenceCode: string;
      severity: string;
      urgencyScore: number;
      classificationSource: string;
      isDuplicate: boolean;
    };

    expect(firstJson.referenceCode).toMatch(/^NP-LKO-[0-9A-HJKMNP-TV-Z]{6,}$/);
    expect(firstJson.isDuplicate).toBe(false);
    // Server triage overrides spoofed severity=low / urgencyScore=1 / classificationSource=human-override
    expect(firstJson.classificationSource).toBe('local-fallback');
    expect(firstJson.severity).toBe('high');
    expect(firstJson.urgencyScore).toBeGreaterThanOrEqual(70);

    // Idempotent replay returns HTTP 200 with isDuplicate: true and identical ref code
    const secondRes = await incidentsPost(makeReq());
    expect(secondRes.status).toBe(200);
    const secondJson = (await secondRes.json()) as {
      id: string;
      referenceCode: string;
      isDuplicate: boolean;
    };
    expect(secondJson.isDuplicate).toBe(true);
    expect(secondJson.id).toBe(firstJson.id);
    expect(secondJson.referenceCode).toBe(firstJson.referenceCode);
  });
});
