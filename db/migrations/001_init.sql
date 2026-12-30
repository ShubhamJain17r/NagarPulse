-- NagarPulse UP — Initial PostgreSQL Schema (001_init.sql)
-- Compatible with PostgreSQL 15+ (pg) and embedded PGlite

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS locations (
  id TEXT PRIMARY KEY,
  city_code TEXT NOT NULL CHECK (city_code IN ('LKO', 'VNS', 'KNU')),
  city_name TEXT NOT NULL,
  area_type TEXT NOT NULL CHECK (area_type IN ('urban', 'rural')),
  ward_name TEXT,
  district TEXT NOT NULL,
  block TEXT,
  gram_panchayat TEXT,
  village TEXT,
  landmark TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  sensitive_zone_type TEXT CHECK (
    sensitive_zone_type IS NULL
    OR sensitive_zone_type IN ('hospital', 'school', 'transit', 'panchayat_bhavan')
  ),
  is_demo_data BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS incident_clusters (
  id TEXT PRIMARY KEY,
  city_code TEXT NOT NULL CHECK (city_code IN ('LKO', 'VNS', 'KNU')),
  h3_index TEXT NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN ('pothole', 'garbage', 'drainage', 'streetlight', 'water_supply', 'hazard')
  ),
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  boundary_polygon_json JSONB NOT NULL,
  corroboration_count INTEGER NOT NULL DEFAULT 0 CHECK (corroboration_count >= 0),
  priority_score DOUBLE PRECISION NOT NULL CHECK (priority_score >= 0 AND priority_score <= 100),
  priority_breakdown_json JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open', 'dispatched', 'resolved')),
  is_demo_data BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  reference_code TEXT NOT NULL UNIQUE,
  idempotency_key TEXT UNIQUE,
  is_private BOOLEAN NOT NULL DEFAULT FALSE,
  city_code TEXT NOT NULL CHECK (city_code IN ('LKO', 'VNS', 'KNU')),
  cluster_id TEXT REFERENCES incident_clusters(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN ('pothole', 'garbage', 'drainage', 'streetlight', 'water_supply', 'hazard')
  ),
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  urgency_score INTEGER NOT NULL CHECK (urgency_score BETWEEN 1 AND 100),
  status TEXT NOT NULL CHECK (status IN ('reported', 'triaged', 'dispatched', 'in_progress', 'resolved')),
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  h3_index TEXT NOT NULL,
  area_type TEXT NOT NULL CHECK (area_type IN ('urban', 'rural')),
  address_label TEXT NOT NULL,
  location_hierarchy_json JSONB NOT NULL,
  reporter_name TEXT,
  reporter_phone TEXT,
  language TEXT NOT NULL DEFAULT 'hi' CHECK (language IN ('hi', 'en')),
  classification_source TEXT NOT NULL CHECK (
    classification_source IN ('gemini', 'local-fallback', 'human-override')
  ),
  ai_confidence DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (ai_confidence >= 0 AND ai_confidence <= 1),
  ai_reasoning TEXT,
  human_verified BOOLEAN NOT NULL DEFAULT FALSE,
  human_override_category TEXT CHECK (
    human_override_category IS NULL
    OR human_override_category IN ('pothole', 'garbage', 'drainage', 'streetlight', 'water_supply', 'hazard')
  ),
  human_override_note TEXT,
  image_mime TEXT,
  image_size_bytes INTEGER,
  image_data_url TEXT,
  is_demo_data BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  resolved_at TIMESTAMPTZ,
  resolved_by TEXT,
  resolution_note TEXT
);

CREATE TABLE IF NOT EXISTS vehicles (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  city_code TEXT NOT NULL CHECK (city_code IN ('LKO', 'VNS', 'KNU')),
  vehicle_type TEXT NOT NULL CHECK (
    vehicle_type IN (
      'road_crew',
      'compactor_truck',
      'desilting_jetter',
      'electrical_ladder_van',
      'water_tanker_crew',
      'rapid_response_van'
    )
  ),
  capabilities_json JSONB NOT NULL,
  capacity_units INTEGER NOT NULL CHECK (capacity_units > 0),
  depot_lat DOUBLE PRECISION NOT NULL,
  depot_lng DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('available', 'en_route', 'servicing', 'maintenance')),
  is_demo_data BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS dispatch_runs (
  id TEXT PRIMARY KEY,
  city_code TEXT NOT NULL,
  algorithm TEXT NOT NULL,
  baseline_distance_km DOUBLE PRECISION NOT NULL,
  optimized_distance_km DOUBLE PRECISION NOT NULL,
  baseline_duration_min DOUBLE PRECISION NOT NULL,
  optimized_duration_min DOUBLE PRECISION NOT NULL,
  baseline_urgency_delay DOUBLE PRECISION NOT NULL,
  optimized_urgency_delay DOUBLE PRECISION NOT NULL,
  routing_source TEXT NOT NULL CHECK (routing_source IN ('osrm', 'approximate-fallback')),
  solver_telemetry_json JSONB NOT NULL,
  routes_json JSONB NOT NULL,
  simulation_started_at TIMESTAMPTZ NOT NULL,
  is_demo_data BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL CHECK (
    action IN (
      'incident_created',
      'triage_overridden',
      'dispatch_optimized',
      'dispatch_reset',
      'incident_resolved',
      'operator_login'
    )
  ),
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_incidents_city_status
  ON incidents (city_code, status);

CREATE INDEX IF NOT EXISTS idx_incidents_h3_cat
  ON incidents (h3_index, category);

CREATE INDEX IF NOT EXISTS idx_incidents_created_at
  ON incidents (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_clusters_city_priority
  ON incident_clusters (city_code, priority_score DESC);

CREATE INDEX IF NOT EXISTS idx_audit_entity
  ON audit_logs (entity_type, entity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_locations_city_type
  ON locations (city_code, area_type);
