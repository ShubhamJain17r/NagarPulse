import { z } from 'zod';
import {
  CivicCategory,
  SeverityLevel,
  TriageOverrideAudit,
  TriageOverrideInput,
} from '../types';
import { CivicCategorySchema, SeverityLevelSchema } from './schema';

const TriageOverrideInputSchema = z.object({
  category: CivicCategorySchema.optional(),
  severity: SeverityLevelSchema.optional(),
  urgencyScore: z.number().int().min(1).max(100).optional(),
  note: z.string().trim().max(500).optional(),
});

export interface IncidentTriageSnapshot {
  id: string;
  category: CivicCategory;
  severity: SeverityLevel;
  urgencyScore: number;
}

export interface OperatorActor {
  id: string;
  role: string;
}

/**
 * Validates a human operator triage verification/override and produces an
 * immutable audit diff with `classificationSource: 'human-override'`.
 */
export function applyHumanTriageOverride(
  incident: IncidentTriageSnapshot,
  overrideInput: TriageOverrideInput,
  operator: OperatorActor,
  nowIso: string = new Date().toISOString()
): TriageOverrideAudit {
  const parsed = TriageOverrideInputSchema.parse(overrideInput);

  const nextCategory = parsed.category ?? incident.category;
  const nextSeverity = parsed.severity ?? incident.severity;
  const nextUrgencyScore = parsed.urgencyScore ?? incident.urgencyScore;

  const changedFields: string[] = [];
  if (nextCategory !== incident.category) changedFields.push('category');
  if (nextSeverity !== incident.severity) changedFields.push('severity');
  if (nextUrgencyScore !== incident.urgencyScore) changedFields.push('urgencyScore');

  return Object.freeze({
    incidentId: incident.id,
    operatorId: operator.id,
    operatorRole: operator.role,
    classificationSource: 'human-override' as const,
    humanVerified: true as const,
    changedFields,
    previous: Object.freeze({
      category: incident.category,
      severity: incident.severity,
      urgencyScore: incident.urgencyScore,
    }),
    updated: Object.freeze({
      category: nextCategory,
      severity: nextSeverity,
      urgencyScore: nextUrgencyScore,
    }),
    note: parsed.note ?? '',
    overriddenAtIso: nowIso,
  });
}
