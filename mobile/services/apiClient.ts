/**
 * Shared HTTP client utilities for communicating with the VisionMate FastAPI backend.
 */
import Constants from 'expo-constants';

let hasLoggedBaseUrl = false;

export function getApiBaseUrl(): string | null {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (envUrl) {
    const resolved = envUrl.replace(/\/+$/, '');
    if (__DEV__ && !hasLoggedBaseUrl) {
      hasLoggedBaseUrl = true;
      console.log(`[VisionMate] Backend base URL (EXPO_PUBLIC_API_URL): ${resolved}`);
    }
    return resolved;
  }

  const manifest2Extra = (
    Constants.manifest2 as { extra?: { expoClient?: { extra?: { apiUrl?: unknown } } } } | null
  )?.extra?.expoClient?.extra?.apiUrl;
  const extraUrl =
    (Constants.expoConfig?.extra as { apiUrl?: unknown } | undefined)?.apiUrl ??
    manifest2Extra;

  if (typeof extraUrl === 'string' && extraUrl.trim()) {
    const resolved = extraUrl.trim().replace(/\/+$/, '');
    if (__DEV__ && !hasLoggedBaseUrl) {
      hasLoggedBaseUrl = true;
      console.log(`[VisionMate] Backend base URL (app.json extra.apiUrl): ${resolved}`);
    }
    return resolved;
  }

  if (__DEV__ && !hasLoggedBaseUrl) {
    hasLoggedBaseUrl = true;
    console.warn('[VisionMate] Backend base URL is not configured.');
  }
  return null;
}

export function isRemoteToken(accessToken?: string | null): boolean {
  if (!accessToken) return false;
  return (
    !accessToken.startsWith('phase1_') &&
    !accessToken.startsWith('local_')
  );
}

export function buildAuthHeaders(accessToken?: string | null): Record<string, string> {
  if (!isRemoteToken(accessToken)) return {};
  return { Authorization: `Bearer ${accessToken}` };
}

export async function parseErrorResponse(
  response: Response,
  fallbackMessage: string
): Promise<string> {
  try {
    const data = (await response.json()) as { detail?: unknown; message?: string };
    if (typeof data.detail === 'string' && data.detail.trim()) {
      return data.detail;
    }
    if (Array.isArray(data.detail) && data.detail.length > 0) {
      const first = data.detail[0] as { msg?: string };
      if (first?.msg) return first.msg;
    }
    if (data.message) return data.message;
  } catch {
    const raw = await response.text().catch(() => '');
    if (raw.trim()) return raw;
  }
  return fallbackMessage;
}

