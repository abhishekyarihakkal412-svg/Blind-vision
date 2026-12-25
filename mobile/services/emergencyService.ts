import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import {
  EmergencyContact,
  EmergencyContactPriority,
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
  priority?: EmergencyContactPriority;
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
  event_id?: string | null;
  is_active: boolean;
  started_at: string;
  expires_at: string;
  remaining_seconds: number;
  latitude: number | null;
  longitude: number | null;
  accuracy_meters?: number | null;
  map_url: string;
  alert_message: string;
  notified_contacts: BackendEmergencyContact[];
  server_delivery_status: 'not_configured' | 'accepted' | 'failed' | 'unknown' | 'delivered';
  server_delivery_detail: string;
  last_updated_at: string;
}

function mapContactFromBackend(item: BackendEmergencyContact): EmergencyContact {
  return {
    id: item.id,
    name: item.name,
    phone: item.phone,
    relationship: item.relationship,
    priority: item.priority ?? 'other',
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
    eventId: item.event_id ?? undefined,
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
          priority: contact.priority ?? 'other',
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

interface NativeDirectSmsModule {
  isSupported?: () => Promise<boolean>;
  hasSmsPermission?: () => Promise<boolean>;
  sendDirectSms?: (
    phoneNumbers: string[],
    message: string
  ) => Promise<{
    sentCount: number;
    failedCount: number;
    total: number;
    status: 'sent' | 'partial' | 'failed';
  }>;
}

function getNativeDirectSms(): NativeDirectSmsModule | null {
  if (Platform.OS !== 'android') return null;
  const mod = NativeModules.DirectSms as NativeDirectSmsModule | undefined;
  return mod && typeof mod.sendDirectSms === 'function' ? mod : null;
}

const dispatchedSosEvents = new Map<string, SosSession>();

export function clearDispatchedSosEventCacheForTests(): void {
  dispatchedSosEvents.clear();
}

export function buildEmergencySosMessage(
  mapUrl: string | null,
  customMessage?: string
): string {
  const base = mapUrl
    ? `EMERGENCY SOS: I need assistance. Please contact me immediately. My current location is: ${mapUrl}.`
    : 'EMERGENCY SOS: I need assistance. Please contact me immediately. Current GPS location is unavailable.';
  const trimmedCustom = customMessage?.trim() ?? '';
  if (
    trimmedCustom &&
    trimmedCustom !== DEFAULT_EMERGENCY_PREFERENCES.customMessage
  ) {
    return `${base} ${trimmedCustom}`;
  }
  return base;
}

export async function requestSendSmsPermission(): Promise<{
  granted: boolean;
  status: 'granted' | 'denied' | 'blocked' | 'unavailable';
  message: string;
}> {
  if (Platform.OS !== 'android') {
    return {
      granted: false,
      status: 'unavailable',
      message: 'Automatic SMS sending is only supported on Android devices.',
    };
  }
  try {
    const perm = PermissionsAndroid.PERMISSIONS.SEND_SMS;
    const already = await PermissionsAndroid.check(perm);
    if (already) {
      return {
        granted: true,
        status: 'granted',
        message: 'SMS permission is granted.',
      };
    }
    const result = await PermissionsAndroid.request(perm, {
      title: 'Allow VisionMate to Send Emergency SMS',
      message:
        'VisionMate needs SMS permission to automatically send your Emergency SOS alert and location link to your trusted contacts without requiring manual typing.',
      buttonPositive: 'Allow',
      buttonNegative: 'Deny',
    });
    if (result === PermissionsAndroid.RESULTS.GRANTED) {
      return {
        granted: true,
        status: 'granted',
        message: 'SMS permission granted.',
      };
    }
    if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
      return {
        granted: false,
        status: 'blocked',
        message:
          'SMS permission is blocked. Enable SMS permission for VisionMate in Android Settings to send automatic emergency alerts.',
      };
    }
    return {
      granted: false,
      status: 'denied',
      message:
        'SMS permission was denied. Automatic emergency SMS cannot be sent without SMS permission.',
    };
  } catch {
    return {
      granted: false,
      status: 'unavailable',
      message: 'Unable to check SMS permission on this device.',
    };
  }
}

export interface EmergencySmsDispatchOutcome {
  status: 'sent' | 'partial' | 'failed' | 'permission_denied' | 'unavailable';
  detail: string;
}

export async function dispatchEmergencySms(
  contacts: EmergencyContact[],
  message: string
): Promise<EmergencySmsDispatchOutcome> {
  const phones = contacts.map((c) => c.phone.trim()).filter(Boolean);
  if (phones.length === 0) {
    return {
      status: 'unavailable',
      detail: 'No valid emergency contact phone numbers are configured.',
    };
  }

  const nativeSms = getNativeDirectSms();
  if (!nativeSms || typeof nativeSms.sendDirectSms !== 'function') {
    return {
      status: 'unavailable',
      detail:
        Platform.OS === 'android'
          ? 'Automatic SMS module is unavailable in this runtime. Build VisionMate with the native Android SMS module or configure a backend emergency relay.'
          : 'Automatic SMS sending is not supported on this platform.',
    };
  }

  const perm = await requestSendSmsPermission();
  if (!perm.granted) {
    return {
      status: 'permission_denied',
      detail: perm.message,
    };
  }

  try {
    const res = await nativeSms.sendDirectSms(phones, message);
    if (res.status === 'sent') {
      return {
        status: 'sent',
        detail: `SMS submitted to mobile carrier for ${res.sentCount} emergency contact${res.sentCount === 1 ? '' : 's'} (recipient delivery depends on network).`,
      };
    }
    if (res.status === 'partial') {
      return {
        status: 'partial',
        detail: `SMS submitted to carrier for ${res.sentCount} of ${res.total} contacts; ${res.failedCount} failed to submit.`,
      };
    }
    return {
      status: 'failed',
      detail: 'Android SMS carrier rejected or failed to submit the message.',
    };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'PERMISSION_DENIED') {
      return {
        status: 'permission_denied',
        detail: 'SMS permission was denied or revoked.',
      };
    }
    return {
      status: 'failed',
      detail: 'Unable to dispatch automatic emergency SMS.',
    };
  }
}

export async function startSosSharingSession(params: {
  latitude: number | null;
  longitude: number | null;
  accuracyMeters?: number | null;
  contacts: EmergencyContact[];
  preferences: EmergencyPreferences;
  senderName?: string;
  language: SupportedLanguage;
  accessToken?: string | null;
  eventId?: string;
}): Promise<SosSession> {
  const {
    latitude,
    longitude,
    accuracyMeters,
    contacts,
    preferences,
    language,
    accessToken,
    eventId: providedEventId,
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

  const eventId =
    providedEventId?.trim() ||
    `sos_evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const existingForEvent = dispatchedSosEvents.get(eventId);
  if (existingForEvent) {
    return existingForEvent;
  }

  const hasCoords =
    typeof latitude === 'number' &&
    Number.isFinite(latitude) &&
    typeof longitude === 'number' &&
    Number.isFinite(longitude);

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
        latitude: hasCoords ? latitude : null,
        longitude: hasCoords ? longitude : null,
        location_available: hasCoords,
        accuracy_meters: hasCoords ? accuracyMeters ?? null : null,
        duration_minutes: preferences.shareDurationMinutes,
        consent_confirmed: preferences.locationSharingConsent,
        language,
        custom_message: preferences.customMessage,
        event_id: eventId,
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
    session.eventId = session.eventId || eventId;
  } else {
    const now = new Date();
    const expires = new Date(
      now.getTime() + preferences.shareDurationMinutes * 60 * 1000
    );
    const mapUrl = hasCoords
      ? `https://www.google.com/maps?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`
      : '';
    const alertMessage = buildEmergencySosMessage(
      mapUrl || null,
      preferences.customMessage
    );

    session = {
      sessionId: `sos_local_${Date.now()}`,
      eventId,
      isActive: true,
      startedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      remainingSeconds: preferences.shareDurationMinutes * 60,
      latitude: hasCoords ? latitude : null,
      longitude: hasCoords ? longitude : null,
      accuracyMeters: hasCoords ? accuracyMeters ?? null : null,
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

  // If the webhook timed out, reconcile once without re-sending before deciding on fallback.
  if (
    session.serverDeliveryStatus === 'unknown' &&
    baseUrl &&
    isRemoteToken(accessToken) &&
    !session.sessionId.startsWith('sos_local_')
  ) {
    const reconciled = await reconcileSosSessionStatus(
      session.sessionId,
      accessToken,
      language
    );
    if (reconciled) {
      session = reconciled;
    }
  }

  // Native SEND_SMS fallback runs ONLY when server delivery is definitively
  // 'not_configured' or 'failed'. Never duplicate-send on 'accepted', 'delivered', or 'unknown'.
  if (
    session.serverDeliveryStatus === 'not_configured' ||
    session.serverDeliveryStatus === 'failed'
  ) {
    const smsOutcome = await dispatchEmergencySms(contacts, session.alertMessage);
    session = {
      ...session,
      nativeSmsStatus: smsOutcome.status,
      nativeSmsDetail: smsOutcome.detail,
    };
  }

  dispatchedSosEvents.set(eventId, session);
  await saveActiveSosSession(session);
  return session;
}

export async function reconcileSosSessionStatus(
  sessionId: string,
  accessToken?: string | null,
  language: SupportedLanguage = 'en'
): Promise<SosSession | null> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl || !isRemoteToken(accessToken) || sessionId.startsWith('sos_local_')) {
    return null;
  }
  try {
    const res = await fetch(`${baseUrl}/api/emergency/sos/${sessionId}/reconcile`, {
      headers: buildAuthHeaders(accessToken),
    });
    if (!res.ok) return null;
    const mapped = mapSessionFromBackend(
      (await res.json()) as BackendSosSession,
      language
    );
    await saveActiveSosSession(mapped);
    return mapped;
  } catch {
    return null;
  }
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
