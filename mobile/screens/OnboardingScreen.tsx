import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { RADIUS, SPACING, SUPPORTED_LANGUAGES } from '@/constants';
import { useAccessibility, useAuth, useVoiceCommands } from '@/hooks';
import {
  AccessibleButton,
  AccessibleScreen,
  AccessibleText,
  LanguageSelector,
  SafetyNoticeBanner,
} from '@/components';

interface OnboardingStep {
  title: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  highlight: string;
}

const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    title: 'Voice-First Digital Independence',
    description:
      'Control VisionMate naturally with speech and hear clear spoken feedback in English, Kannada, or Hindi.',
    icon: 'mic-circle-outline',
    highlight: 'Choose your preferred language below to personalize voice output.',
  },
  {
    title: 'AI Vision With Clear Limits',
    description:
      'Capture photos or upload images to hear helpful descriptions of text, objects, and scenes.',
    icon: 'eye-outline',
    highlight:
      'Safety notice: VisionMate does not provide reliable obstacle detection and must never replace a white cane or mobility training.',
  },
  {
    title: 'Documents & Work Assistance',
    description:
      'Scan PDFs or printed pages with OCR, listen to summaries, draft emails, and organize tasks with your explicit confirmation.',
    icon: 'document-text-outline',
    highlight:
      'Camera and microphone permissions are requested only when you use those features.',
  },
  {
    title: 'Built for Privacy & Comfort',
    description:
      'Customize font size, high-contrast colors, speech speed, and theme anytime. You stay in control of your data.',
    icon: 'shield-checkmark-outline',
    highlight:
      'VisionMate never sends emails or submits important forms automatically.',
  },
];

/**
 * Accessible step-by-step onboarding experience with spoken readout support
 * and initial language selection.
 */
export function OnboardingScreen() {
  const { palette, settings, updateSettings, announce, stopSpeaking, scaleFont } =
    useAccessibility();
  const { completeOnboarding } = useAuth();
  const { registerScreenActions } = useVoiceCommands();
  const [stepIndex, setStepIndex] = useState(0);

  const currentStep = ONBOARDING_STEPS[stepIndex];
  const isLastStep = stepIndex === ONBOARDING_STEPS.length - 1;

  const handleFinish = async () => {
    stopSpeaking();
    await completeOnboarding();
    router.replace('/login');
  };

  const handleNext = async () => {
    if (isLastStep) {
      await handleFinish();
      return;
    }
    const nextIndex = stepIndex + 1;
    setStepIndex(nextIndex);
    const next = ONBOARDING_STEPS[nextIndex];
    announce(`Step ${nextIndex + 1} of ${ONBOARDING_STEPS.length}: ${next.title}. ${next.description}`);
  };

  const handleBack = () => {
    if (stepIndex === 0) return;
    const prevIndex = stepIndex - 1;
    setStepIndex(prevIndex);
    const prev = ONBOARDING_STEPS[prevIndex];
    announce(`Step ${prevIndex + 1} of ${ONBOARDING_STEPS.length}: ${prev.title}`);
  };

  const onboardingRef = useRef({
    stepIndex,
    isLastStep,
    currentStep,
    handleNext,
    handleBack,
    handleFinish,
  });
  onboardingRef.current = {
    stepIndex,
    isLastStep,
    currentStep,
    handleNext,
    handleBack,
    handleFinish,
  };

  useEffect(() => {
    const first = ONBOARDING_STEPS[0];
    announce(
      `Welcome to VisionMate Onboarding. Step 1 of ${ONBOARDING_STEPS.length}: ${first.title}. ${first.description}. ${first.highlight} You can also use Voice commands below to say Next or Skip.`
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return registerScreenActions('onboarding', {
      describeScreen: () =>
        `Step ${onboardingRef.current.stepIndex + 1} of ${ONBOARDING_STEPS.length}: ${onboardingRef.current.currentStep.title}. Say Next, Previous, Skip, or Open settings.`,
      onboardingNext: async () => {
        await onboardingRef.current.handleNext();
        return {
          success: true,
          alreadySpoken: true,
          spokenMessage: onboardingRef.current.isLastStep
            ? 'Opening sign in screen.'
            : 'Moving to next step.',
        };
      },
      onboardingPrev: async () => {
        if (onboardingRef.current.stepIndex === 0) {
          return {
            success: false,
            spokenMessage: 'You are already on the first onboarding step.',
          };
        }
        onboardingRef.current.handleBack();
        return {
          success: true,
          alreadySpoken: true,
          spokenMessage: 'Moved to previous step.',
        };
      },
      onboardingSkip: async () => {
        await onboardingRef.current.handleFinish();
        return {
          success: true,
          spokenMessage: 'Skipped onboarding. Opening sign in screen.',
        };
      },
    });
  }, [registerScreenActions]);

  const handleReadAloud = () => {
    announce(`${currentStep.title}. ${currentStep.description}. ${currentStep.highlight}`, {
      speak: true,
    });
  };

  return (
    <AccessibleScreen title="Onboarding" contentStyle={styles.container}>
      <View style={styles.topBar}>
        <AccessibleText variant="label" tone="accent">
          Step {stepIndex + 1} of {ONBOARDING_STEPS.length}
        </AccessibleText>

        <AccessibleButton
          label="Skip"
          variant="ghost"
          fullWidth={false}
          onPress={handleFinish}
          accessibilityHint="Skips onboarding and opens sign in."
          style={styles.skipButton}
        />
      </View>

      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{
          min: 1,
          max: ONBOARDING_STEPS.length,
          now: stepIndex + 1,
        }}
        style={styles.progressTrack}
      >
        {ONBOARDING_STEPS.map((step, index) => (
          <View
            key={step.title}
            style={[
              styles.progressSegment,
              {
                backgroundColor:
                  index <= stepIndex ? palette.primary : palette.surfaceElevated,
                borderColor: palette.border,
              },
            ]}
          />
        ))}
      </View>

      <View
        style={[
          styles.heroCard,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
            borderWidth: palette.highContrast ? 2 : 1.25,
          },
        ]}
      >
        <View
          style={[
            styles.iconCircle,
            { backgroundColor: palette.surfaceElevated },
          ]}
        >
          <Ionicons
            name={currentStep.icon}
            size={scaleFont(44)}
            color={palette.secondary}
          />
        </View>

        <AccessibleText variant="title" accessibilityRole="header" center style={styles.title}>
          {currentStep.title}
        </AccessibleText>

        <AccessibleText
          variant="body"
          tone="secondary"
          center
          style={styles.description}
        >
          {currentStep.description}
        </AccessibleText>

        <AccessibleButton
          label="Read This Screen Aloud"
          variant="outline"
          icon="volume-high-outline"
          onPress={handleReadAloud}
          style={styles.speakButton}
        />
      </View>

      {stepIndex === 0 ? (
        <LanguageSelector
          selectedLanguage={settings.language}
          onSelect={(lang) => {
            updateSettings({ language: lang });
            const info = SUPPORTED_LANGUAGES[lang];
            announce(info.sampleVoicePhrase, { speak: true, interrupt: true });
          }}
        />
      ) : (
        <SafetyNoticeBanner
          title={stepIndex === 1 ? 'Important Mobility Disclaimer' : 'Good to Know'}
          message={currentStep.highlight}
          tone={stepIndex === 1 ? 'warning' : 'info'}
        />
      )}

      <View style={styles.actions}>
        {stepIndex > 0 && (
          <AccessibleButton
            label="Previous"
            variant="secondary"
            icon="arrow-back"
            onPress={handleBack}
          />
        )}
        <AccessibleButton
          label={isLastStep ? 'Get Started' : 'Next Step'}
          variant="primary"
          icon={isLastStep ? 'checkmark-circle-outline' : 'arrow-forward'}
          iconPosition="right"
          onPress={handleNext}
        />
      </View>
    </AccessibleScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  skipButton: {
    paddingHorizontal: SPACING.sm,
    minHeight: 48,
  },
  progressTrack: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: SPACING.lg,
  },
  progressSegment: {
    flex: 1,
    height: 8,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  heroCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  iconCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  title: {
    marginBottom: SPACING.sm,
  },
  description: {
    marginBottom: SPACING.md,
  },
  speakButton: {
    marginTop: SPACING.xs,
  },
  actions: {
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
});

