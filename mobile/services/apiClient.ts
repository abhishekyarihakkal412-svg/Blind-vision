/**
 * Shared HTTP client utilities for communicating with the VisionMate FastAPI backend.
 */

export function getApiBaseUrl(): string | null {
  const url = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!url) return null;
  return url.replace(/\/+$/, '');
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

