export * from './types';

export {
  H3_RESOLUTION,
  toH3Res8,
  getH3Ring1,
  getCellBoundaryLngLat,
  getCellsUnionPolygonLngLat,
  haversineMeters,
} from './spatial/h3';

export {
  MAX_CLUSTER_DISTANCE_METERS,
  MAX_CLUSTER_TIME_WINDOW_MS,
  areCategoriesCompatible,
  shouldMergeIncidents,
  clusterIncidents,
} from './spatial/clustering';

export { computePriorityScore } from './spatial/scoring';

export {
  PUBLIC_OSRM_BASE_URL,
  UP_ROAD_CIRCUITY_FACTOR,
  DEFAULT_URBAN_SPEED_KMH,
  DEFAULT_OSRM_TIMEOUT_MS,
  DEFAULT_OSRM_MAX_RETRIES,
  DEFAULT_CACHE_MAX_ENTRIES,
  DEFAULT_CACHE_TTL_MS,
  DEFAULT_TRANSIENT_FAILURE_TTL_MS,
  OsrmLruTtlCache,
  clearOsrmCache,
  getDefaultOsrmCache,
  formatOsrmCoordinates,
  interpolateLegPolyline,
  computeApproximateLeg,
  getDistanceMatrixAndRoutes,
  getRoutePolyline,
} from './routing/osrm';
export type {
  RoutingLeg,
  DistanceMatrixResult,
  RoutePolylineResult,
  OsrmRequestOptions,
} from './routing/osrm';

export {
  clusterDemandUnits,
  canVehicleServeCluster,
  matchVehicleForCluster,
  selectBestVehicleForCluster,
} from './vrp/matcher';

export {
  STOP_SERVICE_DURATION_MIN,
  URGENCY_DELAY_WEIGHT,
  filterAssignableClusters,
  solveDispatch,
  solveDispatchAsync,
  simulateWhatIfDispatch,
} from './vrp/solver';
export type {
  DispatchDistanceMatrixInput,
  SolveDispatchOptions,
  SolveDispatchAsyncOptions,
  WhatIfScenarioInput,
  WhatIfVehicleLoadSummary,
  WhatIfSimulationResult,
} from './vrp/solver';

export {
  SERVICE_DURATION_SEC,
  computeSimulationSnapshot,
} from './simulation/fleet';
export type { SimulationSnapshotOptions } from './simulation/fleet';

export {
  CivicCategorySchema,
  SeverityLevelSchema,
  VehicleTypeSchema,
  TriageOutputSchema,
  getTriageJsonSchema,
} from './triage/schema';
export type { TriageOutputParsed } from './triage/schema';

export {
  CATEGORY_TO_VEHICLE,
  classifyIncidentFallback,
} from './triage/fallback';

export {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_TIMEOUT_MS,
  stripBase64DataUrlPrefix,
  classifyIncidentWithGemini,
} from './triage/gemini';
export type { GeminiTriageOptions } from './triage/gemini';

export { applyHumanTriageOverride } from './triage/override';
export type { IncidentTriageSnapshot, OperatorActor } from './triage/override';
