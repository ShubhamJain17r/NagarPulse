import {
  CivicCategory,
  SeverityLevel,
  TriageInput,
  TriageOutput,
  TriageResult,
  VehicleType,
} from '../types';

export const CATEGORY_TO_VEHICLE: Record<CivicCategory, VehicleType> = {
  pothole: 'road_crew',
  garbage: 'compactor_truck',
  drainage: 'desilting_jetter',
  streetlight: 'electrical_ladder_van',
  water_supply: 'water_tanker_crew',
  hazard: 'rapid_response_van',
};

interface CategoryRule {
  category: CivicCategory;
  keywords: string[];
  summaryEn: string;
  summaryHi: string;
}

const CATEGORY_RULES: CategoryRule[] = [
  {
    category: 'hazard',
    keywords: [
      // English
      'live wire',
      'electric shock',
      'electrocution',
      'sparking',
      'short circuit',
      'transformer fire',
      'fallen tree',
      'tree fallen',
      'wall collapse',
      'building collapse',
      'gas leak',
      'open manhole',
      'uncovered manhole',
      'fire',
      'hazard',
      'danger',
      // Hinglish
      'khatra',
      'taar gir',
      'current',
      'aag',
      'ped gir',
      'ped gira',
      'manhole khula',
      'bijli ka taar',
      // Devanagari Hindi
      'खतरा',
      'बिजली का तार',
      'तार टूट',
      'तार गिरा',
      'करंट',
      'आग',
      'चिंगारी',
      'पेड़ गिर',
      'पेड़ गिरा',
      'दीवार गिर',
      'खुला मैनहोल',
      'मैनहोल खुला',
      'गैस रिसाव',
    ],
    summaryEn: 'Immediate public safety hazard requiring rapid response.',
    summaryHi: 'तत्काल जन-सुरक्षा खतरा, त्वरित प्रतिक्रिया आवश्यक।',
  },
  {
    category: 'drainage',
    keywords: [
      // English
      'drain',
      'drainage',
      'sewer',
      'sewage',
      'waterlogging',
      'water logging',
      'flood',
      'flooded',
      'clogged',
      'overflowing drain',
      'gutter',
      // Hinglish
      'nala',
      'naala',
      'naali',
      'nali',
      'jalbharav',
      'jal bharav',
      'sewer jaam',
      'ganda paani',
      'paani bhar',
      // Devanagari Hindi
      'नाला',
      'नाली',
      'जलभराव',
      'पानी भरा',
      'सीवर',
      'सीवर जाम',
      'गंदा पानी',
      'गटर',
      'बंद नाली',
    ],
    summaryEn: 'Blocked drainage or waterlogging reported at site.',
    summaryHi: 'स्थल पर नाली जाम या जलभराव की समस्या दर्ज की गई है।',
  },
  {
    category: 'pothole',
    keywords: [
      // English
      'pothole',
      'pot hole',
      'crater',
      'broken road',
      'damaged road',
      'road cave',
      'asphalt',
      'road crack',
      // Hinglish
      'gaddha',
      'gadha',
      'gaddhe',
      'sadak tooti',
      'sadak kharab',
      'road toota',
      'road kharab',
      // Devanagari Hindi
      'गड्ढा',
      'गड्ढे',
      'सड़क टूटी',
      'टूटी सड़क',
      'सड़क खराब',
      'सड़क धंस',
      'सड़क में गड्ढा',
    ],
    summaryEn: 'Road surface damage or pothole reported for repair.',
    summaryHi: 'सड़क की सतह क्षतिग्रस्त या गहरा गड्ढा मरम्मत हेतु दर्ज।',
  },
  {
    category: 'garbage',
    keywords: [
      // English
      'garbage',
      'trash',
      'waste',
      'litter',
      'dump',
      'rubbish',
      'foul smell',
      'uncollected',
      'sanitation',
      // Hinglish
      'kachra',
      'kooda',
      'kuda',
      'gandagi',
      'safai',
      'badboo',
      'koodadan',
      // Devanagari Hindi
      'कचरा',
      'कूड़ा',
      'गंदगी',
      'सफाई',
      'बदबू',
      'कूड़ादान',
      'ढेर',
    ],
    summaryEn: 'Uncollected municipal garbage or sanitation backlog.',
    summaryHi: 'कचरा उठाव न होने व स्वच्छता संबंधी समस्या।',
  },
  {
    category: 'streetlight',
    keywords: [
      // English
      'streetlight',
      'street light',
      'lamp post',
      'lamppost',
      'light pole',
      'dark street',
      'no light',
      'flickering light',
      'bulb fused',
      // Hinglish
      'street light',
      'khamba',
      'batti',
      'andhera',
      'light band',
      'pole light',
      // Devanagari Hindi
      'स्ट्रीट लाइट',
      'खंभा',
      'बिजली का खंभा',
      'अंधेरा',
      'बत्ती बंद',
      'लाइट खराब',
      'रोशनी नहीं',
    ],
    summaryEn: 'Non-functional streetlight causing dark road conditions.',
    summaryHi: 'स्ट्रीट लाइट खराब होने से मार्ग पर अंधेरे की समस्या।',
  },
  {
    category: 'water_supply',
    keywords: [
      // English
      'water supply',
      'drinking water',
      'pipeline',
      'pipe burst',
      'water leak',
      'contaminated water',
      'no water',
      'tap water',
      'handpump',
      // Hinglish
      'paani nahi',
      'pani nahi',
      'peene ka pani',
      'pipeline toot',
      'pipeline leak',
      'tanker',
      'handpump',
      'jal supply',
      // Devanagari Hindi
      'पानी नहीं',
      'पेयजल',
      'पाइपलाइन',
      'पाइप फट',
      'पानी लीक',
      'टंकी',
      'हैंडपंप',
      'जल आपूर्ति',
      'पानी की कमी',
    ],
    summaryEn: 'Drinking water supply disruption or pipeline leakage.',
    summaryHi: 'पेयजल आपूर्ति बाधित या पाइपलाइन रिसाव की समस्या।',
  },
];

const CRITICAL_INDICATORS = [
  'live wire',
  'electrocution',
  'electric shock',
  'transformer fire',
  'collapse',
  'gas leak',
  'open manhole',
  'uncovered manhole',
  'accident',
  'emergency',
  'urgent',
  'करंट',
  'आग',
  'बिजली का तार',
  'खुला मैनहोल',
  'तत्काल',
  'आपात',
  'गंभीर',
  'खतरनाक',
  'दुर्घटना',
  'taar gir',
  'manhole khula',
  'khatarnak',
];

const HIGH_INDICATORS = [
  'blocked',
  'flood',
  'waterlogging',
  'overflow',
  'deep pothole',
  'broken pipe',
  'no water',
  'dark',
  'foul smell',
  'jalbharav',
  'gehra gaddha',
  'जलभराव',
  'गहरा गड्ढा',
  'बंद',
  'टूटा',
  'अंधेरा',
  'बदबू',
  'पानी नहीं',
];

const SENSITIVE_LOCATION_KEYWORDS: Array<{ keyword: string; flag: string }> = [
  { keyword: 'hospital', flag: 'near_hospital' },
  { keyword: 'अस्पताल', flag: 'near_hospital' },
  { keyword: 'aspataal', flag: 'near_hospital' },
  { keyword: 'phc', flag: 'near_hospital' },
  { keyword: 'clinic', flag: 'near_hospital' },
  { keyword: 'school', flag: 'near_school' },
  { keyword: 'स्कूल', flag: 'near_school' },
  { keyword: 'विद्यालय', flag: 'near_school' },
  { keyword: 'college', flag: 'near_school' },
  { keyword: 'कॉलेज', flag: 'near_school' },
  { keyword: 'station', flag: 'near_transit_hub' },
  { keyword: 'junction', flag: 'near_transit_hub' },
  { keyword: 'bus stand', flag: 'near_transit_hub' },
  { keyword: 'स्टेशन', flag: 'near_transit_hub' },
  { keyword: 'चौराहा', flag: 'near_transit_hub' },
  { keyword: 'panchayat', flag: 'near_panchayat_bhavan' },
  { keyword: 'पंचायत', flag: 'near_panchayat_bhavan' },
];

/**
 * Deterministic bilingual civic triage classifier supporting Devanagari Hindi,
 * Hinglish, and English keywords plus urgency and sensitive-location heuristics.
 */
export function classifyIncidentFallback(
  input: TriageInput,
  fallbackReason?: string
): TriageResult {
  const combined = `${input.title ?? ''} ${input.description} ${input.addressLabel ?? ''}`
    .toLowerCase()
    .trim();

  let bestCategory: CivicCategory = 'pothole';
  let bestScore = 0;
  const matchedKeywords: string[] = [];

  for (const rule of CATEGORY_RULES) {
    let score = 0;
    const hits: string[] = [];
    for (const kw of rule.keywords) {
      if (combined.includes(kw.toLowerCase())) {
        score += kw.includes(' ') ? 2 : 1;
        hits.push(kw);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = rule.category;
      matchedKeywords.length = 0;
      matchedKeywords.push(...hits);
    }
  }

  const rule = CATEGORY_RULES.find((r) => r.category === bestCategory) ?? CATEGORY_RULES[2];

  // Sensitive location flags
  const safetyFlagsSet = new Set<string>();
  for (const item of SENSITIVE_LOCATION_KEYWORDS) {
    if (combined.includes(item.keyword.toLowerCase())) {
      safetyFlagsSet.add(item.flag);
    }
  }

  const hasCritical = CRITICAL_INDICATORS.some((kw) =>
    combined.includes(kw.toLowerCase())
  );
  const hasHigh = HIGH_INDICATORS.some((kw) => combined.includes(kw.toLowerCase()));

  let severity: SeverityLevel = 'medium';
  let urgencyScore = 52;

  if (bestCategory === 'hazard' || hasCritical) {
    severity = hasCritical ? 'critical' : 'high';
    urgencyScore = hasCritical ? 90 : 78;
    if (bestCategory === 'hazard') {
      safetyFlagsSet.add('public_safety_hazard');
    }
  } else if (hasHigh || safetyFlagsSet.size > 0) {
    severity = 'high';
    urgencyScore = 72;
  } else if (bestScore === 0 && combined.length < 25) {
    severity = 'low';
    urgencyScore = 34;
  }

  if (safetyFlagsSet.size > 0) {
    urgencyScore = Math.min(99, urgencyScore + 8);
  }

  const confidence = bestScore >= 2 ? 0.78 : bestScore === 1 ? 0.64 : 0.45;
  const safetyFlags = Array.from(safetyFlagsSet);

  const triage: TriageOutput = {
    category: bestCategory,
    severity,
    confidence,
    urgencyScore,
    summaryEn: rule.summaryEn,
    summaryHi: rule.summaryHi,
    recommendedVehicleType: CATEGORY_TO_VEHICLE[bestCategory],
    reasoning:
      matchedKeywords.length > 0
        ? `Local bilingual rules matched [${matchedKeywords.slice(0, 4).join(', ')}] -> ${bestCategory} (${severity}).`
        : `Defaulted to ${bestCategory} (${severity}) via local fallback heuristics with no explicit keyword hit.`,
    safetyFlags,
  };

  return {
    triage,
    classificationSource: 'local-fallback',
    model: 'deterministic-bilingual-v1',
    fallbackReason,
  };
}
