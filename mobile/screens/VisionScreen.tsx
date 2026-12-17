import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CameraView } from 'expo-camera';
import { router } from 'expo-router';
import { MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/constants';
import { useAccessibility, useVisionAssistant, useVoiceCommands } from '@/hooks';
import {
  VISION_FOCUS_OPTIONS,
  safeGoBack,
  subscribeVolumeShortcuts,
  syncVolumeShortcutConfig,
} from '@/services';
import {
  AccessibleButton,
  AccessibleScreen,
  AccessibleText,
  SafetyNoticeBanner,
} from '@/components';
import { VisionConfidence } from '@/types';

function getConfidenceLabel(confidence: VisionConfidence): string {
  switch (confidence) {
    case 'high':
      return 'High Confidence';
    case 'moderate':
      return 'Moderate Confidence';
    case 'low':
      return 'Low Confidence — Verify Carefully';
    case 'preview':
      return 'Uncertain — Verify Carefully';
  }
}

/**
 * Phase 3 AI Vision Screen.
 * Supports on-demand camera capture (expo-camera), device image upload
 * (expo-image-picker), backend vision analysis (/api/vision/analyze),
 * spoken descriptions (expo-speech), and explicit uncertainty & mobility notices.
 */
export function VisionScreen() {
  const { palette, settings, announce, scaleFont, triggerHaptic } = useAccessibility();
  const { registerScreenActions } = useVoiceCommands();
  const {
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
  } = useVisionAssistant();

  const visionRef = useRef({
    isCameraOpen,
    isCameraReady,
    facing,
    selectedImage,
    focusMode,
    analysisResult,
    errorMessage,
    setFocusMode,
    openCameraForVoice,
    capturePhoto,
    capturePhotoForVoice,
    toggleFacing,
    closeCamera,
    reanalyzeWithMode,
    language: settings.language,
  });
  visionRef.current = {
    isCameraOpen,
    isCameraReady,
    facing,
    selectedImage,
    focusMode,
    analysisResult,
    errorMessage,
    setFocusMode,
    openCameraForVoice,
    capturePhoto,
    capturePhotoForVoice,
    toggleFacing,
    closeCamera,
    reanalyzeWithMode,
    language: settings.language,
  };

  useEffect(() => {
    announce(
      'AI Vision ready. Tap Start Camera or Upload Image, press Volume Up to capture, or Volume Down to repeat the last description.'
    );
  }, [announce]);

  useEffect(() => {
    syncVolumeShortcutConfig({
      aiVisionActive: true,
      volumeUpCaptureEnabled: settings.volumeUpCaptureEnabled ?? true,
      volumeDownRepeatEnabled: settings.volumeDownRepeatEnabled ?? true,
      doubleVolumeUpOpenEnabled: Boolean(settings.doubleVolumeUpOpenEnabled),
    });
    return () => {
      syncVolumeShortcutConfig({
        aiVisionActive: false,
        volumeUpCaptureEnabled: settings.volumeUpCaptureEnabled ?? true,
        volumeDownRepeatEnabled: settings.volumeDownRepeatEnabled ?? true,
        doubleVolumeUpOpenEnabled: Boolean(settings.doubleVolumeUpOpenEnabled),
      });
    };
  }, [
    settings.doubleVolumeUpOpenEnabled,
    settings.volumeDownRepeatEnabled,
    settings.volumeUpCaptureEnabled,
  ]);

  useEffect(() => {
    const unsubscribe = subscribeVolumeShortcuts({
      onVolumeUpCapture: () => {
        if ((settings.volumeUpCaptureEnabled ?? true) === false) return;
        if (cameraPermissionBlocked) {
          announce('Camera permission is blocked. Please enable camera access in device settings.');
          return;
        }
        if (isAnalyzing) {
          announce('Already analyzing an image, please wait.');
          return;
        }
        if (!visionRef.current.isCameraOpen) {
          announce('Opening camera for capture.');
          void visionRef.current.openCameraForVoice();
          return;
        }
        if (!visionRef.current.isCameraReady) {
          announce('Camera is still starting. Please press Volume Up again in a moment.');
          return;
        }
        announce('Capturing image.', { speak: true, interrupt: true });
        void visionRef.current.capturePhoto();
      },
      onVolumeDownRepeat: () => {
        if ((settings.volumeDownRepeatEnabled ?? true) === false) return;
        const prev = visionRef.current.analysisResult;
        if (!prev) {
          announce('No previous image description available.', { speak: true, interrupt: true });
          return;
        }
        readResultAloud(prev);
      },
    });
    return unsubscribe;
  }, [
    announce,
    cameraPermissionBlocked,
    isAnalyzing,
    readResultAloud,
    settings.volumeDownRepeatEnabled,
    settings.volumeUpCaptureEnabled,
  ]);

  useEffect(() => {
    const captureAndDescribe = async (modeOverride?: 'general' | 'read-text' | 'identify-object') => {
      if (modeOverride) {
        visionRef.current.setFocusMode(modeOverride);
      }
      if (visionRef.current.isCameraOpen) {
        if (!visionRef.current.isCameraReady) {
          return {
            success: false,
            spokenMessage: 'Camera is still starting up. Please wait a second and say Capture photo again.',
          };
        }
        const result = await visionRef.current.capturePhotoForVoice(modeOverride);
        if (!result) {
          return {
            success: false,
            spokenMessage:
              visionRef.current.errorMessage || 'Unable to capture or analyze the photo.',
            errorCode: 'ai_unavailable' as const,
          };
        }
        return {
          success: true,
          spokenMessage: `${result.description}${result.detectedText ? ` Detected text: ${result.detectedText}` : ''} ${result.uncertaintyNote}`,
        };
      }
      if (visionRef.current.selectedImage) {
        const result = await visionRef.current.reanalyzeWithMode(
          modeOverride ?? visionRef.current.focusMode,
          true
        );
        if (!result) {
          return {
            success: false,
            spokenMessage:
              visionRef.current.errorMessage || 'Unable to analyze this image right now.',
            errorCode: 'ai_unavailable' as const,
          };
        }
        return {
          success: true,
          spokenMessage: `${result.description}${result.detectedText ? ` Detected text: ${result.detectedText}` : ''} ${result.uncertaintyNote}`,
        };
      }
      const camRes = await visionRef.current.openCameraForVoice();
      if (!camRes.opened) {
        return {
          success: false,
          spokenMessage: camRes.message,
          errorCode: 'permission_denied' as const,
        };
      }
      return {
        success: true,
        spokenMessage:
          modeOverride === 'read-text'
            ? 'Read text mode is active and camera is open. Hold steady about 1 foot from printed text and say Capture photo.'
            : modeOverride === 'identify-object'
              ? 'Identify item mode is active and camera is open. Hold steady at chest height about 1 to 2 feet away and say Capture photo.'
              : 'Camera is open. Hold steady at chest height and say Capture photo.',
      };
    };

    return registerScreenActions('vision', {
      describeScreen: () =>
        visionRef.current.isCameraOpen
          ? 'You are on AI Vision with the camera active. Hold steady and say: Capture photo, Flip camera, Read text, or Close camera.'
          : visionRef.current.selectedImage
            ? 'You are on AI Vision with an image loaded. Say: Analyze this image, Read text, Read the image description, Start camera, or Go back.'
            : 'You are on AI Vision. Say: Start camera, Read text, Identify object, Analyze this image, or Go back.',
      startCamera: async () => {
        const res = await visionRef.current.openCameraForVoice();
        if (!res.opened) {
          return {
            success: false,
            spokenMessage: res.message,
            errorCode: 'permission_denied',
          };
        }
        const lang = visionRef.current.language;
        return {
          success: true,
          spokenMessage:
            lang === 'kn'
              ? 'AI ವಿಷನ್ ಕ್ಯಾಮೆರಾ ಸಿದ್ಧವಾಗಿದೆ. ಫೋನ್ ಅನ್ನು ಎದೆಯ ಮಟ್ಟದಲ್ಲಿ 1 ರಿಂದ 2 ಅಡಿ ದೂರದಲ್ಲಿ ಸ್ಥಿರವಾಗಿ ಹಿಡಿದು, "ಫೋಟೋ ತೆಗೆಯಿರಿ" ಎಂದು ಹೇಳಿ.'
              : lang === 'hi'
                ? 'AI विज़न कैमरा तैयार है। फ़ोन को सीने के स्तर पर लगभग 1 से 2 फीट दूरी पर स्थिर रखें, और तैयार होने पर "फोटो लो" बोलें।'
                : 'AI Vision camera is open. Hold the phone steady at chest height about 1 to 2 feet away from printed text or objects, then say Capture photo when ready.',
        };
      },
      capturePhoto: async () => captureAndDescribe(),
      flipCamera: async () => {
        if (!visionRef.current.isCameraOpen) {
          return {
            success: false,
            spokenMessage: 'Please open the camera first by saying Start camera.',
          };
        }
        const nextFacing = visionRef.current.facing === 'back' ? 'front' : 'back';
        visionRef.current.toggleFacing();
        return {
          success: true,
          spokenMessage: `Switched to ${nextFacing} camera.`,
        };
      },
      closeCamera: async () => {
        if (!visionRef.current.isCameraOpen) {
          return {
            success: true,
            spokenMessage: 'Camera is already closed.',
          };
        }
        visionRef.current.closeCamera();
        return {
          success: true,
          spokenMessage: 'Camera closed.',
        };
      },
      readTextVision: async () => captureAndDescribe('read-text'),
      identifyObjectVision: async () => captureAndDescribe('identify-object'),
      analyzeImage: async () => captureAndDescribe(),
      readVisionDescription: async () => {
        const res = visionRef.current.analysisResult;
        if (!res) {
          return {
            success: false,
            spokenMessage: 'No image description is available yet. Please capture or select an image first.',
            errorCode: 'missing_image',
          };
        }
        return {
          success: true,
          spokenMessage: `${res.description}${res.detectedText ? ` Detected text: ${res.detectedText}` : ''} ${res.uncertaintyNote}`,
        };
      },
    });
  }, [registerScreenActions]);

  return (
    <AccessibleScreen title="AI Vision">
      {/* Top Bar */}
      <View style={styles.topBar}>
        <AccessibleButton
          label="Back"
          variant="outline"
          icon="arrow-back"
          fullWidth={false}
          onPress={() => {
            stopAudio();
            closeCamera();
            safeGoBack('/dashboard', '/vision');
          }}
          style={styles.compactBtn}
        />

        <AccessibleText variant="heading" style={styles.screenTitle}>
          AI Vision
        </AccessibleText>

        {selectedImage ? (
          <AccessibleButton
            label="Clear"
            variant="ghost"
            icon="trash-outline"
            fullWidth={false}
            onPress={clearSelection}
            accessibilityHint="Clears the selected photo and description from screen memory."
            style={styles.compactBtn}
          />
        ) : (
          <View style={styles.placeholderSpace} />
        )}
      </View>

      {/* Required Mobility Disclaimer */}
      <SafetyNoticeBanner
        title="Mobility & Safety Notice"
        message="VisionMate helps describe photos, text, and objects, but does not provide reliable obstacle detection and must not replace a white cane or mobility training."
        tone="warning"
      />

      {/* Focus Mode Selector */}
      <AccessibleText variant="label" style={styles.sectionLabel}>
        Description Focus
      </AccessibleText>
      <View style={styles.focusList} accessibilityRole="radiogroup">
        {VISION_FOCUS_OPTIONS.map((option) => {
          const isSelected = focusMode === option.id;
          return (
            <Pressable
              key={option.id}
              onPress={() => {
                triggerHaptic('light');
                reanalyzeWithMode(option.id);
              }}
              accessibilityRole="radio"
              accessibilityLabel={`${option.label}. ${option.description}`}
              accessibilityState={{ selected: isSelected, checked: isSelected }}
              style={[
                styles.focusOption,
                {
                  backgroundColor: isSelected
                    ? palette.surfaceElevated
                    : palette.surface,
                  borderColor: isSelected ? palette.primary : palette.border,
                  borderWidth: isSelected || palette.highContrast ? 2 : 1,
                },
              ]}
            >
              <View style={styles.focusText}>
                <AccessibleText variant="subheading" bold={isSelected}>
                  {option.label}
                </AccessibleText>
                <AccessibleText variant="caption" tone="secondary">
                  {option.description}
                </AccessibleText>
              </View>
              <Ionicons
                name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                size={scaleFont(22)}
                color={isSelected ? palette.primary : palette.textMuted}
              />
            </Pressable>
          );
        })}
      </View>

      {/* Live Camera Capture View (rendered only when opened by user) */}
      {isCameraOpen ? (
        <View
          style={[
            styles.cameraCard,
            {
              backgroundColor: palette.surface,
              borderColor: palette.primary,
              borderWidth: palette.highContrast ? 2 : 1.5,
            },
          ]}
        >
          <View style={styles.cameraContainer}>
            <CameraView
              ref={cameraRef}
              style={styles.cameraPreview}
              facing={facing}
              onCameraReady={() => {
                setIsCameraReady(true);
                announce('Camera ready. Hold steady and say Capture photo or tap Capture Photo.', {
                  speak: settings.voiceFeedbackEnabled,
                });
              }}
            />
          </View>

          <View accessibilityLiveRegion="polite">
            <AccessibleText
              variant="caption"
              tone="secondary"
              center
              style={styles.cameraHint}
            >
              {isCameraReady
                ? 'Camera ready. Hold steady and tap Capture Photo.'
                : 'Starting camera preview...'}
            </AccessibleText>
          </View>

          <View style={styles.cameraControls}>
            <AccessibleButton
              label="Capture Photo"
              variant="primary"
              icon="camera"
              disabled={!isCameraReady || isAnalyzing}
              onPress={capturePhoto}
            />
            <View style={styles.cameraSubRow}>
              <AccessibleButton
                label={`Flip (${facing === 'back' ? 'Back' : 'Front'})`}
                variant="secondary"
                icon="camera-reverse-outline"
                onPress={toggleFacing}
                style={styles.halfBtn}
              />
              <AccessibleButton
                label="Close Camera"
                variant="outline"
                icon="close-outline"
                onPress={closeCamera}
                style={styles.halfBtn}
              />
            </View>
          </View>
        </View>
      ) : (
        /* Primary Capture & Upload Buttons */
        <View style={styles.inputActions}>
          <AccessibleButton
            label="Take Photo With Camera"
            variant="primary"
            icon="camera-outline"
            disabled={isAnalyzing}
            onPress={openCamera}
            accessibilityHint="Requests camera access if needed and opens the camera preview."
          />
          <AccessibleButton
            label="Upload Image From Device"
            variant="secondary"
            icon="image-outline"
            disabled={isAnalyzing}
            onPress={pickImage}
            accessibilityHint="Opens your photo library or file picker to choose an image."
          />
        </View>
      )}

      {/* Accessible Permission / Error Banner */}
      {errorMessage ? (
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          style={[
            styles.errorPanel,
            {
              backgroundColor: palette.dangerBackground,
              borderColor: palette.danger,
            },
          ]}
        >
          <View style={styles.errorHeader}>
            <Ionicons
              name="alert-circle"
              size={scaleFont(22)}
              color={palette.danger}
              style={styles.errorIcon}
            />
            <AccessibleText variant="label" tone="danger" bold>
              Vision Notice
            </AccessibleText>
          </View>
          <AccessibleText variant="body" tone="danger" style={styles.errorBody}>
            {errorMessage}
          </AccessibleText>
          {selectedImage && !isAnalyzing ? (
            <AccessibleButton
              label="Retry Analysis"
              variant="outline"
              icon="refresh-outline"
              onPress={() => reanalyzeWithMode(focusMode)}
              accessibilityHint="Retries analyzing the captured image with the backend server."
            />
          ) : null}
          {cameraPermissionBlocked && Platform.OS !== 'web' ? (
            <AccessibleButton
              label="Open Android Settings"
              variant="outline"
              icon="settings-outline"
              onPress={openDeviceSettings}
            />
          ) : null}
        </View>
      ) : null}

      {/* Selected Image Preview */}
      {selectedImage ? (
        <View
          style={[
            styles.previewCard,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              borderWidth: palette.highContrast ? 2 : 1.25,
            },
          ]}
        >
          <AccessibleText variant="caption" tone="accent" bold>
            {selectedImage.source === 'camera'
              ? 'CAPTURED PHOTO'
              : 'UPLOADED IMAGE'}
            {selectedImage.width && selectedImage.height
              ? ` • ${selectedImage.width} × ${selectedImage.height}`
              : ''}
          </AccessibleText>

          <Image
            source={{ uri: selectedImage.uri }}
            resizeMode="contain"
            accessible
            accessibilityLabel={`Selected ${selectedImage.source === 'camera' ? 'camera photo' : 'uploaded image'} for AI Vision analysis.`}
            style={[
              styles.imagePreview,
              { backgroundColor: palette.surfaceElevated },
            ]}
          />
        </View>
      ) : null}

      {/* Analyzing State */}
      {isAnalyzing ? (
        <View
          accessibilityLiveRegion="polite"
          style={[
            styles.loadingCard,
            {
              backgroundColor: palette.surface,
              borderColor: palette.primary,
            },
          ]}
        >
          <ActivityIndicator
            size="large"
            color={palette.primary}
            accessibilityLabel={
              uploadStage === 'compressing'
                ? 'Compressing image before upload'
                : 'Uploading and analyzing image'
            }
          />
          <AccessibleText variant="subheading" center>
            {uploadStage === 'compressing'
              ? 'Compressing image for upload...'
              : 'Uploading and analyzing image...'}
          </AccessibleText>
        </View>
      ) : null}

      {/* Description Result Card */}
      {analysisResult && !isAnalyzing ? (
        <View
          accessibilityLiveRegion="polite"
          style={[
            styles.resultCard,
            {
              backgroundColor: palette.surface,
              borderColor: palette.primary,
              borderWidth: palette.highContrast ? 2 : 1.5,
            },
          ]}
        >
          <View style={styles.resultTopRow}>
            <View
              style={[
                styles.confidencePill,
                {
                  backgroundColor: palette.surfaceElevated,
                  borderColor: palette.border,
                },
              ]}
            >
              <AccessibleText variant="caption" tone="accent" bold>
                {getConfidenceLabel(analysisResult.confidence)}
              </AccessibleText>
            </View>
          </View>

          <AccessibleText variant="heading" style={styles.resultHeading}>
            Image Description
          </AccessibleText>

          <AccessibleText variant="body" style={styles.resultBody}>
            {analysisResult.description}
          </AccessibleText>

          {analysisResult.detectedText ? (
            <View
              style={[
                styles.detectedTextBox,
                {
                  backgroundColor: palette.surfaceElevated,
                  borderColor: palette.border,
                },
              ]}
            >
              <AccessibleText variant="caption" tone="accent" bold>
                VISIBLE TEXT
              </AccessibleText>
              <AccessibleText variant="body" style={styles.detectedTextBody}>
                {analysisResult.detectedText}
              </AccessibleText>
            </View>
          ) : null}

          <View
            style={[
              styles.uncertaintyBox,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.warning,
              },
            ]}
          >
            <Ionicons
              name="information-circle-outline"
              size={scaleFont(20)}
              color={palette.warning}
              style={styles.uncertaintyIcon}
            />
            <AccessibleText
              variant="caption"
              tone="secondary"
              style={styles.flexText}
            >
              {analysisResult.uncertaintyNote}
            </AccessibleText>
          </View>

          <View style={styles.speechActions}>
            {isSpeaking ? (
              <AccessibleButton
                label="Stop Reading Aloud"
                variant="outline"
                icon="stop-circle-outline"
                onPress={stopAudio}
              />
            ) : (
              <AccessibleButton
                label="Read Description Aloud"
                variant="primary"
                icon="volume-high-outline"
                onPress={() => readResultAloud(analysisResult)}
              />
            )}
          </View>
        </View>
      ) : null}
    </AccessibleScreen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
    gap: SPACING.sm,
  },
  compactBtn: {
    minHeight: 48,
    paddingHorizontal: SPACING.md,
  },
  screenTitle: {
    flex: 1,
    textAlign: 'center',
  },
  placeholderSpace: {
    width: 72,
  },
  sectionLabel: {
    marginBottom: SPACING.xs,
  },
  focusList: {
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  focusOption: {
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  focusText: {
    flex: 1,
    paddingRight: SPACING.sm,
  },
  inputActions: {
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  cameraCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  cameraContainer: {
    width: '100%',
    height: 320,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
  },
  cameraPreview: {
    flex: 1,
  },
  cameraHint: {
    marginVertical: SPACING.sm,
  },
  cameraControls: {
    gap: SPACING.sm,
  },
  cameraSubRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  halfBtn: {
    flex: 1,
  },
  errorPanel: {
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  errorIcon: {
    marginRight: 8,
  },
  errorBody: {
    marginBottom: SPACING.sm,
  },
  previewCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  imagePreview: {
    width: '100%',
    height: 240,
    borderRadius: RADIUS.md,
    marginTop: SPACING.sm,
  },
  loadingCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    padding: SPACING.lg,
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  resultCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md + 2,
    marginBottom: SPACING.md,
  },
  resultTopRow: {
    flexDirection: 'row',
    marginBottom: SPACING.sm,
  },
  confidencePill: {
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
  },
  resultHeading: {
    marginBottom: SPACING.xs,
  },
  resultBody: {
    marginBottom: SPACING.md,
  },
  detectedTextBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  detectedTextBody: {
    marginTop: 4,
  },
  uncertaintyBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.sm + 2,
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  uncertaintyIcon: {
    marginRight: 8,
    marginTop: 2,
  },
  flexText: {
    flex: 1,
  },
  speechActions: {
    gap: SPACING.sm,
  },
});

