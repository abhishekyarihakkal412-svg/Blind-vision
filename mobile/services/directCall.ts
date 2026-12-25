import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

export type CallPhonePermissionStatus =
  | 'granted'
  | 'denied'
  | 'blocked'
  | 'unavailable';

export interface DirectCallResult {
  ok: boolean;
  method: 'action_call' | 'unavailable';
  permissionStatus: CallPhonePermissionStatus;
  message: string;
}

interface NativeDirectCallModule {
  isSupported?: () => Promise<boolean>;
  hasCallPermission?: () => Promise<boolean>;
  placeDirectCall?: (phoneNumber: string) => Promise<{ ok: boolean; method: string }>;
}

function getNativeDirectCall(): NativeDirectCallModule | null {
  if (Platform.OS !== 'android') return null;
  const mod = NativeModules.DirectCall as NativeDirectCallModule | undefined;
  return mod && typeof mod.placeDirectCall === 'function' ? mod : null;
}

function sanitizePhone(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/[^\d]/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : digits;
}

export function isDirectCallModuleAvailable(): boolean {
  return Boolean(getNativeDirectCall());
}

export async function requestCallPhonePermission(): Promise<{
  granted: boolean;
  status: CallPhonePermissionStatus;
  message: string;
}> {
  if (Platform.OS !== 'android') {
    return {
      granted: false,
      status: 'unavailable',
      message: 'Direct phone calling is only supported on Android devices.',
    };
  }

  try {
    const perm = PermissionsAndroid.PERMISSIONS.CALL_PHONE;
    const alreadyGranted = await PermissionsAndroid.check(perm);
    if (alreadyGranted) {
      return {
        granted: true,
        status: 'granted',
        message: 'Phone calling permission is granted.',
      };
    }

    const result = await PermissionsAndroid.request(perm, {
      title: 'Allow VisionMate to Place Phone Calls',
      message:
        'VisionMate needs Phone permission to place voice-confirmed calls directly for you without needing to tap the dialer.',
      buttonPositive: 'Allow',
      buttonNegative: 'Deny',
    });

    if (result === PermissionsAndroid.RESULTS.GRANTED) {
      return {
        granted: true,
        status: 'granted',
        message: 'Phone calling permission granted.',
      };
    }

    if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
      return {
        granted: false,
        status: 'blocked',
        message:
          'Phone calling permission is blocked. Enable Phone permission for VisionMate in Android Settings to place calls by voice.',
      };
    }

    return {
      granted: false,
      status: 'denied',
      message:
        'Phone calling permission was denied. VisionMate cannot place the call without Phone permission.',
    };
  } catch {
    return {
      granted: false,
      status: 'unavailable',
      message: 'Unable to verify Phone calling permission on this device.',
    };
  }
}

/**
 * Initiates an immediate native Android phone call using ACTION_CALL
 * after verifying runtime CALL_PHONE permission.
 */
export async function initiateDirectPhoneCall(
  contactName: string,
  phoneNumber: string
): Promise<DirectCallResult> {
  const sanitized = sanitizePhone(phoneNumber);
  if (!sanitized) {
    return {
      ok: false,
      method: 'unavailable',
      permissionStatus: 'unavailable',
      message: `No valid phone number found for ${contactName}.`,
    };
  }

  const nativeMod = getNativeDirectCall();
  if (!nativeMod || typeof nativeMod.placeDirectCall !== 'function') {
    return {
      ok: false,
      method: 'unavailable',
      permissionStatus: 'unavailable',
      message:
        Platform.OS === 'android'
          ? `Direct voice calling is unavailable in this runtime. Build VisionMate with the native Android calling module to call ${contactName} automatically.`
          : `Direct phone calling is not supported on ${Platform.OS}. Use VisionMate on an Android device.`,
    };
  }

  const perm = await requestCallPhonePermission();
  if (!perm.granted) {
    return {
      ok: false,
      method: 'unavailable',
      permissionStatus: perm.status,
      message: perm.message,
    };
  }

  try {
    await nativeMod.placeDirectCall(sanitized);
    return {
      ok: true,
      method: 'action_call',
      permissionStatus: 'granted',
      message: `Calling ${contactName}.`,
    };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'PERMISSION_DENIED') {
      return {
        ok: false,
        method: 'unavailable',
        permissionStatus: 'denied',
        message:
          'Phone calling permission was revoked or denied. Please enable Phone permission in Android Settings.',
      };
    }
    if (code === 'TELEPHONY_UNAVAILABLE') {
      return {
        ok: false,
        method: 'unavailable',
        permissionStatus: 'granted',
        message: 'No phone calling application is available on this device.',
      };
    }
    return {
      ok: false,
      method: 'unavailable',
      permissionStatus: 'granted',
      message: `Unable to place the call to ${contactName}.`,
    };
  }
}
