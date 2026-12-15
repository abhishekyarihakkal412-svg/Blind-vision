import { SupportedLanguage } from './accessibility';

export interface ContactMatch {
  id: string;
  name: string;
  phoneNumber: string;
  relationship?: string;
  source: 'device' | 'emergency' | 'web-picker';
}

export interface LastDialedContact {
  name: string;
  phoneNumber: string;
  dialedAt: string;
}

export type ContactsPermissionStatus =
  | 'unknown'
  | 'granted'
  | 'denied'
  | 'blocked'
  | 'unavailable';

export interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
  relationship: string;
  email?: string;
  source: 'manual' | 'device';
  createdAt: string;
}

export type EmergencyShareDuration = 15 | 30 | 60;

export interface EmergencyPreferences {
  locationSharingConsent: boolean;
  shareDurationMinutes: EmergencyShareDuration;
  requireVoiceConfirmation: boolean;
  allowDirectSosButton: boolean;
  customMessage: string;
}

export interface SosSession {
  sessionId: string;
  isActive: boolean;
  startedAt: string;
  expiresAt: string;
  remainingSeconds: number;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  mapUrl: string;
  alertMessage: string;
  notifiedContacts: EmergencyContact[];
  serverDeliveryStatus: 'delivered' | 'not_configured' | 'failed';
  serverDeliveryDetail: string;
  nativeSmsStatus?: 'sent' | 'opened' | 'cancelled' | 'unavailable';
  lastUpdatedAt: string;
  language: SupportedLanguage;
}
