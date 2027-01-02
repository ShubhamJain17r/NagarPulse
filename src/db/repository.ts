import crypto from 'node:crypto';
import {
  AreaType,
  CityCode,
  CivicCategory,
  ClassificationSource,
  ClusterResult,
  ClusterStatus,
  DispatchPlan,
  IncidentInput,
  IncidentStatus,
  PriorityBreakdown,
  RoutePlan,
  RoutingSource,
  SensitiveZone,
  SeverityLevel,
  SolverTelemetry,
  TriageResult,
  UnassignedCluster,
  VehicleSpec,
  VehicleStatus,
  VehicleType,
  applyHumanTriageOverride,
  classifyIncidentFallback,
  clusterIncidents,
  computePriorityScore,
  getCellsUnionPolygonLngLat,
  simulateWhatIfDispatch,
  solveDispatchAsync,
  toH3Res8,
} from '@/engine';
import type { WhatIfScenarioInput, WhatIfSimulationResult } from '@/engine';
import { getSensitiveZonesForCity, UP_LOCATIONS } from '@/data/up-locations';
import { DbClient, DbExecutor, parseJsonColumn, toCount, toIsoTimestamp } from './client';

// Crockford Base32 alphabet (excludes I, L, O, U to avoid visual ambiguity)
const CROCKFORD_BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const REFERENCE_CODE_REGEX = /^NP-(LKO|VNS|KNU)-[0-9A-HJKMNP-TV-Z]{6,}$/;

export function isValidReferenceCode(ref: string): boolean {
  return REFERENCE_CODE_REGEX.test(ref.trim().toUpperCase());
}

/**
 * Generates a high-entropy unguessable citizen tracking code:
 * `NP-<CITY>-<6 Crockford Base32 chars>` (30 bits of CSPRNG entropy).
 */
export function generateReferenceCode(cityCode: CityCode, length: number = 6): string {
  const bytes = crypto.randomBytes(length);
  let suffix = '';
  for (let i = 0; i < length; i += 1) {
    suffix += CROCKFORD_BASE32[bytes[i] % CROCKFORD_BASE32.length];
  }
  return `NP-${cityCode}-${suffix}`;
}

export function generateEntityId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export interface LocationHierarchy {
  district: string;
  wardName?: string | null;
  block?: string | null;
  gramPanchayat?: string | null;
  village?: string | null;
  landmark?: string | null;
}

export interface ActorInfo {
  id: string;
  role: string;
}

export interface IncidentRow {
  id: string;
  reference_code: string;
  idempotency_key: string | null;
  is_private: boolean;
  city_code: CityCode;
  cluster_id: string | null;
  title: string;
  description: string;
  category: CivicCategory;
  severity: SeverityLevel;
  urgency_score: number;
  status: IncidentStatus;
  lat: number;
  lng: number;
  h3_index: string;
  area_type: AreaType;
  address_label: string;
  location_hierarchy_json: unknown;
  reporter_name: string | null;
  reporter_phone: string | null;
  language: 'hi' | 'en';
  classification_source: ClassificationSource;
  ai_confidence: number;
  ai_reasoning: string | null;
  human_verified: boolean;
  human_override_category: CivicCategory | null;
  human_override_note: string | null;
  image_mime: string | null;
  image_size_bytes: number | null;
  image_data_url?: string | null;
  has_image?: boolean;
  is_demo_data: boolean;
  created_at: unknown;
  updated_at: unknown;
  resolved_at: unknown;
  resolved_by: string | null;
  resolution_note: string | null;
}

const INCIDENT_SUMMARY_SELECT = `
  id, reference_code, idempotency_key, is_private, city_code, cluster_id,
  title, description, category, severity, urgency_score, status,
  lat, lng, h3_index, area_type, address_label, location_hierarchy_json,
  reporter_name, reporter_phone, language,
  classification_source, ai_confidence, ai_reasoning,
  human_verified, human_override_category, human_override_note,
  image_mime, image_size_bytes, (image_data_url IS NOT NULL) AS has_image,
  is_demo_data, created_at, updated_at, resolved_at, resolved_by, resolution_note
`;

interface ClusterRow {
  id: string;
  city_code: CityCode;
  h3_index: string;
  category: CivicCategory;
  center_lat: number;
  center_lng: number;
  boundary_polygon_json: unknown;
  corroboration_count: number;
  priority_score: number;
  priority_breakdown_json: unknown;
  status: ClusterStatus;
  is_demo_data: boolean;
  created_at: unknown;
  updated_at: unknown;
}

interface VehicleRow {
  id: string;
  code: string;
  name: string;
  city_code: CityCode;
  vehicle_type: VehicleType;
  capabilities_json: unknown;
  capacity_units: number;
  depot_lat: number;
  depot_lng: number;
  status: VehicleStatus;
  is_demo_data: boolean;
}

interface DispatchRunRow {
  id: string;
  city_code: CityCode | 'ALL';
  algorithm: string;
  baseline_distance_km: number;
  optimized_distance_km: number;
  baseline_duration_min: number;
  optimized_duration_min: number;
  baseline_urgency_delay: number;
  optimized_urgency_delay: number;
  routing_source: RoutingSource;
  solver_telemetry_json: unknown;
  routes_json: unknown;
  simulation_started_at: unknown;
  is_demo_data: boolean;
  created_at: unknown;
}

interface AuditLogRow {
  id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  payload_json: unknown;
  created_at: unknown;
}

interface LocationRow {
  id: string;
  city_code: CityCode;
  city_name: string;
  area_type: AreaType;
  ward_name: string | null;
  district: string;
  block: string | null;
  gram_panchayat: string | null;
  village: string | null;
  landmark: string;
  lat: number;
  lng: number;
  sensitive_zone_type: 'hospital' | 'school' | 'transit' | 'panchayat_bhavan' | null;
  is_demo_data: boolean;
}

export interface MunicipalIncidentDto {
  id: string;
  referenceCode: string;
  isPrivate: boolean;
  cityCode: CityCode;
  clusterId: string | null;
  title: string;
  description: string;
  category: CivicCategory;
  severity: SeverityLevel;
  urgencyScore: number;
  status: IncidentStatus;
  lat: number;
  lng: number;
  h3Index: string;
  areaType: AreaType;
  addressLabel: string;
  locationHierarchy: LocationHierarchy;
  reporterName: string | null;
  reporterPhone: string | null;
  language: 'hi' | 'en';
  classificationSource: ClassificationSource;
  aiConfidence: number;
  aiReasoning: string | null;
  humanVerified: boolean;
  humanOverrideCategory: CivicCategory | null;
  humanOverrideNote: string | null;
  hasImage: boolean;
  imageUrl: string | null;
  imageMime: string | null;
  imageSizeBytes: number | null;
  isDemoData: boolean;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
  resolutionNote: string | null;
}

export interface ClusterDto {
  id: string;
  cityCode: CityCode;
  h3Index: string;
  category: CivicCategory;
  centerLat: number;
  centerLng: number;
  boundaryPolygon: [number, number][][];
  incidentIds: string[];
  corroborationCount: number;
  priorityScore: number;
  priorityBreakdown: PriorityBreakdown;
  status: ClusterStatus;
  isDemoData: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleDto {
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
  isDemoData: boolean;
}

export interface DispatchRunDto {
  id: string;
  cityCode: CityCode | 'ALL';
  algorithm: string;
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
  simulationStartedAt: string;
  isDemoData: boolean;
  createdAt: string;
}

export interface AuditLogDto {
  id: string;
  actorId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface PublicLookupPrivateDto {
  referenceCode: string;
  status: IncidentStatus;
  cityCode: CityCode;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  isPrivate: true;
  isDemoData: boolean;
}

export interface PublicLookupVisibleDto {
  referenceCode: string;
  title: string;
  category: CivicCategory;
  severity: SeverityLevel;
  status: IncidentStatus;
  addressLabel: string;
  areaType: AreaType;
  cityCode: CityCode;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
  isPrivate: false;
  isDemoData: boolean;
}

export type PublicLookupResult = PublicLookupPrivateDto | PublicLookupVisibleDto;

export interface MunicipalStateDto {
  cityCode: CityCode | 'ALL';
  locations: Array<{
    id: string;
    cityCode: CityCode;
    cityName: string;
    areaType: AreaType;
    wardName: string | null;
    district: string;
    block: string | null;
    gramPanchayat: string | null;
    village: string | null;
    landmark: string;
    lat: number;
    lng: number;
    sensitiveZoneType: 'hospital' | 'school' | 'transit' | 'panchayat_bhavan' | null;
    isDemoData: boolean;
  }>;
  incidents: MunicipalIncidentDto[];
  clusters: ClusterDto[];
  vehicles: VehicleDto[];
  latestDispatch: DispatchRunDto | null;
  auditLogs: AuditLogDto[];
  stats: {
    totalIncidents: number;
    openIncidents: number;
    dispatchedIncidents: number;
    resolvedIncidents: number;
    activeClusters: number;
    availableVehicles: number;
  };
  isDemoDataNotice: true;
}

export interface PublicStateDto {
  locations: typeof UP_LOCATIONS;
  publicSummary: {
    totalOpen: number;
    activeClusters: number;
    byCategory: Record<CivicCategory, number>;
  };
  lookup: PublicLookupResult | null;
  isDemoDataNotice: true;
}

function mapIncidentRowToDto(row: IncidentRow): MunicipalIncidentDto {
  const hasImage =
    typeof row.has_image === 'boolean'
      ? row.has_image
      : Boolean(row.image_data_url && row.image_data_url.length > 0);
  return {
    id: row.id,
    referenceCode: row.reference_code,
    isPrivate: Boolean(row.is_private),
    cityCode: row.city_code,
    clusterId: row.cluster_id,
    title: row.title,
    description: row.description,
    category: row.category,
    severity: row.severity,
    urgencyScore: Number(row.urgency_score),
    status: row.status,
    lat: Number(row.lat),
    lng: Number(row.lng),
    h3Index: row.h3_index,
    areaType: row.area_type,
    addressLabel: row.address_label,
    locationHierarchy: parseJsonColumn<LocationHierarchy>(row.location_hierarchy_json, {
      district: row.city_code,
    }),
    reporterName: row.reporter_name,
    reporterPhone: row.reporter_phone,
    language: row.language,
    classificationSource: row.classification_source,
    aiConfidence: Number(row.ai_confidence),
    aiReasoning: row.ai_reasoning,
    humanVerified: Boolean(row.human_verified),
    humanOverrideCategory: row.human_override_category,
    humanOverrideNote: row.human_override_note,
    hasImage,
    imageUrl: hasImage ? `/api/incidents/${row.id}/image` : null,
    imageMime: row.image_mime,
    imageSizeBytes: row.image_size_bytes !== null ? Number(row.image_size_bytes) : null,
    isDemoData: Boolean(row.is_demo_data),
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
    resolvedAt: row.resolved_at ? toIsoTimestamp(row.resolved_at) : null,
    resolvedBy: row.resolved_by,
    resolutionNote: row.resolution_note,
  };
}

function mapClusterRowToDto(row: ClusterRow, incidentIds: string[] = []): ClusterDto {
  return {
    id: row.id,
    cityCode: row.city_code,
    h3Index: row.h3_index,
    category: row.category,
    centerLat: Number(row.center_lat),
    centerLng: Number(row.center_lng),
    boundaryPolygon: parseJsonColumn<[number, number][][]>(row.boundary_polygon_json, []),
    incidentIds,
    corroborationCount: Number(row.corroboration_count),
    priorityScore: Number(row.priority_score),
    priorityBreakdown: parseJsonColumn<PriorityBreakdown>(row.priority_breakdown_json, {
      severityPoints: 0,
      corroborationPoints: 0,
      sensitiveZonePoints: 0,
      ageEscalationPoints: 0,
      totalScore: Number(row.priority_score),
      nearestSensitiveZone: null,
      factors: [],
    }),
    status: row.status,
    isDemoData: Boolean(row.is_demo_data),
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
  };
}

function mapVehicleRowToDto(row: VehicleRow): VehicleDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    cityCode: row.city_code,
    vehicleType: row.vehicle_type,
    capabilities: parseJsonColumn<CivicCategory[]>(row.capabilities_json, []),
    capacityUnits: Number(row.capacity_units),
    depotLat: Number(row.depot_lat),
    depotLng: Number(row.depot_lng),
    status: row.status,
    isDemoData: Boolean(row.is_demo_data),
  };
}

function mapDispatchRunRowToDto(row: DispatchRunRow): DispatchRunDto {
  const routes = parseJsonColumn<RoutePlan[]>(row.routes_json, []);
  const rawTelemetry = parseJsonColumn<
    Partial<SolverTelemetry> & {
      baselineRoutes?: RoutePlan[];
      unassignedClusters?: UnassignedCluster[];
      savingsPct?: number;
      urgencyReductionPct?: number;
      baselineCompositeCost?: number;
      optimizedCompositeCost?: number;
    }
  >(row.solver_telemetry_json, {});

  const baselineDistanceKm = Number(row.baseline_distance_km);
  const optimizedDistanceKm = Number(row.optimized_distance_km);
  const baselineUrgencyWeightedDelay = Number(row.baseline_urgency_delay);
  const optimizedUrgencyWeightedDelay = Number(row.optimized_urgency_delay);

  const savingsPct =
    typeof rawTelemetry.savingsPct === 'number'
      ? rawTelemetry.savingsPct
      : baselineDistanceKm > 0
        ? Number((((baselineDistanceKm - optimizedDistanceKm) / baselineDistanceKm) * 100).toFixed(2))
        : 0;

  const urgencyReductionPct =
    typeof rawTelemetry.urgencyReductionPct === 'number'
      ? rawTelemetry.urgencyReductionPct
      : baselineUrgencyWeightedDelay > 0
        ? Number(
            (
              ((baselineUrgencyWeightedDelay - optimizedUrgencyWeightedDelay) /
                baselineUrgencyWeightedDelay) *
              100
            ).toFixed(2)
          )
        : 0;

  const telemetry: SolverTelemetry = {
    algorithm: 'clarke-wright-2opt',
    iterations: Number(rawTelemetry.iterations ?? 0),
    savingsPairsEvaluated: Number(rawTelemetry.savingsPairsEvaluated ?? 0),
    twoOptSwaps: Number(rawTelemetry.twoOptSwaps ?? 0),
    relocateMoves: Number(rawTelemetry.relocateMoves ?? 0),
    computeTimeMs: Number(rawTelemetry.computeTimeMs ?? 0),
    feasibilityViolations: Number(rawTelemetry.feasibilityViolations ?? 0),
    fifoFloorApplied: Boolean(rawTelemetry.fifoFloorApplied ?? false),
    routingSource: rawTelemetry.routingSource ?? row.routing_source,
    fallbackReason: rawTelemetry.fallbackReason,
  };

  return {
    id: row.id,
    cityCode: row.city_code,
    algorithm: row.algorithm,
    baselineDistanceKm,
    optimizedDistanceKm,
    baselineDurationMin: Number(row.baseline_duration_min),
    optimizedDurationMin: Number(row.optimized_duration_min),
    baselineUrgencyWeightedDelay,
    optimizedUrgencyWeightedDelay,
    baselineCompositeCost: Number(
      rawTelemetry.baselineCompositeCost ?? baselineDistanceKm + 0.04 * baselineUrgencyWeightedDelay
    ),
    optimizedCompositeCost: Number(
      rawTelemetry.optimizedCompositeCost ??
        optimizedDistanceKm + 0.04 * optimizedUrgencyWeightedDelay
    ),
    savingsPct,
    urgencyReductionPct,
    routingSource: row.routing_source,
    isApproximate: row.routing_source === 'approximate-fallback',
    fallbackReason: telemetry.fallbackReason,
    routes,
    baselineRoutes: rawTelemetry.baselineRoutes ?? [],
    unassignedClusters: rawTelemetry.unassignedClusters ?? [],
    telemetry,
    simulationStartedAt: toIsoTimestamp(row.simulation_started_at),
    isDemoData: Boolean(row.is_demo_data),
    createdAt: toIsoTimestamp(row.created_at),
  };
}

function mapAuditRowToDto(row: AuditLogRow): AuditLogDto {
  return {
    id: row.id,
    actorId: row.actor_id,
    actorRole: row.actor_role,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    payload: parseJsonColumn<Record<string, unknown>>(row.payload_json, {}),
    createdAt: toIsoTimestamp(row.created_at),
  };
}

function toIncidentInput(row: IncidentRow): IncidentInput {
  return {
    id: row.id,
    cityCode: row.city_code,
    category: row.category,
    severity: row.severity,
    urgencyScore: Number(row.urgency_score),
    status: row.status,
    lat: Number(row.lat),
    lng: Number(row.lng),
    h3Index: row.h3_index,
    createdAtMs: new Date(toIsoTimestamp(row.created_at)).getTime(),
    title: row.title,
    description: row.description,
    areaType: row.area_type,
    addressLabel: row.address_label,
  };
}

async function fetchSensitiveZonesInTx(
  tx: DbExecutor,
  cityCode: CityCode
): Promise<SensitiveZone[]> {
  const res = await tx.query<LocationRow>(
    `SELECT * FROM locations WHERE city_code = $1 AND sensitive_zone_type IS NOT NULL`,
    [cityCode]
  );
  if (res.rows.length > 0) {
    return res.rows.map((r) => ({
      id: r.id,
      name: r.landmark,
      type: r.sensitive_zone_type!,
      lat: Number(r.lat),
      lng: Number(r.lng),
      cityCode: r.city_code,
    }));
  }
  return getSensitiveZonesForCity(cityCode);
}

/**
 * Recomputes H3 clusters and explainable 0-100 priority scores for a city inside
 * the caller's transaction, keeping resolved-only historical clusters marked `resolved`.
 */
export async function recomputeCityClustersInTx(
  tx: DbExecutor,
  cityCode: CityCode,
  nowMs: number = Date.now()
): Promise<ClusterDto[]> {
  const incRes = await tx.query<IncidentRow>(
    `SELECT * FROM incidents WHERE city_code = $1 ORDER BY created_at ASC, id ASC`,
    [cityCode]
  );

  const unresolvedRows = incRes.rows.filter((r) => r.status !== 'resolved');
  const resolvedRows = incRes.rows.filter((r) => r.status === 'resolved');
  const demoById = new Map<string, boolean>(
    incRes.rows.map((r) => [r.id, Boolean(r.is_demo_data)])
  );

  const sensitiveZones = await fetchSensitiveZonesInTx(tx, cityCode);
  const computed = clusterIncidents(unresolvedRows.map(toIncidentInput));
  const nowIso = new Date(nowMs).toISOString();

  const activeClusterIds = new Set<string>();
  const clusterDtos: ClusterDto[] = [];

  if (computed.length > 0) {
    const ids: string[] = [];
    const cityCodes: string[] = [];
    const h3Indices: string[] = [];
    const categories: string[] = [];
    const centerLats: number[] = [];
    const centerLngs: number[] = [];
    const boundaries: string[] = [];
    const corrobCounts: number[] = [];
    const priorityScores: number[] = [];
    const breakdowns: string[] = [];
    const statuses: string[] = [];
    const demoFlags: boolean[] = [];
    const createdIsos: string[] = [];
    const updatedIsos: string[] = [];
    const incUpdateIds: string[] = [];
    const incUpdateClusterIds: string[] = [];

    for (const cluster of computed) {
      activeClusterIds.add(cluster.id);
      const { score, breakdown } = computePriorityScore(cluster.incidents, sensitiveZones, nowMs);
      const isDemoCluster = cluster.incidentIds.every((id) => demoById.get(id) ?? false);
      const createdIso = new Date(cluster.oldestCreatedAtMs).toISOString();

      ids.push(cluster.id);
      cityCodes.push(cluster.cityCode);
      h3Indices.push(cluster.h3Index);
      categories.push(cluster.category);
      centerLats.push(cluster.centerLat);
      centerLngs.push(cluster.centerLng);
      boundaries.push(JSON.stringify(cluster.boundaryPolygon));
      corrobCounts.push(cluster.corroborationCount);
      priorityScores.push(score);
      breakdowns.push(JSON.stringify(breakdown));
      statuses.push(cluster.status);
      demoFlags.push(isDemoCluster);
      createdIsos.push(createdIso);
      updatedIsos.push(nowIso);

      for (const incidentId of cluster.incidentIds) {
        incUpdateIds.push(incidentId);
        incUpdateClusterIds.push(cluster.id);
      }

      clusterDtos.push({
        id: cluster.id,
        cityCode: cluster.cityCode,
        h3Index: cluster.h3Index,
        category: cluster.category,
        centerLat: cluster.centerLat,
        centerLng: cluster.centerLng,
        boundaryPolygon: cluster.boundaryPolygon,
        incidentIds: cluster.incidentIds,
        corroborationCount: cluster.corroborationCount,
        priorityScore: score,
        priorityBreakdown: breakdown,
        status: cluster.status,
        isDemoData: isDemoCluster,
        createdAt: createdIso,
        updatedAt: nowIso,
      });
    }

    await tx.query(
      `
      INSERT INTO incident_clusters (
        id, city_code, h3_index, category, center_lat, center_lng,
        boundary_polygon_json, corroboration_count, priority_score,
        priority_breakdown_json, status, is_demo_data, created_at, updated_at
      )
      SELECT
        u.id, u.city_code, u.h3_index, u.category, u.center_lat, u.center_lng,
        u.boundary_polygon_json::jsonb, u.corroboration_count, u.priority_score,
        u.priority_breakdown_json::jsonb, u.status, u.is_demo_data, u.created_at::timestamptz, u.updated_at::timestamptz
      FROM UNNEST(
        $1::text[], $2::text[], $3::text[], $4::text[], $5::double precision[], $6::double precision[],
        $7::text[], $8::integer[], $9::double precision[],
        $10::text[], $11::text[], $12::boolean[], $13::text[], $14::text[]
      ) AS u(
        id, city_code, h3_index, category, center_lat, center_lng,
        boundary_polygon_json, corroboration_count, priority_score,
        priority_breakdown_json, status, is_demo_data, created_at, updated_at
      )
      ON CONFLICT (id) DO UPDATE SET
        h3_index = EXCLUDED.h3_index,
        category = EXCLUDED.category,
        center_lat = EXCLUDED.center_lat,
        center_lng = EXCLUDED.center_lng,
        boundary_polygon_json = EXCLUDED.boundary_polygon_json,
        corroboration_count = EXCLUDED.corroboration_count,
        priority_score = EXCLUDED.priority_score,
        priority_breakdown_json = EXCLUDED.priority_breakdown_json,
        status = EXCLUDED.status,
        is_demo_data = EXCLUDED.is_demo_data,
        updated_at = EXCLUDED.updated_at
      `,
      [
        ids,
        cityCodes,
        h3Indices,
        categories,
        centerLats,
        centerLngs,
        boundaries,
        corrobCounts,
        priorityScores,
        breakdowns,
        statuses,
        demoFlags,
        createdIsos,
        updatedIsos,
      ]
    );

    if (incUpdateIds.length > 0) {
      await tx.query(
        `
        UPDATE incidents AS i
        SET cluster_id = v.cluster_id
        FROM UNNEST($1::text[], $2::text[]) AS v(id, cluster_id)
        WHERE i.id = v.id
        `,
        [incUpdateIds, incUpdateClusterIds]
      );
    }
  }

  // Handle clusters no longer containing unresolved incidents (batched)
  const existingClustersRes = await tx.query<{ id: string }>(
    `SELECT id FROM incident_clusters WHERE city_code = $1`,
    [cityCode]
  );
  const resolvedReferencedClusterIds = new Set(
    resolvedRows.map((r) => r.cluster_id).filter((id): id is string => Boolean(id))
  );

  const staleToResolve: string[] = [];
  const staleToDelete: string[] = [];
  for (const row of existingClustersRes.rows) {
    if (activeClusterIds.has(row.id)) continue;
    if (resolvedReferencedClusterIds.has(row.id)) {
      staleToResolve.push(row.id);
    } else {
      staleToDelete.push(row.id);
    }
  }

  if (staleToResolve.length > 0) {
    const { breakdown } = computePriorityScore([], sensitiveZones, nowMs);
    await tx.query(
      `
      UPDATE incident_clusters
      SET status = 'resolved',
          corroboration_count = 0,
          priority_score = 0,
          priority_breakdown_json = $2::jsonb,
          updated_at = $3
      WHERE id = ANY($1::text[])
      `,
      [staleToResolve, JSON.stringify(breakdown), nowIso]
    );
  }

  if (staleToDelete.length > 0) {
    await tx.query(`DELETE FROM incident_clusters WHERE id = ANY($1::text[])`, [
      staleToDelete,
    ]);
  }

  return clusterDtos;
}

export async function insertAuditLogInTx(
  tx: DbExecutor,
  entry: {
    actorId: string;
    actorRole: string;
    action:
      | 'incident_created'
      | 'triage_overridden'
      | 'dispatch_optimized'
      | 'dispatch_reset'
      | 'incident_resolved'
      | 'operator_login';
    entityType: string;
    entityId: string;
    payload: Record<string, unknown>;
    createdAtIso?: string;
  }
): Promise<AuditLogDto> {
  const id = generateEntityId('aud');
  const createdAt = entry.createdAtIso ?? new Date().toISOString();
  await tx.query(
    `
    INSERT INTO audit_logs (
      id, actor_id, actor_role, action, entity_type, entity_id, payload_json, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
    `,
    [
      id,
      entry.actorId,
      entry.actorRole,
      entry.action,
      entry.entityType,
      entry.entityId,
      JSON.stringify(entry.payload),
      createdAt,
    ]
  );

  return {
    id,
    actorId: entry.actorId,
    actorRole: entry.actorRole,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    payload: entry.payload,
    createdAt,
  };
}

export interface CreateIncidentInput {
  idempotencyKey?: string;
  isPrivate?: boolean;
  cityCode: CityCode;
  title: string;
  description: string;
  lat: number;
  lng: number;
  areaType: AreaType;
  addressLabel: string;
  locationHierarchy: LocationHierarchy;
  reporterName?: string | null;
  reporterPhone?: string | null;
  language: 'hi' | 'en';
  triageResult: TriageResult;
  imageMime?: string | null;
  imageSizeBytes?: number | null;
  imageDataUrl?: string | null;
  isDemoData?: boolean;
}

export interface CreateIncidentOutput {
  isDuplicate: boolean;
  incident: MunicipalIncidentDto;
  clusterId: string | null;
  triage: TriageResult['triage'];
  classificationSource: ClassificationSource;
}

export async function createIncidentIdempotent(
  db: DbClient,
  input: CreateIncidentInput
): Promise<CreateIncidentOutput> {
  return db.transaction(async (tx) => {
    const id = generateEntityId('inc');
    const h3Index = toH3Res8(input.lat, input.lng);
    const nowIso = new Date().toISOString();
    const idempotencyKey =
      input.idempotencyKey && input.idempotencyKey.trim().length > 0
        ? input.idempotencyKey.trim()
        : null;

    let insertedRow: IncidentRow | null = null;

    if (idempotencyKey) {
      const referenceCode = generateReferenceCode(input.cityCode, 6);
      const insertRes = await tx.query<IncidentRow>(
        `
        INSERT INTO incidents (
          id, reference_code, idempotency_key, is_private, city_code, cluster_id,
          title, description, category, severity, urgency_score, status,
          lat, lng, h3_index, area_type, address_label, location_hierarchy_json,
          reporter_name, reporter_phone, language,
          classification_source, ai_confidence, ai_reasoning,
          human_verified, image_mime, image_size_bytes, image_data_url,
          is_demo_data, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, NULL,
          $6, $7, $8, $9, $10, 'triaged',
          $11, $12, $13, $14, $15, $16::jsonb,
          $17, $18, $19,
          $20, $21, $22,
          FALSE, $23, $24, $25,
          $26, $27, $27
        )
        ON CONFLICT (idempotency_key) DO NOTHING
        RETURNING *
        `,
        [
          id,
          referenceCode,
          idempotencyKey,
          Boolean(input.isPrivate),
          input.cityCode,
          input.title,
          input.description,
          input.triageResult.triage.category,
          input.triageResult.triage.severity,
          input.triageResult.triage.urgencyScore,
          input.lat,
          input.lng,
          h3Index,
          input.areaType,
          input.addressLabel,
          JSON.stringify(input.locationHierarchy),
          input.reporterName ?? null,
          input.reporterPhone ?? null,
          input.language,
          input.triageResult.classificationSource,
          input.triageResult.triage.confidence,
          input.triageResult.triage.reasoning,
          input.imageMime ?? null,
          input.imageSizeBytes ?? null,
          input.imageDataUrl ?? null,
          Boolean(input.isDemoData),
          nowIso,
        ]
      );

      if (insertRes.rowCount === 0 || insertRes.rows.length === 0) {
        const existingRes = await tx.query<IncidentRow>(
          `SELECT * FROM incidents WHERE idempotency_key = $1 LIMIT 1`,
          [idempotencyKey]
        );
        const existing = existingRes.rows[0];
        if (!existing) {
          throw new Error('Idempotent incident conflict lookup failed');
        }
        const dto = mapIncidentRowToDto(existing);
        return {
          isDuplicate: true,
          incident: dto,
          clusterId: dto.clusterId,
          triage: {
            category: dto.category,
            severity: dto.severity,
            confidence: dto.aiConfidence,
            urgencyScore: dto.urgencyScore,
            summaryEn: input.triageResult.triage.summaryEn,
            summaryHi: input.triageResult.triage.summaryHi,
            recommendedVehicleType: input.triageResult.triage.recommendedVehicleType,
            reasoning: dto.aiReasoning ?? '',
            safetyFlags: input.triageResult.triage.safetyFlags,
          },
          classificationSource: dto.classificationSource,
        };
      }

      insertedRow = insertRes.rows[0];
    } else {
      // Retry reference code generation if an astronomically rare collision happens
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const referenceCode = generateReferenceCode(input.cityCode, 6);
        const insertRes = await tx.query<IncidentRow>(
          `
          INSERT INTO incidents (
            id, reference_code, idempotency_key, is_private, city_code, cluster_id,
            title, description, category, severity, urgency_score, status,
            lat, lng, h3_index, area_type, address_label, location_hierarchy_json,
            reporter_name, reporter_phone, language,
            classification_source, ai_confidence, ai_reasoning,
            human_verified, image_mime, image_size_bytes, image_data_url,
            is_demo_data, created_at, updated_at
          ) VALUES (
            $1, $2, NULL, $3, $4, NULL,
            $5, $6, $7, $8, $9, 'triaged',
            $10, $11, $12, $13, $14, $15::jsonb,
            $16, $17, $18,
            $19, $20, $21,
            FALSE, $22, $23, $24,
            $25, $26, $26
          )
          ON CONFLICT (reference_code) DO NOTHING
          RETURNING *
          `,
          [
            id,
            referenceCode,
            Boolean(input.isPrivate),
            input.cityCode,
            input.title,
            input.description,
            input.triageResult.triage.category,
            input.triageResult.triage.severity,
            input.triageResult.triage.urgencyScore,
            input.lat,
            input.lng,
            h3Index,
            input.areaType,
            input.addressLabel,
            JSON.stringify(input.locationHierarchy),
            input.reporterName ?? null,
            input.reporterPhone ?? null,
            input.language,
            input.triageResult.classificationSource,
            input.triageResult.triage.confidence,
            input.triageResult.triage.reasoning,
            input.imageMime ?? null,
            input.imageSizeBytes ?? null,
            input.imageDataUrl ?? null,
            Boolean(input.isDemoData),
            nowIso,
          ]
        );
        if (insertRes.rows.length > 0) {
          insertedRow = insertRes.rows[0];
          break;
        }
      }
    }

    if (!insertedRow) {
      throw new Error('Failed to create incident record');
    }

    await recomputeCityClustersInTx(tx, input.cityCode);

    const refreshedRes = await tx.query<IncidentRow>(
      `SELECT * FROM incidents WHERE id = $1 LIMIT 1`,
      [insertedRow.id]
    );
    const finalRow = refreshedRes.rows[0] ?? insertedRow;
    const dto = mapIncidentRowToDto(finalRow);

    await insertAuditLogInTx(tx, {
      actorId: 'citizen',
      actorRole: 'citizen',
      action: 'incident_created',
      entityType: 'incident',
      entityId: dto.id,
      payload: {
        referenceCode: dto.referenceCode,
        cityCode: dto.cityCode,
        category: dto.category,
        severity: dto.severity,
        urgencyScore: dto.urgencyScore,
        clusterId: dto.clusterId,
        classificationSource: dto.classificationSource,
        isPrivate: dto.isPrivate,
      },
      createdAtIso: nowIso,
    });

    return {
      isDuplicate: false,
      incident: dto,
      clusterId: dto.clusterId,
      triage: input.triageResult.triage,
      classificationSource: dto.classificationSource,
    };
  });
}

export async function getMunicipalState(
  db: DbClient,
  cityCode?: CityCode | 'ALL'
): Promise<MunicipalStateDto> {
  const filterCity = cityCode && cityCode !== 'ALL' ? cityCode : null;

  const [
    locationsRes,
    incidentsRes,
    clustersRes,
    vehiclesRes,
    dispatchRes,
    auditRes,
  ] = await Promise.all([
    filterCity
      ? db.query<LocationRow>(
          `SELECT * FROM locations WHERE city_code = $1 ORDER BY area_type ASC, id ASC`,
          [filterCity]
        )
      : db.query<LocationRow>(
          `SELECT * FROM locations ORDER BY city_code ASC, area_type ASC, id ASC`
        ),
    filterCity
      ? db.query<IncidentRow>(
          `SELECT ${INCIDENT_SUMMARY_SELECT} FROM incidents WHERE city_code = $1 ORDER BY created_at DESC`,
          [filterCity]
        )
      : db.query<IncidentRow>(
          `SELECT ${INCIDENT_SUMMARY_SELECT} FROM incidents ORDER BY created_at DESC`
        ),
    filterCity
      ? db.query<ClusterRow>(
          `SELECT * FROM incident_clusters WHERE city_code = $1 ORDER BY priority_score DESC, created_at ASC`,
          [filterCity]
        )
      : db.query<ClusterRow>(
          `SELECT * FROM incident_clusters ORDER BY priority_score DESC, created_at ASC`
        ),
    filterCity
      ? db.query<VehicleRow>(
          `SELECT * FROM vehicles WHERE city_code = $1 ORDER BY code ASC`,
          [filterCity]
        )
      : db.query<VehicleRow>(`SELECT * FROM vehicles ORDER BY city_code ASC, code ASC`),
    filterCity
      ? db.query<DispatchRunRow>(
          `SELECT * FROM dispatch_runs WHERE city_code = $1 OR city_code = 'ALL' ORDER BY created_at DESC LIMIT 1`,
          [filterCity]
        )
      : db.query<DispatchRunRow>(
          `SELECT * FROM dispatch_runs ORDER BY created_at DESC LIMIT 1`
        ),
    db.query<AuditLogRow>(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100`),
  ]);

  const incidents = incidentsRes.rows.map(mapIncidentRowToDto);
  const incidentIdsByCluster = new Map<string, string[]>();
  for (const inc of incidents) {
    if (!inc.clusterId) continue;
    const list = incidentIdsByCluster.get(inc.clusterId) ?? [];
    list.push(inc.id);
    incidentIdsByCluster.set(inc.clusterId, list);
  }
  const clusters = clustersRes.rows.map((row) =>
    mapClusterRowToDto(row, incidentIdsByCluster.get(row.id) ?? [])
  );
  const vehicles = vehiclesRes.rows.map(mapVehicleRowToDto);
  const latestDispatch = dispatchRes.rows[0] ? mapDispatchRunRowToDto(dispatchRes.rows[0]) : null;
  const auditLogs = auditRes.rows.map(mapAuditRowToDto);

  const openIncidents = incidents.filter(
    (i) => i.status === 'reported' || i.status === 'triaged'
  ).length;
  const dispatchedIncidents = incidents.filter(
    (i) => i.status === 'dispatched' || i.status === 'in_progress'
  ).length;
  const resolvedIncidents = incidents.filter((i) => i.status === 'resolved').length;
  const activeClusters = clusters.filter((c) => c.status !== 'resolved').length;
  const availableVehicles = vehicles.filter((v) => v.status === 'available').length;

  return {
    cityCode: filterCity ?? 'ALL',
    locations: locationsRes.rows.map((loc) => ({
      id: loc.id,
      cityCode: loc.city_code,
      cityName: loc.city_name,
      areaType: loc.area_type,
      wardName: loc.ward_name,
      district: loc.district,
      block: loc.block,
      gramPanchayat: loc.gram_panchayat,
      village: loc.village,
      landmark: loc.landmark,
      lat: Number(loc.lat),
      lng: Number(loc.lng),
      sensitiveZoneType: loc.sensitive_zone_type,
      isDemoData: Boolean(loc.is_demo_data),
    })),
    incidents,
    clusters,
    vehicles,
    latestDispatch,
    auditLogs,
    stats: {
      totalIncidents: incidents.length,
      openIncidents,
      dispatchedIncidents,
      resolvedIncidents,
      activeClusters,
      availableVehicles,
    },
    isDemoDataNotice: true,
  };
}

export async function lookupIncidentByReference(
  db: DbClient,
  referenceCode: string
): Promise<PublicLookupResult | null> {
  const normalized = referenceCode.trim().toUpperCase();
  const res = await db.query<IncidentRow>(
    `SELECT * FROM incidents WHERE reference_code = $1 LIMIT 1`,
    [normalized]
  );

  const row = res.rows[0];
  if (!row) return null;

  if (row.is_private) {
    return {
      referenceCode: row.reference_code,
      status: row.status,
      cityCode: row.city_code,
      createdAt: toIsoTimestamp(row.created_at),
      updatedAt: toIsoTimestamp(row.updated_at),
      resolvedAt: row.resolved_at ? toIsoTimestamp(row.resolved_at) : null,
      isPrivate: true,
      isDemoData: Boolean(row.is_demo_data),
    };
  }

  return {
    referenceCode: row.reference_code,
    title: row.title,
    category: row.category,
    severity: row.severity,
    status: row.status,
    addressLabel: row.address_label,
    areaType: row.area_type,
    cityCode: row.city_code,
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
    resolvedAt: row.resolved_at ? toIsoTimestamp(row.resolved_at) : null,
    resolutionNote: row.resolution_note,
    isPrivate: false,
    isDemoData: Boolean(row.is_demo_data),
  };
}

export async function getPublicState(
  db: DbClient,
  ref?: string
): Promise<PublicStateDto> {
  const openCountRes = await db.query<{ count: unknown }>(
    `SELECT COUNT(*) AS count FROM incidents WHERE is_private = FALSE AND status != 'resolved'`
  );
  const byCategoryRes = await db.query<{ category: CivicCategory; count: unknown }>(
    `SELECT category, COUNT(*) AS count FROM incidents WHERE is_private = FALSE AND status != 'resolved' GROUP BY category`
  );
  const activeClustersRes = await db.query<{ count: unknown }>(
    `
    SELECT COUNT(DISTINCT c.id) AS count
    FROM incident_clusters c
    JOIN incidents i ON i.cluster_id = c.id
    WHERE c.status != 'resolved' AND i.is_private = FALSE
    `
  );

  const byCategory: Record<CivicCategory, number> = {
    pothole: 0,
    garbage: 0,
    drainage: 0,
    streetlight: 0,
    water_supply: 0,
    hazard: 0,
  };
  for (const row of byCategoryRes.rows) {
    byCategory[row.category] = toCount(row.count);
  }

  const lookup =
    ref && isValidReferenceCode(ref) ? await lookupIncidentByReference(db, ref) : null;

  return {
    locations: UP_LOCATIONS,
    publicSummary: {
      totalOpen: toCount(openCountRes.rows[0]?.count),
      activeClusters: toCount(activeClustersRes.rows[0]?.count),
      byCategory,
    },
    lookup,
    isDemoDataNotice: true,
  };
}

export async function getIncidentImage(
  db: DbClient,
  id: string
): Promise<{ mime: string; bytes: Buffer } | null> {
  const res = await db.query<{ image_mime: string | null; image_data_url: string | null }>(
    `SELECT image_mime, image_data_url FROM incidents WHERE id = $1 LIMIT 1`,
    [id]
  );

  const row = res.rows[0];
  if (!row || !row.image_data_url) return null;

  const trimmed = row.image_data_url.trim();
  const dataUrlMatch = /^data:([^;]+);base64,(.+)$/is.exec(trimmed);
  const mime = dataUrlMatch?.[1]?.toLowerCase() || row.image_mime || 'image/jpeg';
  const base64Payload = dataUrlMatch ? dataUrlMatch[2] : trimmed;

  const bytes = Buffer.from(base64Payload, 'base64');
  if (bytes.length === 0) return null;

  return { mime, bytes };
}

export async function verifyAndOverrideIncident(
  db: DbClient,
  incidentId: string,
  overrideInput: {
    category?: CivicCategory;
    severity?: SeverityLevel;
    urgencyScore?: number;
    note?: string;
  },
  actor: ActorInfo
): Promise<{
  incident: MunicipalIncidentDto;
  cluster: ClusterDto | null;
} | null> {
  return db.transaction(async (tx) => {
    const existingRes = await tx.query<IncidentRow>(
      `SELECT * FROM incidents WHERE id = $1 LIMIT 1`,
      [incidentId]
    );
    const existing = existingRes.rows[0];
    if (!existing) return null;

    const auditDiff = applyHumanTriageOverride(
      {
        id: existing.id,
        category: existing.category,
        severity: existing.severity,
        urgencyScore: Number(existing.urgency_score),
      },
      overrideInput,
      actor
    );

    const nowIso = auditDiff.overriddenAtIso;
    const nextStatus: IncidentStatus =
      existing.status === 'reported' ? 'triaged' : existing.status;

    await tx.query(
      `
      UPDATE incidents
      SET category = $2,
          severity = $3,
          urgency_score = $4,
          status = $5,
          classification_source = 'human-override',
          human_verified = TRUE,
          human_override_category = $6,
          human_override_note = $7,
          updated_at = $8
      WHERE id = $1
      `,
      [
        incidentId,
        auditDiff.updated.category,
        auditDiff.updated.severity,
        auditDiff.updated.urgencyScore,
        nextStatus,
        overrideInput.category ?? existing.human_override_category ?? auditDiff.updated.category,
        auditDiff.note,
        nowIso,
      ]
    );

    const clusters = await recomputeCityClustersInTx(tx, existing.city_code);

    const updatedRes = await tx.query<IncidentRow>(
      `SELECT * FROM incidents WHERE id = $1 LIMIT 1`,
      [incidentId]
    );
    const updatedRow = updatedRes.rows[0]!;
    const incidentDto = mapIncidentRowToDto(updatedRow);
    const clusterDto =
      clusters.find((c) => c.id === incidentDto.clusterId) ?? null;

    await insertAuditLogInTx(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: 'triage_overridden',
      entityType: 'incident',
      entityId: incidentId,
      payload: {
        cityCode: incidentDto.cityCode,
        referenceCode: incidentDto.referenceCode,
        changedFields: auditDiff.changedFields,
        previous: auditDiff.previous,
        updated: auditDiff.updated,
        note: auditDiff.note,
        clusterId: incidentDto.clusterId,
      },
      createdAtIso: nowIso,
    });

    return {
      incident: incidentDto,
      cluster: clusterDto,
    };
  });
}

export async function resolveIncident(
  db: DbClient,
  incidentId: string,
  actor: ActorInfo,
  resolutionNote: string = ''
): Promise<{
  incident: MunicipalIncidentDto;
  cluster: ClusterDto | null;
} | null> {
  return db.transaction(async (tx) => {
    const existingRes = await tx.query<IncidentRow>(
      `SELECT * FROM incidents WHERE id = $1 LIMIT 1`,
      [incidentId]
    );
    const existing = existingRes.rows[0];
    if (!existing) return null;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const updatedRes = await tx.query<IncidentRow>(
      `
      UPDATE incidents
      SET status = 'resolved',
          resolved_at = $2,
          resolved_by = $3,
          resolution_note = $4,
          updated_at = $2
      WHERE id = $1
      RETURNING *
      `,
      [incidentId, nowIso, actor.id, resolutionNote]
    );
    const updatedRow = updatedRes.rows[0]!;
    let updatedCluster: ClusterDto | null = null;

    if (existing.cluster_id) {
      const remainingRes = await tx.query<IncidentRow>(
        `SELECT * FROM incidents WHERE cluster_id = $1 AND status != 'resolved' ORDER BY created_at ASC, id ASC`,
        [existing.cluster_id]
      );

      const sensitiveZones = await fetchSensitiveZonesInTx(tx, existing.city_code);

      if (remainingRes.rows.length === 0) {
        const { breakdown } = computePriorityScore([], sensitiveZones, nowMs);
        const clsRes = await tx.query<ClusterRow>(
          `
          UPDATE incident_clusters
          SET status = 'resolved',
              corroboration_count = 0,
              priority_score = 0,
              priority_breakdown_json = $2::jsonb,
              updated_at = $3
          WHERE id = $1
          RETURNING *
          `,
          [existing.cluster_id, JSON.stringify(breakdown), nowIso]
        );
        if (clsRes.rows[0]) {
          updatedCluster = mapClusterRowToDto(clsRes.rows[0], []);
        }
      } else {
        const remainingInputs = remainingRes.rows.map(toIncidentInput);
        const { score, breakdown } = computePriorityScore(
          remainingInputs,
          sensitiveZones,
          nowMs
        );
        const uniqueCells = Array.from(
          new Set(remainingInputs.map((i) => i.h3Index ?? toH3Res8(i.lat, i.lng)))
        ).sort();
        const boundaryPolygon = getCellsUnionPolygonLngLat(uniqueCells);
        const centerLat =
          remainingInputs.reduce((sum, i) => sum + i.lat, 0) / remainingInputs.length;
        const centerLng =
          remainingInputs.reduce((sum, i) => sum + i.lng, 0) / remainingInputs.length;
        const nextClusterStatus: ClusterStatus = remainingInputs.some(
          (i) => i.status === 'dispatched' || i.status === 'in_progress'
        )
          ? 'dispatched'
          : 'open';

        const clsRes = await tx.query<ClusterRow>(
          `
          UPDATE incident_clusters
          SET center_lat = $2,
              center_lng = $3,
              boundary_polygon_json = $4::jsonb,
              corroboration_count = $5,
              priority_score = $6,
              priority_breakdown_json = $7::jsonb,
              status = $8,
              updated_at = $9
          WHERE id = $1
          RETURNING *
          `,
          [
            existing.cluster_id,
            centerLat,
            centerLng,
            JSON.stringify(boundaryPolygon),
            remainingInputs.length,
            score,
            JSON.stringify(breakdown),
            nextClusterStatus,
            nowIso,
          ]
        );
        if (clsRes.rows[0]) {
          updatedCluster = mapClusterRowToDto(
            clsRes.rows[0],
            remainingInputs.map((i) => i.id)
          );
        }
      }
    }

    await insertAuditLogInTx(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: 'incident_resolved',
      entityType: 'incident',
      entityId: incidentId,
      payload: {
        cityCode: existing.city_code,
        referenceCode: existing.reference_code,
        clusterId: existing.cluster_id,
        resolutionNote,
        clusterStatus: updatedCluster?.status ?? null,
        clusterRemainingCount: updatedCluster?.corroborationCount ?? 0,
      },
      createdAtIso: nowIso,
    });

    return {
      incident: mapIncidentRowToDto(updatedRow),
      cluster: updatedCluster,
    };
  });
}

export async function optimizeAndPersistDispatch(
  db: DbClient,
  cityCode: CityCode | 'ALL' = 'LKO',
  actor: ActorInfo
): Promise<{
  dispatchRun: DispatchRunDto;
  plan: DispatchPlan;
  dispatchedClusterIds: string[];
}> {
  const filterCity = cityCode === 'ALL' ? null : cityCode;

  const [clustersRes, incidentsRes, vehiclesRes] = await Promise.all([
    filterCity
      ? db.query<ClusterRow>(
          `SELECT * FROM incident_clusters WHERE city_code = $1 AND status != 'resolved' ORDER BY priority_score DESC`,
          [filterCity]
        )
      : db.query<ClusterRow>(
          `SELECT * FROM incident_clusters WHERE status != 'resolved' ORDER BY priority_score DESC`
        ),
    filterCity
      ? db.query<IncidentRow>(
          `SELECT ${INCIDENT_SUMMARY_SELECT} FROM incidents WHERE city_code = $1 AND status != 'resolved' ORDER BY created_at ASC`,
          [filterCity]
        )
      : db.query<IncidentRow>(
          `SELECT ${INCIDENT_SUMMARY_SELECT} FROM incidents WHERE status != 'resolved' ORDER BY created_at ASC`
        ),
    filterCity
      ? db.query<VehicleRow>(
          `SELECT * FROM vehicles WHERE city_code = $1 ORDER BY code ASC`,
          [filterCity]
        )
      : db.query<VehicleRow>(`SELECT * FROM vehicles ORDER BY city_code ASC, code ASC`),
  ]);

  const incidentsByCluster = new Map<string, IncidentInput[]>();
  for (const row of incidentsRes.rows) {
    if (!row.cluster_id) continue;
    const list = incidentsByCluster.get(row.cluster_id) ?? [];
    list.push(toIncidentInput(row));
    incidentsByCluster.set(row.cluster_id, list);
  }

  const engineClusters: ClusterResult[] = clustersRes.rows.map((row) => {
    const members = incidentsByCluster.get(row.id) ?? [];
    const severityOrder: Record<SeverityLevel, number> = {
      low: 1,
      medium: 2,
      high: 3,
      critical: 4,
    };
    let maxSeverity: SeverityLevel = 'medium';
    for (const m of members) {
      if (severityOrder[m.severity] > severityOrder[maxSeverity]) {
        maxSeverity = m.severity;
      }
    }
    const oldestCreatedAtMs =
      members.length > 0
        ? Math.min(...members.map((m) => m.createdAtMs))
        : new Date(toIsoTimestamp(row.created_at)).getTime();
    const newestCreatedAtMs =
      members.length > 0
        ? Math.max(...members.map((m) => m.createdAtMs))
        : oldestCreatedAtMs;

    return {
      id: row.id,
      cityCode: row.city_code,
      category: row.category,
      h3Index: row.h3_index,
      h3Cells: Array.from(
        new Set(members.map((m) => m.h3Index ?? row.h3_index).concat([row.h3_index]))
      ),
      centerLat: Number(row.center_lat),
      centerLng: Number(row.center_lng),
      boundaryPolygon: parseJsonColumn<[number, number][][]>(row.boundary_polygon_json, []),
      incidentIds: members.map((m) => m.id),
      incidents: members,
      corroborationCount: Number(row.corroboration_count),
      oldestCreatedAtMs,
      newestCreatedAtMs,
      maxSeverity,
      status: row.status,
      priorityScore: Number(row.priority_score),
      priorityBreakdown: parseJsonColumn<PriorityBreakdown>(row.priority_breakdown_json, {
        severityPoints: 0,
        corroborationPoints: 0,
        sensitiveZonePoints: 0,
        ageEscalationPoints: 0,
        totalScore: Number(row.priority_score),
        nearestSensitiveZone: null,
        factors: [],
      }),
    };
  });

  const engineVehicles: VehicleSpec[] = vehiclesRes.rows.map((v) => ({
    id: v.id,
    code: v.code,
    name: v.name,
    cityCode: v.city_code,
    vehicleType: v.vehicle_type,
    capabilities: parseJsonColumn<CivicCategory[]>(v.capabilities_json, []),
    capacityUnits: Number(v.capacity_units),
    depotLat: Number(v.depot_lat),
    depotLng: Number(v.depot_lng),
    status: v.status,
  }));

  const plan = await solveDispatchAsync(engineClusters, engineVehicles, { cityCode });

  const dispatchedClusterIds = Array.from(
    new Set(plan.routes.flatMap((r) => r.stops.map((s) => s.clusterId)))
  );
  const enRouteVehicleIds = plan.routes
    .filter((r) => r.stops.length > 0)
    .map((r) => r.vehicleId);

  const nowIso = new Date().toISOString();
  const runId = generateEntityId('dsp');

  const dispatchRun = await db.transaction(async (tx) => {
    const telemetryPayload = {
      ...plan.telemetry,
      savingsPct: plan.savingsPct,
      urgencyReductionPct: plan.urgencyReductionPct,
      baselineCompositeCost: plan.baselineCompositeCost,
      optimizedCompositeCost: plan.optimizedCompositeCost,
      baselineRoutes: plan.baselineRoutes,
      unassignedClusters: plan.unassignedClusters,
    };

    const runRes = await tx.query<DispatchRunRow>(
      `
      INSERT INTO dispatch_runs (
        id, city_code, algorithm,
        baseline_distance_km, optimized_distance_km,
        baseline_duration_min, optimized_duration_min,
        baseline_urgency_delay, optimized_urgency_delay,
        routing_source, solver_telemetry_json, routes_json,
        simulation_started_at, is_demo_data, created_at
      ) VALUES (
        $1, $2, $3,
        $4, $5,
        $6, $7,
        $8, $9,
        $10, $11::jsonb, $12::jsonb,
        $13, TRUE, $13
      )
      RETURNING *
      `,
      [
        runId,
        cityCode,
        plan.algorithm,
        plan.baselineDistanceKm,
        plan.optimizedDistanceKm,
        plan.baselineDurationMin,
        plan.optimizedDurationMin,
        plan.baselineUrgencyWeightedDelay,
        plan.optimizedUrgencyWeightedDelay,
        plan.routingSource,
        JSON.stringify(telemetryPayload),
        JSON.stringify(plan.routes),
        nowIso,
      ]
    );

    if (dispatchedClusterIds.length > 0) {
      await tx.query(
        `UPDATE incident_clusters SET status = 'dispatched', updated_at = $2 WHERE id = ANY($1) AND status != 'resolved'`,
        [dispatchedClusterIds, nowIso]
      );
      await tx.query(
        `UPDATE incidents SET status = 'dispatched', updated_at = $2 WHERE cluster_id = ANY($1) AND status != 'resolved'`,
        [dispatchedClusterIds, nowIso]
      );
    }

    if (enRouteVehicleIds.length > 0) {
      await tx.query(
        `UPDATE vehicles SET status = 'en_route' WHERE id = ANY($1) AND status != 'maintenance'`,
        [enRouteVehicleIds]
      );
    }

    await insertAuditLogInTx(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: 'dispatch_optimized',
      entityType: 'dispatch_run',
      entityId: runId,
      payload: {
        cityCode,
        baselineDistanceKm: plan.baselineDistanceKm,
        optimizedDistanceKm: plan.optimizedDistanceKm,
        savingsPct: plan.savingsPct,
        dispatchedClusterIds,
        routingSource: plan.routingSource,
      },
      createdAtIso: nowIso,
    });

    return mapDispatchRunRowToDto(runRes.rows[0]!);
  });

  return {
    dispatchRun,
    plan,
    dispatchedClusterIds,
  };
}

export async function simulateDispatchForCity(
  db: DbClient,
  cityCode: CityCode | 'ALL',
  scenario: WhatIfScenarioInput
): Promise<WhatIfSimulationResult> {
  const filterCity = cityCode === 'ALL' ? null : cityCode;

  const [clustersRes, incidentsRes, vehiclesRes] = await Promise.all([
    filterCity
      ? db.query<ClusterRow>(
          `SELECT * FROM incident_clusters WHERE city_code = $1 AND status != 'resolved' ORDER BY priority_score DESC`,
          [filterCity]
        )
      : db.query<ClusterRow>(
          `SELECT * FROM incident_clusters WHERE status != 'resolved' ORDER BY priority_score DESC`
        ),
    filterCity
      ? db.query<IncidentRow>(
          `SELECT ${INCIDENT_SUMMARY_SELECT} FROM incidents WHERE city_code = $1 AND status != 'resolved' ORDER BY created_at ASC`,
          [filterCity]
        )
      : db.query<IncidentRow>(
          `SELECT ${INCIDENT_SUMMARY_SELECT} FROM incidents WHERE status != 'resolved' ORDER BY created_at ASC`
        ),
    filterCity
      ? db.query<VehicleRow>(
          `SELECT * FROM vehicles WHERE city_code = $1 ORDER BY code ASC`,
          [filterCity]
        )
      : db.query<VehicleRow>(`SELECT * FROM vehicles ORDER BY city_code ASC, code ASC`),
  ]);

  const incidentsByCluster = new Map<string, IncidentInput[]>();
  for (const row of incidentsRes.rows) {
    if (!row.cluster_id) continue;
    const list = incidentsByCluster.get(row.cluster_id) ?? [];
    list.push(toIncidentInput(row));
    incidentsByCluster.set(row.cluster_id, list);
  }

  const severityOrder: Record<SeverityLevel, number> = {
    low: 1,
    medium: 2,
    high: 3,
    critical: 4,
  };

  const engineClusters: ClusterResult[] = clustersRes.rows.map((row) => {
    const members = incidentsByCluster.get(row.id) ?? [];
    let maxSeverity: SeverityLevel = 'medium';
    for (const m of members) {
      if (severityOrder[m.severity] > severityOrder[maxSeverity]) {
        maxSeverity = m.severity;
      }
    }
    const oldestCreatedAtMs =
      members.length > 0
        ? Math.min(...members.map((m) => m.createdAtMs))
        : new Date(toIsoTimestamp(row.created_at)).getTime();
    const newestCreatedAtMs =
      members.length > 0
        ? Math.max(...members.map((m) => m.createdAtMs))
        : oldestCreatedAtMs;

    return {
      id: row.id,
      cityCode: row.city_code,
      category: row.category,
      h3Index: row.h3_index,
      h3Cells: Array.from(
        new Set(members.map((m) => m.h3Index ?? row.h3_index).concat([row.h3_index]))
      ),
      centerLat: Number(row.center_lat),
      centerLng: Number(row.center_lng),
      boundaryPolygon: parseJsonColumn<[number, number][][]>(row.boundary_polygon_json, []),
      incidentIds: members.map((m) => m.id),
      incidents: members,
      corroborationCount: Number(row.corroboration_count),
      oldestCreatedAtMs,
      newestCreatedAtMs,
      maxSeverity,
      status: row.status,
      priorityScore: Number(row.priority_score),
      priorityBreakdown: parseJsonColumn<PriorityBreakdown>(row.priority_breakdown_json, {
        severityPoints: 0,
        corroborationPoints: 0,
        sensitiveZonePoints: 0,
        ageEscalationPoints: 0,
        totalScore: Number(row.priority_score),
        nearestSensitiveZone: null,
        factors: [],
      }),
    };
  });

  const engineVehicles: VehicleSpec[] = vehiclesRes.rows.map((v) => ({
    id: v.id,
    code: v.code,
    name: v.name,
    cityCode: v.city_code,
    vehicleType: v.vehicle_type,
    capabilities: parseJsonColumn<CivicCategory[]>(v.capabilities_json, []),
    capacityUnits: Number(v.capacity_units),
    depotLat: Number(v.depot_lat),
    depotLng: Number(v.depot_lng),
    status: v.status,
  }));

  return simulateWhatIfDispatch(engineClusters, engineVehicles, scenario, undefined, {
    cityCode,
  });
}

export async function resetDemoDispatch(
  db: DbClient,
  cityCode: CityCode | 'ALL' = 'LKO',
  actor: ActorInfo
): Promise<{
  cityCode: CityCode | 'ALL';
  resetClusters: number;
  resetIncidents: number;
  resetVehicles: number;
}> {
  const filterCity = cityCode === 'ALL' ? null : cityCode;
  const nowIso = new Date().toISOString();

  return db.transaction(async (tx) => {
    const clsRes = filterCity
      ? await tx.query(
          `UPDATE incident_clusters SET status = 'open', updated_at = $2 WHERE city_code = $1 AND status = 'dispatched' RETURNING id`,
          [filterCity, nowIso]
        )
      : await tx.query(
          `UPDATE incident_clusters SET status = 'open', updated_at = $1 WHERE status = 'dispatched' RETURNING id`,
          [nowIso]
        );

    const incRes = filterCity
      ? await tx.query(
          `UPDATE incidents SET status = 'triaged', updated_at = $2 WHERE city_code = $1 AND status IN ('dispatched', 'in_progress') RETURNING id`,
          [filterCity, nowIso]
        )
      : await tx.query(
          `UPDATE incidents SET status = 'triaged', updated_at = $1 WHERE status IN ('dispatched', 'in_progress') RETURNING id`,
          [nowIso]
        );

    const vehRes = filterCity
      ? await tx.query(
          `UPDATE vehicles SET status = 'available' WHERE city_code = $1 AND status IN ('en_route', 'servicing') RETURNING id`,
          [filterCity]
        )
      : await tx.query(
          `UPDATE vehicles SET status = 'available' WHERE status IN ('en_route', 'servicing') RETURNING id`
        );

    if (filterCity) {
      await tx.query(`DELETE FROM dispatch_runs WHERE city_code = $1`, [filterCity]);
    } else {
      await tx.query(`DELETE FROM dispatch_runs`);
    }

    await insertAuditLogInTx(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: 'dispatch_reset',
      entityType: 'dispatch_run',
      entityId: filterCity ?? 'ALL',
      payload: {
        cityCode,
        resetClusters: clsRes.rows.length,
        resetIncidents: incRes.rows.length,
        resetVehicles: vehRes.rows.length,
      },
      createdAtIso: nowIso,
    });

    return {
      cityCode,
      resetClusters: clsRes.rows.length,
      resetIncidents: incRes.rows.length,
      resetVehicles: vehRes.rows.length,
    };
  });
}

export async function exportAuditLogs(
  db: DbClient,
  cityCode?: CityCode | 'ALL'
): Promise<AuditLogDto[]> {
  const res = await db.query<AuditLogRow>(
    `SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 1000`
  );
  const all = res.rows.map(mapAuditRowToDto);
  if (!cityCode || cityCode === 'ALL') {
    return all;
  }
  return all.filter((log) => {
    const payloadCity = log.payload?.cityCode;
    return !payloadCity || payloadCity === cityCode || payloadCity === 'ALL';
  });
}

export async function recordOperatorLoginAudit(
  db: DbClient,
  actor: ActorInfo
): Promise<void> {
  await db.transaction(async (tx) => {
    await insertAuditLogInTx(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: 'operator_login',
      entityType: 'session',
      entityId: actor.id,
      payload: {
        username: actor.id,
        role: actor.role,
      },
    });
  });
}

export function classifyServerSideDraft(input: {
  title?: string;
  description: string;
  language?: 'hi' | 'en';
  addressLabel?: string;
  imageBase64?: string;
  imageMimeType?: string;
}): TriageResult {
  return classifyIncidentFallback(input);
}
