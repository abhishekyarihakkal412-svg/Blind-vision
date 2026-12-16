import { Platform } from 'react-native';
import {
  SelectedVisionImage,
  SupportedLanguage,
  VisionAnalysisResult,
  VisionConfidence,
  VisionFocusMode,
} from '@/types';
import {
  buildAuthHeaders,
  getApiBaseUrl,
  parseErrorResponse,
} from './apiClient';

export interface VisionFocusOption {
  id: VisionFocusMode;
  label: string;
  description: string;
}

export const VISION_FOCUS_OPTIONS: VisionFocusOption[] = [
  {
    id: 'general',
    label: 'Scene Overview',
    description: 'Describe objects, layout, and notable details in the image.',
  },
  {
    id: 'read-text',
    label: 'Read Text & Labels',
    description: 'Focus on visible printed text, signs, or packaging labels.',
  },
  {
    id: 'identify-object',
    label: 'Identify Item',
    description: 'Describe the main item in front of the camera clearly.',
  },
];

interface BackendVisionResponse {
  description?: string;
  detected_text?: string;
  detectedText?: string;
  confidence?: VisionConfidence;
  uncertainty_note?: string;
  uncertaintyNote?: string;
  used_ai?: boolean;
}

function getLocalizedUncertaintyNote(
  language: SupportedLanguage,
  isPreview: boolean
): string {
  if (language === 'kn') {
    return isPreview
      ? 'ಪೂರ್ವವೀಕ್ಷಣೆ ಮೋಡ್: ನೇರ Gemini ದೃಷ್ಟಿ ವಿಶ್ಲೇಷಣೆಗಾಗಿ ಹಂತ 6 FastAPI ಬ್ಯಾಕೆಂಡ್ ಸಂಪರ್ಕ ಅಗತ್ಯವಿದೆ. ಪ್ರಮುಖ ವಿವರಗಳನ್ನು ಯಾವಾಗಲೂ ಪರಿಶೀಲಿಸಿ.'
      : 'AI ವಿವರಣೆಗಳು ತಪ್ಪಾಗಬಹುದು. ಔಷಧಿ ಲೇಬಲ್‌ಗಳು, ಮುಕ್ತಾಯ ದಿನಾಂಕ ಅಥವಾ ಹಣದಂತಹ ಪ್ರಮುಖ ವಿವರಗಳನ್ನು ದಯವಿಟ್ಟು ಪರಿಶೀಲಿಸಿ.';
  }
  if (language === 'hi') {
    return isPreview
      ? 'प्रीव्यू मोड: लाइव Gemini विज़न विश्लेषण के लिए चरण 6 FastAPI बैकएंड कनेक्शन आवश्यक है। महत्वपूर्ण विवरण हमेशा सत्यापित करें।'
      : 'AI विवरण अनिश्चित हो सकते हैं। कृपया दवा के लेबल, समाप्ति तिथि या मुद्रा जैसे महत्वपूर्ण विवरणों की पुष्टि करें।';
  }
  return isPreview
    ? 'Preview mode: Live Gemini vision-language analysis connects via the Phase 6 FastAPI backend (POST /api/vision/analyze). Always verify critical details such as medication labels, expiry dates, or currency.'
    : 'AI descriptions may be uncertain or miss small details due to lighting or blur. Always verify critical information such as medication labels, expiry dates, or currency.';
}

const VISION_REQUEST_TIMEOUT_MS = 60000;

function formatVisionHttpError(
  status: number,
  endpoint: string,
  detail: string
): string {
  switch (status) {
    case 401:
      return 'Authentication required or expired (HTTP 401). Please sign in again or continue as Guest.';
    case 403:
      return 'Access denied by server (HTTP 403). Please check your account permissions.';
    case 404:
      return `Vision endpoint not found (HTTP 404) at ${endpoint}.`;
    case 413:
      return 'Captured image exceeds the 10 MB upload limit (HTTP 413). Please try again.';
    case 422:
      return `Invalid image upload request (HTTP 422). ${detail}`;
    case 500:
    case 502:
    case 503:
      return `Vision backend error (HTTP ${status}). ${detail}`;
    default:
      return `Vision analysis failed (HTTP ${status}). ${detail}`;
  }
}

async function postVisionFormData(
  endpoint: string,
  formData: FormData,
  accessToken?: string
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), VISION_REQUEST_TIMEOUT_MS);

  try {
    if (__DEV__) {
      console.log(`[VisionMate] POST ${endpoint}`);
    }
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: buildAuthHeaders(accessToken),
      body: formData,
      signal: controller.signal,
    });
    if (__DEV__) {
      console.log(`[VisionMate] Vision HTTP status: ${response.status}`);
    }
    return response;
  } catch (err) {
    if (__DEV__) {
      console.warn(
        `[VisionMate] Vision network exception for ${endpoint}:`,
        err instanceof Error ? `${err.name}: ${err.message}` : String(err)
      );
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        'Vision analysis timed out after 60 seconds. The server may be waking up—please tap Retry.'
      );
    }
    const reason = err instanceof Error && err.message ? err.message : 'Network error';
    throw new Error(
      `Network error reaching ${endpoint} (${reason}). Check your internet connection and tap Retry.`
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Sends a captured or uploaded image to the VisionMate FastAPI backend
 * (`POST /api/vision/analyze`) using multipart/form-data and returns the
 * live Gemini Vision description. Never returns a fake preview description.
 */
export async function analyzeVisionImage(
  image: SelectedVisionImage,
  focusMode: VisionFocusMode,
  language: SupportedLanguage,
  accessToken?: string
): Promise<VisionAnalysisResult> {
  const apiBaseUrl = getApiBaseUrl();
  if (!apiBaseUrl) {
    throw new Error(
      'Backend server URL is not configured. Set EXPO_PUBLIC_API_URL in mobile/.env to your FastAPI server address and try again.'
    );
  }

  const endpoint = `${apiBaseUrl}/api/vision/analyze`;
  const fileName =
    image.fileName ||
    `vision_${Date.now()}.${image.mimeType?.includes('png') ? 'png' : 'jpg'}`;
  const mimeType = image.mimeType || 'image/jpeg';

  const buildPayload = (useBase64Fallback: boolean): FormData => {
    const formData = new FormData();
    formData.append('focus_mode', focusMode);
    formData.append('language', language);
    formData.append('file_name', fileName);
    formData.append('mime_type', mimeType);

    if (useBase64Fallback && image.base64) {
      formData.append('image_base64', image.base64);
      return formData;
    }

    if (Platform.OS === 'web') {
      if (image.base64) {
        formData.append('image_base64', image.base64);
      }
      return formData;
    }

    if (image.uri) {
      const normalizedUri =
        Platform.OS === 'android' &&
        !image.uri.startsWith('file://') &&
        !image.uri.startsWith('content://') &&
        !image.uri.startsWith('http')
          ? `file://${image.uri}`
          : image.uri;
      formData.append('image', {
        uri: normalizedUri,
        name: fileName,
        type: mimeType,
      } as unknown as Blob);
    } else if (image.base64) {
      formData.append('image_base64', image.base64);
    }
    return formData;
  };

  let primaryForm = buildPayload(false);
  if (Platform.OS === 'web' && !image.base64 && image.uri) {
    const blobRes = await fetch(image.uri);
    const blob = await blobRes.blob();
    primaryForm.append('image', blob, fileName);
  }

  let response: Response;
  try {
    response = await postVisionFormData(endpoint, primaryForm, accessToken);
  } catch (primaryErr) {
    // On Android, if streaming the file URI fails locally, retry once with base64 form field
    if (
      Platform.OS !== 'web' &&
      image.base64 &&
      !(primaryErr instanceof Error && primaryErr.message.includes('timed out'))
    ) {
      response = await postVisionFormData(endpoint, buildPayload(true), accessToken);
    } else {
      throw primaryErr;
    }
  }

  if (!response.ok) {
    const detail = await parseErrorResponse(
      response,
      `Request failed (${response.status}).`
    );
    if (__DEV__) {
      console.warn(`[VisionMate] Vision HTTP ${response.status} body: ${detail}`);
    }
    throw new Error(formatVisionHttpError(response.status, endpoint, detail));
  }

  const data = (await response.json()) as BackendVisionResponse;
  if (__DEV__) {
    console.log(
      `[VisionMate] Vision response used_ai=${String(data.used_ai)} confidence=${String(data.confidence)}`
    );
  }
  if (!data.description) {
    throw new Error('Backend returned an empty image description.');
  }
  if (data.used_ai === false) {
    throw new Error(data.description);
  }

  return {
    id: `vision_${Date.now()}`,
    description: data.description,
    detectedText: data.detectedText ?? data.detected_text,
    confidence: data.confidence ?? 'moderate',
    uncertaintyNote:
      data.uncertaintyNote ??
      data.uncertainty_note ??
      getLocalizedUncertaintyNote(language, false),
    isPreviewMode: false,
    language,
    analyzedAt: new Date().toISOString(),
    focusMode,
  };
}

