import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';

export const CivicCategorySchema = z.enum([
  'pothole',
  'garbage',
  'drainage',
  'streetlight',
  'water_supply',
  'hazard',
]);

export const SeverityLevelSchema = z.enum(['low', 'medium', 'high', 'critical']);

export const VehicleTypeSchema = z.enum([
  'road_crew',
  'compactor_truck',
  'desilting_jetter',
  'electrical_ladder_van',
  'water_tanker_crew',
  'rapid_response_van',
]);

export const TriageOutputSchema = z.object({
  category: CivicCategorySchema.describe('Primary civic issue category'),
  severity: SeverityLevelSchema.describe('Assessed severity level'),
  confidence: z
    .number()
    .min(0)
    .max(1)
    .describe('Classifier confidence between 0.0 and 1.0'),
  urgencyScore: z
    .number()
    .int()
    .min(1)
    .max(100)
    .describe('Actionable municipal urgency score from 1 to 100'),
  summaryEn: z.string().min(1).describe('Concise English summary for dispatchers'),
  summaryHi: z.string().min(1).describe('Concise Hindi summary for dispatchers'),
  recommendedVehicleType: VehicleTypeSchema.describe(
    'Recommended municipal response unit type'
  ),
  reasoning: z.string().min(1).describe('Short justification referencing symptoms and risk'),
  safetyFlags: z
    .array(z.string())
    .describe('List of safety or sensitive-zone risk indicators'),
});

export type TriageOutputParsed = z.infer<typeof TriageOutputSchema>;

function stripUnsupportedJsonSchemaKeys(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(stripUnsupportedJsonSchemaKeys);
  }
  if (node !== null && typeof node === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === '$schema' || key === '$id' || key === 'definitions') {
        continue;
      }
      cleaned[key] = stripUnsupportedJsonSchemaKeys(value);
    }
    return cleaned;
  }
  return node;
}

/**
 * Generates a Gemini-compatible JSON Schema from TriageOutputSchema by converting
 * with `zod-to-json-schema` and stripping `$schema` and unsupported metadata keys.
 */
export function getTriageJsonSchema(): Record<string, unknown> {
  const rawSchema = zodToJsonSchema(TriageOutputSchema, {
    target: 'jsonSchema7',
  });
  return stripUnsupportedJsonSchemaKeys(rawSchema) as Record<string, unknown>;
}
