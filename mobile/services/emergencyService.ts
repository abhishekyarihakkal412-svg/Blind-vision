import { Linking, Platform } from 'react-native';
import * as SMS from 'expo-sms';
import {
  EmergencyContact,
  EmergencyPreferences,
  EmergencyShareDuration,
  SosSession,
  SupportedLanguage,
} from '@/types';
import {
  buildAuthHeaders,
  getApiBaseUrl,
  isRemoteToken,
  parseErrorResponse,
} from './apiClient';
import {
  clearActiveSosSession,
  loadActiveSosSession,
  loadEmergencyContacts,
  loadEmergencyPreferences,
  saveActiveSosSession,
  saveEmergencyContacts,
  saveEmergencyPreferences,
} from './storage';

export const DEFAULT_EMERGENCY_PREFERENCES: EmergencyPreferences = {
  locationSharingConsent: false,
  shareDurationMinutes: 30,
  requireVoiceConfirmation: true,
  allowDirectSosButton: false,
  customMessage:
    'I need urgent assistance. Please check my live location and contact me.',
};

interface BackendEmergencyContact {
  id: string;
  name: string;
  phone: string;
  relationship: string;
  email?: string | null;
  source: 'manual' | 'device';
  created_at: string;
}

interface BackendEmergencyPreferences {
  location_sharing_consent: boolean;
  share_duration_minutes: EmergencyShareDuration;
  require_voice_confirmation: boolean;
  allow_direct_sos_button: boolean;
  custom_message: string;
}

interface BackendSosSession {
  session_id: string;
  is_active: boolean;
  started_at: string;
  expires_at: string;
  remaining_seconds: number;
  latitude: number;
  longitude: number;
  accuracy_meters?: number | null;
  map_url: string;
  alert_message: string;
  notified_contacts: BackendEmergencyContact[];
  server_delivery_status: 'delivered' | 'not_configured' | 'failed';
  server_delivery_detail: string;
  last_updated_at: string;
}

function mapContactFromBackend(item: BackendEmergencyContact): EmergencyContact {
  return {
    id: item.id,
    name: item.name,
    phone: item.phone,
    relationship: item.relationship,
    email: item.email ?? undefined,
    source: item.source,
    createdAt: item.created_at,
  };
}

function mapSessionFromBackend(
  item: BackendSosSession,
  language: SupportedLanguage
): SosSession {
  return {
    sessionId: item.session_id,
    isActive: item.is_active,
    startedAt: item.started_at,
    expiresAt: item.expires_at,
    remainingSeconds: item.remaining_seconds,
    latitude: item.latitude,
    longitude: item.longitude,
    accuracyMeters: item.accuracy_meters ?? null,
    mapUrl: item.map_url,
    alertMessage: item.alert_message,
    notifiedContacts: item.notified_contacts.map(mapContactFromBackend),
    serverDeliveryStatus: item.server_delivery_status,
    serverDeliveryDetail: item.server_delivery_detail,
    lastUpdatedAt: item.last_updated_at,
    language,
  };
}

export async function fetchEmergencyContacts(
  accessToken?: string | null
): Promise<EmergencyContact[]> {
  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    try {
      const res = await fetch(`${baseUrl}/api/emergency/contacts`, {
        headers: buildAuthHeaders(accessToken),
      });
      if (res.ok) {
        const items = (await res.json()) as BackendEmergencyContact[];
        const mapped = items.map(mapContactFromBackend);
        await saveEmergencyContacts(mapped);
        return mapped;
      }
    } catch {
      // Fall back cleanly to locally stored emergency contacts
    }
  }
  return loadEmergencyContacts();
}

export async function addEmergencyContactRecord(
  contact: Omit<EmergencyContact, 'id' | 'createdAt'>,
  accessToken?: string | null
): Promise<EmergencyContact[]> {
  const existing = await loadEmergencyContacts();
  const baseUrl = getApiBaseUrl();

  if (baseUrl && isRemoteToken(accessToken)) {
    try {
      const res = await fetch(`${baseUrl}/api/emergency/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(accessToken),
        },
        body: JSON.stringify({
          name: contact.name.trim(),
          phone: contact.phone.trim(),
          relationship: contact.relationship.trim() || 'Family',
          email: contact.email?.trim() || null,
          source: contact.source,
        }),
      });
      if (res.ok) {
        const created = mapContactFromBackend(
          (await res.json()) as BackendEmergencyContact
        );
        const next = [...existing, created];
        await saveEmergencyContacts(next);
        return next;
      }
    } catch {
      // Save locally if offline
    }
  }

  const localCreated: EmergencyContact = {
    ...contact,
    id: `ec_local_${Date.now()}`,
    name: contact.name.trim(),
    phone: contact.phone.trim(),
    relationship: contact.relationship.trim() || 'Family',
    createdAt: new Date().toISOString(),
  };
  const next = [...existing, localCreated];
  await saveEmergencyContacts(next);
  return next;
}

export async function removeEmergencyContactRecord(
  contactId: string,
  accessToken?: string | null
): Promise<EmergencyContact[]> {
  const existing = await loadEmergencyContacts();
  const next = existing.filter((c) => c.id !== contactId);
  await saveEmergencyContacts(next);

  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken) && !contactId.startsWith('ec_local_')) {
    await fetch(`${baseUrl}/api/emergency/contacts/${contactId}`, {
      method: 'DELETE',
      headers: buildAuthHeaders(accessToken),
    }).catch(() => {});
  }
  return next;
}

export async function fetchEmergencyPreferences(
  accessToken?: string | null
): Promise<EmergencyPreferences> {
  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    try {
      const res = await fetch(`${baseUrl}/api/emergency/preferences`, {
        headers: buildAuthHeaders(accessToken),
      });
      if (res.ok) {
        const data = (await res.json()) as BackendEmergencyPreferences;
        const mapped: EmergencyPreferences = {
          locationSharingConsent: data.location_sharing_consent,
          shareDurationMinutes: data.share_duration_minutes,
          requireVoiceConfirmation: data.require_voice_confirmation,
          allowDirectSosButton: data.allow_direct_sos_button,
          customMessage: data.custom_message,
        };
        await saveEmergencyPreferences(mapped);
        return mapped;
      }
    } catch {
      // Fall back cleanly
    }
  }
  const local = await loadEmergencyPreferences();
  return local ?? DEFAULT_EMERGENCY_PREFERENCES;
}

export async function updateEmergencyPreferencesRecord(
  patch: Partial<EmergencyPreferences>,
  accessToken?: string | null
): Promise<EmergencyPreferences> {
  const current =
    (await loadEmergencyPreferences()) ?? DEFAULT_EMERGENCY_PREFERENCES;
  const next: EmergencyPreferences = { ...current, ...patch };
  await saveEmergencyPreferences(next);

  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    await fetch(`${baseUrl}/api/emergency/preferences`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...buildAuthHeaders(accessToken),
      },
      body: JSON.stringify({
        location_sharing_consent: next.locationSharingConsent,
        share_duration_minutes: next.shareDurationMinutes,
        require_voice_confirmation: next.requireVoiceConfirmation,
        allow_direct_sos_button: next.allowDirectSosButton,
        custom_message: next.customMessage,
      }),
    }).catch(() => {});
  }
  return next;
}

export async function dispatchEmergencySms(
  contacts: EmergencyContact[],
  message: string
): Promise<'sent' | 'opened' | 'cancelled' | 'unavailable'> {
  const phones = contacts.map((c) => c.phone.trim()).filter(Boolean);
  if (phones.length === 0) return 'unavailable';

  if (Platform.OS !== 'web') {
    try {
      const available = await SMS.isAvailableAsync();
      if (available) {
        const { result } = await SMS.sendSMSAsync(phones, message);
        if (result === 'sent') return 'sent';
        if (result === 'cancelled') return 'cancelled';
        // Android always resolves 'unknown' because OS does not report composer send completion
        return 'opened';
      }
    } catch {
      // Fall through to sms: URL fallback
    }
  }

  try {
    const smsUrl = `sms:${phones.join(',')}?body=${encodeURIComponent(message)}`;
    const canOpen = await Linking.canOpenURL(smsUrl);
    if (canOpen) {
      await Linking.openURL(smsUrl);
      return 'opened';
    }
  } catch {
    // No SMS app available (e.g. desktop web browser)
  }
  return 'unavailable';
}

export async function startSosSharingSession(params: {
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  contacts: EmergencyContact[];
  preferences: EmergencyPreferences;
  senderName?: string;
  language: SupportedLanguage;
  accessToken?: string | null;
}): Promise<SosSession> {
  const {
    latitude,
    longitude,
    accuracyMeters,
    contacts,
    preferences,
    senderName,
    language,
    accessToken,
  } = params;

  if (!preferences.locationSharingConsent) {
    throw new Error(
      'Location sharing consent is not enabled. Please enable emergency location sharing consent in Emergency Settings first.'
    );
  }
  if (contacts.length === 0) {
    throw new Error(
      'No trusted emergency contacts are configured. Please add at least one family member in Emergency Settings.'
    );
  }

  const baseUrl = getApiBaseUrl();
  let session: SosSession;

  if (baseUrl && isRemoteToken(accessToken)) {
    const res = await fetch(`${baseUrl}/api/emergency/sos/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...buildAuthHeaders(accessToken),
      },
      body: JSON.stringify({
        latitude,
        longitude,
        accuracy_meters: accuracyMeters ?? null,
        duration_minutes: preferences.shareDurationMinutes,
        consent_confirmed: preferences.locationSharingConsent,
        language,
        custom_message: preferences.customMessage,
      }),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(
        res,
        `Emergency SOS server request failed (${res.status}).`
      );
      throw new Error(msg);
    }
    session = mapSessionFromBackend(
      (await res.json()) as BackendSosSession,
      language
    );
  } else {
    const now = new Date();
    const expires = new Date(
      now.getTime() + preferences.shareDurationMinutes * 60 * 1000
    );
    const mapUrl = `https://www.google.com/maps?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`;
    const alertMessage =
      `EMERGENCY SOS from ${senderName || 'VisionMate User'}: ${preferences.customMessage} ` +
      `Current GPS location (${preferences.shareDurationMinutes} min live window): ${mapUrl}`;

    session = {
      sessionId: `sos_local_${Date.now()}`,
      isActive: true,
      startedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      remainingSeconds: preferences.shareDurationMinutes * 60,
      latitude,
      longitude,
      accuracyMeters: accuracyMeters ?? null,
      mapUrl,
      alertMessage,
      notifiedContacts: contacts,
      serverDeliveryStatus: 'not_configured',
      serverDeliveryDetail:
        isRemoteToken(accessToken)
          ? 'Backend URL not configured; using device SMS/local SOS session.'
          : 'Signed in locally or offline; backend relay requires an authenticated account.',
      lastUpdatedAt: now.toISOString(),
      language,
    };
  }

  const smsStatus = await dispatchEmergencySms(contacts, session.alertMessage);
  session = { ...session, nativeSmsStatus: smsStatus };

  await saveActiveSosSession(session);
  return session;
}

export async function pushSosLocationUpdate(params: {
  session: SosSession;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  accessToken?: string | null;
}): Promise<SosSession> {
  const { session, latitude, longitude, accuracyMeters, accessToken } = params;
  const remainingMs = new Date(session.expiresAt).getTime() - Date.now();
  if (remainingMs <= 0) {
    return stopSosSharingSession(session, accessToken);
  }

  const baseUrl = getApiBaseUrl();
  if (
    baseUrl &&
    isRemoteToken(accessToken) &&
    !session.sessionId.startsWith('sos_local_')
  ) {
    try {
      const res = await fetch(
        `${baseUrl}/api/emergency/sos/${session.sessionId}/location`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...buildAuthHeaders(accessToken),
          },
          body: JSON.stringify({
            latitude,
            longitude,
            accuracy_meters: accuracyMeters ?? null,
          }),
        }
      );
      if (res.ok) {
        const updated = mapSessionFromBackend(
          (await res.json()) as BackendSosSession,
          session.language
        );
        const merged = { ...updated, nativeSmsStatus: session.nativeSmsStatus };
        await saveActiveSosSession(merged);
        return merged;
      }
    } catch {
      // Keep local update if transient network hiccup occurs
    }
  }

  const updatedLocal: SosSession = {
    ...session,
    latitude,
    longitude,
    accuracyMeters: accuracyMeters ?? null,
    mapUrl: `https://www.google.com/maps?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`,
    remainingSeconds: Math.max(0, Math.round(remainingMs / 1000)),
    lastUpdatedAt: new Date().toISOString(),
  };
  await saveActiveSosSession(updatedLocal);
  return updatedLocal;
}

export async function stopSosSharingSession(
  session: SosSession | null,
  accessToken?: string | null
): Promise<SosSession> {
  const baseUrl = getApiBaseUrl();
  if (
    session &&
    baseUrl &&
    isRemoteToken(accessToken) &&
    !session.sessionId.startsWith('sos_local_')
  ) {
    await fetch(`${baseUrl}/api/emergency/sos/${session.sessionId}/stop`, {
      method: 'POST',
      headers: buildAuthHeaders(accessToken),
    }).catch(() => {});
  }
  await clearActiveSosSession();

  return {
    ...(session ?? {
      sessionId: 'stopped',
      startedAt: new Date().toISOString(),
      expiresAt: new Date().toISOString(),
      notifiedContacts: [],
      serverDeliveryStatus: 'not_configured',
      serverDeliveryDetail: '',
      language: 'en',
      alertMessage: '',
    }),
    isActive: false,
    remainingSeconds: 0,
    latitude: 0,
    longitude: 0,
    accuracyMeters: null,
    mapUrl: '',
    lastUpdatedAt: new Date().toISOString(),
  };
}

export async function restoreActiveSosSession(
  accessToken?: string | null
): Promise<SosSession | null> {
  const local = await loadActiveSosSession();
  if (local && local.isActive && new Date(local.expiresAt).getTime() > Date.now()) {
    return local;
  }
  if (local) {
    await clearActiveSosSession();
  }

  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    try {
      const res = await fetch(`${baseUrl}/api/emergency/sos/active`, {
        headers: buildAuthHeaders(accessToken),
      });
      if (res.ok) {
        const data = (await res.json()) as BackendSosSession | null;
        if (data && data.is_active) {
          const mapped = mapSessionFromBackend(data, 'en');
          await saveActiveSosSession(mapped);
          return mapped;
        }
      }
    } catch {
      // Ignore offline errors during restore
    }
  }
  return null;
}

export function runSafeEmergencySelfTest(
  contacts: EmergencyContact[],
  preferences: EmergencyPreferences
): { ready: boolean; summary: string } {
  if (contacts.length === 0) {
    return {
      ready: false,
      summary:
        'Emergency alert test failed: no trusted family contacts are saved yet. Add a contact first. No real alert was sent.',
    };
  }
  if (!preferences.locationSharingConsent) {
    return {
      ready: false,
      summary:
        'Emergency alert test incomplete: location sharing consent is turned off. Enable consent in Emergency Settings before testing. No real alert was sent.',
    };
  }
  return {
    ready: true,
    summary: `Emergency alert test passed safely. ${contacts.length} trusted contact${contacts.length === 1 ? '' : 's'} ready (${contacts
      .map((c) => `${c.name} as ${c.relationship}`)
      .join(', ')}) with a ${preferences.shareDurationMinutes}-minute live sharing limit. No real emergency alert was sent.`,
  };
}
