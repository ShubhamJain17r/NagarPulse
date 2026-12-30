import { ClusterResult, VehicleSpec } from '../types';
import { haversineMeters } from '../spatial/h3';

/**
 * Computes dispatch demand units (1..4) from cluster corroboration count.
 */
export function clusterDemandUnits(cluster: Pick<ClusterResult, 'corroborationCount'>): number {
  return Math.max(1, Math.min(4, Math.ceil(cluster.corroborationCount / 2)));
}

/**
 * Checks whether a single vehicle can serve a cluster based on operational status,
 * civic category capability, and capacity units.
 */
export function canVehicleServeCluster(
  vehicle: VehicleSpec,
  cluster: Pick<ClusterResult, 'category' | 'corroborationCount'>
): boolean {
  if (vehicle.status === 'maintenance') return false;
  if (!vehicle.capabilities.includes(cluster.category)) return false;
  return vehicle.capacityUnits >= clusterDemandUnits(cluster);
}

/**
 * Returns all eligible vehicles for a cluster, sorted by:
 * 1) Capability specificity (specialized crew preferred over rapid_response_van,
 *    then fewer total capabilities)
 * 2) Depot proximity (Haversine distance ascending)
 * 3) Vehicle code ascending (deterministic tie-break)
 */
export function matchVehicleForCluster(
  cluster: Pick<ClusterResult, 'category' | 'corroborationCount' | 'centerLat' | 'centerLng'>,
  vehicles: VehicleSpec[]
): VehicleSpec[] {
  const demand = clusterDemandUnits(cluster);

  const eligible = vehicles.filter(
    (v) =>
      v.status !== 'maintenance' &&
      v.capabilities.includes(cluster.category) &&
      v.capacityUnits >= demand
  );

  return eligible.sort((a, b) => {
    const aIsGeneralist = a.vehicleType === 'rapid_response_van' ? 1 : 0;
    const bIsGeneralist = b.vehicleType === 'rapid_response_van' ? 1 : 0;
    if (aIsGeneralist !== bIsGeneralist) {
      return aIsGeneralist - bIsGeneralist;
    }

    if (a.capabilities.length !== b.capabilities.length) {
      return a.capabilities.length - b.capabilities.length;
    }

    const distA = haversineMeters(cluster.centerLat, cluster.centerLng, a.depotLat, a.depotLng);
    const distB = haversineMeters(cluster.centerLat, cluster.centerLng, b.depotLat, b.depotLng);
    if (Math.abs(distA - distB) > 1e-6) {
      return distA - distB;
    }

    return a.code.localeCompare(b.code);
  });
}

export function selectBestVehicleForCluster(
  cluster: Pick<ClusterResult, 'category' | 'corroborationCount' | 'centerLat' | 'centerLng'>,
  vehicles: VehicleSpec[]
): VehicleSpec | null {
  const matches = matchVehicleForCluster(cluster, vehicles);
  return matches[0] ?? null;
}
