import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import type { CameraType } from 'expo-camera/build/Camera.types';
import * as ImagePicker from 'expo-image-picker';
import {
  analyzeVisionImage,
  compressVisionImage,
  recordConversationTurn,
  speakText,
  stopSpeech,
} from '@/services';
import {
  SelectedVisionImage,
  VisionAnalysisResult,
  VisionFocusMode,
} from '@/types';
import { useAccessibility } from './AccessibilityContext';
import { useAuth } from './AuthContext';

/**
 * Manages on-demand camera permissions, camera capture, gallery image picking,
 * backend vision analysis, and spoken description playback.
 */
export function useVisionAssistant() {
  const { settings, announce, triggerHaptic } = useAccessibility();
  const { session } = useAuth();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const cameraRef = useRef<CameraView | null>(null);
  const captureInFlightRef = useRef(false);
  const analysisInFlightRef = useRef(false);
  const compressedImageRef = useRef<{ sourceUri: string; image: SelectedVisionImage } | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [facing, setFacing] = useState<CameraType>('back');
  const [selectedImage, setSelectedImage] =
    useState<SelectedVisionImage | null>(null);
  const [focusMode, setFocusMode] = useState<VisionFocusMode>('general');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [uploadStage, setUploadStage] = useState<'idle' | 'compressing' | 'uploading'>('idle');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [analysisResult, setAnalysisResult] =
    useState<VisionAnalysisResult | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [cameraPermissionBlocked, setCameraPermissionBlocked] = useState(false);

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  const stopAudio = useCallback(() => {
    stopSpeech();
    setIsSpeaking(false);
  }, []);

  const readResultAloud = useCallback(
    (result: VisionAnalysisResult, announceComplete = false) => {
      const textParts: string[] = [];
      if (announceComplete) {
        textParts.push('Analysis complete.');
      }
      textParts.push(result.description);
      if (result.detectedText) {
        textParts.push(`Detected text: ${result.detectedText}`);
      }
      textParts.push(result.uncertaintyNote);
      const fullSpoken = textParts.join(' ');

      if (!settings.voiceFeedbackEnabled) {
        announce(fullSpoken, { speak: false });
        return;
      }

      setIsSpeaking(true);
      speakText(fullSpoken, {
        language: result.language,
        rate: settings.speechRate,
        volume: settings.speechVolume ?? 1,
        interrupt: true,
        onDone: () => setIsSpeaking(false),
        onError: () => setIsSpeaking(false),
      });
    },
    [announce, settings.speechRate, settings.speechVolume, settings.voiceFeedbackEnabled]
  );

  const runAnalysis = useCallback(
    async (
      image: SelectedVisionImage,
      mode: VisionFocusMode,
      silentSpeak = false,
      skipPreSpeech = false
    ): Promise<VisionAnalysisResult | null> => {
      if (analysisInFlightRef.current) return null;
      analysisInFlightRef.current = true;
      setIsAnalyzing(true);
      setErrorMessage('');
      stopAudio();

      try {
        const tTotalStart = Date.now();
        let uploadImage: SelectedVisionImage;
        let compressionMs = 0;
        if (compressedImageRef.current?.sourceUri === image.uri) {
          uploadImage = compressedImageRef.current.image;
        } else {
          setUploadStage('compressing');
          if (!silentSpeak && !skipPreSpeech) {
            announce('Compressing image for upload, please wait...');
          }
          const tCompStart = Date.now();
          uploadImage = await compressVisionImage(image);
          compressionMs = Date.now() - tCompStart;
          compressedImageRef.current = { sourceUri: image.uri, image: uploadImage };
        }

        setUploadStage('uploading');
        if (!silentSpeak && !skipPreSpeech) {
          announce('Uploading and analyzing image, please wait...');
        }

        const tUploadStart = Date.now();
        const result = await analyzeVisionImage(
          uploadImage,
          mode,
          settings.language,
          session?.accessToken
        );
        const uploadAndBackendMs = Date.now() - tUploadStart;
        const totalMs = Date.now() - tTotalStart;
        if (__DEV__) {
          console.log(
            `[VisionMate] Vision timing: compression=${compressionMs}ms upload+backend=${uploadAndBackendMs}ms total=${totalMs}ms`
          );
        }
        setAnalysisResult(result);
        triggerHaptic('success');
        recordConversationTurn({
          source: 'vision',
          title: `AI Vision (${mode})`,
          userText: `Analyzed ${image.source} image (${mode})`,
          assistantText: result.description,
          language: result.language,
        }).catch(() => { });
        if (!silentSpeak) {
          readResultAloud(result, true);
        }
        return result;
      } catch (err) {
        triggerHaptic('error');
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to analyze this image right now.';
        setErrorMessage(message);
        if (!silentSpeak) {
          announce(message);
        }
        return null;
      } finally {
        analysisInFlightRef.current = false;
        setUploadStage('idle');
        setIsAnalyzing(false);
      }
    },
    [
      announce,
      readResultAloud,
      session?.accessToken,
      settings.language,
      stopAudio,
      triggerHaptic,
    ]
  );

  const openCameraInternal = useCallback(
    async (
      silentAnnounce: boolean
    ): Promise<{ opened: boolean; message: string }> => {
      setErrorMessage('');
      setCameraPermissionBlocked(false);
      stopAudio();

      if (Platform.OS === 'web') {
        const available = await CameraView.isAvailableAsync().catch(() => false);
        if (!available) {
          const msg =
            'No camera was detected in this browser. Please use Upload Image from Device instead.';
          setErrorMessage(msg);
          if (!silentAnnounce) announce(msg);
          return { opened: false, message: msg };
        }
      }

      const currentGranted = cameraPermission?.granted;
      if (!currentGranted) {
        const perm = await requestCameraPermission();
        if (!perm.granted) {
          const blocked = perm.canAskAgain === false;
          setCameraPermissionBlocked(blocked);
          const msg = blocked
            ? 'Camera permission is permanently denied. Please enable Camera access in device or browser settings, or upload an image from your device.'
            : 'Camera permission was denied. Allow camera access to take a photo, or upload an image from your device.';
          setErrorMessage(msg);
          triggerHaptic('error');
          if (!silentAnnounce) announce(msg);
          return { opened: false, message: msg };
        }
      }

      setIsCameraReady(false);
      setIsCameraOpen(true);
      const readyMsg = 'AI Vision is ready. You can describe an image.';
      if (!silentAnnounce) {
        announce('Camera opened. Aim toward the subject and tap Capture Photo.');
      }
      return { opened: true, message: readyMsg };
    },
    [
      announce,
      cameraPermission?.granted,
      requestCameraPermission,
      stopAudio,
      triggerHaptic,
    ]
  );

  const openCamera = useCallback(async () => {
    await openCameraInternal(false);
  }, [openCameraInternal]);

  const openCameraForVoice = useCallback(async () => {
    return openCameraInternal(true);
  }, [openCameraInternal]);

  const closeCamera = useCallback(() => {
    setIsCameraOpen(false);
    setIsCameraReady(false);
  }, []);

  const toggleFacing = useCallback(() => {
    triggerHaptic('light');
    setFacing((prev) => {
      const next = prev === 'back' ? 'front' : 'back';
      announce(`Switched to ${next} camera.`, { speak: false });
      return next;
    });
  }, [announce, triggerHaptic]);

  const capturePhotoInternal = useCallback(
    async (
      modeOverride?: VisionFocusMode,
      silentSpeak = false
    ): Promise<VisionAnalysisResult | null> => {
      if (!cameraRef.current || captureInFlightRef.current || isAnalyzing) {
        return null;
      }
      captureInFlightRef.current = true;
      setErrorMessage('');

      try {
        const photo = await cameraRef.current.takePictureAsync({
          quality: 0.55,
          base64: true,
        });

        if (!photo?.uri) {
          throw new Error('Could not capture photo. Please try again.');
        }

        const image: SelectedVisionImage = {
          uri: photo.uri,
          width: photo.width,
          height: photo.height,
          mimeType: 'image/jpeg',
          fileName: `camera_${Date.now()}.jpg`,
          base64: photo.base64,
          source: 'camera',
        };

        const activeMode = modeOverride ?? focusMode;
        if (modeOverride) {
          setFocusMode(modeOverride);
        }
        setIsCameraOpen(false);
        setIsCameraReady(false);
        setSelectedImage(image);
        triggerHaptic('medium');
        announce('Image captured. Analysing now.', {
          speak: !silentSpeak,
        });
        return await runAnalysis(image, activeMode, silentSpeak, true);
      } catch (err) {
        triggerHaptic('error');
        const message =
          err instanceof Error ? err.message : 'Failed to capture photo.';
        setErrorMessage(message);
        announce(message);
        return null;
      } finally {
        captureInFlightRef.current = false;
      }
    },
    [announce, focusMode, isAnalyzing, runAnalysis, triggerHaptic]
  );

  const capturePhoto = useCallback(async () => {
    await capturePhotoInternal(undefined, false);
  }, [capturePhotoInternal]);

  const capturePhotoForVoice = useCallback(
    async (modeOverride?: VisionFocusMode) => {
      return capturePhotoInternal(modeOverride, true);
    },
    [capturePhotoInternal]
  );

  const pickImage = useCallback(async () => {
    setErrorMessage('');
    stopAudio();

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.75,
        base64: true,
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const asset = result.assets[0];
      const image: SelectedVisionImage = {
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
        mimeType: asset.mimeType ?? 'image/jpeg',
        fileName: asset.fileName ?? `upload_${Date.now()}.jpg`,
        base64: asset.base64 ?? undefined,
        source: 'gallery',
      };

      setSelectedImage(image);
      triggerHaptic('medium');
      await runAnalysis(image, focusMode);
    } catch (err) {
      triggerHaptic('error');
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to select an image from your device.';
      setErrorMessage(message);
      announce(message);
    }
  }, [announce, focusMode, runAnalysis, stopAudio, triggerHaptic]);

  const reanalyzeWithMode = useCallback(
    async (
      nextMode: VisionFocusMode,
      silentSpeak = false
    ): Promise<VisionAnalysisResult | null> => {
      setFocusMode(nextMode);
      if (selectedImage) {
        return runAnalysis(selectedImage, nextMode, silentSpeak);
      }
      return null;
    },
    [runAnalysis, selectedImage]
  );

  const clearSelection = useCallback(() => {
    stopAudio();
    compressedImageRef.current = null;
    setSelectedImage(null);
    setAnalysisResult(null);
    setErrorMessage('');
    announce('Selected image cleared.', { speak: false });
  }, [announce, stopAudio]);

  const openDeviceSettings = useCallback(() => {
    if (Platform.OS !== 'web') {
      Linking.openSettings().catch(() => { });
    }
  }, []);

  return {
    cameraRef,
    isCameraOpen,
    isCameraReady,
    setIsCameraReady,
    facing,
    selectedImage,
    focusMode,
    setFocusMode,
    isAnalyzing,
    uploadStage,
    isSpeaking,
    analysisResult,
    errorMessage,
    cameraPermissionBlocked,
    openCamera,
    openCameraForVoice,
    closeCamera,
    toggleFacing,
    capturePhoto,
    capturePhotoForVoice,
    pickImage,
    reanalyzeWithMode,
    readResultAloud,
    stopAudio,
    clearSelection,
    openDeviceSettings,
  };
}

