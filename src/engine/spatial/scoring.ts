import {
  IncidentInput,
  PriorityBreakdown,
  PriorityFactor,
  SensitiveZone,
  SeverityLevel,
} from '../types';
import { haversineMeters } from './h3';

const SEVERITY_POINTS: Record<SeverityLevel, number> = {
  low: 8,
  medium: 16,
  high: 26,
  critical: 35,
};

const SEVERITY_RANK: Record<SeverityLevel, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

/**
 * Computes an explainable 0-100 deterministic priority score and factor breakdown
 * across 4 civic urgency dimensions:
 * - Severity (0-35)
 * - Citizen corroboration count (0-25)
 * - Proximity to sensitive civic zones (0-20)
 * - Open-ticket age escalation (0-20)
 */
export function computePriorityScore(
  clusterIncidents: IncidentInput[],
  sensitiveZones: SensitiveZone[],
  nowMs: number = Date.now()
): { score: number; breakdown: PriorityBreakdown } {
  if (clusterIncidents.length === 0) {
    const emptyFactors: PriorityFactor[] = [
      {
        key: 'severity',
        label: 'Severity Impact',
        points: 0,
        maxPoints: 35,
        explanation: 'No active incidents in cluster.',
      },
      {
        key: 'corroboration',
        label: 'Citizen Corroboration',
        points: 0,
        maxPoints: 25,
        explanation: '0 corroborating reports.',
      },
      {
        key: 'sensitive_zone',
        label: 'Sensitive Zone Proximity',
        points: 0,
        maxPoints: 20,
        explanation: 'No location available.',
      },
      {
        key: 'age_escalation',
        label: 'Open Age Escalation',
        points: 0,
        maxPoints: 20,
        explanation: '0 hours elapsed.',
      },
    ];
    return {
      score: 0,
      breakdown: {
        severityPoints: 0,
        corroborationPoints: 0,
        sensitiveZonePoints: 0,
        ageEscalationPoints: 0,
        totalScore: 0,
        nearestSensitiveZone: null,
        factors: emptyFactors,
      },
    };
  }

  // 1. Severity (0-35)
  let maxSeverity: SeverityLevel = clusterIncidents[0].severity;
  let oldestCreatedAtMs = clusterIncidents[0].createdAtMs;
  let sumLat = 0;
  let sumLng = 0;

  for (const inc of clusterIncidents) {
    if (SEVERITY_RANK[inc.severity] > SEVERITY_RANK[maxSeverity]) {
      maxSeverity = inc.severity;
    }
    if (inc.createdAtMs < oldestCreatedAtMs) {
      oldestCreatedAtMs = inc.createdAtMs;
    }
    sumLat += inc.lat;
    sumLng += inc.lng;
  }

  const severityPoints = SEVERITY_POINTS[maxSeverity];

  // 2. Corroboration (0-25)
  const count = clusterIncidents.length;
  const corroborationPoints = Math.min(25, 5 + (count - 1) * 5);

  // 3. Sensitive Zone Proximity (0-20)
  const centerLat = sumLat / count;
  const centerLng = sumLng / count;

  let nearestZone: SensitiveZone | null = null;
  let nearestDistanceMeters = Number.POSITIVE_INFINITY;

  for (const zone of sensitiveZones) {
    const dist = haversineMeters(centerLat, centerLng, zone.lat, zone.lng);
    if (dist < nearestDistanceMeters) {
      nearestDistanceMeters = dist;
      nearestZone = zone;
    }
  }

  let sensitiveZonePoints = 0;
  if (nearestZone !== null) {
    if (nearestDistanceMeters <= 250) {
      sensitiveZonePoints = 20;
    } else if (nearestDistanceMeters <= 600) {
      sensitiveZonePoints = 12;
    } else if (nearestDistanceMeters <= 1200) {
      sensitiveZonePoints = 5;
    }
  }

  // 4. Age Escalation (0-20)
  const hoursOldestOpen = Math.max(0, (nowMs - oldestCreatedAtMs) / 3_600_000);
  const ageEscalationPoints = Math.min(20, Math.floor(hoursOldestOpen / 6) * 2);

  const totalScore = Math.min(
    100,
    Math.max(0, severityPoints + corroborationPoints + sensitiveZonePoints + ageEscalationPoints)
  );

  const nearestRounded =
    nearestZone !== null && Number.isFinite(nearestDistanceMeters)
      ? Math.round(nearestDistanceMeters)
      : null;

  const factors: PriorityFactor[] = [
    {
      key: 'severity',
      label: 'Severity Impact',
      points: severityPoints,
      maxPoints: 35,
      explanation: `Highest reported severity in cluster is "${maxSeverity}" (+${severityPoints}/35 pts).`,
    },
    {
      key: 'corroboration',
      label: 'Citizen Corroboration',
      points: corroborationPoints,
      maxPoints: 25,
      explanation: `${count} independent report${count === 1 ? '' : 's'} within 850m & 72h (+${corroborationPoints}/25 pts).`,
    },
    {
      key: 'sensitive_zone',
      label: 'Sensitive Zone Proximity',
      points: sensitiveZonePoints,
      maxPoints: 20,
      explanation:
        nearestZone && nearestRounded !== null
          ? `${nearestRounded}m from ${nearestZone.name} (${nearestZone.type}) (+${sensitiveZonePoints}/20 pts).`
          : 'No sensitive zone within 1200m (0/20 pts).',
    },
    {
      key: 'age_escalation',
      label: 'Open Age Escalation',
      points: ageEscalationPoints,
      maxPoints: 20,
      explanation: `Oldest unresolved report open for ${hoursOldestOpen.toFixed(1)}h (+${ageEscalationPoints}/20 pts).`,
    },
  ];

  const breakdown: PriorityBreakdown = {
    severityPoints,
    corroborationPoints,
    sensitiveZonePoints,
    ageEscalationPoints,
    totalScore,
    nearestSensitiveZone:
      nearestZone && nearestRounded !== null
        ? {
            name: nearestZone.name,
            type: nearestZone.type,
            distanceMeters: nearestRounded,
          }
        : null,
    factors,
  };

  return { score: totalScore, breakdown };
}
