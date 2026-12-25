import { Platform } from 'react-native';
import * as Contacts from 'expo-contacts';
import {
  ContactMatch,
  ContactsPermissionStatus,
  EmergencyContact,
  LastDialedContact,
} from '@/types';
import { initiateDirectPhoneCall } from './directCall';
import {
  loadEmergencyContacts,
  loadLastDialedContact,
  saveLastDialedContact,
} from './storage';

const RELATIONSHIP_SYNONYMS: Record<string, string[]> = {
  father: ['father', 'dad', 'papa', 'appa', 'daddy', 'baba', 'tande', 'ತಂದೆ', 'ಅಪ್ಪ', 'पिता', 'पिताजी', 'पापा'],
  mother: ['mother', 'mom', 'mama', 'amma', 'mummy', 'maa', 'tayi', 'ತಾಯಿ', 'ಅಮ್ಮ', 'माँ', 'माता', 'मम्मी'],
  brother: ['brother', 'bro', 'anna', 'thamma', 'bhai', 'bhaiya', 'ಅಣ್ಣ', 'ತಮ್ಮ', 'ಸಹೋದರ', 'भाई', 'भैया'],
  sister: ['sister', 'sis', 'akka', 'thangi', 'didi', 'behen', 'ಅಕ್ಕ', 'ತಂಗಿ', 'ಸಹೋದರಿ', 'बहन', 'दीदी'],
  spouse: ['wife', 'husband', 'spouse', 'partner'],
  doctor: ['doctor', 'dr', 'clinic', 'physician'],
};

function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .replace(/^(my|the)\s+/i, '')
    .replace(/[^\p{L}\p{N}\s+]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeDialablePhone(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  const hasLeadingPlus = trimmed.startsWith('+');
  const digitsOnly = trimmed.replace(/[^\d]/g, '');
  if (!digitsOnly) return '';
  return hasLeadingPlus ? `+${digitsOnly}` : digitsOnly;
}

export function formatSpokenLastFour(phoneNumber: string): string {
  const digits = phoneNumber.replace(/[^\d]/g, '');
  if (digits.length < 4) return phoneNumber;
  return digits.slice(-4).split('').join(' ');
}

function expandQueryTerms(rawQuery: string): string[] {
  const cleaned = normalizeSearchText(rawQuery);
  if (!cleaned) return [];
  const terms = new Set<string>([cleaned]);
  for (const [canonical, aliases] of Object.entries(RELATIONSHIP_SYNONYMS)) {
    if (cleaned === canonical || aliases.includes(cleaned)) {
      terms.add(canonical);
      aliases.forEach((a) => terms.add(a));
    }
  }
  return Array.from(terms);
}

export async function getContactsPermissionState(): Promise<ContactsPermissionStatus> {
  if (Platform.OS === 'web') {
    return 'unavailable';
  }
  try {
    const res = await Contacts.getPermissionsAsync();
    if (res.granted) return 'granted';
    return res.canAskAgain === false ? 'blocked' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function requestContactsAccess(): Promise<{
  granted: boolean;
  status: ContactsPermissionStatus;
  message: string;
}> {
  if (Platform.OS === 'web') {
    return {
      granted: false,
      status: 'unavailable',
      message:
        'Web browsers cannot directly read your phone address book. Add family contacts in Emergency Settings or use VisionMate on Android.',
    };
  }

  try {
    const current = await Contacts.getPermissionsAsync();
    if (current.granted) {
      return {
        granted: true,
        status: 'granted',
        message: 'Contacts permission is granted.',
      };
    }

    const asked = await Contacts.requestPermissionsAsync();
    if (asked.granted) {
      return {
        granted: true,
        status: 'granted',
        message: 'Contacts permission granted.',
      };
    }

    const status: ContactsPermissionStatus =
      asked.canAskAgain === false ? 'blocked' : 'denied';
    return {
      granted: false,
      status,
      message:
        status === 'blocked'
          ? 'Contacts permission is permanently denied. Please enable Contacts access in your device Settings to call contacts by voice.'
          : 'Contacts permission was denied. VisionMate needs contacts permission to search and call saved contacts.',
    };
  } catch {
    return {
      granted: false,
      status: 'unavailable',
      message:
        'Contacts access is unavailable on this runtime. Use a development or production Android build to access phone contacts.',
    };
  }
}

export async function loadAllDeviceContactsWithPhones(): Promise<{
  contacts: ContactMatch[];
  permissionStatus: ContactsPermissionStatus;
  permissionMessage?: string;
}> {
  const perm = await requestContactsAccess();
  if (!perm.granted) {
    return {
      contacts: [],
      permissionStatus: perm.status,
      permissionMessage: perm.message,
    };
  }

  try {
    const rawList = await Contacts.Contact.getAllDetails(
      [
        Contacts.ContactField.FULL_NAME,
        Contacts.ContactField.GIVEN_NAME,
        Contacts.ContactField.FAMILY_NAME,
        Contacts.ContactField.NICKNAME,
        Contacts.ContactField.PHONES,
        Contacts.ContactField.RELATIONS,
        Contacts.ContactField.NOTE,
      ],
      {
        sortOrder: Contacts.ContactsSortOrder.GivenName,
      }
    );

    const results: ContactMatch[] = [];
    const seenKeys = new Set<string>();

    for (let idx = 0; idx < rawList.length; idx += 1) {
      const item = rawList[idx] as {
        id?: string;
        fullName?: string | null;
        givenName?: string | null;
        familyName?: string | null;
        nickname?: string | null;
        phones?: Array<{ number?: string; label?: string; id?: string }>;
        relations?: Array<{ name?: string; label?: string }>;
        note?: string | null;
      };
      const displayName =
        item.fullName?.trim() ||
        [item.givenName, item.familyName].filter(Boolean).join(' ').trim() ||
        item.nickname?.trim() ||
        '';
      if (!displayName || !item.phones?.length) continue;

      const relationText = [
        item.nickname ?? '',
        item.note ?? '',
        ...(item.relations?.map((r) => `${r.label ?? ''} ${r.name ?? ''}`) ?? []),
      ]
        .join(' ')
        .trim();

      for (let pIdx = 0; pIdx < item.phones.length; pIdx += 1) {
        const phoneObj = item.phones[pIdx];
        const sanitized = sanitizeDialablePhone(phoneObj.number ?? '');
        if (!sanitized) continue;
        const dedupKey = `${normalizeSearchText(displayName)}::${sanitized}`;
        if (seenKeys.has(dedupKey)) continue;
        seenKeys.add(dedupKey);
        results.push({
          id: `${item.id ?? idx}_${phoneObj.id ?? pIdx}`,
          name: displayName,
          phoneNumber: sanitized,
          relationship: relationText || undefined,
          source: 'device',
        });
      }
    }

    return {
      contacts: results,
      permissionStatus: 'granted',
    };
  } catch {
    return {
      contacts: [],
      permissionStatus: 'unavailable',
      permissionMessage: 'Unable to read contacts from your device right now.',
    };
  }
}

function matchScore(contact: ContactMatch, queryTerms: string[]): number {
  const normName = normalizeSearchText(contact.name);
  const normRel = normalizeSearchText(contact.relationship ?? '');
  let best = 0;

  for (const term of queryTerms) {
    if (!term) continue;
    if (normName === term) best = Math.max(best, 100);
    else if (normRel === term) best = Math.max(best, 95);
    else if (normName.startsWith(`${term} `) || normName.endsWith(` ${term}`)) {
      best = Math.max(best, 85);
    } else if (normName.includes(term)) best = Math.max(best, 75);
    else if (normRel.includes(term)) best = Math.max(best, 70);
  }
  return best;
}

export interface ContactSearchOutcome {
  matches: ContactMatch[];
  permissionStatus: ContactsPermissionStatus;
  permissionMessage?: string;
}

/**
 * Searches saved family/emergency contacts AND native device contacts (when permitted),
 * returning exact or closely matching contacts sorted by match relevance.
 */
export async function searchCallableContacts(
  rawQuery: string,
  savedEmergencyContacts?: EmergencyContact[]
): Promise<ContactSearchOutcome> {
  const queryTerms = expandQueryTerms(rawQuery);
  if (queryTerms.length === 0) {
    return { matches: [], permissionStatus: 'unknown' };
  }

  const emergencyList = savedEmergencyContacts ?? (await loadEmergencyContacts());
  const emergencyPool: ContactMatch[] = emergencyList
    .map((ec) => ({
      id: `ec_${ec.id}`,
      name: ec.name,
      phoneNumber: sanitizeDialablePhone(ec.phone),
      relationship: ec.relationship,
      source: 'emergency' as const,
    }))
    .filter((c) => Boolean(c.phoneNumber));

  const cleanedQuery = normalizeSearchText(rawQuery);
  if (
    cleanedQuery === 'emergency' ||
    cleanedQuery === 'emergency contact' ||
    cleanedQuery === 'emergency contacts' ||
    cleanedQuery === 'primary emergency contact' ||
    cleanedQuery === 'secondary emergency contact'
  ) {
    if (emergencyPool.length === 0) {
      return {
        matches: [],
        permissionStatus: 'granted',
        permissionMessage:
          'No emergency contacts are configured yet. Add an emergency contact in Emergency SOS Settings.',
      };
    }

    if (cleanedQuery === 'primary emergency contact') {
      const primaryIdx = emergencyList.findIndex((ec) => ec.priority === 'primary');
      const chosen = primaryIdx >= 0 ? emergencyPool[primaryIdx] : emergencyPool[0];
      return {
        matches: chosen ? [chosen] : [],
        permissionStatus: 'granted',
      };
    }

    if (cleanedQuery === 'secondary emergency contact') {
      const secondaryIdx = emergencyList.findIndex((ec) => ec.priority === 'secondary');
      const chosen =
        secondaryIdx >= 0 ? emergencyPool[secondaryIdx] : emergencyPool[1] ?? emergencyPool[0];
      return {
        matches: chosen ? [chosen] : [],
        permissionStatus: 'granted',
      };
    }

    return {
      matches: emergencyPool.slice(0, 5),
      permissionStatus: 'granted',
    };
  }

  const deviceResult = await loadAllDeviceContactsWithPhones();
  const combinedPool: ContactMatch[] = [];
  const seenPhones = new Set<string>();

  for (const item of [...emergencyPool, ...deviceResult.contacts]) {
    const key = `${normalizeSearchText(item.name)}::${item.phoneNumber}`;
    if (seenPhones.has(key)) continue;
    seenPhones.add(key);
    combinedPool.push(item);
  }

  // If device permission was denied/unavailable and no emergency contacts matched, surface the permission error
  const scored = combinedPool
    .map((contact) => ({ contact, score: matchScore(contact, queryTerms) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return {
      matches: [],
      permissionStatus: deviceResult.permissionStatus,
      permissionMessage:
        deviceResult.permissionStatus !== 'granted'
          ? deviceResult.permissionMessage
          : undefined,
    };
  }

  // If there is a unique exact name match (score >= 95) and no other tie at >= 95, return just that exact match.
  const exactHits = scored.filter((item) => item.score >= 95);
  if (exactHits.length === 1) {
    return {
      matches: [exactHits[0].contact],
      permissionStatus: deviceResult.permissionStatus,
    };
  }

  return {
    matches: scored.slice(0, 5).map((entry) => entry.contact),
    permissionStatus: deviceResult.permissionStatus,
  };
}

/**
 * Places a direct voice-confirmed call using Android ACTION_CALL (when available)
 * and records the last dialed contact only when the call actually initiates.
 */
export async function placeVoiceCallForContact(
  contactName: string,
  phoneNumber: string
): Promise<{ ok: boolean; message: string }> {
  const sanitized = sanitizeDialablePhone(phoneNumber);
  if (!sanitized) {
    return {
      ok: false,
      message: `No valid phone number found for ${contactName}.`,
    };
  }

  const directOutcome = await initiateDirectPhoneCall(contactName, sanitized);
  if (directOutcome.ok) {
    await saveLastDialedContact({
      name: contactName,
      phoneNumber: sanitized,
      dialedAt: new Date().toISOString(),
    });
    return {
      ok: true,
      message: directOutcome.message,
    };
  }

  return {
    ok: false,
    message: directOutcome.message,
  };
}

export async function openNativeDialerForContact(
  contactName: string,
  phoneNumber: string
): Promise<{ ok: boolean; message: string }> {
  return placeVoiceCallForContact(contactName, phoneNumber);
}

export async function getLastDialedContactRecord(): Promise<LastDialedContact | null> {
  return loadLastDialedContact();
}
