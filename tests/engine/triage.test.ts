import type { GoogleGenAI } from '@google/genai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CATEGORY_TO_VEHICLE,
  TriageOutputSchema,
  applyHumanTriageOverride,
  classifyIncidentFallback,
  classifyIncidentWithGemini,
  getTriageJsonSchema,
  stripBase64DataUrlPrefix,
  type CivicCategory,
  type TriageOutput,
} from '@/engine';

const VALID_GEMINI_PAYLOAD: TriageOutput = {
  category: 'drainage',
  severity: 'high',
  confidence: 0.92,
  urgencyScore: 84,
  summaryEn: 'Severe waterlogging blocking main road near Hazratganj.',
  summaryHi: 'हजरतगंज के पास मुख्य मार्ग पर गंभीर जलभराव।',
  recommendedVehicleType: 'desilting_jetter',
  reasoning: 'Standing sewage and blocked storm drain affecting hospital access.',
  safetyFlags: ['near_hospital', 'waterlogging_risk'],
};

function makeMockClient(
  impl: (
    params: Record<string, unknown>,
    requestOptions?: Record<string, unknown>
  ) => Promise<unknown>
): Pick<GoogleGenAI, 'interactions'> {
  return {
    interactions: {
      create: vi.fn(impl),
    },
  } as unknown as Pick<GoogleGenAI, 'interactions'>;
}

describe('Triage Engine — JSON Schema & Data URL Sanitization', () => {
  it('strips unsupported $schema, $id, and definitions keys from getTriageJsonSchema()', () => {
    const schema = getTriageJsonSchema();
    expect(schema).not.toHaveProperty('$schema');
    expect(schema).not.toHaveProperty('$id');
    expect(schema).not.toHaveProperty('definitions');
    expect(schema).toHaveProperty('properties');
    expect(TriageOutputSchema.safeParse(VALID_GEMINI_PAYLOAD).success).toBe(true);
  });

  it('strips data:<mime>;base64, prefix and preserves raw base64 bytes', () => {
    const stripped = stripBase64DataUrlPrefix(
      '  data:IMAGE/PNG;base64,iVBORw0KGgoAAAANSUhEUg==  '
    );
    expect(stripped).toEqual({
      extractedMimeType: 'image/png',
      data: 'iVBORw0KGgoAAAANSUhEUg==',
    });

    const rawOnly = stripBase64DataUrlPrefix('AQIDBA==');
    expect(rawOnly).toEqual({ data: 'AQIDBA==' });
  });
});

describe('Triage Engine — Gemini Interactions API & Automatic Fallbacks', () => {
  const originalKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }
  });

  it('calls interactions.create with stripped base64 image payload, store:false, and validates via Zod', async () => {
    let capturedArgs: Record<string, unknown> | undefined;
    const mockClient = makeMockClient(async (params) => {
      capturedArgs = params;
      return {
        output_text: JSON.stringify(VALID_GEMINI_PAYLOAD),
      };
    });

    const result = await classifyIncidentWithGemini(
      {
        title: 'Waterlogging outside hospital',
        description: 'Naala jam hai aur ganda paani hospital gate tak bhar gaya hai',
        language: 'hi',
        addressLabel: 'Hazratganj, Lucknow',
        imageBase64: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
      },
      { client: mockClient, apiKey: 'test-key', model: 'gemini-3.5-flash-lite' }
    );

    expect(result.classificationSource).toBe('gemini');
    expect(result.model).toBe('gemini-3.5-flash-lite');
    expect(result.triage).toEqual(VALID_GEMINI_PAYLOAD);

    expect(capturedArgs).toBeDefined();
    expect(capturedArgs?.store).toBe(false);
    expect(capturedArgs?.model).toBe('gemini-3.5-flash-lite');
    const inputBlocks = capturedArgs?.input as Array<Record<string, unknown>>;
    expect(inputBlocks).toHaveLength(2);
    expect(inputBlocks[1]).toEqual({
      type: 'image',
      mime_type: 'image/webp',
      data: 'UklGRh4AAABXRUJQVlA4',
    });
    const responseFormat = capturedArgs?.response_format as Record<string, unknown>;
    expect(responseFormat.mime_type).toBe('application/json');
    expect(responseFormat.schema).not.toHaveProperty('$schema');
  });

  it('falls back to local-fallback automatically when GEMINI_API_KEY is missing', async () => {
    delete process.env.GEMINI_API_KEY;
    const result = await classifyIncidentWithGemini({
      description: 'मुख्य सड़क पर बड़ा गड्ढा है',
      language: 'hi',
    });

    expect(result.classificationSource).toBe('local-fallback');
    expect(result.triage.category).toBe('pothole');
    expect(result.fallbackReason).toContain('GEMINI_API_KEY');
  });

  it('falls back to local-fallback on HTTP 429 rate limit, malformed JSON, and Zod schema error', async () => {
    // 1. HTTP 429 error
    const client429 = makeMockClient(async () => {
      throw new Error('429 Too Many Requests: quota exceeded');
    });
    const res429 = await classifyIncidentWithGemini(
      { description: 'Live wire sparking near school gate', language: 'en' },
      { client: client429, apiKey: 'test-key' }
    );
    expect(res429.classificationSource).toBe('local-fallback');
    expect(res429.triage.category).toBe('hazard');
    expect(res429.triage.severity).toBe('critical');
    expect(res429.fallbackReason).toContain('429');

    // 2. Malformed JSON
    const clientBadJson = makeMockClient(async () => ({
      output_text: '{not valid json',
    }));
    const resBadJson = await classifyIncidentWithGemini(
      { description: 'Streetlight kharab hai aur andhera hai', language: 'hi' },
      { client: clientBadJson, apiKey: 'test-key' }
    );
    expect(resBadJson.classificationSource).toBe('local-fallback');
    expect(resBadJson.triage.category).toBe('streetlight');
    expect(resBadJson.fallbackReason).toBeTruthy();

    // 3. Zod validation failure (invalid category & out-of-range urgencyScore)
    const clientBadSchema = makeMockClient(async () => ({
      output_text: JSON.stringify({
        ...VALID_GEMINI_PAYLOAD,
        category: 'unknown_category',
        urgencyScore: 999,
      }),
    }));
    const resBadSchema = await classifyIncidentWithGemini(
      { description: 'कचरा गाड़ी तीन दिन से नहीं आई है', language: 'hi' },
      { client: clientBadSchema, apiKey: 'test-key' }
    );
    expect(resBadSchema.classificationSource).toBe('local-fallback');
    expect(resBadSchema.triage.category).toBe('garbage');
    expect(resBadSchema.fallbackReason).toBeTruthy();
  });
});

describe('Triage Engine — Bilingual Fallback (Devanagari Hindi, Hinglish, English)', () => {
  it.each<{
    label: string;
    description: string;
    addressLabel?: string;
    expectedCategory: CivicCategory;
    minUrgency: number;
    expectedFlag?: string;
  }>([
    {
      label: 'Devanagari pothole near school',
      description: 'सरकारी स्कूल के सामने सड़क में गहरा गड्ढा है',
      addressLabel: 'Alambagh, Lucknow',
      expectedCategory: 'pothole',
      minUrgency: 70,
      expectedFlag: 'near_school',
    },
    {
      label: 'Devanagari hazard live wire',
      description: 'बिजली का तार टूट कर गिरा है, करंट और चिंगारी निकल रही है',
      expectedCategory: 'hazard',
      minUrgency: 85,
      expectedFlag: 'public_safety_hazard',
    },
    {
      label: 'Hinglish drainage waterlogging near hospital',
      description: 'Nala jam hai aur hospital ke bahar ganda paani bhar gaya hai',
      expectedCategory: 'drainage',
      minUrgency: 70,
      expectedFlag: 'near_hospital',
    },
    {
      label: 'Hinglish garbage backlog',
      description: 'Mohalle mein kachra aur kooda jama hai, bahut badboo aa rahi hai',
      expectedCategory: 'garbage',
      minUrgency: 50,
    },
    {
      label: 'English streetlight outage',
      description: 'Street light pole has no light on the dark street near bus stand',
      expectedCategory: 'streetlight',
      minUrgency: 70,
      expectedFlag: 'near_transit_hub',
    },
    {
      label: 'Devanagari water supply disruption',
      description: 'तीन दिन से पेयजल पाइपलाइन फट गई है और पानी नहीं आ रहा है',
      expectedCategory: 'water_supply',
      minUrgency: 70,
    },
  ])(
    'classifies $label deterministically',
    ({ description, addressLabel, expectedCategory, minUrgency, expectedFlag }) => {
      const res = classifyIncidentFallback({ description, addressLabel });
      expect(res.classificationSource).toBe('local-fallback');
      expect(res.triage.category).toBe(expectedCategory);
      expect(res.triage.recommendedVehicleType).toBe(
        CATEGORY_TO_VEHICLE[expectedCategory]
      );
      expect(res.triage.urgencyScore).toBeGreaterThanOrEqual(minUrgency);
      if (expectedFlag) {
        expect(res.triage.safetyFlags).toContain(expectedFlag);
      }
      expect(TriageOutputSchema.safeParse(res.triage).success).toBe(true);
    }
  );
});

describe('Triage Engine — Human Override Immutable Audit Diff', () => {
  it('produces a frozen audit diff with classificationSource=human-override and changedFields', () => {
    const incident = {
      id: 'inc-101',
      category: 'pothole' as const,
      severity: 'medium' as const,
      urgencyScore: 52,
    };

    const audit = applyHumanTriageOverride(
      incident,
      {
        category: 'hazard',
        severity: 'critical',
        urgencyScore: 95,
        note: 'Exposed high-voltage cable inside road cavity',
      },
      { id: 'op-disp-1', role: 'dispatcher' },
      '2026-11-01T12:30:00.000Z'
    );

    expect(audit.classificationSource).toBe('human-override');
    expect(audit.humanVerified).toBe(true);
    expect(audit.incidentId).toBe('inc-101');
    expect(audit.operatorId).toBe('op-disp-1');
    expect(audit.operatorRole).toBe('dispatcher');
    expect(audit.changedFields).toEqual(['category', 'severity', 'urgencyScore']);
    expect(audit.previous).toEqual({
      category: 'pothole',
      severity: 'medium',
      urgencyScore: 52,
    });
    expect(audit.updated).toEqual({
      category: 'hazard',
      severity: 'critical',
      urgencyScore: 95,
    });
    expect(audit.overriddenAtIso).toBe('2026-11-01T12:30:00.000Z');

    expect(Object.isFrozen(audit)).toBe(true);
    expect(Object.isFrozen(audit.previous)).toBe(true);
    expect(Object.isFrozen(audit.updated)).toBe(true);

    // Original input snapshot remains unmodified
    expect(incident.category).toBe('pothole');
    expect(incident.severity).toBe('medium');
    expect(incident.urgencyScore).toBe(52);
  });

  it('rejects invalid override urgencyScore via Zod validation', () => {
    expect(() =>
      applyHumanTriageOverride(
        { id: 'inc-102', category: 'garbage', severity: 'low', urgencyScore: 30 },
        { urgencyScore: 150 },
        { id: 'op-admin', role: 'admin' }
      )
    ).toThrow();
  });
});
