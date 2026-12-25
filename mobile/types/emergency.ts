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

export type EmergencyContactPriority = 'primary' | 'secondary' | 'other';

export interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
  relationship: string;
  priority?: EmergencyContactPriority;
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
  eventId?: string;
  isActive: boolean;
  startedAt: string;
  expiresAt: string;
  remainingSeconds: number;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters?: number | null;
  mapUrl: string;
  alertMessage: string;
  notifiedContacts: EmergencyContact[];
  serverDeliveryStatus: 'not_configured' | 'accepted' | 'failed' | 'unknown' | 'delivered';
  serverDeliveryDetail: string;
  nativeSmsStatus?: 'sent' | 'partial' | 'failed' | 'permission_denied' | 'opened' | 'cancelled' | 'unavailable';
  nativeSmsDetail?: string;
  lastUpdatedAt: string;
  language: SupportedLanguage;
}
