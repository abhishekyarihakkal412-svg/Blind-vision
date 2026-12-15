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

const VISION_REQUEST_TIMEOUT_MS = 25000;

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

  const formData = new FormData();
  const fileName =
    image.fileName ||
    `vision_${Date.now()}.${image.mimeType?.includes('png') ? 'png' : 'jpg'}`;
  const mimeType = image.mimeType || 'image/jpeg';

  if (image.base64) {
    formData.append('image_base64', image.base64);
  }
  formData.append('focus_mode', focusMode);
  formData.append('language', language);
  formData.append('file_name', fileName);
  formData.append('mime_type', mimeType);

  if (Platform.OS === 'web') {
    if (!image.base64) {
      const blobRes = await fetch(image.uri);
      const blob = await blobRes.blob();
      formData.append('image', blob, fileName);
    }
  } else {
    formData.append('image', {
      uri: image.uri,
      name: fileName,
      type: mimeType,
    } as unknown as Blob);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), VISION_REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/api/vision/analyze`, {
      method: 'POST',
      headers: buildAuthHeaders(accessToken),
      body: formData,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        'Vision analysis timed out. Please check your connection to the backend server and tap Retry.'
      );
    }
    throw new Error(
      `Unable to reach VisionMate backend at ${apiBaseUrl}. Ensure the FastAPI server is running on the same network and tap Retry.`
    );
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const errorText = await parseErrorResponse(
      response,
      `Vision analysis request failed (${response.status}).`
    );
    throw new Error(errorText);
  }

  const data = (await response.json()) as BackendVisionResponse;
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

