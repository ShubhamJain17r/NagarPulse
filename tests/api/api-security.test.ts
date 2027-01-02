import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getDb } from '@/db/client';
import { SESSION_COOKIE_NAME, getSessionSecret } from '@/lib/auth';
import { resetRateLimits } from '@/lib/rate-limit';
import { getSseSubscriberCount } from '@/lib/sse-bus';
import { MAX_RAW_BODY_BYTES } from '@/lib/upload';
import { GET as auditExportGet } from '@/app/api/audit/export/route';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { GET as sessionGet } from '@/app/api/auth/session/route';
import { POST as dispatchOptimizePost } from '@/app/api/dispatch/optimize/route';
import { POST as dispatchResetPost } from '@/app/api/dispatch/reset/route';
import { POST as dispatchSimulatePost } from '@/app/api/dispatch/simulate/route';
import { GET as incidentImageGet } from '@/app/api/incidents/[id]/image/route';
import { POST as incidentResolvePost } from '@/app/api/incidents/[id]/resolve/route';
import { POST as incidentVerifyPost } from '@/app/api/incidents/[id]/verify/route';
import { GET as incidentLookupGet } from '@/app/api/incidents/lookup/route';
import { POST as incidentsPost } from '@/app/api/incidents/route';
import { GET as stateGet } from '@/app/api/state/route';
import { GET as streamGet } from '@/app/api/stream/route';
import { POST as triagePost } from '@/app/api/triage/route';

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
    // 24 seeded total, 1 is isPrivate=true (inc_lko_07) -> 23 public open
    expect(publicBody.publicSummary.totalOpen).toBe(23);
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

// Valid minimal image byte fixtures
const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const WEBP_BYTES = Buffer.from([
  0x52, 0x49, 0x46, 0x46, // RIFF
  0x18, 0x00, 0x00, 0x00, // size
  0x57, 0x45, 0x42, 0x50, // WEBP
  0x56, 0x50, 0x38, 0x20,
]);

describe('API Security — Upload Bounds/Magic Bytes, Image Serving, Rate Limits & SSE Cleanup', () => {
  beforeAll(async () => {
    process.env.PGLITE_DATA_DIR = 'memory://';
    process.env.AUTO_SEED_DEMO = 'true';
    await getDb();
  });

  beforeEach(() => {
    resetRateLimits();
  });

  afterAll(async () => {
    await closeDb();
  });

  it('serves authenticated incident image with X-Content-Type-Options: nosniff and omits raw base64 from /api/state', async () => {
    const pngDataUrl = `data:image/png;base64,${PNG_BYTES.toString('base64')}`;
    const createRes = await incidentsPost(
      new Request('http://localhost/api/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.1.1' },
        body: JSON.stringify({
          cityCode: 'LKO',
          title: 'Image attachment test',
          description: 'Road pothole photo attached for inspection',
          lat: 26.85,
          lng: 80.95,
          areaType: 'urban',
          addressLabel: 'Hazratganj, Lucknow',
          language: 'en',
          imageDataUrl: pngDataUrl,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { id: string };

    const cookie = await loginAs('dispatcher', 'NagarPulse@2026');

    // Authenticated GET /api/state omits raw image_data_url and exposes hasImage + imageUrl
    const stateRes = await stateGet(
      new Request('http://localhost/api/state?city=LKO', {
        headers: { cookie },
      })
    );
    expect(stateRes.status).toBe(200);
    const stateText = await stateRes.text();
    expect(stateText).not.toContain('data:image/png;base64');
    const stateJson = JSON.parse(stateText) as {
      incidents: Array<{ id: string; hasImage: boolean; imageUrl: string | null }>;
    };
    const incDto = stateJson.incidents.find((i) => i.id === created.id);
    expect(incDto?.hasImage).toBe(true);
    expect(incDto?.imageUrl).toBe(`/api/incidents/${created.id}/image`);

    // Authenticated GET /api/incidents/[id]/image returns raw binary with nosniff
    const imgRes = await incidentImageGet(
      new Request(`http://localhost/api/incidents/${created.id}/image`, {
        headers: { cookie },
      }),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(imgRes.status).toBe(200);
    expect(imgRes.headers.get('content-type')).toBe('image/png');
    expect(imgRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(imgRes.headers.get('cache-control')).toBe('private, max-age=300');
    const returnedBytes = Buffer.from(await imgRes.arrayBuffer());
    expect(returnedBytes.equals(PNG_BYTES)).toBe(true);
  });

  it('rejects oversized raw bodies with HTTP 413 before JSON.parse', async () => {
    // 1. Declared Content-Length > 3.2MB
    const headerOverRes = await triagePost(
      new Request('http://localhost/api/triage', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(MAX_RAW_BODY_BYTES + 1024),
          'x-forwarded-for': '10.0.1.2',
        },
        body: JSON.stringify({ description: 'small body with giant content-length' }),
      })
    );
    expect(headerOverRes.status).toBe(413);

    // 2. Streamed malformed JSON exceeding 3.2MB without Content-Length -> still 413 (not 400)
    const oversizedMalformed = `{invalid-json:${'A'.repeat(MAX_RAW_BODY_BYTES + 1024)}`;
    const streamOverRes = await incidentsPost(
      new Request('http://localhost/api/incidents', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '10.0.1.3',
        },
        body: oversizedMalformed,
      })
    );
    expect(streamOverRes.status).toBe(413);
  });

  it('accepts valid JPEG/PNG/WebP magic bytes and rejects spoofed SVG, HTML, fake WebP, and MIME mismatches with 400', async () => {
    // Valid JPEG & WebP accepted on /api/triage
    for (const [mime, buf] of [
      ['image/jpeg', JPEG_BYTES],
      ['image/webp', WEBP_BYTES],
    ] as const) {
      const okRes = await triagePost(
        new Request('http://localhost/api/triage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.1.4' },
          body: JSON.stringify({
            description: 'Deep pothole outside station gate',
            imageDataUrl: `data:${mime};base64,${buf.toString('base64')}`,
          }),
        })
      );
      expect(okRes.status).toBe(200);
    }

    // Spoofed SVG disguised as PNG
    const svgB64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');
    // Spoofed HTML disguised as JPEG
    const htmlB64 = Buffer.from('<html><body>xss</body></html>').toString('base64');
    // Fake WebP: RIFF header without WEBP chunk ('AVI ')
    const fakeWebpB64 = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x41, 0x56, 0x49, 0x20,
    ]).toString('base64');
    // Spoofed MIME header: JPEG bytes labeled as image/png
    const mismatchB64 = JPEG_BYTES.toString('base64');

    const badPayloads = [
      `data:image/png;base64,${svgB64}`,
      `data:image/jpeg;base64,${htmlB64}`,
      `data:image/webp;base64,${fakeWebpB64}`,
      `data:image/png;base64,${mismatchB64}`,
      `data:image/svg+xml;base64,${svgB64}`,
    ];

    for (const badDataUrl of badPayloads) {
      const badRes = await triagePost(
        new Request('http://localhost/api/triage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.1.5' },
          body: JSON.stringify({
            description: 'Deep pothole outside station gate',
            imageDataUrl: badDataUrl,
          }),
        })
      );
      expect(badRes.status).toBe(400);
    }
  });

  it('enforces 429 rate limiting with Retry-After across login, incidents, triage, and lookup', async () => {
    // 1. Login: 10/min -> 11th returns 429
    for (let i = 0; i < 10; i += 1) {
      const r = await loginPost(
        new Request('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.1' },
          body: JSON.stringify({ username: 'dispatcher', password: 'wrong' }),
        })
      );
      expect(r.status).toBe(401);
    }
    const login429 = await loginPost(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.1' },
        body: JSON.stringify({ username: 'dispatcher', password: 'wrong' }),
      })
    );
    expect(login429.status).toBe(429);
    expect(Number(login429.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);

    // 2. Incidents: 15/min -> 16th returns 429
    for (let i = 0; i < 15; i += 1) {
      const r = await incidentsPost(
        new Request('http://localhost/api/incidents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.2' },
          body: JSON.stringify({ invalid: true }), // 400 after rate-limit check
        })
      );
      expect(r.status).toBe(400);
    }
    const inc429 = await incidentsPost(
      new Request('http://localhost/api/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.2' },
        body: JSON.stringify({ invalid: true }),
      })
    );
    expect(inc429.status).toBe(429);
    expect(Number(inc429.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);

    // 3. Triage: 20/min -> 21st returns 429
    for (let i = 0; i < 20; i += 1) {
      const r = await triagePost(
        new Request('http://localhost/api/triage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.3' },
          body: JSON.stringify({ description: 'Pothole near ward office' }),
        })
      );
      expect(r.status).toBe(200);
    }
    const triage429 = await triagePost(
      new Request('http://localhost/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.3' },
        body: JSON.stringify({ description: 'Pothole near ward office' }),
      })
    );
    expect(triage429.status).toBe(429);
    expect(Number(triage429.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);

    // 4. Lookup: 30/min -> 31st returns 429
    for (let i = 0; i < 30; i += 1) {
      const r = await incidentLookupGet(
        new Request('http://localhost/api/incidents/lookup?ref=NP-LKO-7F3K9M', {
          headers: { 'x-forwarded-for': '10.0.2.4' },
        })
      );
      expect(r.status).toBe(200);
    }
    const lookup429 = await incidentLookupGet(
      new Request('http://localhost/api/incidents/lookup?ref=NP-LKO-7F3K9M', {
        headers: { 'x-forwarded-for': '10.0.2.4' },
      })
    );
    expect(lookup429.status).toBe(429);
    expect(Number(lookup429.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
  });

  it('cleans up SSE subscriber immediately when request AbortController aborts', async () => {
    const cookie = await loginAs('dispatcher', 'NagarPulse@2026');
    const abortController = new AbortController();

    expect(getSseSubscriberCount()).toBe(0);

    const streamRes = await streamGet(
      new Request('http://localhost/api/stream', {
        headers: { cookie },
        signal: abortController.signal,
      })
    );
    expect(streamRes.status).toBe(200);
    expect(streamRes.headers.get('content-type')).toContain('text/event-stream');
    expect(getSseSubscriberCount()).toBe(1);

    const reader = streamRes.body!.getReader();
    const firstChunk = await reader.read();
    expect(firstChunk.done).toBe(false);
    const decoded = new TextDecoder().decode(firstChunk.value);
    expect(decoded).toContain('event: connected');

    abortController.abort();
    expect(getSseSubscriberCount()).toBe(0);
  });

  it('enforces lookup 429 rate limiting on GET /api/state?view=public&ref=...', async () => {
    for (let i = 0; i < 30; i += 1) {
      const res = await stateGet(
        new Request('http://localhost/api/state?view=public&ref=NP-LKO-7F3K9M', {
          headers: { 'x-forwarded-for': '10.0.2.9' },
        })
      );
      expect(res.status).toBe(200);
    }

    const blocked = await stateGet(
      new Request('http://localhost/api/state?view=public&ref=NP-LKO-7F3K9M', {
        headers: { 'x-forwarded-for': '10.0.2.9' },
      })
    );
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);

    // Public summary without `ref` remains accessible without consuming lookup quota
    const publicSummaryRes = await stateGet(
      new Request('http://localhost/api/state?view=public', {
        headers: { 'x-forwarded-for': '10.0.2.9' },
      })
    );
    expect(publicSummaryRes.status).toBe(200);
  });

  it('does not let whitespace-only imageDataUrl mask imageBase64 validation on /api/triage and /api/incidents', async () => {
    // 1. Whitespace imageDataUrl + invalid imageBase64 -> 400 (must NOT silently ignore imageBase64)
    const badTriageRes = await triagePost(
      new Request('http://localhost/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.10' },
        body: JSON.stringify({
          description: 'Deep pothole near school gate',
          imageDataUrl: '   ',
          imageBase64: 'not-valid-base64!!!',
          imageMime: 'image/png',
        }),
      })
    );
    expect(badTriageRes.status).toBe(400);

    // 2. Whitespace imageDataUrl + valid PNG imageBase64 on /api/triage -> 200
    const okTriageRes = await triagePost(
      new Request('http://localhost/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.10' },
        body: JSON.stringify({
          description: 'Deep pothole near school gate',
          imageDataUrl: '   ',
          imageBase64: PNG_BYTES.toString('base64'),
          imageMime: 'image/png',
        }),
      })
    );
    expect(okTriageRes.status).toBe(200);

    // 3. Whitespace imageDataUrl + valid PNG imageBase64 on /api/incidents -> persists image properly
    const okIncRes = await incidentsPost(
      new Request('http://localhost/api/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.11' },
        body: JSON.stringify({
          cityCode: 'LKO',
          title: 'Whitespace imageDataUrl fallback test',
          description: 'Pothole image provided via imageBase64 field',
          lat: 26.851,
          lng: 80.951,
          areaType: 'urban',
          addressLabel: 'Hazratganj, Lucknow',
          language: 'en',
          imageDataUrl: '   ',
          imageBase64: PNG_BYTES.toString('base64'),
          imageMime: 'image/png',
        }),
      })
    );
    expect(okIncRes.status).toBe(201);
    const created = (await okIncRes.json()) as { id: string };

    const cookie = await loginAs('dispatcher', 'NagarPulse@2026');
    const imgRes = await incidentImageGet(
      new Request(`http://localhost/api/incidents/${created.id}/image`, {
        headers: { cookie },
      }),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(imgRes.status).toBe(200);
    expect(Buffer.from(await imgRes.arrayBuffer()).equals(PNG_BYTES)).toBe(true);
  });

  it('protects and validates POST /api/dispatch/simulate', async () => {
    const unauth = await dispatchSimulatePost(
      new Request('http://localhost/api/dispatch/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cityCode: 'LKO', demandMultiplier: 1.5 }),
      })
    );
    expect(unauth.status).toBe(401);

    const cookie = await loginAs('dispatcher', 'NagarPulse@2026');
    const badBounds = await dispatchSimulatePost(
      new Request('http://localhost/api/dispatch/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ cityCode: 'LKO', demandMultiplier: 9.0 }),
      })
    );
    expect(badBounds.status).toBe(400);

    const okRes = await dispatchSimulatePost(
      new Request('http://localhost/api/dispatch/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          cityCode: 'LKO',
          demandMultiplier: 1.6,
          disabledVehicleIds: [],
          extraRapidVans: 1,
        }),
      })
    );
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as {
      simulated: { activeVehicles: number };
      baseline: { activeVehicles: number };
    };
    expect(body.simulated.activeVehicles).toBe(body.baseline.activeVehicles + 1);
  });
});
