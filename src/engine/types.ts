export type CivicCategory =
  | 'pothole'
  | 'garbage'
  | 'drainage'
  | 'streetlight'
  | 'water_supply'
  | 'hazard';

export type SeverityLevel = 'low' | 'medium' | 'high' | 'critical';

export type CityCode = 'LKO' | 'VNS' | 'KNU';

export type AreaType = 'urban' | 'rural';

export type VehicleType =
  | 'road_crew'
  | 'compactor_truck'
  | 'desilting_jetter'
  | 'electrical_ladder_van'
  | 'water_tanker_crew'
  | 'rapid_response_van';

export type VehicleStatus = 'available' | 'en_route' | 'servicing' | 'maintenance';

export type IncidentStatus =
  | 'reported'
  | 'triaged'
  | 'dispatched'
  | 'in_progress'
  | 'resolved';

export type ClusterStatus = 'open' | 'dispatched' | 'resolved';

export type ClassificationSource = 'gemini' | 'local-fallback' | 'human-override';

export type RoutingSource = 'osrm' | 'approximate-fallback';

export type SensitiveZoneType = 'hospital' | 'school' | 'transit' | 'panchayat_bhavan';

export interface SensitiveZone {
  id: string;
  name: string;
  type: SensitiveZoneType;
  lat: number;
  lng: number;
  cityCode?: CityCode;
}

export interface IncidentInput {
  id: string;
  cityCode: CityCode;
  category: CivicCategory;
  severity: SeverityLevel;
  urgencyScore: number;
  status: IncidentStatus;
  lat: number;
  lng: number;
  h3Index?: string;
  createdAtMs: number;
  title?: string;
  description?: string;
  areaType?: AreaType;
  addressLabel?: string;
}

export interface ClusterResult {
  id: string;
  cityCode: CityCode;
  category: CivicCategory;
  h3Index: string;
  h3Cells: string[];
  centerLat: number;
  centerLng: number;
  boundaryPolygon: [number, number][][];
  incidentIds: string[];
  incidents: IncidentInput[];
  corroborationCount: number;
  oldestCreatedAtMs: number;
  newestCreatedAtMs: number;
  maxSeverity: SeverityLevel;
  status: ClusterStatus;
  priorityScore?: number;
  priorityBreakdown?: PriorityBreakdown;
}

export interface PriorityFactor {
  key: 'severity' | 'corroboration' | 'sensitive_zone' | 'age_escalation';
  label: string;
  points: number;
  maxPoints: number;
  explanation: string;
}

export interface PriorityBreakdown {
  severityPoints: number;
  corroborationPoints: number;
  sensitiveZonePoints: number;
  ageEscalationPoints: number;
  totalScore: number;
  nearestSensitiveZone: {
    name: string;
    type: SensitiveZoneType;
    distanceMeters: number;
  } | null;
  factors: PriorityFactor[];
}

export interface VehicleSpec {
  id: string;
  code: string;
  name: string;
  cityCode: CityCode;
  vehicleType: VehicleType;
  capabilities: CivicCategory[];
  capacityUnits: number;
  depotLat: number;
  depotLng: number;
  status: VehicleStatus;
}

export interface Coordinate {
  lat: number;
  lng: number;
}

export interface RouteStop {
  clusterId: string;
  h3Index: string;
  category: CivicCategory;
  priorityScore: number;
  demandUnits: number;
  lat: number;
  lng: number;
  arrivalMin: number;
  departureMin: number;
  legDistanceKm: number;
  legDurationMin: number;
  routingSource: RoutingSource;
  isApproximate: boolean;
}

export interface RoutePlan {
  vehicleId: string;
  vehicleCode: string;
  vehicleName: string;
  vehicleType: VehicleType;
  depotLat: number;
  depotLng: number;
  stops: RouteStop[];
  waypoints: Coordinate[];
  polyline: [number, number][]; // [lng, lat][]
  totalDistanceKm: number;
  totalDurationMin: number;
  loadUnits: number;
  capacityUnits: number;
  routingSource: RoutingSource;
  isApproximate: boolean;
}

export type UnassignedClusterReason = 'NO_CAPABLE_VEHICLE' | 'CAPACITY_EXCEEDED';

export interface UnassignedCluster {
  clusterId: string;
  category: CivicCategory;
  demandUnits: number;
  priorityScore: number;
  reason: UnassignedClusterReason;
  detail: string;
}

export interface SolverTelemetry {
  algorithm: 'clarke-wright-2opt';
  iterations: number;
  savingsPairsEvaluated: number;
  twoOptSwaps: number;
  relocateMoves: number;
  computeTimeMs: number;
  feasibilityViolations: number;
  fifoFloorApplied: boolean;
  routingSource: RoutingSource;
  fallbackReason?: string;
}

export interface DispatchPlan {
  algorithm: 'clarke-wright-2opt';
  cityCode: CityCode | 'ALL';
  baselineDistanceKm: number;
  optimizedDistanceKm: number;
  baselineDurationMin: number;
  optimizedDurationMin: number;
  baselineUrgencyWeightedDelay: number;
  optimizedUrgencyWeightedDelay: number;
  baselineCompositeCost: number;
  optimizedCompositeCost: number;
  savingsPct: number;
  urgencyReductionPct: number;
  routingSource: RoutingSource;
  isApproximate: boolean;
  fallbackReason?: string;
  routes: RoutePlan[];
  baselineRoutes: RoutePlan[];
  unassignedClusters: UnassignedCluster[];
  telemetry: SolverTelemetry;
}

export interface VehicleSimulationState {
  vehicleId: string;
  vehicleCode: string;
  vehicleName: string;
  vehicleType: VehicleType;
  lat: number;
  lng: number;
  headingDeg: number;
  status: 'available' | 'en_route' | 'servicing' | 'completed';
  progressPct: number;
  currentStopIndex: number;
  totalStops: number;
  completedStopIds: string[];
  activeClusterId: string | null;
  etaNextStopSec: number | null;
}

export interface SimulationFrame {
  simulationStartedAtMs: number;
  nowMs: number;
  elapsedSec: number;
  vehicles: VehicleSimulationState[];
}

export interface TriageOutput {
  category: CivicCategory;
  severity: SeverityLevel;
  confidence: number;
  urgencyScore: number;
  summaryEn: string;
  summaryHi: string;
  recommendedVehicleType: VehicleType;
  reasoning: string;
  safetyFlags: string[];
}

export interface TriageInput {
  title?: string;
  description: string;
  language?: 'hi' | 'en';
  addressLabel?: string;
  imageBase64?: string;
  imageMimeType?: string;
}

export interface TriageResult {
  triage: TriageOutput;
  classificationSource: ClassificationSource;
  model: string;
  fallbackReason?: string;
}

export interface TriageOverrideInput {
  category?: CivicCategory;
  severity?: SeverityLevel;
  urgencyScore?: number;
  note?: string;
}

export interface TriageOverrideAudit {
  incidentId: string;
  operatorId: string;
  operatorRole: string;
  classificationSource: 'human-override';
  humanVerified: true;
  changedFields: string[];
  previous: {
    category: CivicCategory;
    severity: SeverityLevel;
    urgencyScore: number;
  };
  updated: {
    category: CivicCategory;
    severity: SeverityLevel;
    urgencyScore: number;
  };
  note: string;
  overriddenAtIso: string;
}
