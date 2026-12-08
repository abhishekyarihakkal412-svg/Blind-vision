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

function buildPreviewDescription(
  image: SelectedVisionImage,
  focusMode: VisionFocusMode,
  language: SupportedLanguage
): string {
  const sourceLabel =
    image.source === 'camera' ? 'camera capture' : 'uploaded image';
  const dimensionInfo =
    image.width && image.height ? ` (${image.width} × ${image.height} px)` : '';
  const focusLabel =
    VISION_FOCUS_OPTIONS.find((item) => item.id === focusMode)?.label ??
    'Scene Overview';

  if (language === 'kn') {
    return `${sourceLabel}${dimensionInfo} ಆಯ್ಕೆಯಾಗಿದೆ. "${focusLabel}" ವಿಶ್ಲೇಷಣೆಗಾಗಿ ಚಿತ್ರ ಸಿದ್ಧವಾಗಿದೆ. ನೇರ Gemini ದೃಷ್ಟಿ ವಿವರಣೆಗಳು ಹಂತ 6 FastAPI ಸರ್ವರ್ ಸಂಪರ್ಕದ ನಂತರ ಸಕ್ರಿಯಗೊಳ್ಳುತ್ತವೆ.`;
  }
  if (language === 'hi') {
    return `${sourceLabel}${dimensionInfo} प्राप्त हुई है। "${focusLabel}" विश्लेषण के लिए छवि तैयार है। लाइव Gemini विज़न विवरण चरण 6 में FastAPI बैकएंड जुड़ने पर सक्रिय होंगे।`;
  }

  return `Image received from ${sourceLabel}${dimensionInfo} and prepared for "${focusLabel}" analysis. No backend server URL is configured yet, so live Gemini vision-language analysis is in Phase 3 Preview Mode until Phase 6 connects POST /api/vision/analyze.`;
}

/**
 * Sends a captured or uploaded image to the VisionMate backend (/api/vision/analyze).
 * When EXPO_PUBLIC_API_URL is not yet configured (before Phase 6), returns an
 * honest Phase 3 preview response with explicit uncertainty disclosure.
 */
export async function analyzeVisionImage(
  image: SelectedVisionImage,
  focusMode: VisionFocusMode,
  language: SupportedLanguage,
  accessToken?: string
): Promise<VisionAnalysisResult> {
  const apiBaseUrl = getApiBaseUrl();

  if (apiBaseUrl) {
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

    const response = await fetch(`${apiBaseUrl}/api/vision/analyze`, {
      method: 'POST',
      headers: buildAuthHeaders(accessToken),
      body: formData,
    });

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

    const usedAi = data.used_ai ?? true;
    return {
      id: `vision_${Date.now()}`,
      description: data.description,
      detectedText: data.detectedText ?? data.detected_text,
      confidence: usedAi ? (data.confidence ?? 'moderate') : 'preview',
      uncertaintyNote:
        data.uncertaintyNote ??
        data.uncertainty_note ??
        getLocalizedUncertaintyNote(language, !usedAi),
      isPreviewMode: !usedAi,
      language,
      analyzedAt: new Date().toISOString(),
      focusMode,
    };
  }

  return {
    id: `vision_preview_${Date.now()}`,
    description: buildPreviewDescription(image, focusMode, language),
    confidence: 'preview',
    uncertaintyNote: getLocalizedUncertaintyNote(language, true),
    isPreviewMode: true,
    language,
    analyzedAt: new Date().toISOString(),
    focusMode,
  };
}

