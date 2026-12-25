/// <reference types="jest" />
const mockPlaceDirectCall = jest.fn();
const mockSendDirectSms = jest.fn();
const mockPermissionsCheck = jest.fn();
const mockPermissionsRequest = jest.fn();
const mockContactsGetPerms = jest.fn();
const mockContactsGetAll = jest.fn();

jest.mock('expo-contacts', () => ({
  getPermissionsAsync: (...args: unknown[]) => mockContactsGetPerms(...args),
  requestPermissionsAsync: (...args: unknown[]) => mockContactsGetPerms(...args),
  ContactField: {
    FULL_NAME: 'fullName',
    GIVEN_NAME: 'givenName',
    FAMILY_NAME: 'familyName',
    NICKNAME: 'nickname',
    PHONES: 'phones',
    RELATIONS: 'relations',
    NOTE: 'note',
  },
  ContactsSortOrder: { GivenName: 'givenName' },
  Contact: {
    getAllDetails: (...args: unknown[]) => mockContactsGetAll(...args),
  },
}));

import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { DEFAULT_ACCESSIBILITY_SETTINGS } from '@/constants';
import { searchCallableContacts } from '@/services/contactsService';
import { initiateDirectPhoneCall as callNativeDirect } from '@/services/directCall';
import {
  buildEmergencySosMessage,
  clearDispatchedSosEventCacheForTests,
  dispatchEmergencySms,
  startSosSharingSession,
} from '@/services/emergencyService';
import { handleVoiceCommand, VoiceHandlerDependencies } from '@/services/voiceCommandHandler';
import { processVoiceCommand } from '@/services/voiceCommandProcessor';
import { EmergencyContact, EmergencyPreferences } from '@/types';

const SAMPLE_EMERGENCY_CONTACTS: EmergencyContact[] = [
  {
    id: 'ec1',
    name: 'Mom',
    phone: '+919876543210',
    relationship: 'Mother',
    priority: 'primary',
    source: 'manual',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'ec2',
    name: 'Dad',
    phone: '+919876500001',
    relationship: 'Father',
    priority: 'secondary',
    source: 'manual',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

const CONSENTED_PREFS: EmergencyPreferences = {
  locationSharingConsent: true,
  shareDurationMinutes: 30,
  requireVoiceConfirmation: true,
  allowDirectSosButton: false,
  customMessage: 'I need urgent assistance. Please check my live location and contact me.',
};

describe('Voice Calling & Emergency SOS Integration', () => {
  const origOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    clearDispatchedSosEventCacheForTests();

    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    Object.defineProperty(PermissionsAndroid, 'PERMISSIONS', {
      value: {
        CALL_PHONE: 'android.permission.CALL_PHONE',
        SEND_SMS: 'android.permission.SEND_SMS',
      },
      configurable: true,
    });
    Object.defineProperty(PermissionsAndroid, 'RESULTS', {
      value: {
        GRANTED: 'granted',
        DENIED: 'denied',
        NEVER_ASK_AGAIN: 'never_ask_again',
      },
      configurable: true,
    });
    PermissionsAndroid.check = (...args: unknown[]) => mockPermissionsCheck(...args);
    PermissionsAndroid.request = (...args: unknown[]) => mockPermissionsRequest(...args);

    NativeModules.DirectCall = {
      placeDirectCall: (...args: unknown[]) => mockPlaceDirectCall(...args),
    };
    NativeModules.DirectSms = {
      sendDirectSms: (...args: unknown[]) => mockSendDirectSms(...args),
    };

    mockPermissionsCheck.mockResolvedValue(true);
    mockPermissionsRequest.mockResolvedValue('granted');
    mockContactsGetPerms.mockResolvedValue({ granted: true, canAskAgain: true });
    mockContactsGetAll.mockResolvedValue([
      {
        id: 'd1',
        fullName: 'Rahul Sharma',
        phones: [{ id: 'p1', number: '+919900112233' }],
      },
      {
        id: 'd2',
        fullName: 'Dr. Verma',
        nickname: 'Doctor',
        phones: [{ id: 'p2', number: '+919900114455' }],
      },
      {
        id: 'd3',
        fullName: 'Rahul Nair',
        phones: [{ id: 'p3', number: '+919900116677' }],
      },
    ]);
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
  });

  it('matches contact names, relationships, and emergency contacts accurately', async () => {
    const momRes = await searchCallableContacts('Mom', SAMPLE_EMERGENCY_CONTACTS);
    expect(momRes.matches.length).toBe(1);
    expect(momRes.matches[0].name).toBe('Mom');

    const dadRes = await searchCallableContacts('Dad', SAMPLE_EMERGENCY_CONTACTS);
    expect(dadRes.matches.length).toBe(1);
    expect(dadRes.matches[0].name).toBe('Dad');

    const docRes = await searchCallableContacts('Doctor', SAMPLE_EMERGENCY_CONTACTS);
    expect(docRes.matches.length).toBe(1);
    expect(docRes.matches[0].name).toBe('Dr. Verma');

    const primaryRes = await searchCallableContacts(
      'primary emergency contact',
      SAMPLE_EMERGENCY_CONTACTS
    );
    expect(primaryRes.matches.length).toBe(1);
    expect(primaryRes.matches[0].name).toBe('Mom');

    const rahulRes = await searchCallableContacts('Rahul', SAMPLE_EMERGENCY_CONTACTS);
    expect(rahulRes.matches.length).toBe(2);

    const unknownRes = await searchCallableContacts('NonExistentPersonXYZ', SAMPLE_EMERGENCY_CONTACTS);
    expect(unknownRes.matches.length).toBe(0);
  });

  it('requires spoken confirmation before placing a direct ACTION_CALL and handles permission denial', async () => {
    mockPlaceDirectCall.mockResolvedValue({ ok: true, method: 'ACTION_CALL' });
    const placed: Array<{ name: string; phone: string }> = [];

    const deps: VoiceHandlerDependencies = {
      navigate: jest.fn(),
      goBack: jest.fn(),
      canGoBack: () => false,
      updateSettings: jest.fn(),
      createWorkTask: jest.fn(),
      logout: jest.fn(),
      searchCallableContacts: async (q) => searchCallableContacts(q, SAMPLE_EMERGENCY_CONTACTS),
      openNativeDialer: async (name, phone) => {
        const res = await callNativeDirect(name, phone);
        if (res.ok) placed.push({ name, phone });
        return res;
      },
    };

    const askRes = await handleVoiceCommand({
      rawText: 'Call Mom',
      currentScreen: 'dashboard',
      settings: DEFAULT_ACCESSIBILITY_SETTINGS,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps,
    });
    expect(askRes.pendingConfirmation?.intent).toBe('call_contact');
    expect(askRes.spokenText).toContain('Mom');
    expect(askRes.spokenText).toContain('Say yes to place the call');
    expect(placed.length).toBe(0);

    // Cancel path
    const cancelRes = await handleVoiceCommand({
      rawText: 'No',
      currentScreen: 'dashboard',
      settings: DEFAULT_ACCESSIBILITY_SETTINGS,
      context: {},
      pendingConfirmation: askRes.pendingConfirmation,
      history: [],
      deps,
    });
    expect(cancelRes.spokenText).toContain('cancelled');
    expect(mockPlaceDirectCall).not.toHaveBeenCalled();

    // Confirm path -> places direct ACTION_CALL
    const confirmRes = await handleVoiceCommand({
      rawText: 'Yes',
      currentScreen: 'dashboard',
      settings: DEFAULT_ACCESSIBILITY_SETTINGS,
      context: {},
      pendingConfirmation: askRes.pendingConfirmation,
      history: [],
      deps,
    });
    expect(confirmRes.executed).toBe(true);
    expect(mockPlaceDirectCall).toHaveBeenCalledWith('+919876543210');
    expect(placed[0]).toEqual({ name: 'Mom', phone: '+919876543210' });

    // Permission denied path
    mockPermissionsCheck.mockResolvedValueOnce(false);
    mockPermissionsRequest.mockResolvedValueOnce('denied');
    const denied = await callNativeDirect('Mom', '+919876543210');
    expect(denied.ok).toBe(false);
    expect(denied.permissionStatus).toBe('denied');
    expect(denied.message).toContain('Phone calling permission was denied');
  });

  it('recognizes emergency commands with priority and supports Cancel Emergency countdown', async () => {
    expect(processVoiceCommand('Emergency SOS', 'en', 1).intent).toBe('emergency_sos');
    expect(processVoiceCommand('VisionMate Emergency', 'en', 1).intent).toBe('emergency_sos');
    expect(processVoiceCommand('I need help', 'en', 1).intent).toBe('emergency_sos');
    expect(processVoiceCommand('Send Emergency Alert', 'en', 1).intent).toBe('emergency_sos');
    expect(processVoiceCommand('Cancel Emergency', 'en', 1).intent).toBe('cancel_action');

    let countdownActive = false;
    const cancelSpy = jest.fn(() => {
      countdownActive = false;
      return 'Emergency SOS cancelled. No alert was sent.';
    });

    const deps: VoiceHandlerDependencies = {
      navigate: jest.fn(),
      goBack: jest.fn(),
      canGoBack: () => false,
      updateSettings: jest.fn(),
      createWorkTask: jest.fn(),
      logout: jest.fn(),
      startEmergencyCountdown: () => {
        countdownActive = true;
        return {
          started: true,
          spokenMessage:
            'Emergency SOS activated. Sending alert in 5 seconds. Say Cancel Emergency to stop.',
        };
      },
      cancelEmergencyCountdown: cancelSpy,
      isEmergencyCountdownActive: () => countdownActive,
    };

    const sosRes = await handleVoiceCommand({
      rawText: 'Emergency SOS',
      currentScreen: 'dashboard',
      settings: DEFAULT_ACCESSIBILITY_SETTINGS,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps,
    });
    expect(sosRes.executed).toBe(true);
    expect(countdownActive).toBe(true);
    expect(sosRes.spokenText).toContain('Cancel Emergency');

    const cancelRes = await handleVoiceCommand({
      rawText: 'Cancel Emergency',
      currentScreen: 'dashboard',
      settings: DEFAULT_ACCESSIBILITY_SETTINGS,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps,
    });
    expect(cancelRes.executed).toBe(true);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(countdownActive).toBe(false);
  });

  it('handles GPS unavailable, SMS delivery success/failure, and duplicate SOS event prevention', async () => {
    const noGpsMsg = buildEmergencySosMessage(null);
    expect(noGpsMsg).toBe(
      'EMERGENCY SOS: I need assistance. Please contact me immediately. Current GPS location is unavailable.'
    );

    const withGpsMsg = buildEmergencySosMessage('https://www.google.com/maps?q=15.364700,75.124000');
    expect(withGpsMsg).toBe(
      'EMERGENCY SOS: I need assistance. Please contact me immediately. My current location is: https://www.google.com/maps?q=15.364700,75.124000.'
    );

    mockSendDirectSms.mockResolvedValue({
      sentCount: 2,
      failedCount: 0,
      total: 2,
      status: 'sent',
    });

    const first = await startSosSharingSession({
      latitude: null,
      longitude: null,
      contacts: SAMPLE_EMERGENCY_CONTACTS,
      preferences: CONSENTED_PREFS,
      language: 'en',
      eventId: 'evt_unique_123',
    });
    expect(first.nativeSmsStatus).toBe('sent');
    expect(first.mapUrl).toBe('');
    expect(mockSendDirectSms).toHaveBeenCalledTimes(1);

    const duplicate = await startSosSharingSession({
      latitude: null,
      longitude: null,
      contacts: SAMPLE_EMERGENCY_CONTACTS,
      preferences: CONSENTED_PREFS,
      language: 'en',
      eventId: 'evt_unique_123',
    });
    expect(duplicate.sessionId).toBe(first.sessionId);
    expect(mockSendDirectSms).toHaveBeenCalledTimes(1);

    mockSendDirectSms.mockResolvedValueOnce({
      sentCount: 0,
      failedCount: 2,
      total: 2,
      status: 'failed',
    });
    const failedOutcome = await dispatchEmergencySms(SAMPLE_EMERGENCY_CONTACTS, withGpsMsg);
    expect(failedOutcome.status).toBe('failed');

    mockPermissionsCheck.mockResolvedValueOnce(false);
    mockPermissionsRequest.mockResolvedValueOnce('denied');
    const deniedOutcome = await dispatchEmergencySms(SAMPLE_EMERGENCY_CONTACTS, withGpsMsg);
    expect(deniedOutcome.status).toBe('permission_denied');
  });

  it('respects backend relay statuses: skips native SMS on accepted/unknown and falls back on failed', async () => {
    const origFetch = globalThis.fetch;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const apiClient = require('@/services/apiClient');
    const origGetBase = apiClient.getApiBaseUrl;
    const origIsRemote = apiClient.isRemoteToken;

    jest.spyOn(apiClient, 'getApiBaseUrl').mockReturnValue('https://visionmate-backend-6qdi.onrender.com');
    jest.spyOn(apiClient, 'isRemoteToken').mockReturnValue(true);

    try {
      // 1. server_delivery_status = 'accepted' -> NO native SEND_SMS duplicate
      globalThis.fetch = jest.fn(async () => ({
        ok: true,
        json: async () => ({
          session_id: 'sos_srv_acc',
          event_id: 'evt_srv_acc',
          is_active: true,
          started_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 60000).toISOString(),
          remaining_seconds: 60,
          latitude: 15.36,
          longitude: 75.12,
          map_url: 'https://www.google.com/maps?q=15.360000,75.120000',
          alert_message: 'EMERGENCY SOS',
          notified_contacts: [],
          server_delivery_status: 'accepted',
          server_delivery_detail: 'Accepted by Twilio',
          last_updated_at: new Date().toISOString(),
        }),
      })) as unknown as typeof fetch;

      const accSession = await startSosSharingSession({
        latitude: 15.36,
        longitude: 75.12,
        contacts: SAMPLE_EMERGENCY_CONTACTS,
        preferences: CONSENTED_PREFS,
        language: 'en',
        accessToken: 'remote_jwt_token',
        eventId: 'evt_srv_acc',
      });
      expect(accSession.serverDeliveryStatus).toBe('accepted');
      expect(mockSendDirectSms).not.toHaveBeenCalled();

      // 2. server_delivery_status = 'unknown' -> reconciles, NEVER triggers duplicate native SEND_SMS
      globalThis.fetch = jest.fn(async (url: string) => ({
        ok: true,
        json: async () => ({
          session_id: 'sos_srv_unk',
          event_id: 'evt_srv_unk',
          is_active: true,
          started_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 60000).toISOString(),
          remaining_seconds: 60,
          latitude: null,
          longitude: null,
          map_url: '',
          alert_message: 'EMERGENCY SOS',
          notified_contacts: [],
          server_delivery_status: url.includes('/reconcile') ? 'unknown' : 'unknown',
          server_delivery_detail: 'Timeout uncertain',
          last_updated_at: new Date().toISOString(),
        }),
      })) as unknown as typeof fetch;

      const unkSession = await startSosSharingSession({
        latitude: null,
        longitude: null,
        contacts: SAMPLE_EMERGENCY_CONTACTS,
        preferences: CONSENTED_PREFS,
        language: 'kn',
        accessToken: 'remote_jwt_token',
        eventId: 'evt_srv_unk',
      });
      expect(unkSession.serverDeliveryStatus).toBe('unknown');
      expect(unkSession.language).toBe('kn');
      expect(mockSendDirectSms).not.toHaveBeenCalled();

      // 3. server_delivery_status = 'failed' -> DOES trigger native SEND_SMS fallback
      mockSendDirectSms.mockResolvedValueOnce({
        sentCount: 2,
        failedCount: 0,
        total: 2,
        status: 'sent',
      });
      globalThis.fetch = jest.fn(async () => ({
        ok: true,
        json: async () => ({
          session_id: 'sos_srv_fail',
          event_id: 'evt_srv_fail',
          is_active: true,
          started_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 60000).toISOString(),
          remaining_seconds: 60,
          latitude: null,
          longitude: null,
          map_url: '',
          alert_message: 'EMERGENCY SOS',
          notified_contacts: [],
          server_delivery_status: 'failed',
          server_delivery_detail: 'Twilio failed',
          last_updated_at: new Date().toISOString(),
        }),
      })) as unknown as typeof fetch;

      const failSession = await startSosSharingSession({
        latitude: null,
        longitude: null,
        contacts: SAMPLE_EMERGENCY_CONTACTS,
        preferences: CONSENTED_PREFS,
        language: 'en',
        accessToken: 'remote_jwt_token',
        eventId: 'evt_srv_fail',
      });
      expect(failSession.serverDeliveryStatus).toBe('failed');
      expect(failSession.nativeSmsStatus).toBe('sent');
      expect(mockSendDirectSms).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = origFetch;
      jest.restoreAllMocks();
      void origGetBase;
      void origIsRemote;
    }
  });

  it('preserves core navigation and speech regression commands', () => {
    expect(processVoiceCommand('Open AI Vision', 'en', 1).intent).toBe('open_vision_info');
    expect(processVoiceCommand('Open Document Reader', 'en', 1).intent).toBe('open_document_info');
    expect(processVoiceCommand('Open Smart Navigation', 'en', 1).intent).toBe('open_navigation');
    expect(processVoiceCommand('Go back', 'en', 1).intent).toBe('go_back');
    expect(processVoiceCommand('Return to Home', 'en', 1).intent).toBe('open_dashboard');
    expect(processVoiceCommand('Stop speaking', 'en', 1).intent).toBe('stop_speaking');
    expect(processVoiceCommand('Repeat last response', 'en', 1).intent).toBe('follow_up_repeat');
    expect(processVoiceCommand('Stop Listening', 'en', 1).intent).toBe('toggle_continuous_listening');
  });
});
