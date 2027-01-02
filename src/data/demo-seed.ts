import {
  AreaType,
  CityCode,
  CivicCategory,
  SeverityLevel,
  VehicleSpec,
  getDistanceMatrixAndRoutes,
  solveDispatch,
  toH3Res8,
} from '@/engine';
import { DbClient, toCount } from '@/db/client';
import {
  LocationHierarchy,
  insertAuditLogInTx,
  recomputeCityClustersInTx,
} from '@/db/repository';
import { UP_LOCATIONS } from './up-locations';

export interface SeedIncidentSpec {
  id: string;
  referenceCode: string;
  idempotencyKey: string;
  isPrivate: boolean;
  cityCode: CityCode;
  title: string;
  description: string;
  category: CivicCategory;
  severity: SeverityLevel;
  urgencyScore: number;
  lat: number;
  lng: number;
  areaType: AreaType;
  addressLabel: string;
  locationHierarchy: LocationHierarchy;
  reporterName: string;
  reporterPhone: string;
  language: 'hi' | 'en';
  aiConfidence: number;
  aiReasoning: string;
  hoursAgo: number;
}

export interface SeedVehicleSpec extends VehicleSpec {
  isDemoData: true;
}

export const DEMO_VEHICLES: SeedVehicleSpec[] = [
  {
    id: 'veh_lko_road_01',
    code: 'UP32-NG-101',
    name: 'Lucknow Road Patch Crew Alpha',
    cityCode: 'LKO',
    vehicleType: 'road_crew',
    capabilities: ['pothole', 'hazard'],
    capacityUnits: 8,
    depotLat: 26.8415,
    depotLng: 80.9355,
    status: 'available',
    isDemoData: true,
  },
  {
    id: 'veh_lko_comp_02',
    code: 'UP32-NG-204',
    name: 'Gomti Compactor Unit 02',
    cityCode: 'LKO',
    vehicleType: 'compactor_truck',
    capabilities: ['garbage'],
    capacityUnits: 6,
    depotLat: 26.854,
    depotLng: 80.972,
    status: 'available',
    isDemoData: true,
  },
  {
    id: 'veh_lko_jet_03',
    code: 'UP32-NG-309',
    name: 'Chowk Desilting Jetter 03',
    cityCode: 'LKO',
    vehicleType: 'desilting_jetter',
    capabilities: ['drainage', 'water_supply'],
    capacityUnits: 8,
    depotLat: 26.861,
    depotLng: 80.918,
    status: 'available',
    isDemoData: true,
  },
  {
    id: 'veh_lko_elec_04',
    code: 'UP32-NG-412',
    name: 'Indira Electrical Ladder Van 04',
    cityCode: 'LKO',
    vehicleType: 'electrical_ladder_van',
    capabilities: ['streetlight', 'hazard'],
    capacityUnits: 6,
    depotLat: 26.869,
    depotLng: 80.981,
    status: 'available',
    isDemoData: true,
  },
  {
    id: 'veh_vns_tank_05',
    code: 'UP65-NG-501',
    name: 'Kashi Water & Rapid Tanker 05',
    cityCode: 'VNS',
    vehicleType: 'water_tanker_crew',
    capabilities: ['water_supply', 'drainage', 'garbage', 'streetlight', 'pothole', 'hazard'],
    capacityUnits: 6,
    depotLat: 25.309,
    depotLng: 82.996,
    status: 'available',
    isDemoData: true,
  },
  {
    id: 'veh_knu_rrv_06',
    code: 'UP78-NG-601',
    name: 'Kanpur Rapid Response Van 06',
    cityCode: 'KNU',
    vehicleType: 'rapid_response_van',
    capabilities: ['hazard', 'pothole', 'water_supply', 'garbage', 'drainage', 'streetlight'],
    capacityUnits: 6,
    depotLat: 26.463,
    depotLng: 80.331,
    status: 'available',
    isDemoData: true,
  },
];

// 18 bilingual civic incidents: LKO (10), VNS (4), KNU (4)
export const DEMO_INCIDENTS: SeedIncidentSpec[] = [
  // --- Lucknow (10) ---
  // Cluster demo: 3 nearby potholes in Hazratganj (should merge into 1 cluster)
  {
    id: 'inc_lko_01',
    referenceCode: 'NP-LKO-7F3K9M',
    idempotencyKey: 'seed_inc_lko_01',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'हजरतगंज चौराहे के पास गहरा गड्ढा',
    description:
      'हजरतगंज मेट्रो गेट नंबर 2 के बाहर मुख्य सड़क पर बहुत गहरा गड्ढा है जिससे दोपहिया वाहन फिसल रहे हैं।',
    category: 'pothole',
    severity: 'high',
    urgencyScore: 80,
    lat: 26.8469,
    lng: 80.9464,
    areaType: 'urban',
    addressLabel: 'Hazratganj Metro Gate 2, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      wardName: 'Hazratganj',
      landmark: 'Hazratganj Metro Gate 2',
    },
    reporterName: 'Rajesh Verma',
    reporterPhone: '+91-98394-21048',
    language: 'hi',
    aiConfidence: 0.91,
    aiReasoning: 'High-priority arterial pothole adjacent to Hazratganj Metro Gate 2; heavy two-wheeler traffic risk.',
    hoursAgo: 18,
  },
  {
    id: 'inc_lko_02',
    referenceCode: 'NP-LKO-2B8D4W',
    idempotencyKey: 'seed_inc_lko_02',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'Deep crater outside Hazratganj GPO crossing',
    description:
      'Broken asphalt near Hazratganj GPO signal causing severe morning traffic bottleneck and bike accidents.',
    category: 'pothole',
    severity: 'high',
    urgencyScore: 76,
    lat: 26.8476,
    lng: 80.9455,
    areaType: 'urban',
    addressLabel: 'Hazratganj GPO Crossing, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      wardName: 'Hazratganj',
      landmark: 'GPO Crossing',
    },
    reporterName: 'Ananya Mishra',
    reporterPhone: '+91-94152-88310',
    language: 'en',
    aiConfidence: 0.89,
    aiReasoning: 'Corroborating road-damage report along Mahatma Gandhi Marg within 120m of existing Hazratganj ticket.',
    hoursAgo: 12,
  },
  {
    id: 'inc_lko_03',
    referenceCode: 'NP-LKO-9M4T6P',
    idempotencyKey: 'seed_inc_lko_03',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'महात्मा गांधी मार्ग पर सड़क धंसने की शिकायत',
    description:
      'हजरतगंज बाजार के पास सड़क की सतह टूट गई है और पानी भरने से गड्ढा दिखाई नहीं देता।',
    category: 'pothole',
    severity: 'medium',
    urgencyScore: 68,
    lat: 26.8458,
    lng: 80.9472,
    areaType: 'urban',
    addressLabel: 'Mahatma Gandhi Marg, Hazratganj, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      wardName: 'Hazratganj',
      landmark: 'Mahatma Gandhi Marg',
    },
    reporterName: 'Suresh Tiwari',
    reporterPhone: '+91-99351-64029',
    language: 'hi',
    aiConfidence: 0.84,
    aiReasoning: 'Third citizen report indicating water-filled asphalt subsidence along Hazratganj market stretch.',
    hoursAgo: 6,
  },
  // Non-false-merge demo: 3 nearby reports in Aminabad with DISTINCT categories
  {
    id: 'inc_lko_04',
    referenceCode: 'NP-LKO-5H2J8N',
    idempotencyKey: 'seed_inc_lko_04',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'अमीनाबाद बाजार में कचरे का ढेर',
    description:
      'अमीनाबाद इंटर कॉलेज के सामने दो दिन से कूड़ा नहीं उठा है, तेज बदबू और गंदगी फैल रही है।',
    category: 'garbage',
    severity: 'high',
    urgencyScore: 74,
    lat: 26.8471,
    lng: 80.9279,
    areaType: 'urban',
    addressLabel: 'Aminabad Inter College Road, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      wardName: 'Aminabad',
      landmark: 'Aminabad Inter College',
    },
    reporterName: 'Faisal Khan',
    reporterPhone: '+91-98380-49172',
    language: 'hi',
    aiConfidence: 0.88,
    aiReasoning: 'Uncollected sanitation waste pile reported immediately outside school perimeter.',
    hoursAgo: 22,
  },
  {
    id: 'inc_lko_05',
    referenceCode: 'NP-LKO-6K9R3V',
    idempotencyKey: 'seed_inc_lko_05',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'Overflowing sewer & drain in Aminabad market',
    description:
      'Main stormwater drain clogged near Aminabad Jhandewala Park causing foul sewage overflow onto footpath.',
    category: 'drainage',
    severity: 'high',
    urgencyScore: 77,
    lat: 26.8472,
    lng: 80.9281,
    areaType: 'urban',
    addressLabel: 'Jhandewala Park, Aminabad, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      wardName: 'Aminabad',
      landmark: 'Jhandewala Park',
    },
    reporterName: 'Pooja Gupta',
    reporterPhone: '+91-94503-77214',
    language: 'en',
    aiConfidence: 0.86,
    aiReasoning: 'Clogged stormwater line overflowing onto market footpath; requires desilting jetter unit.',
    hoursAgo: 15,
  },
  {
    id: 'inc_lko_06',
    referenceCode: 'NP-LKO-3C7W5X',
    idempotencyKey: 'seed_inc_lko_06',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'अमीनाबाद लेन की स्ट्रीट लाइट तीन दिन से बंद',
    description:
      'अमीनाबाद झंडेवाला पार्क के पास चार बिजली के खंभों की स्ट्रीट लाइट खराब है, शाम को पूरा अंधेरा रहता है।',
    category: 'streetlight',
    severity: 'medium',
    urgencyScore: 60,
    lat: 26.8469,
    lng: 80.9277,
    areaType: 'urban',
    addressLabel: 'Aminabad Market Lane, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      wardName: 'Aminabad',
      landmark: 'Aminabad Market Lane',
    },
    reporterName: 'Manoj Shukla',
    reporterPhone: '+91-97921-53084',
    language: 'hi',
    aiConfidence: 0.85,
    aiReasoning: 'Multi-pole streetlight outage leaving pedestrian lane unlit after dusk.',
    hoursAgo: 11,
  },
  // Private hazard report near RML Hospital Gomti Nagar
  {
    id: 'inc_lko_07',
    referenceCode: 'NP-LKO-8Q4Z2Y',
    idempotencyKey: 'seed_inc_lko_07',
    isPrivate: true,
    cityCode: 'LKO',
    title: 'लोहिया अस्पताल गेट के पास टूटा बिजली का तार',
    description:
      'विभूति खंड में राम मनोहर लोहिया अस्पताल गेट के पास बिजली का तार लटक रहा है और चिंगारी निकल रही है।',
    category: 'hazard',
    severity: 'critical',
    urgencyScore: 95,
    lat: 26.8502,
    lng: 81.0003,
    areaType: 'urban',
    addressLabel: 'Vibhuti Khand, RML Hospital Gate, Gomti Nagar, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      wardName: 'Gomti Nagar',
      landmark: 'Dr. RML Hospital Gate',
    },
    reporterName: 'Dr. Kavita Singh',
    reporterPhone: '+91-94150-31920',
    language: 'hi',
    aiConfidence: 0.94,
    aiReasoning: 'Live sparking overhead wire adjacent to hospital entrance; immediate electrical hazard escalation.',
    hoursAgo: 3,
  },
  // Chowk Trauma Centre waterlogging
  {
    id: 'inc_lko_08',
    referenceCode: 'NP-LKO-4D6N8B',
    idempotencyKey: 'seed_inc_lko_08',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'Waterlogging blocking KGMU Trauma Centre ambulance approach',
    description:
      'Choked sewer line near Chowk KGMU Trauma Centre gate causing deep waterlogging and ambulance slowdown.',
    category: 'drainage',
    severity: 'critical',
    urgencyScore: 92,
    lat: 26.8663,
    lng: 80.9098,
    areaType: 'urban',
    addressLabel: 'KGMU Trauma Centre Road, Chowk, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      wardName: 'Chowk',
      landmark: 'KGMU Trauma Centre',
    },
    reporterName: 'Imran Siddiqui',
    reporterPhone: '+91-99194-20561',
    language: 'en',
    aiConfidence: 0.92,
    aiReasoning: 'Severe waterlogging impeding ambulance egress at tertiary trauma hospital.',
    hoursAgo: 8,
  },
  // Rural Lucknow 1: Itaunja PHC water supply
  {
    id: 'inc_lko_09',
    referenceCode: 'NP-LKO-9V3G7A',
    idempotencyKey: 'seed_inc_lko_09',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'इटौंजा प्राथमिक स्वास्थ्य केंद्र पर पेयजल पाइपलाइन लीक',
    description:
      'बख्शी का तालाब ब्लॉक के इटौंजा खास ग्राम पंचायत में PHC के बाहर मुख्य पेयजल पाइपलाइन फट गई है, पानी बर्बाद हो रहा है।',
    category: 'water_supply',
    severity: 'high',
    urgencyScore: 79,
    lat: 27.0817,
    lng: 80.9125,
    areaType: 'rural',
    addressLabel: 'Itaunja Khas, GP Itaunja, Block Bakshi Ka Talab, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      block: 'Bakshi Ka Talab',
      gramPanchayat: 'Itaunja',
      village: 'Itaunja Khas',
      landmark: 'Primary Health Centre',
    },
    reporterName: 'Ramcharan Yadav',
    reporterPhone: '+91-98399-44123',
    language: 'hi',
    aiConfidence: 0.87,
    aiReasoning: 'Burst main drinking-water pipeline outside rural primary health centre causing supply loss.',
    hoursAgo: 29,
  },
  // Rural Lucknow 2: Kankaha Panchayat Bhawan road pothole
  {
    id: 'inc_lko_10',
    referenceCode: 'NP-LKO-5T8M2E',
    idempotencyKey: 'seed_inc_lko_10',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'कनकहा पंचायत भवन संपर्क मार्ग पर टूटी सड़क',
    description:
      'मोहनलालगंज ब्लॉक के गोसाईगंज ग्राम पंचायत अंतर्गत कनकहा गांव में पंचायत भवन मार्ग पर बड़े गड्ढे हो गए हैं।',
    category: 'pothole',
    severity: 'medium',
    urgencyScore: 58,
    lat: 26.6822,
    lng: 80.9742,
    areaType: 'rural',
    addressLabel: 'Kankaha, GP Gosainganj, Block Mohanlalganj, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      block: 'Mohanlalganj',
      gramPanchayat: 'Gosainganj',
      village: 'Kankaha',
      landmark: 'Panchayat Bhawan',
    },
    reporterName: 'Sunita Devi',
    reporterPhone: '+91-94158-67290',
    language: 'hi',
    aiConfidence: 0.82,
    aiReasoning: 'Damaged village link road creating access difficulty near Panchayat Bhawan.',
    hoursAgo: 19,
  },
  // Additional spatially distributed Lucknow stops (enables realistic multi-stop routing savings & varied sensitive-zone scores)
  {
    id: 'inc_lko_11',
    referenceCode: 'NP-LKO-6W2P9C',
    idempotencyKey: 'seed_inc_lko_11',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'चिनहट मटियारी लिंक रोड पर गहरे गड्ढे',
    description:
      'फैजाबाद हाईवे से सटे मटियारी आवासीय मोड़ पर भारी वाहनों के कारण सड़क की परत उखड़ गई है।',
    category: 'pothole',
    severity: 'medium',
    urgencyScore: 62,
    lat: 26.8768,
    lng: 81.0592,
    areaType: 'urban',
    addressLabel: 'Matiyari Link Road, Chinhat, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      wardName: 'Chinhat',
      landmark: 'Matiyari Residential Crossing',
    },
    reporterName: 'Deepak Mishra',
    reporterPhone: '+91-97940-18322',
    language: 'hi',
    aiConfidence: 0.86,
    aiReasoning: 'Freight-induced road surface breakdown on arterial connector (~1.5km from transit hub).',
    hoursAgo: 31,
  },
  {
    id: 'inc_lko_12',
    referenceCode: 'NP-LKO-3J7K4S',
    idempotencyKey: 'seed_inc_lko_12',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'Broken asphalt stretch along Alambagh Canal Road',
    description:
      'Multiple rain-widened potholes along the residential Canal Road stretch slowing evening commuters.',
    category: 'pothole',
    severity: 'high',
    urgencyScore: 73,
    lat: 26.8092,
    lng: 80.8842,
    areaType: 'urban',
    addressLabel: 'Canal Road Sector D, Alambagh, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      wardName: 'Alambagh',
      landmark: 'Canal Road Sector D',
    },
    reporterName: 'Harpreet Singh',
    reporterPhone: '+91-98391-55209',
    language: 'en',
    aiConfidence: 0.88,
    aiReasoning: 'Cluster of road potholes on residential feeder corridor (~1.3km from ISBT transit hub).',
    hoursAgo: 26,
  },
  {
    id: 'inc_lko_13',
    referenceCode: 'NP-LKO-8N5V2R',
    idempotencyKey: 'seed_inc_lko_13',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'विशाल खंड गोमती नगर में सड़क धंसी',
    description:
      'विशाल खंड 2 की मुख्य कॉलोनी सड़क पर पाइपलाइन मरम्मत के बाद गड्ढा खुला छोड़ दिया गया है।',
    category: 'pothole',
    severity: 'medium',
    urgencyScore: 64,
    lat: 26.8548,
    lng: 81.0215,
    areaType: 'urban',
    addressLabel: 'Vishal Khand 2, Gomti Nagar, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      wardName: 'Gomti Nagar',
      landmark: 'Vishal Khand 2 Park',
    },
    reporterName: 'Neha Srivastava',
    reporterPhone: '+91-94518-30411',
    language: 'hi',
    aiConfidence: 0.85,
    aiReasoning: 'Unrestored road excavation cut inside residential block (>2km from RML Hospital).',
    hoursAgo: 22,
  },
  {
    id: 'inc_lko_14',
    referenceCode: 'NP-LKO-4P9X6T',
    idempotencyKey: 'seed_inc_lko_14',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'Aliganj Sector H lane pothole cluster',
    description:
      'Damaged paver and asphalt patches near Sector H community market causing water splashes and skids.',
    category: 'pothole',
    severity: 'low',
    urgencyScore: 46,
    lat: 26.8988,
    lng: 80.9384,
    areaType: 'urban',
    addressLabel: 'Sector H Market Road, Aliganj, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      wardName: 'Aliganj',
      landmark: 'Sector H Community Market',
    },
    reporterName: 'Sanjay Rastogi',
    reporterPhone: '+91-99360-71845',
    language: 'en',
    aiConfidence: 0.81,
    aiReasoning: 'Localized residential lane wear (~800m from Kendriya Vidyalaya Aliganj).',
    hoursAgo: 14,
  },
  {
    id: 'inc_lko_15',
    referenceCode: 'NP-LKO-7C3M8Q',
    idempotencyKey: 'seed_inc_lko_15',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'इंदिरा नगर सेक्टर 19 में नाली चोक',
    description:
      'सेक्टर 19 आवासीय लेन में नाली जाम होने से बदबूदार पानी सड़क किनारे जमा हो गया है।',
    category: 'drainage',
    severity: 'medium',
    urgencyScore: 66,
    lat: 26.8786,
    lng: 80.9992,
    areaType: 'urban',
    addressLabel: 'Sector 19 Residential Lane, Indira Nagar, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      wardName: 'Indira Nagar',
      landmark: 'Sector 19 Park',
    },
    reporterName: 'Archana Verma',
    reporterPhone: '+91-94154-92017',
    language: 'hi',
    aiConfidence: 0.87,
    aiReasoning: 'Moderate stormwater drain blockage in residential sector (~475m from KV Sector 14).',
    hoursAgo: 20,
  },
  {
    id: 'inc_lko_16',
    referenceCode: 'NP-LKO-2T6B9H',
    idempotencyKey: 'seed_inc_lko_16',
    isPrivate: false,
    cityCode: 'LKO',
    title: 'Stagnant drain overflow near Janeshwar Park side lane',
    description:
      'Blocked culvert on the western side lane of Gomti Nagar Extension causing stagnant runoff.',
    category: 'drainage',
    severity: 'high',
    urgencyScore: 75,
    lat: 26.8362,
    lng: 81.0054,
    areaType: 'urban',
    addressLabel: 'Gomti Nagar Side Lane, Lucknow',
    locationHierarchy: {
      district: 'Lucknow',
      wardName: 'Gomti Nagar',
      landmark: 'Janeshwar Side Gate',
    },
    reporterName: 'Vivek Tripathi',
    reporterPhone: '+91-98395-61042',
    language: 'en',
    aiConfidence: 0.89,
    aiReasoning: 'Blocked residential culvert causing prolonged stagnant runoff (~1.6km from RML Hospital).',
    hoursAgo: 25,
  },

  // --- Varanasi (4) ---
  {
    id: 'inc_vns_01',
    referenceCode: 'NP-VNS-4C8P2Q',
    idempotencyKey: 'seed_inc_vns_01',
    isPrivate: false,
    cityCode: 'VNS',
    title: 'दशाश्वमेध मार्ग पर नाला जाम और जलभराव',
    description:
      'गोदौलिया चौराहे से दशाश्वमेध घाट जाने वाले मार्ग पर नाली चोक होने से गंदा पानी सड़क पर बह रहा है।',
    category: 'drainage',
    severity: 'high',
    urgencyScore: 81,
    lat: 25.307,
    lng: 83.0105,
    areaType: 'urban',
    addressLabel: 'Godowlia - Dashashwamedh Road, Varanasi',
    locationHierarchy: {
      district: 'Varanasi',
      wardName: 'Dashashwamedh',
      landmark: 'Godowlia Chowk',
    },
    reporterName: 'Alok Pandey',
    reporterPhone: '+91-9415022001',
    language: 'hi',
    aiConfidence: 0.89,
    aiReasoning: 'Seeded Varanasi demo report: clogged stormwater drain on high-footfall ghat corridor.',
    hoursAgo: 14,
  },
  {
    id: 'inc_vns_02',
    referenceCode: 'NP-VNS-7X3H9K',
    idempotencyKey: 'seed_inc_vns_02',
    isPrivate: false,
    cityCode: 'VNS',
    title: 'Uncovered manhole near BHU Trauma Centre Lanka',
    description:
      'Dangerous open manhole right beside the pedestrian lane outside BHU Trauma Centre in Lanka ward.',
    category: 'hazard',
    severity: 'critical',
    urgencyScore: 93,
    lat: 25.2799,
    lng: 83.0016,
    areaType: 'urban',
    addressLabel: 'Lanka Chauraha, BHU Trauma Centre Gate, Varanasi',
    locationHierarchy: {
      district: 'Varanasi',
      wardName: 'Lanka',
      landmark: 'BHU Trauma Centre Gate',
    },
    reporterName: 'Priya Srivastava',
    reporterPhone: '+91-9415022002',
    language: 'en',
    aiConfidence: 0.93,
    aiReasoning: 'Seeded Varanasi demo report: uncovered manhole near hospital entrance.',
    hoursAgo: 4,
  },
  {
    id: 'inc_vns_03',
    referenceCode: 'NP-VNS-2M6F5R',
    idempotencyKey: 'seed_inc_vns_03',
    isPrivate: false,
    cityCode: 'VNS',
    title: 'सिगरा स्टेडियम चौराहे के पास कचरा ढेर',
    description:
      'सिगरा नगर निगम रोड पर कूड़ा घर ओवरफ्लो हो रहा है और मुख्य सड़क पर कचरा फैल गया है।',
    category: 'garbage',
    severity: 'medium',
    urgencyScore: 62,
    lat: 25.3132,
    lng: 82.9897,
    areaType: 'urban',
    addressLabel: 'Sigra Stadium Crossing, Varanasi',
    locationHierarchy: {
      district: 'Varanasi',
      wardName: 'Sigra',
      landmark: 'Sigra Stadium Crossing',
    },
    reporterName: 'Vikas Jaiswal',
    reporterPhone: '+91-9415022003',
    language: 'hi',
    aiConfidence: 0.85,
    aiReasoning: 'Seeded Varanasi demo report: overflowing garbage transfer point.',
    hoursAgo: 19,
  },
  {
    id: 'inc_vns_04',
    referenceCode: 'NP-VNS-8A4T3N',
    idempotencyKey: 'seed_inc_vns_04',
    isPrivate: false,
    cityCode: 'VNS',
    title: 'करखियांव इंटर कॉलेज रोड की स्ट्रीट लाइट खराब',
    description:
      'पिंडरा ब्लॉक के फूलपुर ग्राम पंचायत में करखियांव सरकारी इंटर कॉलेज के बाहर की सभी स्ट्रीट लाइटें बंद हैं।',
    category: 'streetlight',
    severity: 'medium',
    urgencyScore: 61,
    lat: 25.4481,
    lng: 82.8632,
    areaType: 'rural',
    addressLabel: 'Karkhiyaon, GP Phoolpur, Block Pindra, Varanasi',
    locationHierarchy: {
      district: 'Varanasi',
      block: 'Pindra',
      gramPanchayat: 'Phoolpur',
      village: 'Karkhiyaon',
      landmark: 'Govt Inter College',
    },
    reporterName: 'Dinesh Patel',
    reporterPhone: '+91-9415022004',
    language: 'hi',
    aiConfidence: 0.83,
    aiReasoning: 'Seeded Varanasi rural demo report: streetlight outage outside school.',
    hoursAgo: 16,
  },

  // --- Kanpur (4) ---
  {
    id: 'inc_knu_01',
    referenceCode: 'NP-KNU-9R2M5X',
    idempotencyKey: 'seed_inc_knu_01',
    isPrivate: false,
    cityCode: 'KNU',
    title: 'Potholes outside Ursula Hospital Civil Lines',
    description:
      'Multiple deep road potholes along Civil Lines avenue near Ursula Horsman Memorial Hospital.',
    category: 'pothole',
    severity: 'high',
    urgencyScore: 78,
    lat: 26.4731,
    lng: 80.3512,
    areaType: 'urban',
    addressLabel: 'Civil Lines Hospital Road, Kanpur',
    locationHierarchy: {
      district: 'Kanpur Nagar',
      wardName: 'Civil Lines',
      landmark: 'Ursula Horsman Memorial Hospital',
    },
    reporterName: 'Nitin Agarwal',
    reporterPhone: '+91-9415133001',
    language: 'en',
    aiConfidence: 0.88,
    aiReasoning: 'Seeded Kanpur demo report: road surface damage near district hospital.',
    hoursAgo: 10,
  },
  {
    id: 'inc_knu_02',
    referenceCode: 'NP-KNU-3W7K4D',
    idempotencyKey: 'seed_inc_knu_02',
    isPrivate: false,
    cityCode: 'KNU',
    title: 'स्वरूप नगर हैलट अस्पताल क्षेत्र में पेयजल संकट',
    description:
      'स्वरूप नगर में मुख्य जलापूर्ति लाइन टूटने से सुबह से पीने का पानी नहीं आ रहा है।',
    category: 'water_supply',
    severity: 'critical',
    urgencyScore: 89,
    lat: 26.4806,
    lng: 80.3137,
    areaType: 'urban',
    addressLabel: 'Swaroop Nagar Medical College Road, Kanpur',
    locationHierarchy: {
      district: 'Kanpur Nagar',
      wardName: 'Swaroop Nagar',
      landmark: 'LLR (Hallet) Hospital',
    },
    reporterName: 'Meera Bajpai',
    reporterPhone: '+91-9415133002',
    language: 'hi',
    aiConfidence: 0.91,
    aiReasoning: 'Seeded Kanpur demo report: major drinking water supply disruption near LLR Hospital.',
    hoursAgo: 7,
  },
  {
    id: 'inc_knu_03',
    referenceCode: 'NP-KNU-6P5B8C',
    idempotencyKey: 'seed_inc_knu_03',
    isPrivate: false,
    cityCode: 'KNU',
    title: 'Uncollected garbage pile near Kidwai Nagar College',
    description:
      'Large municipal waste heap blocking sidewalk outside Kidwai Nagar Inter College gate.',
    category: 'garbage',
    severity: 'medium',
    urgencyScore: 65,
    lat: 26.4252,
    lng: 80.3261,
    areaType: 'urban',
    addressLabel: 'Kidwai Nagar Inter College Road, Kanpur',
    locationHierarchy: {
      district: 'Kanpur Nagar',
      wardName: 'Kidwai Nagar',
      landmark: 'Kidwai Nagar Boys Inter College',
    },
    reporterName: 'Rohit Trivedi',
    reporterPhone: '+91-9415133003',
    language: 'en',
    aiConfidence: 0.84,
    aiReasoning: 'Seeded Kanpur demo report: garbage accumulation near school.',
    hoursAgo: 21,
  },
  {
    id: 'inc_knu_04',
    referenceCode: 'NP-KNU-4J9V2T',
    idempotencyKey: 'seed_inc_knu_04',
    isPrivate: false,
    cityCode: 'KNU',
    title: 'अरौल देहात जल टंकी के पास हैंडपंप व पाइपलाइन खराब',
    description:
      'बिल्हौर ब्लॉक के अरौल ग्राम पंचायत अंतर्गत अरौल देहात में सामुदायिक पानी टंकी की सप्लाई दो दिन से बंद है।',
    category: 'water_supply',
    severity: 'high',
    urgencyScore: 76,
    lat: 26.8331,
    lng: 80.0682,
    areaType: 'rural',
    addressLabel: 'Araul Dehat, GP Araul, Block Bilhaur, Kanpur Nagar',
    locationHierarchy: {
      district: 'Kanpur Nagar',
      block: 'Bilhaur',
      gramPanchayat: 'Araul',
      village: 'Araul Dehat',
      landmark: 'Community Water Tank',
    },
    reporterName: 'Mahesh Katiyar',
    reporterPhone: '+91-9415133004',
    language: 'hi',
    aiConfidence: 0.86,
    aiReasoning: 'Seeded Kanpur rural demo report: community water tank supply disruption.',
    hoursAgo: 17,
  },
];

export interface SeedResult {
  seeded: boolean;
  locationsInserted: number;
  incidentsInserted: number;
  vehiclesInserted: number;
  clustersComputed: number;
}

/**
 * Idempotently seeds UP geographic locations, 18 bilingual civic incidents,
 * 6 municipal vehicles, H3 clusters/scores, and an initial Lucknow dispatch run
 * whenever the database is empty.
 */
export async function seedDemoDataIfEmpty(db: DbClient): Promise<SeedResult> {
  const locCountRes = await db.query<{ count: unknown }>(`SELECT COUNT(*) AS count FROM locations`);
  const existingLocs = toCount(locCountRes.rows[0]?.count);

  const incCountRes = await db.query<{ count: unknown }>(`SELECT COUNT(*) AS count FROM incidents`);
  const existingIncs = toCount(incCountRes.rows[0]?.count);

  if (existingLocs > 0 && existingIncs > 0) {
    return {
      seeded: false,
      locationsInserted: 0,
      incidentsInserted: 0,
      vehiclesInserted: 0,
      clustersComputed: 0,
    };
  }

  const nowMs = Date.now();
  let locationsInserted = 0;
  let incidentsInserted = 0;
  let vehiclesInserted = 0;
  let clustersComputed = 0;

  await db.transaction(async (tx) => {
    for (const loc of UP_LOCATIONS) {
      const res = await tx.query(
        `
        INSERT INTO locations (
          id, city_code, city_name, area_type, ward_name, district,
          block, gram_panchayat, village, landmark, lat, lng,
          sensitive_zone_type, is_demo_data
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12,
          $13, TRUE
        )
        ON CONFLICT (id) DO NOTHING
        `,
        [
          loc.id,
          loc.cityCode,
          loc.cityName,
          loc.areaType,
          loc.wardName,
          loc.district,
          loc.block,
          loc.gramPanchayat,
          loc.village,
          loc.landmark,
          loc.lat,
          loc.lng,
          loc.sensitiveZoneType,
        ]
      );
      if (res.rowCount > 0) locationsInserted += 1;
    }

    for (const v of DEMO_VEHICLES) {
      const res = await tx.query(
        `
        INSERT INTO vehicles (
          id, code, name, city_code, vehicle_type, capabilities_json,
          capacity_units, depot_lat, depot_lng, status, is_demo_data
        ) VALUES (
          $1, $2, $3, $4, $5, $6::jsonb,
          $7, $8, $9, $10, TRUE
        )
        ON CONFLICT (id) DO NOTHING
        `,
        [
          v.id,
          v.code,
          v.name,
          v.cityCode,
          v.vehicleType,
          JSON.stringify(v.capabilities),
          v.capacityUnits,
          v.depotLat,
          v.depotLng,
          v.status,
        ]
      );
      if (res.rowCount > 0) vehiclesInserted += 1;
    }

    if (existingIncs === 0) {
      for (const inc of DEMO_INCIDENTS) {
        const createdAtIso = new Date(nowMs - inc.hoursAgo * 3_600_000).toISOString();
        const h3Index = toH3Res8(inc.lat, inc.lng);
        const res = await tx.query(
          `
          INSERT INTO incidents (
            id, reference_code, idempotency_key, is_private, city_code, cluster_id,
            title, description, category, severity, urgency_score, status,
            lat, lng, h3_index, area_type, address_label, location_hierarchy_json,
            reporter_name, reporter_phone, language,
            classification_source, ai_confidence, ai_reasoning,
            human_verified, is_demo_data, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, NULL,
            $6, $7, $8, $9, $10, 'triaged',
            $11, $12, $13, $14, $15, $16::jsonb,
            $17, $18, $19,
            'local-fallback', $20, $21,
            FALSE, TRUE, $22, $22
          )
          ON CONFLICT (id) DO NOTHING
          `,
          [
            inc.id,
            inc.referenceCode,
            inc.idempotencyKey,
            inc.isPrivate,
            inc.cityCode,
            inc.title,
            inc.description,
            inc.category,
            inc.severity,
            inc.urgencyScore,
            inc.lat,
            inc.lng,
            h3Index,
            inc.areaType,
            inc.addressLabel,
            JSON.stringify(inc.locationHierarchy),
            inc.reporterName,
            inc.reporterPhone,
            inc.language,
            inc.aiConfidence,
            inc.aiReasoning,
            createdAtIso,
          ]
        );
        if (res.rowCount > 0) incidentsInserted += 1;
      }

      const lkoClusters = await recomputeCityClustersInTx(tx, 'LKO', nowMs);
      const vnsClusters = await recomputeCityClustersInTx(tx, 'VNS', nowMs);
      const knuClusters = await recomputeCityClustersInTx(tx, 'KNU', nowMs);
      clustersComputed = lkoClusters.length + vnsClusters.length + knuClusters.length;

      // Pre-compute initial Lucknow (LKO) dispatch_runs preview snapshot
      const lkoVehicles = DEMO_VEHICLES.filter((v) => v.cityCode === 'LKO');
      const lkoIncidentById = new Map(
        DEMO_INCIDENTS.filter((i) => i.cityCode === 'LKO').map((i) => [i.id, i])
      );
      const severityRank: Record<SeverityLevel, number> = {
        low: 1,
        medium: 2,
        high: 3,
        critical: 4,
      };
      const engineClusters = lkoClusters.map((c) => {
        const members = c.incidentIds
          .map((id) => lkoIncidentById.get(id))
          .filter((m): m is SeedIncidentSpec => Boolean(m));
        let maxSeverity: SeverityLevel = 'medium';
        for (const m of members) {
          if (severityRank[m.severity] > severityRank[maxSeverity]) {
            maxSeverity = m.severity;
          }
        }
        return {
          id: c.id,
          cityCode: c.cityCode,
          category: c.category,
          h3Index: c.h3Index,
          h3Cells: [c.h3Index],
          centerLat: c.centerLat,
          centerLng: c.centerLng,
          boundaryPolygon: c.boundaryPolygon,
          incidentIds: members.map((m) => m.id),
          incidents: members.map((m) => ({
            id: m.id,
            cityCode: m.cityCode,
            category: m.category,
            severity: m.severity,
            urgencyScore: m.urgencyScore,
            status: 'triaged' as const,
            lat: m.lat,
            lng: m.lng,
            h3Index: toH3Res8(m.lat, m.lng),
            createdAtMs: nowMs - m.hoursAgo * 3_600_000,
          })),
          corroborationCount: c.corroborationCount,
          oldestCreatedAtMs: new Date(c.createdAt).getTime(),
          newestCreatedAtMs: nowMs,
          maxSeverity,
          status: c.status,
          priorityScore: c.priorityScore,
          priorityBreakdown: c.priorityBreakdown,
        };
      });

      const waypoints = [
        ...lkoVehicles.map((v) => ({ lat: v.depotLat, lng: v.depotLng })),
        ...engineClusters.map((c) => ({ lat: c.centerLat, lng: c.centerLng })),
      ];
      const matrix = await getDistanceMatrixAndRoutes(waypoints, { disableNetwork: true });
      const plan = solveDispatch(engineClusters, lkoVehicles, matrix, { cityCode: 'LKO' });
      const nowIso = new Date(nowMs).toISOString();

      const telemetryPayload = {
        ...plan.telemetry,
        savingsPct: plan.savingsPct,
        urgencyReductionPct: plan.urgencyReductionPct,
        baselineCompositeCost: plan.baselineCompositeCost,
        optimizedCompositeCost: plan.optimizedCompositeCost,
        baselineRoutes: plan.baselineRoutes,
        unassignedClusters: plan.unassignedClusters,
      };

      await tx.query(
        `
        INSERT INTO dispatch_runs (
          id, city_code, algorithm,
          baseline_distance_km, optimized_distance_km,
          baseline_duration_min, optimized_duration_min,
          baseline_urgency_delay, optimized_urgency_delay,
          routing_source, solver_telemetry_json, routes_json,
          simulation_started_at, is_demo_data, created_at
        ) VALUES (
          $1, 'LKO', $2,
          $3, $4,
          $5, $6,
          $7, $8,
          $9, $10::jsonb, $11::jsonb,
          $12, TRUE, $12
        )
        ON CONFLICT (id) DO NOTHING
        `,
        [
          'dsp_seed_lko_initial',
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

      await insertAuditLogInTx(tx, {
        actorId: 'system-seed',
        actorRole: 'system',
        action: 'dispatch_optimized',
        entityType: 'dispatch_run',
        entityId: 'dsp_seed_lko_initial',
        payload: {
          cityCode: 'LKO',
          isDemoData: true,
          incidentsSeeded: incidentsInserted,
          clustersComputed,
          baselineDistanceKm: plan.baselineDistanceKm,
          optimizedDistanceKm: plan.optimizedDistanceKm,
          savingsPct: plan.savingsPct,
        },
        createdAtIso: nowIso,
      });
    }
  });

  return {
    seeded: locationsInserted > 0 || incidentsInserted > 0 || vehiclesInserted > 0,
    locationsInserted,
    incidentsInserted,
    vehiclesInserted,
    clustersComputed,
  };
}

/**
 * Safely refreshes all `is_demo_data = TRUE` fixtures (locations, vehicles, incidents,
 * clusters, and initial LKO dispatch run) while strictly preserving real citizen
 * walkthrough submissions (`is_demo_data = FALSE`).
 */
export async function reseedDemoDataPreservingReal(db: DbClient): Promise<SeedResult> {
  const nowMs = Date.now();
  let locationsInserted = 0;
  let incidentsInserted = 0;
  let vehiclesInserted = 0;
  let clustersComputed = 0;

  await db.transaction(async (tx) => {
    await tx.query(`DELETE FROM dispatch_runs WHERE is_demo_data = TRUE`);
    await tx.query(`DELETE FROM incidents WHERE is_demo_data = TRUE`);
    await tx.query(`DELETE FROM incident_clusters WHERE is_demo_data = TRUE`);
    await tx.query(`DELETE FROM vehicles WHERE is_demo_data = TRUE`);

    for (const loc of UP_LOCATIONS) {
      const res = await tx.query(
        `
        INSERT INTO locations (
          id, city_code, city_name, area_type, ward_name, district,
          block, gram_panchayat, village, landmark, lat, lng,
          sensitive_zone_type, is_demo_data
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12,
          $13, TRUE
        )
        ON CONFLICT (id) DO UPDATE SET
          city_code = EXCLUDED.city_code,
          city_name = EXCLUDED.city_name,
          area_type = EXCLUDED.area_type,
          ward_name = EXCLUDED.ward_name,
          district = EXCLUDED.district,
          block = EXCLUDED.block,
          gram_panchayat = EXCLUDED.gram_panchayat,
          village = EXCLUDED.village,
          landmark = EXCLUDED.landmark,
          lat = EXCLUDED.lat,
          lng = EXCLUDED.lng,
          sensitive_zone_type = EXCLUDED.sensitive_zone_type
        `,
        [
          loc.id,
          loc.cityCode,
          loc.cityName,
          loc.areaType,
          loc.wardName,
          loc.district,
          loc.block,
          loc.gramPanchayat,
          loc.village,
          loc.landmark,
          loc.lat,
          loc.lng,
          loc.sensitiveZoneType,
        ]
      );
      if (res.rowCount > 0) locationsInserted += 1;
    }

    for (const v of DEMO_VEHICLES) {
      const res = await tx.query(
        `
        INSERT INTO vehicles (
          id, code, name, city_code, vehicle_type, capabilities_json,
          capacity_units, depot_lat, depot_lng, status, is_demo_data
        ) VALUES (
          $1, $2, $3, $4, $5, $6::jsonb,
          $7, $8, $9, $10, TRUE
        )
        ON CONFLICT (id) DO UPDATE SET
          code = EXCLUDED.code,
          name = EXCLUDED.name,
          city_code = EXCLUDED.city_code,
          vehicle_type = EXCLUDED.vehicle_type,
          capabilities_json = EXCLUDED.capabilities_json,
          capacity_units = EXCLUDED.capacity_units,
          depot_lat = EXCLUDED.depot_lat,
          depot_lng = EXCLUDED.depot_lng,
          status = EXCLUDED.status
        `,
        [
          v.id,
          v.code,
          v.name,
          v.cityCode,
          v.vehicleType,
          JSON.stringify(v.capabilities),
          v.capacityUnits,
          v.depotLat,
          v.depotLng,
          v.status,
        ]
      );
      if (res.rowCount > 0) vehiclesInserted += 1;
    }

    for (const inc of DEMO_INCIDENTS) {
      const createdAtIso = new Date(nowMs - inc.hoursAgo * 3_600_000).toISOString();
      const h3Index = toH3Res8(inc.lat, inc.lng);
      const res = await tx.query(
        `
        INSERT INTO incidents (
          id, reference_code, idempotency_key, is_private, city_code, cluster_id,
          title, description, category, severity, urgency_score, status,
          lat, lng, h3_index, area_type, address_label, location_hierarchy_json,
          reporter_name, reporter_phone, language,
          classification_source, ai_confidence, ai_reasoning,
          human_verified, is_demo_data, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, NULL,
          $6, $7, $8, $9, $10, 'triaged',
          $11, $12, $13, $14, $15, $16::jsonb,
          $17, $18, $19,
          'local-fallback', $20, $21,
          FALSE, TRUE, $22, $22
        )
        ON CONFLICT (id) DO NOTHING
        `,
        [
          inc.id,
          inc.referenceCode,
          inc.idempotencyKey,
          inc.isPrivate,
          inc.cityCode,
          inc.title,
          inc.description,
          inc.category,
          inc.severity,
          inc.urgencyScore,
          inc.lat,
          inc.lng,
          h3Index,
          inc.areaType,
          inc.addressLabel,
          JSON.stringify(inc.locationHierarchy),
          inc.reporterName,
          inc.reporterPhone,
          inc.language,
          inc.aiConfidence,
          inc.aiReasoning,
          createdAtIso,
        ]
      );
      if (res.rowCount > 0) incidentsInserted += 1;
    }

    const lkoClusters = await recomputeCityClustersInTx(tx, 'LKO', nowMs);
    const vnsClusters = await recomputeCityClustersInTx(tx, 'VNS', nowMs);
    const knuClusters = await recomputeCityClustersInTx(tx, 'KNU', nowMs);
    clustersComputed = lkoClusters.length + vnsClusters.length + knuClusters.length;

    const lkoVehicles = DEMO_VEHICLES.filter((v) => v.cityCode === 'LKO');
    const lkoIncRes = await tx.query<{
      id: string;
      city_code: CityCode;
      category: CivicCategory;
      severity: SeverityLevel;
      urgency_score: number;
      status: 'reported' | 'triaged' | 'dispatched' | 'in_progress' | 'resolved';
      lat: number;
      lng: number;
      h3_index: string;
      created_at: unknown;
    }>(
      `SELECT id, city_code, category, severity, urgency_score, status, lat, lng, h3_index, created_at FROM incidents WHERE city_code = 'LKO' AND status != 'resolved'`
    );
    const lkoIncById = new Map(lkoIncRes.rows.map((r) => [r.id, r]));
    const sevRank: Record<SeverityLevel, number> = { low: 1, medium: 2, high: 3, critical: 4 };

    const engineClusters = lkoClusters
      .filter((c) => c.status !== 'resolved')
      .map((c) => {
        const members = c.incidentIds
          .map((id) => lkoIncById.get(id))
          .filter((m): m is NonNullable<typeof m> => Boolean(m));
        let maxSeverity: SeverityLevel = 'medium';
        for (const m of members) {
          if (sevRank[m.severity] > sevRank[maxSeverity]) maxSeverity = m.severity;
        }
        return {
          id: c.id,
          cityCode: c.cityCode,
          category: c.category,
          h3Index: c.h3Index,
          h3Cells: [c.h3Index],
          centerLat: c.centerLat,
          centerLng: c.centerLng,
          boundaryPolygon: c.boundaryPolygon,
          incidentIds: members.map((m) => m.id),
          incidents: members.map((m) => ({
            id: m.id,
            cityCode: m.city_code,
            category: m.category,
            severity: m.severity,
            urgencyScore: Number(m.urgency_score),
            status: m.status,
            lat: Number(m.lat),
            lng: Number(m.lng),
            h3Index: m.h3_index,
            createdAtMs: new Date(String(m.created_at)).getTime(),
          })),
          corroborationCount: c.corroborationCount,
          oldestCreatedAtMs: new Date(c.createdAt).getTime(),
          newestCreatedAtMs: nowMs,
          maxSeverity,
          status: c.status,
          priorityScore: c.priorityScore,
          priorityBreakdown: c.priorityBreakdown,
        };
      });

    const waypoints = [
      ...lkoVehicles.map((v) => ({ lat: v.depotLat, lng: v.depotLng })),
      ...engineClusters.map((c) => ({ lat: c.centerLat, lng: c.centerLng })),
    ];
    const matrix = await getDistanceMatrixAndRoutes(waypoints, { disableNetwork: true });
    const plan = solveDispatch(engineClusters, lkoVehicles, matrix, { cityCode: 'LKO' });
    const nowIso = new Date(nowMs).toISOString();

    await tx.query(
      `
      INSERT INTO dispatch_runs (
        id, city_code, algorithm,
        baseline_distance_km, optimized_distance_km,
        baseline_duration_min, optimized_duration_min,
        baseline_urgency_delay, optimized_urgency_delay,
        routing_source, solver_telemetry_json, routes_json,
        simulation_started_at, is_demo_data, created_at
      ) VALUES (
        $1, 'LKO', $2,
        $3, $4,
        $5, $6,
        $7, $8,
        $9, $10::jsonb, $11::jsonb,
        $12, TRUE, $12
      )
      ON CONFLICT (id) DO UPDATE SET
        baseline_distance_km = EXCLUDED.baseline_distance_km,
        optimized_distance_km = EXCLUDED.optimized_distance_km,
        baseline_duration_min = EXCLUDED.baseline_duration_min,
        optimized_duration_min = EXCLUDED.optimized_duration_min,
        baseline_urgency_delay = EXCLUDED.baseline_urgency_delay,
        optimized_urgency_delay = EXCLUDED.optimized_urgency_delay,
        routing_source = EXCLUDED.routing_source,
        solver_telemetry_json = EXCLUDED.solver_telemetry_json,
        routes_json = EXCLUDED.routes_json,
        simulation_started_at = EXCLUDED.simulation_started_at,
        created_at = EXCLUDED.created_at
      `,
      [
        'dsp_seed_lko_initial',
        plan.algorithm,
        plan.baselineDistanceKm,
        plan.optimizedDistanceKm,
        plan.baselineDurationMin,
        plan.optimizedDurationMin,
        plan.baselineUrgencyWeightedDelay,
        plan.optimizedUrgencyWeightedDelay,
        plan.routingSource,
        JSON.stringify({
          ...plan.telemetry,
          savingsPct: plan.savingsPct,
          urgencyReductionPct: plan.urgencyReductionPct,
          baselineCompositeCost: plan.baselineCompositeCost,
          optimizedCompositeCost: plan.optimizedCompositeCost,
          baselineRoutes: plan.baselineRoutes,
          unassignedClusters: plan.unassignedClusters,
        }),
        JSON.stringify(plan.routes),
        nowIso,
      ]
    );
  });

  return {
    seeded: true,
    locationsInserted,
    incidentsInserted,
    vehiclesInserted,
    clustersComputed,
  };
}
