/// <reference types="jest" />
import {
  buildSimulatedPlaces,
  buildSimulatedWalkingRoute,
  calculateBearingDegrees,
  distanceToPolylineMeters,
  filterAndSortPlacesWithinRadius,
  formatCompassOrientationCue,
  formatDistanceSpoken,
  formatDurationSpoken,
  haversineDistanceMeters,
  inferCategoryAndQueryFromSpeech,
  isValidCoordinatePair,
  MAX_SEARCH_RADIUS_METERS,
  searchNavigationPlaces,
} from '@/services/navigationService';

describe('Smart Voice Navigation service and spatial safety helpers', () => {
  it('computes accurate great-circle distance and detects off-route deviation', () => {
    const startLat = 15.3647;
    const startLng = 75.124;
    const endLat = 15.3669;
    const endLng = 75.124;

    const meters = haversineDistanceMeters(startLat, startLng, endLat, endLng);
    expect(meters).toBeGreaterThan(200);
    expect(meters).toBeLessThan(300);

    const line: [number, number][] = [
      [startLat, startLng],
      [endLat, endLng],
    ];

    // On-route point (~0 meters deviation)
    expect(distanceToPolylineMeters(15.3658, startLng, line)).toBeLessThan(5);

    // Deviated ~95 meters east (> 35m off-route threshold)
    expect(distanceToPolylineMeters(15.3658, startLng + 0.0009, line)).toBeGreaterThan(35);
  });

  it('infers categories cleanly across English, Kannada, and Hindi commands', () => {
    expect(inferCategoryAndQueryFromSpeech('nearest hospital')).toEqual({
      category: 'hospital',
      cleanedQuery: '',
    });
    expect(inferCategoryAndQueryFromSpeech('nearby pharmacies')).toEqual({
      category: 'pharmacy',
      cleanedQuery: '',
    });
    expect(inferCategoryAndQueryFromSpeech('nearest ATM')).toEqual({
      category: 'atm',
      cleanedQuery: '',
    });
    expect(inferCategoryAndQueryFromSpeech('nearest available place')).toEqual({
      category: 'all',
      cleanedQuery: 'nearest_available',
    });
    expect(inferCategoryAndQueryFromSpeech('my college')).toEqual({
      category: 'college',
      cleanedQuery: '',
    });
    expect(inferCategoryAndQueryFromSpeech('KIMS Hospital Vidyanagar')).toEqual({
      category: 'hospital',
      cleanedQuery: 'KIMS Hospital Vidyanagar',
    });
    expect(inferCategoryAndQueryFromSpeech('ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆ')).toEqual({
      category: 'hospital',
      cleanedQuery: '',
    });
    expect(inferCategoryAndQueryFromSpeech('नजदीकी अस्पताल')).toEqual({
      category: 'hospital',
      cleanedQuery: '',
    });
  });

  it('builds safe simulated places and walking routes with mandatory cane/crossing disclaimers', () => {
    const places = buildSimulatedPlaces(15.3647, 75.124, 'hospital');
    expect(places.length).toBeGreaterThanOrEqual(1);
    expect(places[0].category).toBe('hospital');

    const route = buildSimulatedWalkingRoute(
      15.3647,
      75.124,
      places[0].latitude,
      places[0].longitude,
      places[0].name,
      'en'
    );
    expect(route.steps.length).toBeGreaterThanOrEqual(3);
    expect(route.totalDistanceMeters).toBeGreaterThan(100);
    expect(route.safetyDisclaimer.toLowerCase()).toContain('white cane');
    expect(route.safetyDisclaimer.toLowerCase()).toContain('safe to cross');
    expect(route.safetyDisclaimer.toLowerCase()).toContain('orientation and mobility');
  });

  it('formats spoken distances and walking times in English, Kannada, and Hindi', () => {
    expect(formatDistanceSpoken(450, 'en')).toBe('450 meters');
    expect(formatDistanceSpoken(1500, 'en')).toBe('1.5 kilometers');
    expect(formatDistanceSpoken(450, 'kn')).toContain('ಮೀಟರ್');
    expect(formatDistanceSpoken(450, 'hi')).toContain('मीटर');

    expect(formatDurationSpoken(300, 'en')).toBe('about 5 minutes');
    expect(formatDurationSpoken(300, 'kn')).toContain('ನಿಮಿಷ');
    expect(formatDurationSpoken(300, 'hi')).toContain('मिनट');
  });

  it('computes compass bearings and multilingual initial facing orientation cues', () => {
    const northBearing = calculateBearingDegrees(15.0, 75.0, 15.01, 75.0);
    expect(northBearing).toBeLessThanOrEqual(5);

    const eastBearing = calculateBearingDegrees(15.0, 75.0, 15.0, 75.01);
    expect(eastBearing).toBeGreaterThanOrEqual(85);
    expect(eastBearing).toBeLessThanOrEqual(95);

    expect(formatCompassOrientationCue(90, 95, 'en')).toContain('facing the right way');
    expect(formatCompassOrientationCue(90, 0, 'en')).toContain('90 degrees right');
    expect(formatCompassOrientationCue(270, 0, 'en')).toContain('90 degrees left');
    expect(formatCompassOrientationCue(180, 0, 'kn')).toContain('ಹಿಮ್ಮುಖವಾಗಿ ತಿರುಗಿ');
    expect(formatCompassOrientationCue(90, null, 'hi')).toContain('पूर्व दिशा');
  });

  it('validates GPS coordinates and recomputes/sorts strict nearby results client-side', async () => {
    expect(isValidCoordinatePair(15.3647, 75.124)).toBe(true);
    expect(isValidCoordinatePair(0, 0)).toBe(false);
    expect(isValidCoordinatePair(Number.NaN, 75.124)).toBe(false);
    expect(isValidCoordinatePair(95, 75.124)).toBe(false);

    const prevApi = process.env.EXPO_PUBLIC_API_URL;
    process.env.EXPO_PUBLIC_API_URL = 'http://localhost:8000';
    const originalFetch = globalThis.fetch;

    let capturedBody: { radius_meters?: number; strict_nearby?: boolean } = {};
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as {
        radius_meters?: number;
        strict_nearby?: boolean;
      };
      return {
        ok: true,
        json: async () => ({
          provider: 'google-places',
          search_radius_meters: 1000,
          expanded_radius: true,
          places: [
            {
              id: 'farther',
              name: 'Hospital 850m',
              category: 'hospital',
              address: 'Road B',
              latitude: 15.3723,
              longitude: 75.124,
              distance_meters: 10, // stale/wrong server number gets recomputed client-side!
            },
            {
              id: 'outlier',
              name: 'Outlier 4500m',
              category: 'hospital',
              address: 'Highway',
              latitude: 15.4052,
              longitude: 75.124,
              distance_meters: 4500,
            },
            {
              id: 'closer',
              name: 'Hospital 320m',
              category: 'hospital',
              address: 'Road A',
              latitude: 15.3676,
              longitude: 75.124,
              distance_meters: 999,
            },
          ],
        }),
      } as unknown as Response;
    }) as typeof fetch;

    try {
      const result = await searchNavigationPlaces({
        query: '',
        category: 'hospital',
        latitude: 15.3647,
        longitude: 75.124,
        accuracyMeters: 12,
        language: 'en',
      });

      expect(capturedBody.radius_meters).toBe(500);
      expect(capturedBody.strict_nearby).toBe(true);
      expect(result.searchRadiusMeters).toBe(1000);
      expect(result.expandedRadius).toBe(true);
      // Outlier > 2000m is excluded; remaining two are sorted nearest-first by recomputed distance
      expect(result.places.map((p) => p.name)).toEqual([
        'Hospital 320m',
        'Hospital 850m',
      ]);
      expect(result.places[0].distanceMeters).toBeLessThan(350);
    } finally {
      globalThis.fetch = originalFetch;
      if (prevApi === undefined) {
        delete process.env.EXPO_PUBLIC_API_URL;
      } else {
        process.env.EXPO_PUBLIC_API_URL = prevApi;
      }
    }
  });

  it('strictly excludes places beyond 50 km, deduplicates, sorts nearest-first, and parses 50km category queries', () => {
    const originLat = 15.3647;
    const originLng = 75.124;

    const filtered = filterAndSortPlacesWithinRadius(
      [
        {
          id: 'p_55km',
          name: 'Hospital 55km',
          category: 'hospital',
          address: 'Too Far',
          latitude: originLat + 0.5, // ~55.6 km
          longitude: originLng,
          distanceMeters: 100, // deliberately wrong API distance; must be recomputed
        },
        {
          id: 'p_35km',
          name: 'Railway Station 35km',
          category: 'railway_station',
          address: '35km Town',
          latitude: originLat + 0.31, // ~34.5 km
          longitude: originLng,
          distanceMeters: 34500,
        },
        {
          id: 'p_2km',
          name: 'City Hospital 2km',
          category: 'hospital',
          address: 'Main Road',
          latitude: originLat + 0.018, // ~2.0 km
          longitude: originLng,
          distanceMeters: 2000,
        },
        {
          id: 'p_2km_dup',
          name: 'City Hospital 2km',
          category: 'hospital',
          address: 'Main Road',
          latitude: originLat + 0.018,
          longitude: originLng,
          distanceMeters: 2000,
        },
      ],
      originLat,
      originLng,
      MAX_SEARCH_RADIUS_METERS
    );

    expect(filtered.map((p) => p.name)).toEqual([
      'City Hospital 2km',
      'Railway Station 35km',
    ]);
    expect(filtered.every((p) => p.distanceMeters <= 50000)).toBe(true);

    expect(inferCategoryAndQueryFromSpeech('Find restaurants within 50 kilometres')).toEqual({
      category: 'restaurant',
      cleanedQuery: '',
    });
    expect(inferCategoryAndQueryFromSpeech('Show nearby police stations')).toEqual({
      category: 'police_station',
      cleanedQuery: '',
    });
    expect(inferCategoryAndQueryFromSpeech('Find nearby banks')).toEqual({
      category: 'bank',
      cleanedQuery: '',
    });
    expect(inferCategoryAndQueryFromSpeech('Find nearby hotels')).toEqual({
      category: 'hotel',
      cleanedQuery: '',
    });
    expect(inferCategoryAndQueryFromSpeech('Find nearby petrol stations')).toEqual({
      category: 'petrol_station',
      cleanedQuery: '',
    });
  });
});
