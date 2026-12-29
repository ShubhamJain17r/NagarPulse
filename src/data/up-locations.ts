import { AreaType, CityCode, SensitiveZone, SensitiveZoneType } from '@/engine';

/**
 * Attributable Uttar Pradesh Geographic Dataset
 *
 * Attribution:
 * - Coordinates and municipal ward / tehsil / block centroids are derived from
 *   OpenStreetMap Nominatim place centers (ODbL) and Census of India / Local
 *   Government Directory (LGD) Uttar Pradesh administrative hierarchies.
 * - All records are tagged `isDemoData: true` for simulated civic demonstrations.
 */

export interface UpLocationRecord {
  id: string;
  cityCode: CityCode;
  cityName: 'Lucknow' | 'Varanasi' | 'Kanpur';
  cityNameHi: string;
  areaType: AreaType;
  wardName: string | null;
  district: string;
  block: string | null;
  gramPanchayat: string | null;
  village: string | null;
  landmark: string;
  lat: number;
  lng: number;
  sensitiveZoneType: SensitiveZoneType | null;
  isDemoData: true;
}

export interface UpCitySummary {
  code: CityCode;
  name: 'Lucknow' | 'Varanasi' | 'Kanpur';
  nameHi: string;
  centerLat: number;
  centerLng: number;
  zoom: number;
}

export const UP_CITIES: Record<CityCode, UpCitySummary> = {
  LKO: {
    code: 'LKO',
    name: 'Lucknow',
    nameHi: 'लखनऊ',
    centerLat: 26.8467,
    centerLng: 80.9462,
    zoom: 11.4,
  },
  VNS: {
    code: 'VNS',
    name: 'Varanasi',
    nameHi: 'वाराणसी',
    centerLat: 25.3176,
    centerLng: 82.9739,
    zoom: 11.5,
  },
  KNU: {
    code: 'KNU',
    name: 'Kanpur',
    nameHi: 'कानपुर',
    centerLat: 26.4499,
    centerLng: 80.3319,
    zoom: 11.4,
  },
};

export const UP_LOCATIONS: UpLocationRecord[] = [
  // ===========================================================================
  // LUCKNOW (LKO) — Primary Municipal Hub + Rural Tehsil/Block Hierarchies
  // ===========================================================================
  {
    id: 'loc_lko_hazratganj',
    cityCode: 'LKO',
    cityName: 'Lucknow',
    cityNameHi: 'लखनऊ',
    areaType: 'urban',
    wardName: 'Hazratganj',
    district: 'Lucknow',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'Hazratganj Metro Crossing & Mahatma Gandhi Marg',
    lat: 26.8467,
    lng: 80.9462,
    sensitiveZoneType: 'transit',
    isDemoData: true,
  },
  {
    id: 'loc_lko_gomti_nagar',
    cityCode: 'LKO',
    cityName: 'Lucknow',
    cityNameHi: 'लखनऊ',
    areaType: 'urban',
    wardName: 'Gomti Nagar',
    district: 'Lucknow',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'Dr. Ram Manohar Lohia Hospital Gate, Vibhuti Khand',
    lat: 26.85,
    lng: 81.0,
    sensitiveZoneType: 'hospital',
    isDemoData: true,
  },
  {
    id: 'loc_lko_alambagh',
    cityCode: 'LKO',
    cityName: 'Lucknow',
    cityNameHi: 'लखनऊ',
    areaType: 'urban',
    wardName: 'Alambagh',
    district: 'Lucknow',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'Alambagh ISBT Bus Terminal Road',
    lat: 26.8145,
    lng: 80.8965,
    sensitiveZoneType: 'transit',
    isDemoData: true,
  },
  {
    id: 'loc_lko_aminabad',
    cityCode: 'LKO',
    cityName: 'Lucknow',
    cityNameHi: 'लखनऊ',
    areaType: 'urban',
    wardName: 'Aminabad',
    district: 'Lucknow',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'Aminabad Inter College & Jhandewala Park',
    lat: 26.847,
    lng: 80.9278,
    sensitiveZoneType: 'school',
    isDemoData: true,
  },
  {
    id: 'loc_lko_indira_nagar',
    cityCode: 'LKO',
    cityName: 'Lucknow',
    cityNameHi: 'लखनऊ',
    areaType: 'urban',
    wardName: 'Indira Nagar',
    district: 'Lucknow',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'Munshi Pulia & Kendriya Vidyalaya Sector 14',
    lat: 26.8756,
    lng: 80.9958,
    sensitiveZoneType: 'school',
    isDemoData: true,
  },
  {
    id: 'loc_lko_chowk',
    cityCode: 'LKO',
    cityName: 'Lucknow',
    cityNameHi: 'लखनऊ',
    areaType: 'urban',
    wardName: 'Chowk',
    district: 'Lucknow',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'KGMU Trauma Centre Approach Road',
    lat: 26.8662,
    lng: 80.9096,
    sensitiveZoneType: 'hospital',
    isDemoData: true,
  },
  {
    id: 'loc_lko_aliganj',
    cityCode: 'LKO',
    cityName: 'Lucknow',
    cityNameHi: 'लखनऊ',
    areaType: 'urban',
    wardName: 'Aliganj',
    district: 'Lucknow',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'Purania Chauraha & Kendriya Vidyalaya Aliganj',
    lat: 26.892,
    lng: 80.941,
    sensitiveZoneType: 'school',
    isDemoData: true,
  },
  {
    id: 'loc_lko_chinhat',
    cityCode: 'LKO',
    cityName: 'Lucknow',
    cityNameHi: 'लखनऊ',
    areaType: 'urban',
    wardName: 'Chinhat',
    district: 'Lucknow',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'Chinhat Tiraha Faizabad Highway',
    lat: 26.8802,
    lng: 81.0448,
    sensitiveZoneType: 'transit',
    isDemoData: true,
  },
  {
    id: 'loc_lko_rural_itaunja',
    cityCode: 'LKO',
    cityName: 'Lucknow',
    cityNameHi: 'लखनऊ',
    areaType: 'rural',
    wardName: null,
    district: 'Lucknow',
    block: 'Bakshi Ka Talab',
    gramPanchayat: 'Itaunja',
    village: 'Itaunja Khas',
    landmark: 'Primary Health Centre',
    lat: 27.0815,
    lng: 80.9122,
    sensitiveZoneType: 'hospital',
    isDemoData: true,
  },
  {
    id: 'loc_lko_rural_kankaha',
    cityCode: 'LKO',
    cityName: 'Lucknow',
    cityNameHi: 'लखनऊ',
    areaType: 'rural',
    wardName: null,
    district: 'Lucknow',
    block: 'Mohanlalganj',
    gramPanchayat: 'Gosainganj',
    village: 'Kankaha',
    landmark: 'Panchayat Bhawan',
    lat: 26.682,
    lng: 80.974,
    sensitiveZoneType: 'panchayat_bhavan',
    isDemoData: true,
  },

  // ===========================================================================
  // VARANASI (VNS)
  // ===========================================================================
  {
    id: 'loc_vns_dashashwamedh',
    cityCode: 'VNS',
    cityName: 'Varanasi',
    cityNameHi: 'वाराणसी',
    areaType: 'urban',
    wardName: 'Dashashwamedh',
    district: 'Varanasi',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'Godowlia Chowk & Dashashwamedh Ghat Road',
    lat: 25.3069,
    lng: 83.0104,
    sensitiveZoneType: 'transit',
    isDemoData: true,
  },
  {
    id: 'loc_vns_lanka',
    cityCode: 'VNS',
    cityName: 'Varanasi',
    cityNameHi: 'वाराणसी',
    areaType: 'urban',
    wardName: 'Lanka',
    district: 'Varanasi',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'BHU Trauma Centre Gate, Lanka Chauraha',
    lat: 25.2797,
    lng: 83.0014,
    sensitiveZoneType: 'hospital',
    isDemoData: true,
  },
  {
    id: 'loc_vns_sigra',
    cityCode: 'VNS',
    cityName: 'Varanasi',
    cityNameHi: 'वाराणसी',
    areaType: 'urban',
    wardName: 'Sigra',
    district: 'Varanasi',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'Sigra Stadium & Nagar Nigam Crossing',
    lat: 25.3131,
    lng: 82.9896,
    sensitiveZoneType: 'transit',
    isDemoData: true,
  },
  {
    id: 'loc_vns_sarnath',
    cityCode: 'VNS',
    cityName: 'Varanasi',
    cityNameHi: 'वाराणसी',
    areaType: 'urban',
    wardName: 'Sarnath',
    district: 'Varanasi',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'Sarnath Central School & Museum Marg',
    lat: 25.3762,
    lng: 83.0227,
    sensitiveZoneType: 'school',
    isDemoData: true,
  },
  {
    id: 'loc_vns_rural_karkhiyaon',
    cityCode: 'VNS',
    cityName: 'Varanasi',
    cityNameHi: 'वाराणसी',
    areaType: 'rural',
    wardName: null,
    district: 'Varanasi',
    block: 'Pindra',
    gramPanchayat: 'Phoolpur',
    village: 'Karkhiyaon',
    landmark: 'Govt Inter College',
    lat: 25.448,
    lng: 82.863,
    sensitiveZoneType: 'school',
    isDemoData: true,
  },

  // ===========================================================================
  // KANPUR (KNU)
  // ===========================================================================
  {
    id: 'loc_knu_civil_lines',
    cityCode: 'KNU',
    cityName: 'Kanpur',
    cityNameHi: 'कानपुर',
    areaType: 'urban',
    wardName: 'Civil Lines',
    district: 'Kanpur Nagar',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'Ursula Horsman Memorial Hospital Gate',
    lat: 26.473,
    lng: 80.351,
    sensitiveZoneType: 'hospital',
    isDemoData: true,
  },
  {
    id: 'loc_knu_swaroop_nagar',
    cityCode: 'KNU',
    cityName: 'Kanpur',
    cityNameHi: 'कानपुर',
    areaType: 'urban',
    wardName: 'Swaroop Nagar',
    district: 'Kanpur Nagar',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'LLR (Hallet) Hospital & Medical College Road',
    lat: 26.4805,
    lng: 80.3135,
    sensitiveZoneType: 'hospital',
    isDemoData: true,
  },
  {
    id: 'loc_knu_kidwai_nagar',
    cityCode: 'KNU',
    cityName: 'Kanpur',
    cityNameHi: 'कानपुर',
    areaType: 'urban',
    wardName: 'Kidwai Nagar',
    district: 'Kanpur Nagar',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'Kidwai Nagar Boys Inter College',
    lat: 26.425,
    lng: 80.326,
    sensitiveZoneType: 'school',
    isDemoData: true,
  },
  {
    id: 'loc_knu_kalyanpur',
    cityCode: 'KNU',
    cityName: 'Kanpur',
    cityNameHi: 'कानपुर',
    areaType: 'urban',
    wardName: 'Kalyanpur',
    district: 'Kanpur Nagar',
    block: null,
    gramPanchayat: null,
    village: null,
    landmark: 'Kalyanpur Metro Station & GT Road',
    lat: 26.5015,
    lng: 80.258,
    sensitiveZoneType: 'transit',
    isDemoData: true,
  },
  {
    id: 'loc_knu_rural_araul',
    cityCode: 'KNU',
    cityName: 'Kanpur',
    cityNameHi: 'कानपुर',
    areaType: 'rural',
    wardName: null,
    district: 'Kanpur Nagar',
    block: 'Bilhaur',
    gramPanchayat: 'Araul',
    village: 'Araul Dehat',
    landmark: 'Community Water Tank',
    lat: 26.833,
    lng: 80.068,
    sensitiveZoneType: 'panchayat_bhavan',
    isDemoData: true,
  },
];

export function getLocationsByCity(cityCode?: CityCode | 'ALL'): UpLocationRecord[] {
  if (!cityCode || cityCode === 'ALL') {
    return UP_LOCATIONS;
  }
  return UP_LOCATIONS.filter((loc) => loc.cityCode === cityCode);
}

export function getSensitiveZonesForCity(cityCode?: CityCode | 'ALL'): SensitiveZone[] {
  return getLocationsByCity(cityCode)
    .filter((loc): loc is UpLocationRecord & { sensitiveZoneType: SensitiveZoneType } =>
      loc.sensitiveZoneType !== null
    )
    .map((loc) => ({
      id: loc.id,
      name: loc.landmark,
      type: loc.sensitiveZoneType,
      lat: loc.lat,
      lng: loc.lng,
      cityCode: loc.cityCode,
    }));
}
