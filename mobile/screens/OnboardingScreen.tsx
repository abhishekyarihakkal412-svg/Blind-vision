import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
  SPEECH_RATE_OPTIONS,
  SUPPORTED_LANGUAGES,
} from '@/constants';
import { useAccessibility, useAuth, useVoiceCommands } from '@/hooks';
import {
  AccessibleButton,
  AccessibleScreen,
  AccessibleText,
  LanguageSelector,
  SafetyNoticeBanner,
} from '@/components';
import { SupportedLanguage } from '@/types';

interface OnboardingStep {
  title: Record<SupportedLanguage, string>;
  description: Record<SupportedLanguage, string>;
  icon: keyof typeof Ionicons.glyphMap;
  highlight: Record<SupportedLanguage, string>;
}

const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    title: {
      en: 'Voice-First Digital Independence',
      kn: 'ಧ್ವನಿ ಆಧಾರಿತ ಡಿಜಿಟಲ್ ಸ್ವಾತಂತ್ರ್ಯ',
      hi: 'वॉइस-आधारित डिजिटल स्वतंत्रता',
    },
    description: {
      en: 'Say "Hey VisionMate" or tap the microphone to control VisionMate hands-free. Inside AI Vision, press Volume Up to capture a photo and Volume Down to repeat the last description.',
      kn: 'ಹ್ಯಾಂಡ್ಸ್-ಫ್ರೀ ನಿಯಂತ್ರಣಕ್ಕಾಗಿ "ಹೇ ವಿಷನ್‌ಮೇಟ್" ಎಂದು ಹೇಳಿ. AI Vision ಒಳಗೆ ಫೋಟೋ ತೆಗೆಯಲು Volume Up ಮತ್ತು ವಿವರಣೆಯನ್ನು ಪುನರಾವರ್ತಿಸಲು Volume Down ಒತ್ತಿರಿ.',
      hi: 'हैंड्स-फ़्री नियंत्रण के लिए "हे विज़नमेट" बोलें। AI Vision में फ़ोटो लेने के लिए Volume Up और विवरण दोहराने के लिए Volume Down दबाएं।',
    },
    icon: 'mic-circle-outline',
    highlight: {
      en: 'Choose your preferred language below to personalize voice output.',
      kn: 'ಧ್ವನಿ ಔಟ್‌ಪುಟ್ ಬದಲಾಯಿಸಲು ಕೆಳಗೆ ನಿಮ್ಮ ಆದ್ಯತೆಯ ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.',
      hi: 'वॉइस आउटपुट के लिए नीचे अपनी पसंदीदा भाषा चुनें।',
    },
  },
  {
    title: {
      en: 'AI Vision & Smart Navigation With Clear Limits',
      kn: 'ಸ್ಪಷ್ಟ ಸುರಕ್ಷತಾ ಮಿತಿಗಳೊಂದಿಗೆ AI ವಿಷನ್ ಮತ್ತು ನ್ಯಾವಿಗೇಷನ್',
      hi: 'स्पष्ट सुरक्षा सीमाओं के साथ AI विज़न और स्मार्ट नेविगेशन',
    },
    description: {
      en: 'Capture photos to describe text and scenes, or hear spoken GPS walking turns toward public places.',
      kn: 'ಪಠ್ಯ ಮತ್ತು ದೃಶ್ಯಗಳನ್ನು ವಿವರಿಸಲು ಫೋಟೋ ತೆಗೆಯಿರಿ ಅಥವಾ ಹತ್ತಿರದ ಸ್ಥಳಗಳಿಗೆ ನಡಿಗೆಯ ದಿಕ್ಕುಗಳನ್ನು ಕೇಳಿ.',
      hi: 'टेक्स्ट और दृश्य सुनने के लिए फोटो लें या पास के स्थानों के लिए पैदल दिशा-निर्देश सुनें।',
    },
    icon: 'eye-outline',
    highlight: {
      en: 'Safety notice: VisionMate never replaces a white cane, guide dog, or mobility training and cannot confirm safe road crossings.',
      kn: 'ಸುರಕ್ಷತಾ ಸೂಚನೆ: VisionMate ಬಿಳಿ ಕೋಲು ಅಥವಾ ಮಾರ್ಗದರ್ಶಿ ನಾಯಿಗೆ ಬದಲಿಯಲ್ಲ; ರಸ್ತೆ ದಾಟುವ ಸುರಕ್ಷತೆಯನ್ನು ದೃಢೀಕರಿಸುವುದಿಲ್ಲ.',
      hi: 'सुरक्षा सूचना: VisionMate सफेद छड़ी या गाइड डॉग का विकल्प नहीं है और सड़क पार करने की सुरक्षा की पुष्टि नहीं करता।',
    },
  },
  {
    title: {
      en: 'Documents & Work Assistance',
      kn: 'ಡಾಕ್ಯುಮೆಂಟ್ ಮತ್ತು ವೃತ್ತಿಪರ ಕೆಲಸದ ಸಹಾಯ',
      hi: 'दस्तावेज़ और कार्य सहायता',
    },
    description: {
      en: 'Scan PDFs or printed pages with OCR, listen to summaries, draft emails, and build resumes with your explicit confirmation.',
      kn: 'PDF ಮತ್ತು ಪುಟಗಳನ್ನು ಓದಿ, ಸಾರಾಂಶ ಕೇಳಿ, ಇಮೇಲ್ ಮತ್ತು ರೆಸ್ಯೂಮ್ ತಯಾರಿಸಿ.',
      hi: 'PDF और प्रिंटेड पेज सुनें, सारांश प्राप्त करें, तथा अपनी पुष्टि के साथ ईमेल और रिज़्यूमे बनाएं।',
    },
    icon: 'document-text-outline',
    highlight: {
      en: 'Camera, location, and microphone permissions are requested only when you use those features.',
      kn: 'ಕ್ಯಾಮೆರಾ, ಸ್ಥಳ ಮತ್ತು ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿಗಳನ್ನು ನೀವು ಆ ವೈಶಿಷ್ಟ್ಯಗಳನ್ನು ಬಳಸುವಾಗ ಮಾತ್ರ ಕೇಳಲಾಗುತ್ತದೆ.',
      hi: 'कैमरा, लोकेशन और माइक्रोफ़ोन की अनुमति केवल तभी मांगी जाती है जब आप उन सुविधाओं का उपयोग करते हैं।',
    },
  },
  {
    title: {
      en: 'Built for Privacy & Comfort',
      kn: 'ಗೌಪ್ಯತೆ ಮತ್ತು ಸೌಕರ್ಯಕ್ಕಾಗಿ ನಿರ್ಮಿಸಲಾಗಿದೆ',
      hi: 'गोपनीयता और आराम के लिए निर्मित',
    },
    description: {
      en: 'Customize font size, high-contrast colors, speech speed, and theme anytime. You stay in control of your data.',
      kn: 'ಫಾಂಟ್ ಗಾತ್ರ, ಹೈ ಕಾಂಟ್ರಾಸ್ಟ್, ಧ್ವನಿ ವೇಗ ಮತ್ತು ಥೀಮ್ ಅನ್ನು ಯಾವಾಗ ಬೇಕಾದರೂ ಬದಲಾಯಿಸಿ.',
      hi: 'फ़ॉन्ट आकार, हाई-कंट्रास्ट, बोलने की गति और थीम कभी भी बदलें। आपका डेटा आपके नियंत्रण में रहता है।',
    },
    icon: 'shield-checkmark-outline',
    highlight: {
      en: 'VisionMate never sends emails or starts navigation without your explicit confirmation.',
      kn: 'ನಿಮ್ಮ ಸ್ಪಷ್ಟ ದೃಢೀಕರಣವಿಲ್ಲದೆ VisionMate ಇಮೇಲ್ ಕಳುಹಿಸುವುದಿಲ್ಲ ಅಥವಾ ನ್ಯಾವಿಗೇಷನ್ ಪ್ರಾರಂಭಿಸುವುದಿಲ್ಲ.',
      hi: 'VisionMate आपकी स्पष्ट पुष्टि के बिना कभी भी ईमेल नहीं भेजता या नेविगेशन शुरू नहीं करता।',
    },
  },
];

function obText(language: SupportedLanguage, en: string, kn: string, hi: string): string {
  if (language === 'kn') return kn;
  if (language === 'hi') return hi;
  return en;
}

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

  const lang = settings.language;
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
    const stepPrefix = obText(
      lang,
      `Step ${nextIndex + 1} of ${ONBOARDING_STEPS.length}:`,
      `ಹಂತ ${nextIndex + 1} / ${ONBOARDING_STEPS.length}:`,
      `चरण ${nextIndex + 1} / ${ONBOARDING_STEPS.length}:`
    );
    announce(`${stepPrefix} ${next.title[lang]}. ${next.description[lang]}`);
  };

  const handleBack = () => {
    if (stepIndex === 0) return;
    const prevIndex = stepIndex - 1;
    setStepIndex(prevIndex);
    const prev = ONBOARDING_STEPS[prevIndex];
    const stepPrefix = obText(
      lang,
      `Step ${prevIndex + 1} of ${ONBOARDING_STEPS.length}:`,
      `ಹಂತ ${prevIndex + 1} / ${ONBOARDING_STEPS.length}:`,
      `चरण ${prevIndex + 1} / ${ONBOARDING_STEPS.length}:`
    );
    announce(`${stepPrefix} ${prev.title[lang]}`);
  };

  const onboardingRef = useRef({
    lang,
    stepIndex,
    isLastStep,
    currentStep,
    handleNext,
    handleBack,
    handleFinish,
  });
  onboardingRef.current = {
    lang,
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
      obText(
        lang,
        `Welcome to VisionMate. I am your accessibility assistant. You can use voice commands to navigate the application, understand images, read documents, save notes and retrieve information. Step 1 of ${ONBOARDING_STEPS.length}: ${first.title.en}. Say Repeat to hear instructions again, Skip to skip the tutorial, or choose your language and speech speed below.`,
        `VisionMate ಗೆ ಸ್ವಾಗತ. ನಾನು ನಿಮ್ಮ ಪ್ರವೇಶಿಸುವಿಕೆ ಸಹಾಯಕ. ಅಪ್ಲಿಕೇಶನ್ ನ್ಯಾವಿಗೇಟ್ ಮಾಡಲು, ಚಿತ್ರಗಳನ್ನು ಅರ್ಥಮಾಡಿಕೊಳ್ಳಲು, ಡಾಕ್ಯುಮೆಂಟ್‌ಗಳನ್ನು ಓದಲು ಮತ್ತು ನೋಟ್ಸ್ ಉಳಿಸಲು ನೀವು ಧ್ವನಿ ಆಜ್ಞೆಗಳನ್ನು ಬಳಸಬಹುದು. ಹಂತ 1 / ${ONBOARDING_STEPS.length}: ${first.title.kn}.`,
        `VisionMate में आपका स्वागत है। मैं आपका एक्सेसिबिलिटी असिस्टेंट हूँ। आप ऐप नेविगेट करने, छवियों को समझने, दस्तावेज़ पढ़ने और नोट्स सेव करने के लिए वॉइस कमांड का उपयोग कर सकते हैं। चरण 1 / ${ONBOARDING_STEPS.length}: ${first.title.hi}।`
      )
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return registerScreenActions('onboarding', {
      describeScreen: () => {
        const l = onboardingRef.current.lang;
        return obText(
          l,
          `Step ${onboardingRef.current.stepIndex + 1} of ${ONBOARDING_STEPS.length}: ${onboardingRef.current.currentStep.title.en}. Say Next, Previous, Skip, or Open settings.`,
          `ಹಂತ ${onboardingRef.current.stepIndex + 1} / ${ONBOARDING_STEPS.length}: ${onboardingRef.current.currentStep.title.kn}. ಮುಂದೆ, ಹಿಂದಿನ, ಅಥವಾ ಸ್ಕಿಪ್ ಎಂದು ಹೇಳಿ.`,
          `चरण ${onboardingRef.current.stepIndex + 1} / ${ONBOARDING_STEPS.length}: ${onboardingRef.current.currentStep.title.hi}. अगला, पिछला, या छोड़ें बोलें।`
        );
      },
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
            spokenMessage: obText(
              onboardingRef.current.lang,
              'You are already on the first onboarding step.',
              'ನೀವು ಈಗಾಗಲೇ ಮೊದಲ ಹಂತದಲ್ಲಿದ್ದೀರಿ.',
              'आप पहले से ही पहले चरण पर हैं।'
            ),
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
    announce(
      `${currentStep.title[lang]}. ${currentStep.description[lang]}. ${currentStep.highlight[lang]}`,
      { speak: true, interrupt: true }
    );
  };

  const handleRestartTutorial = () => {
    setStepIndex(0);
    announce(
      obText(
        lang,
        'Restarting tutorial. Welcome to VisionMate. I am your accessibility assistant. You can use voice commands to navigate the application, understand images, read documents, save notes and retrieve information.',
        'ಟ್ಯುಟೋರಿಯಲ್ ಮರುಪ್ರಾರಂಭಿಸಲಾಗುತ್ತಿದೆ. VisionMate ಗೆ ಸ್ವಾಗತ.',
        'ट्यूटोरियल फिर से शुरू हो रहा है। VisionMate में आपका स्वागत है।'
      ),
      { speak: true, interrupt: true }
    );
  };

  return (
    <AccessibleScreen title="Onboarding" contentStyle={styles.container}>
      <View style={styles.topBar}>
        <AccessibleText variant="label" tone="accent">
          {obText(
            lang,
            `Step ${stepIndex + 1} of ${ONBOARDING_STEPS.length}`,
            `ಹಂತ ${stepIndex + 1} / ${ONBOARDING_STEPS.length}`,
            `चरण ${stepIndex + 1} / ${ONBOARDING_STEPS.length}`
          )}
        </AccessibleText>

        <AccessibleButton
          label={obText(lang, 'Skip', 'ಸ್ಕಿಪ್', 'छोड़ें')}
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
            key={step.title.en}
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
          {currentStep.title[lang]}
        </AccessibleText>

        <AccessibleText
          variant="body"
          tone="secondary"
          center
          style={styles.description}
        >
          {currentStep.description[lang]}
        </AccessibleText>

        <AccessibleButton
          label={obText(
            lang,
            'Repeat Instructions',
            'ಸೂಚನೆಗಳನ್ನು ಮತ್ತೆ ಓದಿ',
            'निर्देश दोहराएं'
          )}
          variant="outline"
          icon="volume-high-outline"
          onPress={handleReadAloud}
          accessibilityHint="Repeats the spoken instructions for this onboarding step."
          style={styles.speakButton}
        />
      </View>

      {stepIndex === 0 ? (
        <View style={styles.setupControls}>
          <LanguageSelector
            selectedLanguage={settings.language}
            onSelect={(chosen) => {
              updateSettings({ language: chosen });
              const info = SUPPORTED_LANGUAGES[chosen];
              const firstStep = ONBOARDING_STEPS[0];
              announce(
                `${info.sampleVoicePhrase} ${firstStep.title[chosen]}.`,
                { speak: true, interrupt: true }
              );
            }}
          />

          <View
            style={[
              styles.speedCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <AccessibleText variant="label">
              {obText(lang, 'Speech Speed', 'ಧ್ವನಿ ವೇಗ', 'बोलने की गति')}
            </AccessibleText>
            <View style={styles.speedRow} accessibilityRole="radiogroup">
              {SPEECH_RATE_OPTIONS.map((opt) => {
                const selected = settings.speechRate === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      updateSettings({ speechRate: opt.value });
                      announce(`Speech speed set to ${opt.shortLabel}.`, {
                        speak: true,
                        interrupt: true,
                        rate: opt.value,
                      });
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected, checked: selected }}
                    accessibilityLabel={`Speech speed ${opt.label}`}
                    style={[
                      styles.speedChip,
                      {
                        backgroundColor: selected
                          ? palette.primary
                          : palette.surfaceElevated,
                        borderColor: selected ? palette.primary : palette.border,
                      },
                    ]}
                  >
                    <AccessibleText
                      variant="caption"
                      style={{
                        color: selected
                          ? palette.primaryText
                          : palette.textPrimary,
                      }}
                    >
                      {opt.shortLabel}
                    </AccessibleText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      ) : (
        <SafetyNoticeBanner
          title={
            stepIndex === 1
              ? obText(
                  lang,
                  'Important Mobility Disclaimer',
                  'ಪ್ರಮುಖ ಸುರಕ್ಷತಾ ಸೂಚನೆ',
                  'महत्वपूर्ण सुरक्षा सूचना'
                )
              : obText(lang, 'Good to Know', 'ತಿಳಿದಿರಬೇಕಾದ ಮಾಹಿತಿ', 'जानना ज़रूरी है')
          }
          message={currentStep.highlight[lang]}
          tone={stepIndex === 1 ? 'warning' : 'info'}
        />
      )}

      <View style={styles.actions}>
        {stepIndex > 0 && (
          <AccessibleButton
            label={obText(lang, 'Previous', 'ಹಿಂದಿನದು', 'पिछला')}
            variant="secondary"
            icon="arrow-back"
            onPress={handleBack}
          />
        )}
        {stepIndex > 0 && (
          <AccessibleButton
            label={obText(
              lang,
              'Restart Tutorial',
              'ಟ್ಯುಟೋರಿಯಲ್ ಮರುಪ್ರಾರಂಭಿಸಿ',
              'ट्यूटोरियल फिर से शुरू करें'
            )}
            variant="outline"
            icon="refresh-outline"
            onPress={handleRestartTutorial}
            accessibilityHint="Restarts the voice-guided setup from step 1."
          />
        )}
        <AccessibleButton
          label={
            isLastStep
              ? obText(lang, 'Get Started', 'ಪ್ರಾರಂಭಿಸಿ', 'शुरू करें')
              : obText(lang, 'Next Step', 'ಮುಂದಿನ ಹಂತ', 'अगला चरण')
          }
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
  setupControls: {
    gap: SPACING.md,
  },
  speedCard: {
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  speedRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  speedChip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    justifyContent: 'center',
  },
});

