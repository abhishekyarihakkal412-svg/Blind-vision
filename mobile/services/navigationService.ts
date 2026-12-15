import {
  NavigationPlace,
  NavigationRoute,
  NavigationRouteStep,
  NavigationSearchOutcome,
  PlaceCategory,
  SupportedLanguage,
} from '@/types';
import {
  buildAuthHeaders,
  getApiBaseUrl,
  parseErrorResponse,
} from './apiClient';

interface BackendPlace {
  id: string;
  name: string;
  category?: PlaceCategory;
  address: string;
  latitude: number;
  longitude: number;
  distance_meters?: number;
  open_now?: boolean | null;
}

interface BackendSearchResponse {
  places: BackendPlace[];
  provider: string;
  search_radius_meters?: number;
  expanded_radius?: boolean;
  needs_clarification?: boolean;
  clarification_message?: string | null;
}

interface BackendRouteStep {
  index: number;
  instruction: string;
  maneuver: string;
  street_name?: string;
  distance_meters: number;
  duration_seconds: number;
  start_lat: number;
  start_lng: number;
  end_lat: number;
  end_lng: number;
}

interface BackendRouteResponse {
  provider: string;
  destination_name: string;
  total_distance_meters: number;
  estimated_duration_seconds: number;
  steps: BackendRouteStep[];
  polyline_points: [number, number][];
  safety_disclaimer: string;
  gps_uncertainty_note: string;
}

export const MAX_SEARCH_RADIUS_METERS = 50000;

export const PLACE_CATEGORIES: {
  id: PlaceCategory;
  label: string;
  icon:
    | 'apps-outline'
    | 'medkit-outline'
    | 'medical-outline'
    | 'card-outline'
    | 'school-outline'
    | 'bus-outline'
    | 'train-outline'
    | 'restaurant-outline'
    | 'cart-outline'
    | 'business-outline'
    | 'bed-outline'
    | 'cash-outline'
    | 'car-outline'
    | 'shield-outline';
}[] = [
  { id: 'hospital', label: 'Hospital', icon: 'medkit-outline' },
  { id: 'clinic', label: 'Clinic', icon: 'medkit-outline' },
  { id: 'pharmacy', label: 'Pharmacy', icon: 'medical-outline' },
  { id: 'restaurant', label: 'Restaurant', icon: 'restaurant-outline' },
  { id: 'hotel', label: 'Hotel', icon: 'bed-outline' },
  { id: 'atm', label: 'ATM', icon: 'card-outline' },
  { id: 'bank', label: 'Bank', icon: 'cash-outline' },
  { id: 'bus_stop', label: 'Bus Stop', icon: 'bus-outline' },
  { id: 'railway_station', label: 'Railway', icon: 'train-outline' },
  { id: 'shopping_centre', label: 'Shopping', icon: 'cart-outline' },
  { id: 'petrol_station', label: 'Petrol', icon: 'car-outline' },
  { id: 'police_station', label: 'Police', icon: 'shield-outline' },
  { id: 'college', label: 'College', icon: 'school-outline' },
  { id: 'public_place', label: 'Public Place', icon: 'business-outline' },
];

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/**
 * Computes minimum distance in meters from point (lat, lng) to any segment
 * along the walking polyline using equirectangular projection around lat.
 */
export function distanceToPolylineMeters(
  lat: number,
  lng: number,
  polylinePoints: [number, number][]
): number {
  if (polylinePoints.length === 0) return 0;
  if (polylinePoints.length === 1) {
    return haversineDistanceMeters(
      lat,
      lng,
      polylinePoints[0][0],
      polylinePoints[0][1]
    );
  }

  const metersPerLat = 111320;
  const metersPerLng = Math.max(
    1,
    111320 * Math.cos((lat * Math.PI) / 180)
  );
  const px = lng * metersPerLng;
  const py = lat * metersPerLat;

  let minDist = Infinity;
  for (let i = 0; i < polylinePoints.length - 1; i += 1) {
    const ax = polylinePoints[i][1] * metersPerLng;
    const ay = polylinePoints[i][0] * metersPerLat;
    const bx = polylinePoints[i + 1][1] * metersPerLng;
    const by = polylinePoints[i + 1][0] * metersPerLat;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq > 0 ? ((px - ax) * dx + (py - ay) * dy) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));
    const projX = ax + t * dx;
    const projY = ay + t * dy;
    const d = Math.hypot(px - projX, py - projY);
    if (d < minDist) {
      minDist = d;
    }
  }
  return Math.round(minDist);
}

export function inferCategoryAndQueryFromSpeech(rawQuery: string): {
  category: PlaceCategory;
  cleanedQuery: string;
} {
  const normalizedRaw = rawQuery
    .replace(/\bwithin\s+\d+\s*(?:kilometres|kilometers|km|metres|meters|m)\b/gi, '')
    .replace(/\b(?:near me|around me|closest to me|nearest to me)\b/gi, '')
    .trim();
  const lower = normalizedRaw.toLowerCase();
  const isGenericNearest =
    /^(?:the\s+)?(?:nearest|nearby|closest|a|any|which)\s+/.test(lower) ||
    /^(?:my\s+)/.test(lower) ||
    /\b(?:nearby|nearest|closest)\b/.test(lower) ||
    /^(?:(?:find|show|get|locate|search(?:\s+for)?)\s+)?(?:hospitals|clinics|pharmacies|restaurants|hotels|atms|banks|bus stops|bus stations|railway stations|shopping centres|petrol stations|police stations|colleges)$/i.test(
      lower
    );

  if (
    /\b(nearest available place|closest available place|nearest place|closest place|available place)\b/.test(
      lower
    ) ||
    /(ಅತ್ಯಂತ ಹತ್ತಿರದ ಸ್ಥಳ|सबसे नजदीकी स्थान)/.test(lower)
  ) {
    return { category: 'all', cleanedQuery: 'nearest_available' };
  }

  if (
    /\b(pharmacies|pharmacy|medical store|chemist|drugstore)\b/.test(lower) ||
    /(ಫಾರ್ಮಸಿ|ಮೆಡಿಕಲ್|फार्मेसी|दवा दुकान)/.test(lower)
  ) {
    return {
      category: 'pharmacy',
      cleanedQuery:
        isGenericNearest || /(ಹತ್ತಿರದ|ಫಾರ್ಮಸಿ|नजदीकी|फार्मेसी)/.test(lower)
          ? ''
          : rawQuery.trim(),
    };
  }
  if (
    /\b(atms|atm|cash machine|cash point)\b/.test(lower) ||
    /(ಎಟಿಎಂ|एटीएम)/.test(lower)
  ) {
    return {
      category: 'atm',
      cleanedQuery:
        isGenericNearest || /(ಎಟಿಎಂ|एटीएम)/.test(lower) ? '' : rawQuery.trim(),
    };
  }
  if (
    /\b(clinics|clinic)\b/.test(lower) ||
    /(ಕ್ಲಿನಿಕ್|क्लिनिक)/.test(lower)
  ) {
    return {
      category: 'clinic',
      cleanedQuery:
        isGenericNearest || /(ಕ್ಲಿನಿಕ್|क्लिनिक)/.test(lower)
          ? ''
          : normalizedRaw,
    };
  }
  if (
    /\b(hospitals|hospital|medical|doctors|doctor)\b/.test(lower) ||
    /(ಆಸ್ಪತ್ರೆ|ಅಸ್ಪತ್ರೆ|अस्पताल)/.test(lower)
  ) {
    return {
      category: 'hospital',
      cleanedQuery:
        isGenericNearest || /(ಹತ್ತಿರದ|ಆಸ್ಪತ್ರೆ|नजदीकी|अस्पताल)/.test(lower)
          ? ''
          : normalizedRaw,
    };
  }
  if (
    /\b(police stations|police station|police)\b/.test(lower) ||
    /(ಪೊಲೀಸ್|पुलिस)/.test(lower)
  ) {
    return {
      category: 'police_station',
      cleanedQuery:
        isGenericNearest || /(ಪೊಲೀಸ್|पुलिस)/.test(lower) ? '' : normalizedRaw,
    };
  }
  if (
    /\b(petrol stations|petrol station|petrol pump|gas station|fuel)\b/.test(lower)
  ) {
    return {
      category: 'petrol_station',
      cleanedQuery: isGenericNearest ? '' : normalizedRaw,
    };
  }
  if (/\b(banks|bank)\b/.test(lower) || /(ಬ್ಯಾಂಕ್|बैंक)/.test(lower)) {
    return {
      category: 'bank',
      cleanedQuery:
        isGenericNearest || /(ಬ್ಯಾಂಕ್|बैंक)/.test(lower) ? '' : normalizedRaw,
    };
  }
  if (/\b(hotels|hotel|lodge)\b/.test(lower)) {
    return {
      category: 'hotel',
      cleanedQuery: isGenericNearest ? '' : normalizedRaw,
    };
  }
  if (
    /\b(colleges|college|university|campus|schools|school)\b/.test(lower) ||
    /(ಕಾಲೇಜು|कॉलेज)/.test(lower)
  ) {
    return {
      category: 'college',
      cleanedQuery: isGenericNearest || /\bmy college\b/.test(lower) || /(ಕಾಲೇಜು|कॉलेज)/.test(lower) ? '' : rawQuery.trim(),
    };
  }
  if (
    /\b(bus stops|bus stop|bus stands|bus stand|bus stations|bus station)\b/.test(lower) ||
    /(ಬಸ್|बस स्टॉप|बस स्टैंड)/.test(lower)
  ) {
    return {
      category: 'bus_stop',
      cleanedQuery: isGenericNearest || /(ಬಸ್|बस)/.test(lower) ? '' : rawQuery.trim(),
    };
  }
  if (
    /\b(railway stations|railway station|train stations|train station|railway|metro)\b/.test(lower) ||
    /(ರೈಲ್ವೆ|रेलवे)/.test(lower)
  ) {
    return {
      category: 'railway_station',
      cleanedQuery: isGenericNearest || /(ರೈಲ್ವೆ|रेलवे)/.test(lower) ? '' : rawQuery.trim(),
    };
  }
  if (
    /\b(restaurants|restaurant|hotel|cafes|cafe|food|dining)\b/.test(lower) ||
    /(ರೆಸ್ಟೋರೆಂಟ್|रेस्तरां)/.test(lower)
  ) {
    return {
      category: 'restaurant',
      cleanedQuery: isGenericNearest || /(ರೆಸ್ಟೋರೆಂಟ್|रेस्तरां)/.test(lower) ? '' : rawQuery.trim(),
    };
  }
  if (
    /\b(shopping|malls|mall|supermarket|market|store)\b/.test(lower) ||
    /(ಮಾಲ್|शॉपिंग|मॉल)/.test(lower)
  ) {
    return {
      category: 'shopping_centre',
      cleanedQuery: isGenericNearest || /(ಮಾಲ್|शॉपिंग|मॉल)/.test(lower) ? '' : rawQuery.trim(),
    };
  }
  if (/\b(bank|park|post office|police|public)\b/.test(lower)) {
    return {
      category: 'public_place',
      cleanedQuery: isGenericNearest ? '' : rawQuery.trim(),
    };
  }
  return { category: 'all', cleanedQuery: rawQuery.trim() };
}

export function calculateBearingDegrees(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLng);
  return (Math.round(toDeg(Math.atan2(y, x))) + 360) % 360;
}

export function formatCompassOrientationCue(
  targetBearingDeg: number,
  deviceHeadingDeg: number | null | undefined,
  language: SupportedLanguage
): string {
  const cardinalsEn = [
    'north',
    'northeast',
    'east',
    'southeast',
    'south',
    'southwest',
    'west',
    'northwest',
  ];
  const cardinalsKn = [
    'ಉತ್ತರ',
    'ಈಶಾನ್ಯ',
    'ಪೂರ್ವ',
    'ಆಗ್ನೇಯ',
    'ದಕ್ಷಿಣ',
    'ನೈಋತ್ಯ',
    'ಪಶ್ಚಿಮ',
    'ವಾಯುವ್ಯ',
  ];
  const cardinalsHi = [
    'उत्तर',
    'उत्तर-पूर्व',
    'पूर्व',
    'दक्षिण-पूर्व',
    'दक्षिण',
    'दक्षिण-पश्चिम',
    'पश्चिम',
    'उत्तर-पश्चिम',
  ];
  const idx = Math.round(((targetBearingDeg % 360) + 360) % 360 / 45) % 8;
  const cardinal =
    language === 'kn'
      ? cardinalsKn[idx]
      : language === 'hi'
        ? cardinalsHi[idx]
        : cardinalsEn[idx];

  if (
    typeof deviceHeadingDeg !== 'number' ||
    Number.isNaN(deviceHeadingDeg) ||
    deviceHeadingDeg < 0
  ) {
    if (language === 'kn') return `ಗಮ್ಯಸ್ಥಾನ ${cardinal} ದಿಕ್ಕಿನಲ್ಲಿದೆ.`;
    if (language === 'hi') return `गंतव्य ${cardinal} दिशा में है।`;
    return `Target direction is ${cardinal}.`;
  }

  const delta = ((targetBearingDeg - deviceHeadingDeg + 540) % 360) - 180;
  const absDelta = Math.abs(Math.round(delta));
  if (absDelta <= 25) {
    if (language === 'kn') {
      return `ನೀವು ಸರಿಯಾದ ದಿಕ್ಕಿಗೆ (${cardinal}) ಮುಖ ಮಾಡಿದ್ದೀರಿ.`;
    }
    if (language === 'hi') {
      return `आप सही दिशा (${cardinal}) की ओर मुँह किए हुए हैं।`;
    }
    return `You are facing the right way (${cardinal}).`;
  }
  if (absDelta >= 150) {
    if (language === 'kn') {
      return `ಹಿಮ್ಮುಖವಾಗಿ ತಿರುಗಿ (${cardinal} ಕಡೆಗೆ).`;
    }
    if (language === 'hi') {
      return `पीछे मुड़ें (${cardinal} दिशा की ओर)।`;
    }
    return `Turn around to face ${cardinal}.`;
  }
  if (delta > 0) {
    if (language === 'kn') {
      return `ನಿಮ್ಮ ಪ್ರಸ್ತುತ ದಿಕ್ಕಿನಿಂದ ಸುಮಾರು ${absDelta} ಡಿಗ್ರಿ ಬಲಕ್ಕೆ (${cardinal}) ತಿರುಗಿ.`;
    }
    if (language === 'hi') {
      return `अपनी वर्तमान दिशा से लगभग ${absDelta} डिग्री दाएँ (${cardinal}) मुड़ें।`;
    }
    return `Turn about ${absDelta} degrees right to face ${cardinal}.`;
  }
  if (language === 'kn') {
    return `ನಿಮ್ಮ ಪ್ರಸ್ತುತ ದಿಕ್ಕಿನಿಂದ ಸುಮಾರು ${absDelta} ಡಿಗ್ರಿ ಎಡಕ್ಕೆ (${cardinal}) ತಿರುಗಿ.`;
  }
  if (language === 'hi') {
    return `अपनी वर्तमान दिशा से लगभग ${absDelta} डिग्री बाएँ (${cardinal}) मुड़ें।`;
  }
  return `Turn about ${absDelta} degrees left to face ${cardinal}.`;
}

export function formatDistanceSpoken(
  meters: number,
  language: SupportedLanguage
): string {
  const rounded = Math.max(0, Math.round(meters));
  if (rounded >= 1000) {
    const km = (rounded / 1000).toFixed(1);
    if (language === 'kn') return `${km} ಕಿಲೋಮೀಟರ್`;
    if (language === 'hi') return `${km} किलोमीटर`;
    return `${km} kilometers`;
  }
  if (language === 'kn') return `${rounded} ಮೀಟರ್`;
  if (language === 'hi') return `${rounded} मीटर`;
  return `${rounded} meters`;
}

export function formatDurationSpoken(
  seconds: number,
  language: SupportedLanguage
): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (language === 'kn') return `ಸುಮಾರು ${mins} ನಿಮಿಷ`;
  if (language === 'hi') return `लगभग ${mins} मिनट`;
  return `about ${mins} ${mins === 1 ? 'minute' : 'minutes'}`;
}

export function buildSimulatedPlaces(
  lat: number,
  lng: number,
  category: PlaceCategory
): NavigationPlace[] {
  const catalog: {
    name: string;
    category: PlaceCategory;
    dLat: number;
    dLng: number;
    address: string;
  }[] = [
    {
      name: 'District Government Hospital (Simulated)',
      category: 'hospital',
      dLat: 0.0022,
      dLng: 0.0014,
      address: 'Main Station Road (Simulated Local Test Spot)',
    },
    {
      name: 'Janata Medical Pharmacy (Simulated)',
      category: 'pharmacy',
      dLat: 0.0014,
      dLng: -0.0008,
      address: 'Cross Road Medicals (Simulated Local Test Spot)',
    },
    {
      name: 'State Bank ATM (Simulated)',
      category: 'atm',
      dLat: -0.0011,
      dLng: 0.0009,
      address: 'Market Junction (Simulated Local Test Spot)',
    },
    {
      name: 'Central Engineering College (Simulated)',
      category: 'college',
      dLat: -0.0018,
      dLng: 0.0025,
      address: 'Campus Avenue (Simulated Local Test Spot)',
    },
    {
      name: 'Central Bus Stop (Simulated)',
      category: 'bus_stop',
      dLat: 0.0009,
      dLng: -0.0011,
      address: 'Main Circle Bus Bay (Simulated Local Test Spot)',
    },
    {
      name: 'City Railway Station (Simulated)',
      category: 'railway_station',
      dLat: 0.0035,
      dLng: -0.002,
      address: 'Station Road Entrance (Simulated Local Test Spot)',
    },
    {
      name: 'Annapurna Restaurant (Simulated)',
      category: 'restaurant',
      dLat: -0.0007,
      dLng: 0.0012,
      address: 'Market Cross (Simulated Local Test Spot)',
    },
    {
      name: 'City Shopping Centre (Simulated)',
      category: 'shopping_centre',
      dLat: 0.0015,
      dLng: 0.0028,
      address: 'MG Road Arcade (Simulated Local Test Spot)',
    },
  ];

  const filtered =
    category === 'all' || category === 'public_place'
      ? catalog
      : catalog.filter((c) => c.category === category);

  return filtered
    .map((item, idx) => {
      const pLat = Number((lat + item.dLat).toFixed(6));
      const pLng = Number((lng + item.dLng).toFixed(6));
      return {
        id: `sim_${idx}`,
        name: item.name,
        category: item.category,
        address: item.address,
        latitude: pLat,
        longitude: pLng,
        distanceMeters: haversineDistanceMeters(lat, lng, pLat, pLng),
      };
    })
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export function buildSimulatedWalkingRoute(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
  destName: string,
  language: SupportedLanguage
): NavigationRoute {
  const mid1Lat = originLat + (destLat - originLat) * 0.4;
  const mid1Lng = originLng + (destLng - originLng) * 0.15;
  const mid2Lat = originLat + (destLat - originLat) * 0.78;
  const mid2Lng = originLng + (destLng - originLng) * 0.85;

  const d1 = Math.max(40, haversineDistanceMeters(originLat, originLng, mid1Lat, mid1Lng));
  const d2 = Math.max(40, haversineDistanceMeters(mid1Lat, mid1Lng, mid2Lat, mid2Lng));
  const d3 = Math.max(30, haversineDistanceMeters(mid2Lat, mid2Lng, destLat, destLng));
  const total = d1 + d2 + d3;

  const steps: NavigationRouteStep[] = [
    {
      index: 0,
      instruction:
        language === 'kn'
          ? `ಪ್ರಾರಂಭಿಕ ಹಾದಿಯಲ್ಲಿ ಸುಮಾರು ${d1} ಮೀಟರ್ ನೇರವಾಗಿ ನಡೆಯಿರಿ.`
          : language === 'hi'
            ? `प्रारंभिक मार्ग पर लगभग ${d1} मीटर सीधे चलें।`
            : `Start walking straight along the walkway for about ${d1} meters.`,
      maneuver: 'depart',
      streetName: 'Walkway',
      distanceMeters: d1,
      durationSeconds: Math.round(d1 / 1.15),
      startLat: originLat,
      startLng: originLng,
      endLat: mid1Lat,
      endLng: mid1Lng,
    },
    {
      index: 1,
      instruction:
        language === 'kn'
          ? `ಬಲಕ್ಕೆ ತಿರುಗಿ ಮುಖ್ಯ ರಸ್ತೆಯ ಕಡೆಗೆ ಸುಮಾರು ${d2} ಮೀಟರ್ ನಡೆಯಿರಿ.`
          : language === 'hi'
            ? `दाएँ मुड़ें और मुख्य मार्ग पर लगभग ${d2} मीटर आगे बढ़ें।`
            : `Turn right toward Main Road and continue for about ${d2} meters.`,
      maneuver: 'turn:right',
      streetName: 'Main Road',
      distanceMeters: d2,
      durationSeconds: Math.round(d2 / 1.15),
      startLat: mid1Lat,
      startLng: mid1Lng,
      endLat: mid2Lat,
      endLng: mid2Lng,
    },
    {
      index: 2,
      instruction:
        language === 'kn'
          ? `ಎಡಕ್ಕೆ ತಿರುಗಿ ${destName} ಹತ್ತಿರ ತಲುಪಲು ${d3} ಮೀಟರ್ ನಡೆಯಿರಿ.`
          : language === 'hi'
            ? `बाएँ मुड़ें और ${destName} के पास पहुँचने के लिए ${d3} मीटर चलें।`
            : `Turn left and walk ${d3} meters to arrive near ${destName}.`,
      maneuver: 'turn:left',
      streetName: destName,
      distanceMeters: d3,
      durationSeconds: Math.round(d3 / 1.15),
      startLat: mid2Lat,
      startLng: mid2Lng,
      endLat: destLat,
      endLng: destLng,
    },
  ];

  return {
    provider: 'simulated-offline',
    destinationName: destName,
    totalDistanceMeters: total,
    estimatedDurationSeconds: Math.round(total / 1.15),
    steps,
    polylinePoints: [
      [originLat, originLng],
      [mid1Lat, mid1Lng],
      [mid2Lat, mid2Lng],
      [destLat, destLng],
    ],
    safetyDisclaimer:
      'GPS guidance cannot detect obstacles, curbs, stairs, holes, or moving vehicles. It cannot determine whether a road is safe to cross. Always use a white cane, guide dog, or professional Orientation and Mobility skills. VisionMate navigation is an additional aid and does not replace established mobility techniques.',
    gpsUncertaintyNote:
      'GPS accuracy varies by 5 to 30 meters outdoors. Verify your surroundings carefully.',
  };
}

export function isValidCoordinatePair(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001)
  );
}

export async function searchNavigationPlaces(params: {
  query: string;
  category: PlaceCategory;
  latitude: number;
  longitude: number;
  radiusMeters?: number;
  accuracyMeters?: number | null;
  language: SupportedLanguage;
  accessToken?: string | null;
}): Promise<NavigationSearchOutcome> {
  if (!isValidCoordinatePair(params.latitude, params.longitude)) {
    throw new Error(
      'Invalid GPS coordinates detected. Please wait for a valid GPS signal before searching.'
    );
  }

  const initialRadius = Math.min(params.radiusMeters ?? 500, MAX_SEARCH_RADIUS_METERS);
  const apiBaseUrl = getApiBaseUrl();
  if (!apiBaseUrl) {
    const allSim = buildSimulatedPlaces(
      params.latitude,
      params.longitude,
      params.category
    );
    for (const r of [500, 2000, 10000, MAX_SEARCH_RADIUS_METERS]) {
      if (r < initialRadius) continue;
      const within = filterAndSortPlacesWithinRadius(
        allSim,
        params.latitude,
        params.longitude,
        r
      );
      if (within.length > 0) {
        return {
          places: within,
          provider: 'simulated-offline',
          searchRadiusMeters: r,
          expandedRadius: r > initialRadius,
          needsClarification: false,
          language: params.language,
        };
      }
    }
    return {
      places: [],
      provider: 'simulated-offline',
      searchRadiusMeters: MAX_SEARCH_RADIUS_METERS,
      expandedRadius: true,
      needsClarification: true,
      clarificationMessage:
        "I couldn't find any matching places within 50 kilometres of your current location.",
      language: params.language,
    };
  }

  const res = await fetch(`${apiBaseUrl}/api/navigation/search`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...buildAuthHeaders(params.accessToken),
    },
    body: JSON.stringify({
      query: params.query,
      category: params.category,
      latitude: params.latitude,
      longitude: params.longitude,
      radius_meters: initialRadius,
      strict_nearby: true,
      accuracy_meters: params.accuracyMeters ?? undefined,
      language: params.language,
    }),
  });

  if (!res.ok) {
    const msg = await parseErrorResponse(
      res,
      `Destination search failed (${res.status}).`
    );
    throw new Error(msg);
  }

  const data = (await res.json()) as BackendSearchResponse;
  const usedRadius = Math.min(
    data.search_radius_meters ?? MAX_SEARCH_RADIUS_METERS,
    MAX_SEARCH_RADIUS_METERS
  );

  // Strictly recompute Haversine distance, reject anything beyond 50 km, deduplicate, and sort nearest first
  const verifiedPlaces = filterAndSortPlacesWithinRadius(
    data.places.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category ?? params.category,
      address: p.address,
      latitude: p.latitude,
      longitude: p.longitude,
      distanceMeters: p.distance_meters ?? 0,
      openNow: p.open_now ?? null,
    })),
    params.latitude,
    params.longitude,
    usedRadius
  );

  return {
    places: verifiedPlaces,
    provider: data.provider,
    searchRadiusMeters: usedRadius,
    expandedRadius: Boolean(data.expanded_radius),
    needsClarification: Boolean(data.needs_clarification) || verifiedPlaces.length === 0,
    clarificationMessage:
      verifiedPlaces.length === 0
        ? "I couldn't find any matching places within 50 kilometres of your current location."
        : data.clarification_message ?? undefined,
    language: params.language,
  };
}

/**
 * Recomputes exact Haversine distance from (originLat, originLng), strictly excludes
 * any place outside min(maxRadiusMeters, 50 km), deduplicates, and sorts nearest-first.
 */
export function filterAndSortPlacesWithinRadius(
  places: NavigationPlace[],
  originLat: number,
  originLng: number,
  maxRadiusMeters: number = MAX_SEARCH_RADIUS_METERS
): NavigationPlace[] {
  const effectiveMax = Math.min(maxRadiusMeters, MAX_SEARCH_RADIUS_METERS);
  const seen = new Set<string>();
  const valid: NavigationPlace[] = [];

  for (const p of places) {
    if (!isValidCoordinatePair(p.latitude, p.longitude)) {
      continue;
    }
    const dist = haversineDistanceMeters(
      originLat,
      originLng,
      p.latitude,
      p.longitude
    );
    if (dist > effectiveMax || dist > MAX_SEARCH_RADIUS_METERS) {
      continue;
    }
    const dedupeKey = `${p.name.trim().toLowerCase()}|${p.latitude.toFixed(4)}|${p.longitude.toFixed(4)}`;
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);
    valid.push({
      ...p,
      distanceMeters: dist,
    });
  }

  return valid.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export async function fetchWalkingRoute(params: {
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  destName: string;
  language: SupportedLanguage;
  accessToken?: string | null;
}): Promise<NavigationRoute> {
  const apiBaseUrl = getApiBaseUrl();
  if (!apiBaseUrl) {
    return buildSimulatedWalkingRoute(
      params.originLat,
      params.originLng,
      params.destLat,
      params.destLng,
      params.destName,
      params.language
    );
  }

  const res = await fetch(`${apiBaseUrl}/api/navigation/route`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...buildAuthHeaders(params.accessToken),
    },
    body: JSON.stringify({
      origin_lat: params.originLat,
      origin_lng: params.originLng,
      dest_lat: params.destLat,
      dest_lng: params.destLng,
      dest_name: params.destName,
      language: params.language,
    }),
  });

  if (!res.ok) {
    const msg = await parseErrorResponse(
      res,
      `Walking route calculation failed (${res.status}).`
    );
    throw new Error(msg);
  }

  const data = (await res.json()) as BackendRouteResponse;
  return {
    provider: data.provider,
    destinationName: data.destination_name,
    totalDistanceMeters: data.total_distance_meters,
    estimatedDurationSeconds: data.estimated_duration_seconds,
    steps: data.steps.map((s) => ({
      index: s.index,
      instruction: s.instruction,
      maneuver: s.maneuver,
      streetName: s.street_name ?? '',
      distanceMeters: s.distance_meters,
      durationSeconds: s.duration_seconds,
      startLat: s.start_lat,
      startLng: s.start_lng,
      endLat: s.end_lat,
      endLng: s.end_lng,
    })),
    polylinePoints: data.polyline_points,
    safetyDisclaimer: data.safety_disclaimer,
    gpsUncertaintyNote: data.gps_uncertainty_note,
  };
}

export async function fetchReverseGeocode(params: {
  latitude: number;
  longitude: number;
  language: SupportedLanguage;
  accessToken?: string | null;
}): Promise<{ area: string; address: string }> {
  const apiBaseUrl = getApiBaseUrl();
  if (!apiBaseUrl) {
    return {
      area: `${params.latitude.toFixed(4)}, ${params.longitude.toFixed(4)}`,
      address: `Latitude ${params.latitude.toFixed(5)}, Longitude ${params.longitude.toFixed(5)}`,
    };
  }

  const res = await fetch(`${apiBaseUrl}/api/navigation/reverse`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...buildAuthHeaders(params.accessToken),
    },
    body: JSON.stringify({
      latitude: params.latitude,
      longitude: params.longitude,
      language: params.language,
    }),
  });

  if (!res.ok) {
    return {
      area: `${params.latitude.toFixed(4)}, ${params.longitude.toFixed(4)}`,
      address: `Latitude ${params.latitude.toFixed(5)}, Longitude ${params.longitude.toFixed(5)}`,
    };
  }

  const data = (await res.json()) as { area: string; address: string };
  return data;
}
