import { SupportedLanguage } from './accessibility';

export type PlaceCategory =
  | 'all'
  | 'hospital'
  | 'clinic'
  | 'pharmacy'
  | 'restaurant'
  | 'hotel'
  | 'atm'
  | 'bank'
  | 'bus_stop'
  | 'railway_station'
  | 'shopping_centre'
  | 'petrol_station'
  | 'police_station'
  | 'college'
  | 'public_place';

export interface NavigationPlace {
  id: string;
  name: string;
  category: PlaceCategory;
  address: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  openNow?: boolean | null;
}

export interface NavigationRouteStep {
  index: number;
  instruction: string;
  maneuver: string;
  streetName: string;
  distanceMeters: number;
  durationSeconds: number;
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
}

export interface NavigationRoute {
  provider: string;
  destinationName: string;
  totalDistanceMeters: number;
  estimatedDurationSeconds: number;
  steps: NavigationRouteStep[];
  polylinePoints: [number, number][];
  safetyDisclaimer: string;
  gpsUncertaintyNote: string;
}

export interface LocationFix {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  timestamp: number;
}

export type LocationPermissionState =
  | 'unknown'
  | 'granted'
  | 'denied'
  | 'blocked';

export type NavigationStatus =
  | 'idle'
  | 'locating'
  | 'searching'
  | 'selecting'
  | 'confirming-start'
  | 'navigating'
  | 'paused'
  | 'arrived'
  | 'gps-lost'
  | 'error';

export interface NavigationSearchOutcome {
  places: NavigationPlace[];
  provider: string;
  searchRadiusMeters?: number;
  expandedRadius?: boolean;
  needsClarification: boolean;
  clarificationMessage?: string;
  language: SupportedLanguage;
}

