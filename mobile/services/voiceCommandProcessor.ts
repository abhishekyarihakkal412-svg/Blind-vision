import {
  FontScaleOption,
  SpeechRateOption,
  SupportedLanguage,
  VoiceCommandResult,
  VoiceConversationContext,
} from '@/types';

export interface SuggestedVoiceCommand {
  label: string;
  phrase: string;
}

const SUGGESTED_COMMANDS: Record<SupportedLanguage, SuggestedVoiceCommand[]> = {
  en: [
    { label: 'Open AI Vision', phrase: 'Open AI Vision' },
    { label: 'Read my PDF', phrase: 'Read my PDF' },
    { label: 'Create my resume', phrase: 'Create my resume' },
    { label: 'Draft an email', phrase: 'Draft an email' },
    { label: 'Open settings', phrase: 'Open settings' },
    { label: 'What can I do here?', phrase: 'What can I do here?' },
  ],
  kn: [
    { label: 'AI Vision ತೆರೆಯಿರಿ', phrase: 'AI Vision ತೆರೆಯಿರಿ' },
    { label: 'ಡಾಕ್ಯುಮೆಂಟ್ ಓದಿ', phrase: 'ಡಾಕ್ಯುಮೆಂಟ್ ಓದಿ' },
    { label: 'ಕಾರ್ಯ ಸೇರಿಸಿ', phrase: 'Add task review weekly schedule' },
    { label: 'ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಿರಿ', phrase: 'ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಿರಿ' },
    { label: 'ಮುಖಪುಟಕ್ಕೆ ಹೋಗಿ', phrase: 'ಮುಖಪುಟಕ್ಕೆ ಹೋಗಿ' },
  ],
  hi: [
    { label: 'AI Vision खोलो', phrase: 'AI Vision खोलो' },
    { label: 'दस्तावेज़ पढ़ें', phrase: 'दस्तावेज़ पढ़ें' },
    { label: 'कार्य जोड़ें', phrase: 'Add task review weekly schedule' },
    { label: 'सेटिंग्स खोलें', phrase: 'सेटिंग्स खोलें' },
    { label: 'होम पर जाएं', phrase: 'होम पर जाएं' },
  ],
};

export function getSuggestedVoiceCommands(
  language: SupportedLanguage
): SuggestedVoiceCommand[] {
  return SUGGESTED_COMMANDS[language];
}

function includesAny(haystack: string, needles: string[]): boolean {
  return needles.some((needle) => haystack.includes(needle));
}

export function localizedText(
  language: SupportedLanguage,
  en: string,
  kn: string,
  hi: string
): string {
  if (language === 'kn') return kn;
  if (language === 'hi') return hi;
  return en;
}

function formatTimeDate(language: SupportedLanguage): string {
  const now = new Date();
  const locale =
    language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
  const timeStr = now.toLocaleTimeString(locale, {
    hour: 'numeric',
    minute: '2-digit',
  });
  const dateStr = now.toLocaleDateString(locale, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  if (language === 'kn') {
    return `ಈಗಿನ ಸಮಯ ${timeStr}. ಇಂದಿನ ದಿನಾಂಕ ${dateStr}.`;
  }
  if (language === 'hi') {
    return `अभी समय ${timeStr} है। आज की तारीख ${dateStr} है।`;
  }
  return `The current time is ${timeStr}, and today is ${dateStr}.`;
}

function helpResponse(language: SupportedLanguage): string {
  return localizedText(
    language,
    'Say commands like "Open AI Vision", "Open document assistant", "Read my PDF", "Create my resume", "Draft an email", "Show my tasks", "Open settings", "Go back", "Go to home", or "What can I do here?".',
    'ನೀವು "AI Vision ತೆರೆಯಿರಿ", "ಡಾಕ್ಯುಮೆಂಟ್ ಸಹಾಯಕ ತೆರೆಯಿರಿ", "ಡಾಕ್ಯುಮೆಂಟ್ ಓದಿ", "ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಿರಿ", "ಹಿಂದಕ್ಕೆ ಹೋಗಿ", ಅಥವಾ "ಮುಖಪುಟಕ್ಕೆ ಹೋಗಿ" ಎಂದು ಹೇಳಬಹುದು.',
    'आप "AI Vision खोलो", "डॉक्यूमेंट असिस्टेंट खोलो", "दस्तावेज़ पढ़ें", "सेटिंग्स खोलो", "पीछे जाओ", या "होम पर जाएं" जैसे कमांड बोल सकते हैं।'
  );
}

export interface WakeWordMatch {
  detected: boolean;
  wakePhrase?: string;
  remainingCommand: string;
}

const WAKE_PHRASES = [
  'wake up vision mate',
  'wake up visionmate',
  'hello vision mate',
  'hello visionmate',
  'hey vision mate',
  'hey visionmate',
  'hey vision made',
  'hey vision make',
  'hey vision weight',
  'hey vision meet',
  'hey vision net',
  'hey mission mate',
  'a vision mate',
  'a visionmate',
  'ok vision mate',
  'ok visionmate',
  'hi vision mate',
  'hi visionmate',
  'hey vision',
  'ok vision',
  'vision mate',
  'visionmate',
  'vision made',
  'vision make',
  'vision net',
  'ಹೇ ವಿಷನ್‌ಮೇಟ್',
  'ಹೇ ವಿಷನ್ ಮೇಟ್',
  'ವಿಷನ್‌ಮೇಟ್',
  'ವಿಷನ್ ಮೇಟ್',
  'हे विज़नमेट',
  'हे विजनमेट',
  'विज़नमेट',
  'विजनमेट',
];

/**
 * Detects whether an utterance starts with or contains the VisionMate wake word
 * and extracts any trailing command spoken in the same phrase.
 */
export function parseWakeWordUtterance(rawInput: string): WakeWordMatch {
  const cleaned = rawInput.trim();
  if (!cleaned) {
    return { detected: false, remainingCommand: '' };
  }
  const lower = cleaned.toLowerCase();
  for (const phrase of WAKE_PHRASES) {
    const idx = lower.indexOf(phrase);
    if (idx === -1) continue;
    // Check leading boundary for ASCII phrases so random substrings don't match accidentally
    const isAscii = /^[a-z0-9\s]+$/.test(phrase);
    if (isAscii && idx > 0 && /[a-z0-9]/.test(lower[idx - 1])) {
      continue;
    }
    const endIdx = idx + phrase.length;
    if (isAscii && endIdx < lower.length && /[a-z0-9]/.test(lower[endIdx])) {
      continue;
    }
    const after = cleaned
      .slice(endIdx)
      .replace(/^[\s,.:;!?-]+/, '')
      .trim();
    return {
      detected: true,
      wakePhrase: phrase,
      remainingCommand: after,
    };
  }
  return { detected: false, remainingCommand: '' };
}

/**
 * Processes a transcribed voice command with natural-language multilingual NLU,
 * parameter extraction, confirmation detection, and contextual follow-ups.
 */
export function processVoiceCommand(
  rawInput: string,
  currentLanguage: SupportedLanguage,
  currentFontScale: FontScaleOption,
  context: VoiceConversationContext = {},
  currentSpeechVolume = 0.85,
  currentSpeechRate: SpeechRateOption = 1.25
): VoiceCommandResult {
  const cleaned = rawInput.trim().replace(/\s+/g, ' ');
  const lower = cleaned.toLowerCase().replace(/[.?!,;:]+$/g, '').trim();

  if (!cleaned) {
    return {
      intent: 'help',
      responseText: localizedText(
        currentLanguage,
        'I did not catch that. Please tap Speak and try again.',
        'ನನಗೆ ಯಾವುದೇ ಮಾತು ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೊಮ್ಮೆ ಪ್ರಯತ್ನಿಸಿ.',
        'मुझे कोई आवाज़ सुनाई नहीं दी। कृपया फिर से बोलें।'
      ),
    };
  }

  // 0. Pending confirmation resolution ("yes" / "confirm" / "no" / "cancel")
  if (context.hasPendingConfirmation) {
    if (
      includesAny(lower, [
        'yes',
        'confirm',
        'proceed',
        'sure',
        'do it',
        'okay',
        'ok',
        'ಹೌದು',
        'ದೃಢೀಕರಿಸಿ',
        'ಸರಿ',
        'हाँ',
        'ठीक है',
        'कन्फर्म',
      ])
    ) {
      return {
        intent: 'confirm_action',
        responseText: localizedText(
          currentLanguage,
          'Confirmed. Executing action.',
          'ದೃಢೀಕರಿಸಲಾಗಿದೆ. ಕ್ರಿಯೆ ನಡೆಸಲಾಗುತ್ತಿದೆ.',
          'पुष्टि हो गई। कार्रवाई की जा रही है।'
        ),
        action: { type: 'confirm_action' },
      };
    }

    if (
      includesAny(lower, [
        'no',
        'cancel',
        'stop',
        'abort',
        "don't",
        'do not',
        'ಬೇಡ',
        'ರದ್ದು',
        'ನಿಲ್ಲಿಸಿ',
        'नहीं',
        'रद्द',
        'रोको',
      ])
    ) {
      return {
        intent: 'cancel_action',
        responseText: localizedText(
          currentLanguage,
          'Action cancelled.',
          'ಕ್ರಿಯೆಯನ್ನು ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.',
          'कार्रवाई रद्द कर दी गई है।'
        ),
        action: { type: 'cancel_action' },
      };
    }
  }

  // 0.25 Multiple-contact disambiguation selection ("option 1", "second", "2", or contact name)
  if (context.pendingCallMatches && context.pendingCallMatches.length > 1) {
    const cancelMatch = includesAny(lower, [
      'cancel',
      'no',
      'never mind',
      'stop',
      'ಬೇಡ',
      'ರದ್ದು',
      'नहीं',
      'रद्द',
    ]);
    if (cancelMatch) {
      return {
        intent: 'cancel_action',
        responseText: localizedText(
          currentLanguage,
          'Contact selection cancelled.',
          'ಸಂಪರ್ಕ ಆಯ್ಕೆ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.',
          'संपर्क चयन रद्द कर दिया गया।'
        ),
        action: { type: 'cancel_action' },
      };
    }

    const ordinalMap: Array<[string[], number]> = [
      [['1', 'first', 'one', 'ಮೊದಲ', 'पहला', 'एक'], 1],
      [['2', 'second', 'two', 'ಎರಡನೇ', 'दूसरा', 'दो'], 2],
      [['3', 'third', 'three', 'ಮೂರನೇ', 'तीसरा', 'तीन'], 3],
      [['4', 'fourth', 'four', 'ನಾಲ್ಕನೇ', 'चौथा', 'चार'], 4],
      [['5', 'fifth', 'five', 'ಐದನೇ', 'पाँचवाँ', 'पांच'], 5],
    ];
    for (const [tokens, idx] of ordinalMap) {
      if (
        tokens.some(
          (tok) =>
            lower === tok ||
            lower.includes(`option ${tok}`) ||
            lower.includes(`number ${tok}`) ||
            lower.includes(`select ${tok}`) ||
            lower.includes(`call ${tok}`)
        )
      ) {
        return {
          intent: 'call_select_option',
          responseText: localizedText(
            currentLanguage,
            `Selecting contact option ${idx}.`,
            `ಸಂಪರ್ಕ ಆಯ್ಕೆ ${idx} ಅನ್ನು ಆಯ್ಕೆ ಮಾಡಲಾಗುತ್ತಿದೆ.`,
            `संपर्क विकल्प ${idx} चुना जा रहा है।`
          ),
          action: { type: 'call_select_option', optionIndex: idx },
        };
      }
    }

    const namePick = context.pendingCallMatches.findIndex((m) =>
      lower.includes(m.name.toLowerCase())
    );
    if (namePick >= 0) {
      return {
        intent: 'call_select_option',
        responseText: localizedText(
          currentLanguage,
          `Selecting ${context.pendingCallMatches[namePick].name}.`,
          `${context.pendingCallMatches[namePick].name} ಆಯ್ಕೆ ಮಾಡಲಾಗುತ್ತಿದೆ.`,
          `${context.pendingCallMatches[namePick].name} को चुना जा रहा है।`
        ),
        action: {
          type: 'call_select_option',
          optionIndex: namePick + 1,
          queryText: cleaned,
        },
      };
    }
  }

  // 0.3 Multiple-memory disambiguation selection ("option 1", "second", "2", or note title)
  if (context.pendingMemoryMatches && context.pendingMemoryMatches.length > 1) {
    const cancelMatch = includesAny(lower, [
      'cancel',
      'no',
      'never mind',
      'stop',
      'ಬೇಡ',
      'ರದ್ದು',
      'नहीं',
      'रद्द',
    ]);
    if (cancelMatch) {
      return {
        intent: 'cancel_action',
        responseText: localizedText(
          currentLanguage,
          'Memory selection cancelled.',
          'ಮೆಮೊರಿ ಆಯ್ಕೆ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.',
          'मेमोरी चयन रद्द कर दिया गया।'
        ),
        action: { type: 'cancel_action' },
      };
    }

    const ordinalMap: Array<[string[], number]> = [
      [['1', 'first', 'one', 'ಮೊದಲ', 'पहला', 'एक'], 1],
      [['2', 'second', 'two', 'ಎರಡನೇ', 'दूसरा', 'दो'], 2],
      [['3', 'third', 'three', 'ಮೂರನೇ', 'तीसरा', 'तीन'], 3],
      [['4', 'fourth', 'four', 'ನಾಲ್ಕನೇ', 'चौथा', 'चार'], 4],
      [['5', 'fifth', 'five', 'ಐದನೇ', 'पाँचवाँ', 'पांच'], 5],
    ];
    for (const [tokens, idx] of ordinalMap) {
      if (
        tokens.some(
          (tok) =>
            lower === tok ||
            lower.includes(`option ${tok}`) ||
            lower.includes(`number ${tok}`) ||
            lower.includes(`select ${tok}`) ||
            lower.includes(`note ${tok}`)
        )
      ) {
        return {
          intent: 'memory_select_option',
          responseText: localizedText(
            currentLanguage,
            `Selecting memory option ${idx}.`,
            `ಮೆಮೊರಿ ಆಯ್ಕೆ ${idx} ಅನ್ನು ಆಯ್ಕೆ ಮಾಡಲಾಗುತ್ತಿದೆ.`,
            `मेमोरी विकल्प ${idx} चुना जा रहा है।`
          ),
          action: { type: 'memory_select_option', optionIndex: idx },
        };
      }
    }

    const titlePick = context.pendingMemoryMatches.findIndex((m) =>
      lower.includes(m.title.toLowerCase())
    );
    if (titlePick >= 0) {
      return {
        intent: 'memory_select_option',
        responseText: localizedText(
          currentLanguage,
          `Selecting ${context.pendingMemoryMatches[titlePick].title}.`,
          `${context.pendingMemoryMatches[titlePick].title} ಆಯ್ಕೆ ಮಾಡಲಾಗುತ್ತಿದೆ.`,
          `${context.pendingMemoryMatches[titlePick].title} को चुना जा रहा है।`
        ),
        action: {
          type: 'memory_select_option',
          optionIndex: titlePick + 1,
        },
      };
    }
  }

  // 0.5 Emergency SOS & Live Location Sharing (high priority, before navigation & "help")
  if (
    includesAny(lower, [
      'stop emergency',
      'stop sos',
      'stop location sharing',
      'stop sharing location',
      'stop sharing',
      'ತುರ್ತು ಹಂಚಿಕೆ ನಿಲ್ಲಿಸಿ',
      'ಲೊಕೇಶನ್ ಹಂಚಿಕೆ ನಿಲ್ಲಿಸಿ',
      'आपातकालीन साझा करना बंद',
      'लोकेशन शेयरिंग बंद',
    ])
  ) {
    return {
      intent: 'emergency_stop_sharing',
      responseText: localizedText(
        currentLanguage,
        'Stopping live location sharing.',
        'ಲೈವ್ ಸ್ಥಳ ಹಂಚಿಕೆಯನ್ನು ನಿಲ್ಲಿಸಲಾಗುತ್ತಿದೆ.',
        'लाइव लोकेशन शेयरिंग रोकी जा रही है।'
      ),
      action: { type: 'emergency_stop_sharing' },
    };
  }

  if (
    includesAny(lower, [
      'test emergency alert',
      'test sos alert',
      'test emergency',
      'ತುರ್ತು ಪರೀಕ್ಷೆ',
      'आपातकालीन जांच',
    ])
  ) {
    return {
      intent: 'emergency_test_alert',
      responseText: localizedText(
        currentLanguage,
        'Running safe emergency alert test.',
        'ಸುರಕ್ಷಿತ ತುರ್ತು ಎಚ್ಚರಿಕೆ ಪರೀಕ್ಷೆ ನಡೆಸಲಾಗುತ್ತಿದೆ.',
        'सुरक्षित आपातकालीन अलर्ट जांच की जा रही है।'
      ),
      action: { type: 'emergency_test_alert' },
    };
  }

  if (
    includesAny(lower, [
      'open emergency',
      'emergency contacts',
      'emergency settings',
      'sos settings',
      'trusted contacts',
      'ತುರ್ತು ಸಂಪರ್ಕಗಳು',
      'आपातकालीन संपर्क',
    ])
  ) {
    return {
      intent: 'open_emergency_sos',
      responseText: localizedText(
        currentLanguage,
        'Opening Emergency SOS and Trusted Contacts.',
        'ತುರ್ತು SOS ಮತ್ತು ನಂಬಿಕಸ್ಥ ಸಂಪರ್ಕಗಳನ್ನು ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'आपातकालीन SOS और विश्वसनीय संपर्क खोल रहे हैं।'
      ),
      action: { type: 'navigate', route: '/emergency-sos' },
      suggestedRoute: '/emergency-sos',
    };
  }

  if (
    includesAny(lower, [
      'cancel emergency',
      'cancel sos',
      'stop emergency',
      'abort emergency',
      'ತುರ್ತು ರದ್ದು',
      'आपातकाल रद्द',
    ])
  ) {
    return {
      intent: 'cancel_action',
      responseText: localizedText(
        currentLanguage,
        'Cancelling emergency SOS.',
        'ತುರ್ತು SOS ರದ್ದುಗೊಳಿಸಲಾಗುತ್ತಿದೆ.',
        'आपातकालीन SOS रद्द किया जा रहा है।'
      ),
      action: { type: 'cancel_action' },
    };
  }

  if (
    includesAny(lower, [
      'visionmate, emergency',
      'visionmate emergency',
      'i need help',
      'send emergency alert',
      'send my location to my family',
      'send my location',
      'share my live location',
      'emergency sos',
      'sos',
      'ತುರ್ತು ಸಹಾಯ',
      'ನನಗೆ ಸಹಾಯ ಬೇಕು',
      'ಕುಟುಂಬಕ್ಕೆ ಸ್ಥಳ ಕಳುಹಿಸಿ',
      'मुझे मदद चाहिए',
      'परिवार को लोकेशन भेजें',
      'आपातकाल',
    ]) ||
    lower.replace(/[.!?,]+$/g, '').trim() === 'emergency'
  ) {
    return {
      intent: 'emergency_sos',
      responseText: localizedText(
        currentLanguage,
        'Emergency SOS requested. Say yes to confirm notifying your trusted family contacts with your current location, or say no to cancel.',
        'ತುರ್ತು SOS ವಿನಂತಿಸಲಾಗಿದೆ. ನಿಮ್ಮ ಕುಟುಂಬದವರಿಗೆ ಪ್ರಸ್ತುತ ಸ್ಥಳವನ್ನು ಕಳುಹಿಸಲು ಹೌದು ಎಂದು ಹೇಳಿ, ಅಥವಾ ಬೇಡ ಎಂದು ಹೇಳಿ.',
        'आपातकालीन SOS का अनुरोध किया गया है। अपने परिवार को वर्तमान स्थान भेजने की पुष्टि के लिए हाँ कहें या नहीं कहें।'
      ),
      action: { type: 'emergency_sos' },
      suggestedRoute: '/emergency-sos',
      requiresConfirmation: true,
    };
  }

  // 0.6 Voice-Controlled Contact Calling & Redial
  if (
    includesAny(lower, [
      'redial last number',
      'redial last',
      'redial',
      'call last number',
      'ಮರುಕರೆ ಮಾಡಿ',
      'ಕೊನೆಯ ಸಂಖ್ಯೆಗೆ ಕರೆ',
      'पिछला नंबर दोबारा',
      'रीडायल',
    ])
  ) {
    return {
      intent: 'redial_last',
      responseText: localizedText(
        currentLanguage,
        'Checking last dialed contact.',
        'ಕೊನೆಯ ಕರೆ ಮಾಡಿದ ಸಂಪರ್ಕವನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.',
        'पिछले डायल किए गए संपर्क की जाँच की जा रही है।'
      ),
      action: { type: 'redial_last' },
    };
  }

  const enCallMatch = cleaned.match(
    /^(?:please\s+)?(?:call|dial|phone|ring)\s+(?:my\s+)?(.+?)[.!?]*$/i
  );
  const knCallMatch = cleaned.match(/^(.+?)(?:\s+ಅವರಿಗೆ|\s+ಗೆ|\s+ನ್ನು)?\s+ಕರೆ\s+ಮಾಡಿ[.!?]*$/i);
  const hiCallMatch = cleaned.match(/^(.+?)\s+को\s+(?:कॉल|फोन)\s+(?:करो|लगाओ|कीजिए)[.!?]*$/i);
  const extractedCallQuery =
    enCallMatch?.[1]?.trim() ||
    knCallMatch?.[1]?.trim() ||
    hiCallMatch?.[1]?.trim() ||
    '';

  if (extractedCallQuery) {
    return {
      intent: 'call_contact',
      responseText: localizedText(
        currentLanguage,
        `Searching saved contacts for ${extractedCallQuery}.`,
        `${extractedCallQuery} ಸಂಪರ್ಕವನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ.`,
        `${extractedCallQuery} को संपर्कों में खोजा जा रहा है।`
      ),
      action: { type: 'call_contact', query: extractedCallQuery },
      params: { contactQuery: extractedCallQuery },
    };
  }

  // 0.75 Smart Voice Navigation Commands (multilingual, before generic screen help & fallback)
  if (
    includesAny(lower, [
      'where am i now',
      'my current location',
      'current location',
      'what is my location',
      'ನಾನು ಈಗ ಎಲ್ಲಿದ್ದೇನೆ',
      'ನಾನು ಎಲ್ಲಿದ್ದೇನೆ',
      'ನನ್ನ ಸ್ಥಳ',
      'मैं अभी कहाँ हूँ',
      'मेरी लोकेशन',
      'मैं कहाँ हूँ',
    ]) ||
    (context.currentScreen === 'navigation' && includesAny(lower, ['where am i']))
  ) {
    return {
      intent: 'nav_where_am_i',
      responseText: localizedText(
        currentLanguage,
        'Checking your current GPS location.',
        'ನಿಮ್ಮ ಪ್ರಸ್ತುತ GPS ಸ್ಥಳವನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.',
        'आपकी वर्तमान GPS लोकेशन जांची जा रही है।'
      ),
      action: { type: 'nav_where_am_i' },
      suggestedRoute: '/navigation',
    };
  }

  if (
    includesAny(lower, [
      'how far is my destination',
      'how far am i',
      'distance to destination',
      'remaining distance',
      'ಎಷ್ಟು ದೂರ',
      'कितनी दूर',
      'कितना दूर',
    ]) ||
    (context.currentScreen === 'navigation' && includesAny(lower, ['how far']))
  ) {
    return {
      intent: 'nav_how_far',
      responseText: localizedText(
        currentLanguage,
        'Checking remaining distance to your destination.',
        'ಗಮ್ಯಸ್ಥಾನದ ಉಳಿದ ದೂರವನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.',
        'गंतव्य तक शेष दूरी जांची जा रही है।'
      ),
      action: { type: 'nav_how_far' },
      suggestedRoute: '/navigation',
    };
  }

  if (
    includesAny(lower, [
      'repeat nearby places',
      'repeat nearby results',
      'repeat nearby',
      'list nearby places again',
      'ಹತ್ತಿರದ ಸ್ಥಳಗಳನ್ನು ಮತ್ತೆ ಹೇಳಿ',
      'पास के स्थान दोहराएं',
    ])
  ) {
    return {
      intent: 'nav_repeat_nearby',
      responseText: localizedText(
        currentLanguage,
        'Repeating nearby places and distances.',
        'ಹತ್ತಿರದ ಸ್ಥಳಗಳು ಮತ್ತು ದೂರವನ್ನು ಮತ್ತೆ ಹೇಳಲಾಗುತ್ತಿದೆ.',
        'पास के स्थान और दूरी दोहराई जा रही है।'
      ),
      action: { type: 'nav_repeat_nearby' },
      suggestedRoute: '/navigation',
    };
  }

  if (
    includesAny(lower, [
      'repeat the last direction',
      'repeat last direction',
      'repeat direction',
      'repeat turn',
      'repeat navigation instruction',
      'ಹಿಂದಿನ ದಿಕ್ಕನ್ನು',
      'ಕೊನೆಯ ದಿಕ್ಕನ್ನು ಮತ್ತೆ',
      'ದಿಕ್ಕು ಮತ್ತೆ ಹೇಳಿ',
      'पिछला निर्देश दोहराएं',
      'आखिरी दिशा दोहराएं',
    ]) ||
    (context.currentScreen === 'navigation' &&
      includesAny(lower, ['repeat instruction', 'repeat']))
  ) {
    return {
      intent: 'nav_repeat_instruction',
      responseText: localizedText(
        currentLanguage,
        'Repeating your last walking direction.',
        'ನಿಮ್ಮ ಹಿಂದಿನ ನಡಿಗೆಯ ದಿಕ್ಕನ್ನು ಮತ್ತೆ ಹೇಳಲಾಗುತ್ತಿದೆ.',
        'आपका पिछला पैदल निर्देश दोहराया जा रहा है।'
      ),
      action: { type: 'nav_repeat_instruction' },
      suggestedRoute: '/navigation',
    };
  }

  if (
    includesAny(lower, [
      'pause navigation',
      'pause directions',
      'pause walking',
      'ನ್ಯಾವಿಗೇಷನ್ ವಿರಾಮ',
      'नेविगेशन पॉज़',
    ]) ||
    (context.currentScreen === 'navigation' && includesAny(lower, ['pause', 'ವಿರಾಮ']))
  ) {
    return {
      intent: 'nav_pause',
      responseText: localizedText(
        currentLanguage,
        'Pausing navigation voice instructions.',
        'ನ್ಯಾವಿಗೇಷನ್ ಧ್ವನಿ ಸೂಚನೆಗಳನ್ನು ವಿರಾಮಗೊಳಿಸಲಾಗುತ್ತಿದೆ.',
        'नेविगेशन वॉइस निर्देश रोके जा रहे हैं।'
      ),
      action: { type: 'nav_pause' },
      suggestedRoute: '/navigation',
    };
  }

  if (
    includesAny(lower, [
      'resume navigation',
      'resume directions',
      'continue navigation',
      'ನ್ಯಾವಿಗೇಷನ್ ಮುಂದುವರಿಸಿ',
      'नेविगेशन जारी',
    ]) ||
    (context.currentScreen === 'navigation' &&
      includesAny(lower, ['resume', 'continue', 'ಮುಂದುವರಿಸಿ', 'जारी']))
  ) {
    return {
      intent: 'nav_resume',
      responseText: localizedText(
        currentLanguage,
        'Resuming navigation voice instructions.',
        'ನ್ಯಾವಿಗೇಷನ್ ಧ್ವನಿ ಸೂಚನೆಗಳನ್ನು ಮುಂದುವರಿಸಲಾಗುತ್ತಿದೆ.',
        'नेविगेशन वॉइस निर्देश फिर से शुरू किए जा रहे हैं।'
      ),
      action: { type: 'nav_resume' },
      suggestedRoute: '/navigation',
    };
  }

  if (
    includesAny(lower, [
      'stop navigation',
      'cancel navigation',
      'end navigation',
      'ನ್ಯಾವಿಗೇಷನ್ ನಿಲ್ಲಿಸಿ',
      'ನ್ಯಾವಿಗೇಷನ್ ರದ್ದು',
      'नेविगेशन बंद',
      'नेविगेशन रोको',
    ])
  ) {
    return {
      intent: 'nav_stop',
      responseText: localizedText(
        currentLanguage,
        'Checking whether to stop active navigation.',
        'ನ್ಯಾವಿಗೇಷನ್ ನಿಲ್ಲಿಸಲು ದೃಢೀಕರಣ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.',
        'नेविगेशन रोकने की पुष्टि की जा रही है।'
      ),
      action: { type: 'nav_stop' },
      suggestedRoute: '/navigation',
      requiresConfirmation: true,
    };
  }

  if (
    includesAny(lower, ['simulate next step', 'next simulated step', 'simulate turn'])
  ) {
    return {
      intent: 'nav_simulate_step',
      responseText: localizedText(
        currentLanguage,
        'Advancing simulated walking route step.',
        'ಸಿಮ್ಯುಲೇಟೆಡ್ ನಡಿಗೆ ಹಂತವನ್ನು ಮುಂದುವರಿಸಲಾಗುತ್ತಿದೆ.',
        'सिमुलेटेड पैदल मार्ग का अगला चरण चलाया जा रहा है।'
      ),
      action: { type: 'nav_simulate_step' },
      suggestedRoute: '/navigation',
    };
  }

  const navOptionMatch = lower.match(
    /(?:select\s+option|choose\s+option|option|choose|ಆಯ್ಕೆ|विकल्प)\s*(\d+)/i
  );
  if (navOptionMatch) {
    const optionIndex = Number(navOptionMatch[1]);
    return {
      intent: 'nav_select_option',
      responseText: localizedText(
        currentLanguage,
        `Selecting destination option ${optionIndex}.`,
        `ಗಮ್ಯಸ್ಥಾನ ಆಯ್ಕೆ ${optionIndex} ಅನ್ನು ಆಯ್ಕೆಮಾಡಲಾಗುತ್ತಿದೆ.`,
        `गंतव्य विकल्प ${optionIndex} चुना जा रहा है।`
      ),
      action: { type: 'nav_select_option', optionIndex },
      params: { optionIndex },
      suggestedRoute: '/navigation',
    };
  }

  if (
    !includesAny(lower, [
      'camera',
      'ai vision',
      'vision',
      'document',
      'pdf',
      'settings',
      'dashboard',
      'home',
      'work assistant',
      'voice assistant',
      'ಕ್ಯಾಮೆರಾ',
      'ಡಾಕ್ಯುಮೆಂಟ್',
      'ಸೆಟ್ಟಿಂಗ್ಸ್',
      'कैमरा',
      'दस्तावेज़',
      'सेटिंग्स',
    ]) &&
    includesAny(lower, [
      'take me to',
      'navigate to',
      'find the nearest',
      'find nearest',
      'find nearby',
      'show nearby',
      'nearest available place',
      'nearest place',
      'closest place',
      'nearest hospital',
      'nearby hospital',
      'nearest pharmacy',
      'nearby pharmac',
      'nearest atm',
      'nearby atm',
      'nearest bus stop',
      'nearby bus stop',
      'nearest railway',
      'nearby railway',
      'nearest college',
      'nearest restaurant',
      'nearby restaurant',
      'nearest shopping',
      'directions to',
      'walk to',
      'ಹತ್ತಿರದ',
      'ಕರೆದೊಯ್ಯಿರಿ',
      'ದಾರಿ ತೋರಿಸಿ',
      'नजदीकी',
      'ले चलो',
      'रास्ता बताओ',
      'पास का',
    ])
  ) {
    const isNearestAvailableQuery = includesAny(lower, [
      'nearest available place',
      'closest available place',
      'nearest place',
      'closest place',
      'ಅತ್ಯಂತ ಹತ್ತಿರದ ಸ್ಥಳ',
      'सबसे नजदीकी स्थान',
    ]);
    const stripped = isNearestAvailableQuery
      ? 'nearest_available'
      : cleaned
          .replace(
            /^(?:please\s+)?(?:tell me|show me|take me to|navigate to|find the nearest|find nearest|find nearby|show nearby|search nearby|search nearest|directions to|walk to|go to)\s+/i,
            ''
          )
          .replace(/^(?:the|my|a|an)\s+/i, '')
          .replace(/(?:ಕರೆದೊಯ್ಯಿರಿ|ಹುಡುಕಿ|ದಾರಿ ತೋರಿಸಿ|ಲೆ ಚಲೋ|ले चलो|ढूंढो|रास्ता बताओ)$/i, '')
          .trim();

    return {
      intent: 'nav_find_place',
      responseText: localizedText(
        currentLanguage,
        stripped
          ? `Searching nearby options for ${stripped}.`
          : 'Please say which destination you want to find, such as nearest hospital or bus stop.',
        stripped
          ? `${stripped} ಗಾಗಿ ಹತ್ತಿರದ ಸ್ಥಳಗಳನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ.`
          : 'ದಯವಿಟ್ಟು ಆಸ್ಪತ್ರೆ ಅಥವಾ ಬಸ್ ನಿಲ್ದಾಣದಂತಹ ಗಮ್ಯಸ್ಥಾನವನ್ನು ಹೇಳಿ.',
        stripped
          ? `${stripped} के लिए पास के स्थान खोजे जा रहे हैं।`
          : 'कृपया बताएं कि आप कहाँ जाना चाहते हैं, जैसे नजदीकी अस्पताल या बस स्टॉप।'
      ),
      action: { type: 'nav_find_place', query: stripped || cleaned },
      params: { query: stripped || cleaned },
      suggestedRoute: '/navigation',
    };
  }

  if (
    includesAny(lower, [
      'open navigation',
      'open smart navigation',
      'open voice navigation',
      'start smart navigation',
      'smart navigation',
      'voice navigation',
      'open map',
      'ನ್ಯಾವಿಗೇಷನ್ ತೆರೆಯಿರಿ',
      'ಮ್ಯಾಪ್ ತೆರೆಯಿರಿ',
      'नेविगेशन खोलो',
      'मैप खोलो',
    ])
  ) {
    return {
      intent: 'open_navigation',
      responseText: localizedText(
        currentLanguage,
        'Opening Smart Voice Navigation. Say Take me to the nearest hospital or Where am I now.',
        'ಸ್ಮಾರ್ಟ್ ವಾಯ್ಸ್ ನ್ಯಾವಿಗೇಷನ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'स्मार्ट वॉइस नेविगेशन खोला जा रहा है।'
      ),
      action: { type: 'navigate', route: '/navigation' },
      suggestedRoute: '/navigation',
    };
  }

  // 1. Contextual screen description ("What can I do here?")
  if (
    includesAny(lower, [
      'what can i do here',
      'screen help',
      'available actions',
      'what is on this screen',
      'ಈ ಪರದೆಯಲ್ಲಿ ಏನು',
      'ಇಲ್ಲಿ ಏನು ಮಾಡಬಹುದು',
      'इस स्क्रीन पर क्या',
      'यहाँ क्या कर सकता',
      'यहां क्या कर सकता',
    ])
  ) {
    return {
      intent: 'explain_current_screen',
      responseText: localizedText(
        currentLanguage,
        'Checking available actions on this screen.',
        'ಈ ಪರದೆಯ ಲಭ್ಯವಿರುವ ಕ್ರಿಯೆಗಳನ್ನು ಓದಲಾಗುತ್ತಿದೆ.',
        'इस स्क्रीन के उपलब्ध विकल्प बताए जा रहे हैं।'
      ),
      action: { type: 'explain_current_screen' },
    };
  }

  // 1B. First-time Onboarding & Pre-auth voice navigation
  if (
    includesAny(lower, [
      'guest mode',
      'guest demo',
      'continue as guest',
      'explore as guest',
      'ಗೆಸ್ಟ್',
      'ಅತಿಥಿ',
      'गेस्ट',
      'अतिथि',
    ])
  ) {
    return {
      intent: 'auth_guest_demo',
      responseText: localizedText(
        currentLanguage,
        'Continuing in Guest Demo Mode.',
        'ಗೆಸ್ಟ್ ಡೆಮೊ ಮೋಡ್‌ನಲ್ಲಿ ಮುಂದುವರಿಯಲಾಗುತ್ತಿದೆ.',
        'गेस्ट डेमो मोड में आगे बढ़ रहे हैं।'
      ),
      action: { type: 'auth_guest_demo' },
    };
  }

  if (context.currentScreen === 'onboarding') {
    if (
      includesAny(lower, [
        'skip onboarding',
        'skip',
        'ಸ್ಕಿಪ್',
        'छोड़ें',
      ])
    ) {
      return {
        intent: 'onboarding_skip',
        responseText: localizedText(
          currentLanguage,
          'Skipping onboarding.',
          'ಪರಿಚಯವನ್ನು ಬಿಟ್ಟು ಮುಂದೆ ಹೋಗಲಾಗುತ್ತಿದೆ.',
          'परिचय छोड़कर आगे बढ़ रहे हैं।'
        ),
        action: { type: 'onboarding_skip' },
      };
    }

    if (
      includesAny(lower, [
        'next',
        'continue',
        'finish',
        'ಮುಂದೆ',
        'ಆರಂಭಿಸಿ',
        'अगला',
        'आगे',
      ])
    ) {
      return {
        intent: 'onboarding_next',
        responseText: localizedText(
          currentLanguage,
          'Moving to next step.',
          'ಮುಂದಿನ ಹಂತಕ್ಕೆ ಹೋಗಲಾಗುತ್ತಿದೆ.',
          'अगले चरण पर जा रहे हैं।'
        ),
        action: { type: 'onboarding_next' },
      };
    }

    if (
      includesAny(lower, ['previous', 'earlier', 'ಹಿಂದಿನ', 'पिछला'])
    ) {
      return {
        intent: 'onboarding_prev',
        responseText: localizedText(
          currentLanguage,
          'Going to previous step.',
          'ಹಿಂದಿನ ಹಂತಕ್ಕೆ ಹೋಗಲಾಗುತ್ತಿದೆ.',
          'पिछले चरण पर जा रहे हैं।'
        ),
        action: { type: 'onboarding_prev' },
      };
    }
  }

  // 2. Navigation: Go back / Go home
  const strippedPunct = lower.replace(/[.!?,]+$/g, '').trim();
  if (
    strippedPunct === 'back' ||
    strippedPunct === 'previous' ||
    includesAny(lower, [
      'go back',
      'previous screen',
      'previous page',
      'return to previous screen',
      'return to previous page',
      'return to the previous screen',
      'return to the previous page',
      'navigate back',
      'return back',
      'ಹಿಂದಕ್ಕೆ ಹೋಗಿ',
      'ಹಿಂದೆ ಹೋಗಿ',
      'ಹಿಂದಿನ ಪರದೆ',
      'ಹಿಂದೆ',
      'ವಾಪಸ್',
      'पीछे जाओ',
      'वापस जाओ',
      'पिछली स्क्रीन',
      'पिछला पेज',
      'वापस',
    ])
  ) {
    return {
      intent: 'go_back',
      responseText: localizedText(
        currentLanguage,
        'Going back.',
        'ಹಿಂದಕ್ಕೆ ಹೋಗಲಾಗುತ್ತಿದೆ.',
        'पीछे जा रहे हैं।'
      ),
      action: { type: 'go_back' },
    };
  }

  if (
    includesAny(lower, [
      'go to home',
      'go home',
      'open home',
      'back to home',
      'home screen',
      'ಮುಖಪುಟಕ್ಕೆ',
      'ಮುಖಪುಟ',
      'होम पर',
      'होम स्क्रीन',
    ])
  ) {
    return {
      intent: 'go_home',
      responseText: localizedText(
        currentLanguage,
        'Returning to the main dashboard.',
        'ಮುಖ್ಯ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಹಿಂತಿರುಗಲಾಗುತ್ತಿದೆ.',
        'मुख्य डैशबोर्ड पर वापस जा रहे हैं।'
      ),
      action: { type: 'navigate', route: '/dashboard' },
      suggestedRoute: '/dashboard',
    };
  }

  // 3. Contextual follow-ups
  if (
    !includesAny(lower, ['paragraph', 'description', 'ಪ್ಯಾರಾ', 'ವಿವರಣೆ', 'पैराग्राफ', 'विवरण']) &&
    includesAny(lower, [
      'repeat instructions',
      'repeat that',
      'say that again',
      'say again',
      'repeat',
      'ಮತ್ತೆ ಹೇಳಿ',
      'दोहराएं',
      'फिर से बोलें',
    ])
  ) {
    if (context.lastAssistantResponse) {
      return {
        intent: 'follow_up_repeat',
        responseText: context.lastAssistantResponse,
        action: { type: 'repeat_last' },
      };
    }
    return {
      intent: 'follow_up_repeat',
      action: { type: 'repeat_last' },
      responseText: localizedText(
        currentLanguage,
        'There is no previous response in this session to repeat yet.',
        'ಮತ್ತೆ ಹೇಳಲು ಈ ಸೆಷನ್‌ನಲ್ಲಿ ಹಿಂದಿನ ಉತ್ತರವಿಲ್ಲ.',
        'दोहराने के लिए इस सत्र में अभी कोई पिछला उत्तर नहीं है।'
      ),
    };
  }

  if (
    includesAny(lower, [
      'open it',
      'go there',
      'take me there',
      'open that',
      'launch it',
    ]) &&
    context.lastSuggestedRoute
  ) {
    return {
      intent: 'follow_up_open',
      responseText: localizedText(
        currentLanguage,
        'Opening that screen for you now.',
        'ಆ ಪರದೆಯನ್ನು ಈಗ ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'वह स्क्रीन अभी खोली जा रही है।'
      ),
      action: { type: 'navigate', route: context.lastSuggestedRoute },
    };
  }

  if (
    includesAny(lower, ['turn it off', 'undo that', 'revert', 'switch back']) &&
    context.lastIntent === 'toggle_high_contrast'
  ) {
    const nextEnabled = !(context.lastHighContrastChange ?? true);
    return {
      intent: 'toggle_high_contrast',
      responseText: nextEnabled
        ? 'High contrast mode turned back on.'
        : 'High contrast mode turned off.',
      action: { type: 'set_high_contrast', enabled: nextEnabled },
    };
  }

  // 4. Stop speaking
  if (
    includesAny(lower, [
      'stop speaking',
      'stop reading',
      'be quiet',
      'mute',
      'ನಿಲ್ಲಿಸು',
      'ಬಂದ್ ಮಾಡಿ',
      'बंद करो',
      'चुप',
    ])
  ) {
    return {
      intent: 'stop_speaking',
      responseText: localizedText(
        currentLanguage,
        'Speech stopped.',
        'ಧ್ವನಿ ನಿಲ್ಲಿಸಲಾಗಿದೆ.',
        'आवाज़ रोक दी गई है।'
      ),
      action: { type: 'stop_speaking' },
    };
  }

  // 5. Voice Assistant screen navigation
  if (
    includesAny(lower, [
      'open voice assistant',
      'voice assistant',
      'start conversation',
      'ask the assistant',
      'ಧ್ವನಿ ಸಹಾಯಕ',
      'ವಾಯ್ಸ್ ಅಸಿಸ್ಟೆಂಟ್',
      'वॉइस असिस्टेंट',
      'बातचीत शुरू',
    ])
  ) {
    return {
      intent: 'open_voice_assistant',
      responseText: localizedText(
        currentLanguage,
        'Opening Voice Assistant.',
        'ಧ್ವನಿ ಸಹಾಯಕವನ್ನು ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'वॉइस असिस्टेंट खोल रहे हैं।'
      ),
      action: { type: 'navigate', route: '/voice-assistant' },
      suggestedRoute: '/voice-assistant',
    };
  }

  // 6. Language switching
  if (
    includesAny(lower, ['kannada', 'ಕನ್ನಡ', 'कन्नड़']) &&
    includesAny(lower, [
      'switch',
      'change',
      'language',
      'speak',
      'use',
      'ಬದಲಾಯಿಸಿ',
      'ಭಾಷೆ',
      'बदलें',
      'भाषा',
    ])
  ) {
    return {
      intent: 'change_language',
      responseText: 'ಧ್ವನಿ ಮತ್ತು ಸಹಾಯಕ ಭಾಷೆಯನ್ನು ಕನ್ನಡಕ್ಕೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.',
      action: { type: 'set_language', language: 'kn' },
    };
  }

  if (
    includesAny(lower, ['hindi', 'हिन्दी', 'हिंदी', 'ಹಿಂದಿ']) &&
    includesAny(lower, [
      'switch',
      'change',
      'language',
      'speak',
      'use',
      'ಬದಲಾಯಿಸಿ',
      'ಭಾಷೆ',
      'बदलें',
      'भाषा',
    ])
  ) {
    return {
      intent: 'change_language',
      responseText: 'आवाज़ और सहायक भाषा को हिन्दी में बदल दिया गया है।',
      action: { type: 'set_language', language: 'hi' },
    };
  }

  if (
    includesAny(lower, ['english', 'ಇಂಗ್ಲಿಷ್', 'अंग्रेज़ी', 'अंग्रेजी']) &&
    includesAny(lower, [
      'switch',
      'change',
      'language',
      'speak',
      'use',
      'ಬದಲಾಯಿಸಿ',
      'ಭಾಷೆ',
      'बदलें',
      'भाषा',
    ])
  ) {
    return {
      intent: 'change_language',
      responseText: 'Voice and assistant language switched to English.',
      action: { type: 'set_language', language: 'en' },
    };
  }

  if (
    includesAny(lower, [
      'change language',
      'switch language',
      'ಭಾಷೆ ಬದಲಾಯಿಸಿ',
      'भाषा बदलें',
    ])
  ) {
    return {
      intent: 'open_settings',
      responseText: localizedText(
        currentLanguage,
        'Opening Accessibility Settings to change language.',
        'ಭಾಷೆ ಬದಲಾಯಿಸಲು ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'भाषा बदलने के लिए सेटिंग्स खोल रहे हैं।'
      ),
      action: { type: 'navigate', route: '/accessibility-settings' },
      suggestedRoute: '/accessibility-settings',
      params: { section: 'language' },
    };
  }

  // 7. Theme, Contrast, Speech Volume & Rate, Font Size
  if (
    includesAny(lower, [
      'dark mode',
      'dark theme',
      'enable dark',
      'ಡಾರ್ಕ್ ಮೋಡ್',
      'डार्क मोड',
    ])
  ) {
    return {
      intent: 'set_theme_mode',
      responseText: localizedText(
        currentLanguage,
        'Dark mode enabled.',
        'ಡಾರ್ಕ್ ಮೋಡ್ ಸಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ.',
        'डार्क मोड चालू कर दिया गया है।'
      ),
      action: { type: 'set_theme_mode', themeMode: 'dark' },
    };
  }

  if (
    includesAny(lower, [
      'light mode',
      'light theme',
      'enable light',
      'ಲೈಟ್ ಮೋಡ್',
      'लाइट मोड',
    ])
  ) {
    return {
      intent: 'set_theme_mode',
      responseText: localizedText(
        currentLanguage,
        'Light mode enabled.',
        'ಲೈಟ್ ಮೋಡ್ ಸಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ.',
        'लाइट मोड चालू कर दिया गया है।'
      ),
      action: { type: 'set_theme_mode', themeMode: 'light' },
    };
  }

  if (
    includesAny(lower, [
      'speech volume',
      'voice volume',
      'louder',
      'increase volume',
      'decrease volume',
      'softer',
      'ಶಬ್ದ ಹೆಚ್ಚಿಸಿ',
      'आवाज़ बढ़ाएं',
      'वॉल्यूम बढ़ाएं',
    ])
  ) {
    const down = includesAny(lower, ['decrease', 'lower', 'softer', 'quieter', 'कम']);
    const nextVolume = down
      ? Math.max(0.4, Number((currentSpeechVolume - 0.15).toFixed(2)))
      : Math.min(1.0, Number((currentSpeechVolume + 0.15).toFixed(2)));
    const pct = Math.round(nextVolume * 100);
    return {
      intent: 'change_speech_volume',
      responseText: localizedText(
        currentLanguage,
        nextVolume === currentSpeechVolume && !down
          ? 'Speech volume is already at 100%.'
          : `Speech volume updated to ${pct}%.`,
        `ಧ್ವನಿ ಪ್ರಮಾಣವನ್ನು ${pct}% ಗೆ ಹೊಂದಿಸಲಾಗಿದೆ.`,
        `बोलने का वॉल्यूम ${pct}% पर सेट किया गया है।`
      ),
      action: { type: 'set_speech_volume', volume: nextVolume },
    };
  }

  if (
    includesAny(lower, [
      'test speech',
      'test voice',
      'test speech rate',
      'ಧ್ವನಿ ಪರೀಕ್ಷಿಸಿ',
      'आवाज़ की जाँच',
    ])
  ) {
    return {
      intent: 'test_speech',
      responseText: localizedText(
        currentLanguage,
        'Testing speech playback.',
        'ಧ್ವನಿ ವೇಗವನ್ನು ಪರೀಕ್ಷಿಸಲಾಗುತ್ತಿದೆ.',
        'बोलने की गति की जाँच की जा रही है।'
      ),
      action: { type: 'test_speech' },
    };
  }

  const explicitRateMatch = lower.match(
    /(0\.75|1\.75|1\.25|2(?:\.0)?|1(?:\.0)?)\s*x?\b/
  );
  if (
    (explicitRateMatch &&
      includesAny(lower, [
        'speech',
        'rate',
        'speed',
        'voice',
        'ವೇಗ',
        'गति',
      ])) ||
    includesAny(lower, [
      'maximum speed',
      'max speed',
      'slightly fast',
      'speech rate to',
      'speech speed to',
    ])
  ) {
    let nextRate: SpeechRateOption = currentSpeechRate;
    if (explicitRateMatch) {
      const parsed = Number(explicitRateMatch[1]);
      if (parsed === 0.75) nextRate = 0.75;
      else if (parsed === 1) nextRate = 1;
      else if (parsed === 1.25) nextRate = 1.25;
      else if (parsed === 1.75) nextRate = 1.75;
      else if (parsed === 2) nextRate = 2;
    } else if (includesAny(lower, ['maximum', 'max speed'])) {
      nextRate = 2;
    } else if (lower.includes('slightly fast')) {
      nextRate = 1.25;
    } else if (lower.includes('faster')) {
      nextRate = 1.75;
    } else if (lower.includes('normal')) {
      nextRate = 1;
    } else if (includesAny(lower, ['slow', 'ನಿಧಾನ', 'धीरे'])) {
      nextRate = 0.75;
    }

    const rateLabel =
      nextRate === 2 ? '2x' : nextRate === 1 ? '1x' : `${nextRate}x`;
    return {
      intent: 'change_speech_rate',
      responseText: localizedText(
        currentLanguage,
        `Speech rate changed to ${rateLabel}.`,
        `ಧ್ವನಿ ವೇಗವನ್ನು ${rateLabel} ಗೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.`,
        `बोलने की गति ${rateLabel} पर बदल दी गई है।`
      ),
      action: { type: 'set_speech_rate', speechRate: nextRate },
    };
  }

  if (
    includesAny(lower, [
      'speech rate',
      'speech speed',
      'speak faster',
      'speak slower',
      'ವೇಗವಾಗಿ',
      'ನಿಧಾನವಾಗಿ',
      'तेज़ बोलें',
      'धीरे बोलें',
    ])
  ) {
    const rates: SpeechRateOption[] = [0.75, 1, 1.25, 1.75, 2];
    const idx = Math.max(0, rates.indexOf(currentSpeechRate));
    const slower = includesAny(lower, ['slower', 'slow', 'ನಿಧಾನ', 'धीरे']);
    const nextRate = slower
      ? rates[Math.max(0, idx - 1)]
      : rates[Math.min(rates.length - 1, idx + 1)];
    const rateLabel =
      nextRate === 2 ? '2x' : nextRate === 1 ? '1x' : `${nextRate}x`;
    return {
      intent: 'change_speech_rate',
      responseText: localizedText(
        currentLanguage,
        `Speech rate changed to ${rateLabel}.`,
        `ಧ್ವನಿ ವೇಗವನ್ನು ${rateLabel} ಗೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.`,
        `बोलने की गति ${rateLabel} पर बदल दी गई है।`
      ),
      action: { type: 'set_speech_rate', speechRate: nextRate },
    };
  }

  if (
    includesAny(lower, [
      'stop continuous listening',
      'stop listening',
      'disable continuous listening',
      'disable listening',
      'turn off continuous listening',
      'turn off listening',
      'stop hands free',
      'turn off hands free',
      'exit hands free',
      'ನಿರಂತರ ಆಲಿಸುವಿಕೆ ನಿಲ್ಲಿಸಿ',
      'ಹ್ಯಾಂಡ್ಸ್ ಫ್ರೀ ನಿಲ್ಲಿಸಿ',
      'लगातार सुनना बंद',
      'हैंड्स फ्री बंद',
    ])
  ) {
    return {
      intent: 'toggle_continuous_listening',
      responseText: localizedText(
        currentLanguage,
        'Continuous hands-free listening disabled.',
        'ನಿರಂತರ ಹ್ಯಾಂಡ್ಸ್-ಫ್ರೀ ಆಲಿಸುವಿಕೆಯನ್ನು ಆಫ್ ಮಾಡಲಾಗಿದೆ.',
        'निरंतर हैंड्स-फ्री सुनना बंद कर दिया गया है।'
      ),
      action: { type: 'set_continuous_listening', enabled: false },
      params: { enabled: false },
    };
  }

  if (
    includesAny(lower, [
      'continuous listening',
      'hands free mode',
      'hands-free mode',
      'hands free listening',
      'keep listening',
      'start hands free',
      'ನಿರಂತರ ಆಲಿಸುವಿಕೆ',
      'ಹ್ಯಾಂಡ್ಸ್ ಫ್ರೀ',
      'लगातार सुनना',
      'हैंड्स फ्री',
    ])
  ) {
    return {
      intent: 'toggle_continuous_listening',
      responseText: localizedText(
        currentLanguage,
        'Continuous hands-free listening enabled. Speak into your earphone anytime.',
        'ನಿರಂತರ ಹ್ಯಾಂಡ್ಸ್-ಫ್ರೀ ಆಲಿಸುವಿಕೆ ಆನ್ ಮಾಡಲಾಗಿದೆ.',
        'निरंतर हैंड्स-फ्री सुनना चालू कर दिया गया है। कभी भी अपने ईयरफोन में बोलें।'
      ),
      action: { type: 'set_continuous_listening', enabled: true },
      params: { enabled: true },
    };
  }

  if (
    includesAny(lower, [
      'disable wake word',
      'turn off wake word',
      'stop wake word',
      'ವೇಕ್ ವರ್ಡ್ ನಿಲ್ಲಿಸಿ',
      'वेक वर्ड बंद',
    ])
  ) {
    return {
      intent: 'toggle_wake_word',
      responseText: localizedText(
        currentLanguage,
        'Wake word requirement disabled. Hands-free mode will listen directly without saying Hey VisionMate.',
        'ವೇಕ್ ವರ್ಡ್ ಆಫ್ ಮಾಡಲಾಗಿದೆ.',
        'वेक वर्ड बंद कर दिया गया है।'
      ),
      action: { type: 'set_wake_word', enabled: false },
      params: { enabled: false },
    };
  }

  if (
    includesAny(lower, [
      'enable wake word',
      'turn on wake word',
      'use wake word',
      'wake word',
      'ವೇಕ್ ವರ್ಡ್',
      'वेक वर्ड',
    ])
  ) {
    return {
      intent: 'toggle_wake_word',
      responseText: localizedText(
        currentLanguage,
        'Wake word activated. In hands-free mode, say Hey VisionMate to start a voice command.',
        'ವೇಕ್ ವರ್ಡ್ ಆನ್ ಮಾಡಲಾಗಿದೆ. ಧ್ವನಿ ಆಜ್ಞೆ ಪ್ರಾರಂಭಿಸಲು ಹೇ ವಿಷನ್‌ಮೇಟ್ ಎಂದು ಹೇಳಿ.',
        'वेक वर्ड चालू हो गया है। वॉइस कमांड शुरू करने के लिए हे विज़नमेट बोलें।'
      ),
      action: { type: 'set_wake_word', enabled: true },
      params: { enabled: true },
    };
  }

  if (
    includesAny(lower, [
      'high contrast',
      'contrast',
      'ಹೈ ಕಾಂಟ್ರಾಸ್ಟ್',
      'हाई कंट्रास्ट',
    ])
  ) {
    const turnOff = includesAny(lower, [
      'off',
      'disable',
      'turn off',
      'ಆಫ್',
      'ಬೇಡ',
      'बंद',
    ]);
    const enabled = !turnOff;
    return {
      intent: 'toggle_high_contrast',
      responseText: enabled
        ? localizedText(
            currentLanguage,
            'High contrast mode is now enabled.',
            'ಹೈ ಕಾಂಟ್ರಾಸ್ಟ್ ಮೋಡ್ ಆನ್ ಮಾಡಲಾಗಿದೆ.',
            'हाई कंट्रास्ट मोड चालू कर दिया गया है।'
          )
        : localizedText(
            currentLanguage,
            'High contrast mode is now disabled.',
            'ಹೈ ಕಾಂಟ್ರಾಸ್ಟ್ ಮೋಡ್ ಆಫ್ ಮಾಡಲಾಗಿದೆ.',
            'हाई कंट्रास्ट मोड बंद कर दिया गया है।'
          ),
      action: { type: 'set_high_contrast', enabled },
    };
  }

  const isContextualLarger =
    context.lastIntent === 'change_font_size' &&
    includesAny(lower, ['make it larger', 'bigger', 'more', 'too small']);
  if (
    isContextualLarger ||
    includesAny(lower, [
      'larger text',
      'bigger text',
      'increase text',
      'bigger font',
      'increase font',
      'large font',
      'make it larger',
      'ಪಠ್ಯದ ಗಾತ್ರ ಹೆಚ್ಚಿಸಿ',
      'टेक्स्ट बड़ा',
      'फ़ॉन्ट बड़ा',
    ])
  ) {
    const scales: FontScaleOption[] = [1, 1.2, 1.4, 1.6];
    const currentIndex = scales.indexOf(currentFontScale);
    const nextScale = scales[Math.min(currentIndex + 1, scales.length - 1)];
    return {
      intent: 'change_font_size',
      responseText:
        nextScale === currentFontScale
          ? 'Text size is already at maximum (1.6x).'
          : `Text size increased to ${nextScale}x.`,
      action: { type: 'set_font_scale', fontScale: nextScale },
    };
  }

  const isContextualSmaller =
    context.lastIntent === 'change_font_size' &&
    includesAny(lower, ['make it smaller', 'smaller', 'too big']);
  if (
    isContextualSmaller ||
    includesAny(lower, [
      'smaller text',
      'decrease text',
      'smaller font',
      'decrease font',
      'normal text',
      'टेक्स्ट छोटा',
    ])
  ) {
    const scales: FontScaleOption[] = [1, 1.2, 1.4, 1.6];
    const currentIndex = scales.indexOf(currentFontScale);
    const nextScale = scales[Math.max(currentIndex - 1, 0)];
    return {
      intent: 'change_font_size',
      responseText:
        nextScale === currentFontScale
          ? 'Text size is already at standard (1.0x).'
          : `Text size adjusted to ${nextScale}x.`,
      action: { type: 'set_font_scale', fontScale: nextScale },
    };
  }

  // 7.5 Smart Memory (Voice notes, natural-language recall, memory management)
  if (
    includesAny(lower, [
      'open smart memory',
      'smart memory',
      'my memories',
      'open memory',
      'ಸ್ಮಾರ್ಟ್ ಮೆಮೊರಿ',
      'स्मार्ट मेमोरी',
      'मेरी यादें',
    ]) &&
    !includesAny(lower, ['save', 'remember', 'delete', 'update', 'find', 'what', 'show my recent'])
  ) {
    return {
      intent: 'open_smart_memory',
      responseText: localizedText(
        currentLanguage,
        'Opening Smart Memory.',
        'ಸ್ಮಾರ್ಟ್ ಮೆಮೊರಿ ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'स्मार्ट मेमोरी खोल रहे हैं।'
      ),
      action: { type: 'navigate', route: '/smart-memory' },
      suggestedRoute: '/smart-memory',
    };
  }

  // Delete notes by date range ("Delete all notes from last month")
  if (
    includesAny(lower, ['delete all notes', 'delete notes from', 'clear notes from', 'ನೋಟ್ಸ್ ಅಳಿಸಿ', 'नोट्स हटाओ']) &&
    includesAny(lower, ['last month', 'yesterday', 'today', 'last week', 'ಹಿಂದಿನ ತಿಂಗಳ', 'ನಿನ್ನೆ', 'पिछले महीने', 'कल'])
  ) {
    const dateFilter = includesAny(lower, ['last month', 'ಹಿಂದಿನ ತಿಂಗಳ', 'पिछले महीने'])
      ? 'last_month'
      : includesAny(lower, ['last week', 'ಹಿಂದಿನ ವಾರ', 'पिछले हफ्ते'])
        ? 'last_week'
        : includesAny(lower, ['yesterday', 'ನಿನ್ನೆ', 'कल'])
          ? 'yesterday'
          : 'today';
    return {
      intent: 'memory_delete_range',
      responseText: localizedText(
        currentLanguage,
        `Checking notes from ${dateFilter.replace('_', ' ')} to delete.`,
        'ಅಳಿಸಲು ನೋಟ್ಸ್ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.',
        'हटाने के लिए नोट्स देखे जा रहे हैं।'
      ),
      action: { type: 'memory_delete_range', dateFilter },
    };
  }

  // Delete single memory ("Delete my old assignment note")
  if (
    includesAny(lower, ['delete my ', 'delete note', 'delete memory', 'remove note', 'remove memory', 'ನೋಟ್ ಅಳಿಸಿ', 'नोट हटाओ']) &&
    !includesAny(lower, ['document', 'pdf'])
  ) {
    const targetQuery = cleaned
      .replace(/^(?:please\s+)?(?:delete|remove)\s+(?:my\s+|the\s+)?(?:note|memory)?\s*/i, '')
      .replace(/\s+(?:note|memory)$/i, '')
      .trim();
    return {
      intent: 'memory_delete',
      responseText: localizedText(
        currentLanguage,
        'Finding the memory you want to delete.',
        'ಅಳಿಸಲು ಬೇಕಾದ ಮೆಮೊರಿಯನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ.',
        'हटाने के लिए मेमोरी खोजी जा रही है।'
      ),
      action: { type: 'memory_delete', targetQuery: targetQuery || cleaned },
    };
  }

  // Update memory ("Update Rahul's phone number to 9988776655" / "Update Rahul's phone number")
  if (
    includesAny(lower, ['update ', 'change ', 'ಅಪ್ಡೇಟ್', 'अपडेट', 'बदलो']) &&
    includesAny(lower, ['phone number', 'number', 'address', 'note', 'memory', 'deadline', 'ಫೋನ್', 'ನೋಟ್', 'नंबर', 'नोट'])
  ) {
    const targetQuery = cleaned
      .replace(/^(?:please\s+)?(?:update|change)\s+(?:my\s+)?/i, '')
      .split(/\s+(?:to|with)\s+/i)[0]
      .trim();
    return {
      intent: 'memory_update',
      responseText: localizedText(
        currentLanguage,
        'Finding the memory to update.',
        'ಅಪ್ಡೇಟ್ ಮಾಡಲು ಮೆಮೊರಿಯನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ.',
        'अपडेट करने के लिए मेमोरी खोजी जा रही है।'
      ),
      action: { type: 'memory_update', targetQuery: targetQuery || cleaned, utterance: cleaned },
    };
  }

  // Read latest note
  if (
    includesAny(lower, [
      'read my latest note',
      'read latest note',
      'read my last note',
      'latest memory',
      'ಇತ್ತೀಚಿನ ನೋಟ್ ಓದಿ',
      'नवीनतम नोट पढ़ो',
    ])
  ) {
    return {
      intent: 'memory_read_latest',
      responseText: localizedText(
        currentLanguage,
        'Reading your latest saved memory.',
        'ನಿಮ್ಮ ಇತ್ತೀಚಿನ ಉಳಿಸಿದ ಮೆಮೊರಿಯನ್ನು ಓದಲಾಗುತ್ತಿದೆ.',
        'आपकी नवीनतम सेव की गई मेमोरी पढ़ी जा रही है।'
      ),
      action: { type: 'memory_read_latest' },
    };
  }

  // List recent notes / saved addresses / contacts / important notes
  if (
    includesAny(lower, [
      'show my recent notes',
      'show recent notes',
      'recent memories',
      'find my saved addresses',
      'show my saved addresses',
      'saved addresses',
      'saved contacts',
      'important notes',
      'important memories',
      'ಇತ್ತೀಚಿನ ನೋಟ್ಸ್ ತೋರಿಸಿ',
      'हाल के नोट्स दिखाओ',
    ])
  ) {
    const category = includesAny(lower, ['address', 'ವಿಳಾಸ', 'पता'])
      ? 'Addresses and Locations'
      : includesAny(lower, ['contact', 'phone', 'ಸಂಪರ್ಕ', 'संपर्क'])
        ? 'Contacts and Phone Numbers'
        : undefined;
    return {
      intent: 'memory_list_recent',
      responseText: localizedText(
        currentLanguage,
        'Checking your saved memories.',
        'ನಿಮ್ಮ ಉಳಿಸಿದ ಮೆಮೊರಿಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.',
        'आपकी सेव की गई मेमोरी देखी जा रही हैं।'
      ),
      action: { type: 'memory_list_recent', category },
    };
  }

  // Save a memory via voice ("Remember ...", "Save my ...", "Save this information ...")
  if (
    (includesAny(lower, [
      'remember ',
      'save this information',
      'save this as an important note',
      'save my ',
      'save note',
      'note that ',
      'ನೆನಪಿಟ್ಟುಕೊಳ್ಳಿ',
      'ನೆನಪಿಡಿ',
      'ಉಳಿಸಿ',
      'याद रखो',
      'याद रखना',
      'सेव करो',
    ]) ||
      /^remember\b/i.test(cleaned)) &&
    !includesAny(lower, ['what ', 'which ', 'when ', 'where ', 'find ', 'did i save', 'i saved']) &&
    !includesAny(lower, ['resume', 'document', 'pdf', 'emergency'])
  ) {
    return {
      intent: 'memory_save',
      responseText: localizedText(
        currentLanguage,
        'Preparing your memory note.',
        'ನಿಮ್ಮ ಮೆಮೊರಿ ನೋಟ್ ಸಿದ್ಧಪಡಿಸಲಾಗುತ್ತಿದೆ.',
        'आपका मेमोरी नोट तैयार किया जा रहा है।'
      ),
      action: { type: 'memory_save', utterance: cleaned },
    };
  }

  // Natural-language personal recall
  if (
    includesAny(lower, [
      'did i save',
      'i saved',
      'i told you',
      'saved yesterday',
      'saved today',
      'saved last week',
      'saved about',
      'find the note about',
      'find note about',
      'show me everything i saved',
      'important information did i save',
      'assignment deadline',
      'phone number',
      'contact number',
      'what address',
      'ಯಾವ ಫೋನ್ ನಂಬರ್',
      'ನಿನ್ನೆ ಉಳಿಸಿದ',
      'मेमोरी खोजें',
      'कल सेव किया',
      'फ़ोन नंबर क्या',
    ]) &&
    !includesAny(lower, ['call ', 'ಕರೆ ', 'कॉल '])
  ) {
    return {
      intent: 'memory_recall',
      responseText: localizedText(
        currentLanguage,
        'Searching your saved memories.',
        'ನಿಮ್ಮ ಉಳಿಸಿದ ಮೆಮೊರಿಗಳಲ್ಲಿ ಹುಡುಕಲಾಗುತ್ತಿದೆ.',
        'आपकी सेव की गई मेमोरी में खोजा जा रहा है।'
      ),
      action: { type: 'memory_recall', query: cleaned },
    };
  }

  // 8. Work Assistant actions & task creation
  const taskWithTitleMatch = cleaned.match(
    /^(?:add|create|new|make)\s+(?:a\s+)?(?:new\s+)?task(?:\s+to|\s*:)?\s+(.+)$/i
  );
  if (taskWithTitleMatch && taskWithTitleMatch[1]?.trim()) {
    const taskTitle = taskWithTitleMatch[1].trim();
    return {
      intent: 'create_task',
      responseText: localizedText(
        currentLanguage,
        `Added task "${taskTitle}" to your Work Assistant list.`,
        `ನಿಮ್ಮ ವರ್ಕ್ ಅಸಿಸ್ಟೆಂಟ್ ಪಟ್ಟಿಗೆ "${taskTitle}" ಕಾರ್ಯವನ್ನು ಸೇರಿಸಲಾಗಿದೆ.`,
        `आपके वर्क असिस्टेंट में कार्य "${taskTitle}" जोड़ दिया गया है।`
      ),
      action: { type: 'create_task', title: taskTitle },
      suggestedRoute: '/work-assistant',
      params: { title: taskTitle },
    };
  }

  if (
    includesAny(lower, [
      'create a new task',
      'create task',
      'new task',
      'add a task',
      'ಹೊಸ ಕಾರ್ಯ',
      'नया कार्य',
    ])
  ) {
    return {
      intent: 'work_create_task',
      responseText: localizedText(
        currentLanguage,
        'Opening Work Assistant to add a new task.',
        'ಹೊಸ ಕಾರ್ಯ ಸೇರಿಸಲು ವರ್ಕ್ ಅಸಿಸ್ಟೆಂಟ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'नया कार्य जोड़ने के लिए वर्क असिस्टेंट खोल रहे हैं।'
      ),
      action: { type: 'navigate', route: '/work-assistant' },
      suggestedRoute: '/work-assistant',
      params: { tab: 'tasks' },
    };
  }

  const workFieldMatch = cleaned.match(
    /^(?:set|enter|fill|update|add)\s+(?:the\s+|my\s+)?(recipient|email recipient|subject|email subject|purpose|email purpose|full name|name|target role|role|job title|skills|experience|education)\s+(?:to|as)\s+(.+)$/i
  );
  if (workFieldMatch && workFieldMatch[2].trim()) {
    const rawKey = workFieldMatch[1].toLowerCase().trim();
    const field =
      rawKey.includes('recipient')
        ? 'recipient'
        : rawKey.includes('subject')
          ? 'subject'
          : rawKey.includes('purpose')
            ? 'purpose'
            : rawKey.includes('name')
              ? 'fullName'
              : rawKey.includes('role') || rawKey.includes('title')
                ? 'targetRole'
                : rawKey.includes('skill')
                  ? 'skills'
                  : rawKey.includes('experience')
                    ? 'experience'
                    : 'education';
    const val = workFieldMatch[2].trim();
    return {
      intent: 'work_set_field',
      responseText: localizedText(
        currentLanguage,
        `Updated ${field} to ${val}.`,
        `${field} ಅನ್ನು ${val} ಎಂದು ನವೀಕರಿಸಲಾಗಿದೆ.`,
        `${field} को ${val} पर अपडेट किया गया है।`
      ),
      action: { type: 'work_set_field', field, value: val },
      params: { field, value: val },
      suggestedRoute: '/work-assistant',
    };
  }

  if (
    includesAny(lower, [
      'read email draft',
      'read my email draft',
      'read my email',
      'review email',
      'read my resume',
      'read resume',
      'review resume',
      'ಇಮೇಲ್ ಓದಿ',
      'ರೆಸ್ಯೂಮ್ ಓದಿ',
      'ईमेल ड्राफ्ट पढ़ें',
      'रिज़्यूमे पढ़ें',
    ])
  ) {
    const draftType: 'email' | 'resume' = includesAny(lower, [
      'resume',
      'ರೆಸ್ಯೂಮ್',
      'रिज़्यूमे',
    ])
      ? 'resume'
      : 'email';
    return {
      intent: 'work_read_draft',
      responseText: localizedText(
        currentLanguage,
        `Reading your ${draftType} draft.`,
        `ನಿಮ್ಮ ${draftType} ಕರಡನ್ನು ಓದಲಾಗುತ್ತಿದೆ.`,
        `आपका ${draftType} ड्राफ्ट पढ़ा जा रहा है।`
      ),
      action: { type: 'work_read_draft', draftType },
      params: { draftType },
      suggestedRoute: '/work-assistant',
    };
  }

  if (
    includesAny(lower, [
      'send email',
      'send this email',
      'open email app',
      'ಇಮೇಲ್ ಕಳುಹಿಸಿ',
      'ईमेल भेजें',
    ])
  ) {
    return {
      intent: 'work_send_email',
      responseText: localizedText(
        currentLanguage,
        'Please confirm before opening your email app to send this draft.',
        'ಇಮೇಲ್ ಆಪ್ ತೆರೆಯುವ ಮೊದಲು ದಯವಿಟ್ಟು ದೃಢೀಕರಿಸಿ.',
        'ईमेल ऐप खोलने से पहले कृपया पुष्टि करें।'
      ),
      action: { type: 'work_send_email' },
      suggestedRoute: '/work-assistant',
      requiresConfirmation: true,
    };
  }

  if (
    includesAny(lower, [
      'create my resume',
      'create resume',
      'make my resume',
      'build my resume',
      'generate resume',
      'resume',
      'ರೆಸ್ಯೂಮ್',
      'ಬಯೋಡೇಟಾ',
      'रिज़्यूमे',
      'बायोडाटा',
    ])
  ) {
    return {
      intent: 'work_create_resume',
      responseText: localizedText(
        currentLanguage,
        'Opening Work Assistant resume builder.',
        'ರೆಸ್ಯೂಮ್ ತಯಾರಿಸಲು ವರ್ಕ್ ಅಸಿಸ್ಟೆಂಟ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'रिज़्यूमे बनाने के लिए वर्क असिस्टेंट खोल रहे हैं।'
      ),
      action: { type: 'work_create_resume' },
      suggestedRoute: '/work-assistant',
    };
  }

  if (
    includesAny(lower, [
      'draft an email',
      'draft email',
      'write an email',
      'compose an email',
      'compose email',
      'email',
      'ಇಮೇಲ್',
      'ईमेल',
    ])
  ) {
    return {
      intent: 'work_draft_email',
      responseText: localizedText(
        currentLanguage,
        'Opening Work Assistant email drafter.',
        'ಇಮೇಲ್ ಬರೆಯಲು ವರ್ಕ್ ಅಸಿಸ್ಟೆಂಟ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'ईमेल ड्राफ्ट करने के लिए वर्क असिस्टेंट खोल रहे हैं।'
      ),
      action: { type: 'work_draft_email' },
      suggestedRoute: '/work-assistant',
    };
  }

  if (
    includesAny(lower, [
      'show my tasks',
      'read my tasks',
      'list my tasks',
      'my tasks',
      'tasks',
      'ಕಾರ್ಯಗಳು',
      'मेरे कार्य',
    ])
  ) {
    return {
      intent: 'work_show_tasks',
      responseText: localizedText(
        currentLanguage,
        'Opening your Work Assistant tasks.',
        'ನಿಮ್ಮ ಕಾರ್ಯಗಳನ್ನು ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'आपके कार्य खोले जा रहे हैं।'
      ),
      action: { type: 'work_show_tasks' },
      suggestedRoute: '/work-assistant',
    };
  }

  if (
    includesAny(lower, [
      'work assistant',
      'ವರ್ಕ್ ಅಸಿಸ್ಟೆಂಟ್',
      'ಕೆಲಸದ ಸಹಾಯಕ',
      'वर्क असिस्टेंट',
    ])
  ) {
    return {
      intent: 'open_work_info',
      responseText: localizedText(
        currentLanguage,
        'Opening Professional Work Assistant.',
        'ಪ್ರೊಫೆಷನಲ್ ವರ್ಕ್ ಅಸಿಸ್ಟೆಂಟ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'प्रोफेशनल वर्क असिस्टेंट खोल रहे हैं।'
      ),
      action: { type: 'navigate', route: '/work-assistant' },
      suggestedRoute: '/work-assistant',
    };
  }

  // 9. Document Assistant commands
  const pageJumpMatch = lower.match(
    /(?:go\s+to|jump\s+to|open|read|page)\s*(?:number\s*)?(\d+)/
  );
  if (
    pageJumpMatch &&
    (includesAny(lower, ['page', 'ಪುಟ', 'पेज']) ||
      context.currentScreen === 'document-reader')
  ) {
    const pageNumber = Math.max(1, Number(pageJumpMatch[1]));
    return {
      intent: 'document_jump_page',
      responseText: localizedText(
        currentLanguage,
        `Jumping to page ${pageNumber}.`,
        `ಪುಟ ${pageNumber} ಕ್ಕೆ ಹೋಗಲಾಗುತ್ತಿದೆ.`,
        `पेज ${pageNumber} पर जा रहे हैं।`
      ),
      action: { type: 'document_jump_page', pageNumber },
      suggestedRoute: '/document-reader',
      params: { pageNumber },
    };
  }

  if (
    includesAny(lower, [
      'next page',
      'turn page',
      'ಮುಂದಿನ ಪುಟ',
      'अगला पेज',
    ])
  ) {
    return {
      intent: 'document_next_page',
      responseText: localizedText(
        currentLanguage,
        'Reading next page.',
        'ಮುಂದಿನ ಪುಟವನ್ನು ಓದಲಾಗುತ್ತಿದೆ.',
        'अगला पेज पढ़ा जा रहा है।'
      ),
      action: { type: 'document_next_page' },
      suggestedRoute: '/document-reader',
    };
  }

  if (
    includesAny(lower, [
      'previous page',
      'last page',
      'prev page',
      'ಹಿಂದಿನ ಪುಟ',
      'पिछला पेज',
    ])
  ) {
    return {
      intent: 'document_prev_page',
      responseText: localizedText(
        currentLanguage,
        'Reading previous page.',
        'ಹಿಂದಿನ ಪುಟವನ್ನು ಓದಲಾಗುತ್ತಿದೆ.',
        'पिछला पेज पढ़ा जा रहा है।'
      ),
      action: { type: 'document_prev_page' },
      suggestedRoute: '/document-reader',
    };
  }

  if (
    includesAny(lower, [
      'pause reading',
      'pause document',
      'pause audio',
      'ವಿರಾಮ',
      'ಪಾಸ್',
      'पॉज़',
      'रोकें',
    ]) ||
    lower === 'pause'
  ) {
    return {
      intent: 'document_pause',
      responseText: localizedText(
        currentLanguage,
        'Reading paused.',
        'ಓದುವಿಕೆ ವಿರಾಮಗೊಳಿಸಲಾಗಿದೆ.',
        'पढ़ना रोका गया है।'
      ),
      action: { type: 'document_pause' },
      suggestedRoute: '/document-reader',
    };
  }

  if (
    includesAny(lower, [
      'resume reading',
      'continue reading',
      'keep reading',
      'ಮುಂದುವರಿಸಿ',
      'ಜಾರಿ ಇಡಿ',
      'जारी रखें',
    ]) ||
    lower === 'resume'
  ) {
    return {
      intent: 'document_resume',
      responseText: localizedText(
        currentLanguage,
        'Resuming reading.',
        'ಓದುವಿಕೆ ಮುಂದುವರಿಸಲಾಗುತ್ತಿದೆ.',
        'पढ़ना जारी रखा जा रहा है।'
      ),
      action: { type: 'document_resume' },
      suggestedRoute: '/document-reader',
    };
  }

  if (
    includesAny(lower, [
      'repeat paragraph',
      'repeat this paragraph',
      'say paragraph again',
      'ಪ್ಯಾರಾ ಮತ್ತೆ ಹೇಳಿ',
      'पैराग्राफ दोहराएं',
    ])
  ) {
    return {
      intent: 'document_repeat_paragraph',
      responseText: localizedText(
        currentLanguage,
        'Repeating current paragraph.',
        'ಪ್ರಸ್ತುತ ಪ್ಯಾರಾವನ್ನು ಮತ್ತೆ ಓದಲಾಗುತ್ತಿದೆ.',
        'वर्तमान पैराग्राफ दोहराया जा रहा है।'
      ),
      action: { type: 'document_repeat_paragraph' },
      suggestedRoute: '/document-reader',
    };
  }

  if (
    includesAny(lower, [
      'next paragraph',
      'skip paragraph',
      'ಮುಂದಿನ ಪ್ಯಾರಾ',
      'अगला पैराग्राफ',
    ])
  ) {
    return {
      intent: 'document_next_paragraph',
      responseText: localizedText(
        currentLanguage,
        'Reading next paragraph.',
        'ಮುಂದಿನ ಪ್ಯಾರಾವನ್ನು ಓದಲಾಗುತ್ತಿದೆ.',
        'अगला पैराग्राफ पढ़ा जा रहा है।'
      ),
      action: { type: 'document_next_paragraph' },
      suggestedRoute: '/document-reader',
    };
  }

  if (
    includesAny(lower, [
      'previous paragraph',
      'back paragraph',
      'ಹಿಂದಿನ ಪ್ಯಾರಾ',
      'पिछला पैराग्राफ',
    ])
  ) {
    return {
      intent: 'document_prev_paragraph',
      responseText: localizedText(
        currentLanguage,
        'Reading previous paragraph.',
        'ಹಿಂದಿನ ಪ್ಯಾರಾವನ್ನು ಓದಲಾಗುತ್ತಿದೆ.',
        'पिछला पैराग्राफ पढ़ा जा रहा है।'
      ),
      action: { type: 'document_prev_paragraph' },
      suggestedRoute: '/document-reader',
    };
  }

  if (
    includesAny(lower, [
      'read headings',
      'list headings',
      'document headings',
      'sections',
      'ಶೀರ್ಷಿಕೆಗಳು',
      'हेडिंग पढ़ें',
    ])
  ) {
    return {
      intent: 'document_read_headings',
      responseText: localizedText(
        currentLanguage,
        'Checking document headings.',
        'ಡಾಕ್ಯುಮೆಂಟ್ ಶೀರ್ಷಿಕೆಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.',
        'दस्तावेज़ की हेडिंग जाँची जा रही हैं।'
      ),
      action: { type: 'document_read_headings' },
      suggestedRoute: '/document-reader',
    };
  }

  if (
    includesAny(lower, [
      'read tables',
      'read table',
      'document tables',
      'ಕೋಷ್ಟಕಗಳು',
      'तालिका पढ़ें',
    ])
  ) {
    return {
      intent: 'document_read_tables',
      responseText: localizedText(
        currentLanguage,
        'Checking tables in document.',
        'ಡಾಕ್ಯುಮೆಂಟ್ ಕೋಷ್ಟಕಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.',
        'दस्तावेज़ की तालिकाएँ जाँची जा रही हैं।'
      ),
      action: { type: 'document_read_tables' },
      suggestedRoute: '/document-reader',
    };
  }

  if (
    includesAny(lower, [
      'what document',
      'which document',
      'document details',
      'document info',
      'ಯಾವ ಡಾಕ್ಯುಮೆಂಟ್',
      'कौन सा दस्तावेज़',
    ])
  ) {
    return {
      intent: 'document_info',
      responseText: localizedText(
        currentLanguage,
        'Checking active document details.',
        'ಪ್ರಸ್ತುತ ಡಾಕ್ಯುಮೆಂಟ್ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.',
        'सक्रिय दस्तावेज़ का विवरण जाँचा जा रहा है।'
      ),
      action: { type: 'document_info' },
      suggestedRoute: '/document-reader',
    };
  }

  if (
    includesAny(lower, [
      'delete document',
      'delete this document',
      'remove document',
      'clear document',
      'ಡಾಕ್ಯುಮೆಂಟ್ ಅಳಿಸಿ',
      'ದಾಖಲೆ ಅಳಿಸಿ',
      'दस्तावेज़ हटाएं',
    ])
  ) {
    return {
      intent: 'document_delete',
      responseText: localizedText(
        currentLanguage,
        'Please confirm if you want to remove the current document.',
        'ಪ್ರಸ್ತುತ ಡಾಕ್ಯುಮೆಂಟ್ ಅನ್ನು ಅಳಿಸಲು ದಯವಿಟ್ಟು ದೃಢೀಕರಿಸಿ.',
        'कृपया पुष्टि करें कि आप वर्तमान दस्तावेज़ हटाना चाहते हैं।'
      ),
      action: { type: 'document_delete' },
      suggestedRoute: '/document-reader',
      requiresConfirmation: true,
    };
  }

  const explicitAskMatch = cleaned.match(
    /^(?:ask\s+(?:a\s+)?question\s+about\s+(?:my\s+)?document|ask\s+about\s+(?:my\s+)?document|question\s+about\s+(?:my\s+)?document|ask\s+document)[:\s-]*(.*)$/i
  );
  if (explicitAskMatch || includesAny(lower, ['ಡಾಕ್ಯುಮೆಂಟ್ ಬಗ್ಗೆ ಪ್ರಶ್ನೆ', 'ದಾಖಲೆ ಬಗ್ಗೆ ಪ್ರಶ್ನೆ', 'दस्तावेज़ के बारे में प्रश्न'])) {
    const extractedQ = (explicitAskMatch?.[1] ?? '').trim();
    return {
      intent: 'document_ask',
      responseText: localizedText(
        currentLanguage,
        'Opening Document Assistant for your question.',
        'ನಿಮ್ಮ ಪ್ರಶ್ನೆಗಾಗಿ ಡಾಕ್ಯುಮೆಂಟ್ ಸಹಾಯಕ ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'आपके प्रश्न के लिए डॉक्यूमेंट असिस्टेंट खोल रहे हैं।'
      ),
      action: {
        type: 'document_ask',
        question: extractedQ || undefined,
      },
      suggestedRoute: '/document-reader',
    };
  }

  if (
    includesAny(lower, [
      'summarize this document',
      'summarize my document',
      'summarize document',
      'document summary',
      'ಡಾಕ್ಯುಮೆಂಟ್ ಸಾರಾಂಶ',
      'ದಾಖಲೆ ಸಾರಾಂಶ',
      'दस्तावेज़ का सारांश',
    ])
  ) {
    return {
      intent: 'document_summarize',
      responseText: localizedText(
        currentLanguage,
        'Preparing document summary.',
        'ಡಾಕ್ಯುಮೆಂಟ್ ಸಾರಾಂಶವನ್ನು ಸಿದ್ಧಪಡಿಸಲಾಗುತ್ತಿದೆ.',
        'दस्तावेज़ का सारांश तैयार किया जा रहा है।'
      ),
      action: { type: 'document_summarize' },
      suggestedRoute: '/document-reader',
    };
  }

  if (
    includesAny(lower, [
      'read my pdf',
      'read this document',
      'read my document',
      'read the pdf',
      'read document',
      'ಪಿಡಿಎಫ್ ಓದಿ',
      'ಡಾಕ್ಯುಮೆಂಟ್ ಓದಿ',
      'ದಾಖಲೆ ಓದಿ',
      'पीडीएफ पढ़ें',
      'दस्तावेज़ पढ़ें',
    ])
  ) {
    return {
      intent: 'document_read',
      responseText: localizedText(
        currentLanguage,
        'Checking your document to read aloud.',
        'ಓದಲು ನಿಮ್ಮ ಡಾಕ್ಯುಮೆಂಟ್ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.',
        'पढ़ने के लिए आपका दस्तावेज़ जाँचा जा रहा है।'
      ),
      action: { type: 'document_read' },
      suggestedRoute: '/document-reader',
    };
  }

  if (
    includesAny(lower, [
      'upload a document',
      'upload document',
      'pick a document',
      'select a document',
      'choose a document',
      'ಡಾಕ್ಯುಮೆಂಟ್ ಅಪ್‌ಲೋಡ್',
      'दस्तावेज़ अपलोड',
    ])
  ) {
    return {
      intent: 'document_upload',
      responseText: localizedText(
        currentLanguage,
        'Opening Document Assistant to select a file.',
        'ಫೈಲ್ ಆಯ್ಕೆಮಾಡಲು ಡಾಕ್ಯುಮೆಂಟ್ ಸಹಾಯಕ ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'फ़ाइल चुनने के लिए डॉक्यूमेंट असिस्टेंट खोल रहे हैं।'
      ),
      action: { type: 'document_upload' },
      suggestedRoute: '/document-reader',
    };
  }

  if (
    includesAny(lower, [
      'document assistant',
      'document reader',
      'document',
      'pdf',
      'ocr',
      'scan',
      'read file',
      'ಡಾಕ್ಯುಮೆಂಟ್',
      'ದಾಖಲೆ',
      'डॉक्यूमेंट',
      'दस्तावेज़',
    ])
  ) {
    return {
      intent: 'open_document_info',
      responseText: localizedText(
        currentLanguage,
        'Opening Document Reader.',
        'ಡಾಕ್ಯುಮೆಂಟ್ ರೀಡರ್ ಪರದೆಯನ್ನು ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'डॉक्यूमेंट रीडर स्क्रीन खोल रहे हैं।'
      ),
      action: { type: 'navigate', route: '/document-reader' },
      suggestedRoute: '/document-reader',
    };
  }

  // 10. AI Vision commands & natural-language equivalents
  if (
    includesAny(lower, [
      'capture photo',
      'take photo',
      'take a photo',
      'take a picture',
      'snap photo',
      'click photo',
      'capture image',
      'ಫೋಟೋ ತೆಗೆಯಿರಿ',
      'ಚಿತ್ರ ತೆಗೆಯಿರಿ',
      'फोटो लो',
      'तस्वीर लो',
    ])
  ) {
    return {
      intent: 'vision_capture',
      responseText: localizedText(
        currentLanguage,
        'Capturing photo for analysis.',
        'ವಿಶ್ಲೇಷಣೆಗಾಗಿ ಫೋಟೋ ತೆಗೆಯಲಾಗುತ್ತಿದೆ.',
        'विश्लेषण के लिए फोटो लिया जा रहा है।'
      ),
      action: { type: 'vision_capture' },
      suggestedRoute: '/vision',
    };
  }

  if (
    includesAny(lower, [
      'flip camera',
      'switch camera',
      'front camera',
      'back camera',
      'ಕ್ಯಾಮೆರಾ ಬದಲಿಸಿ',
      'कैमरा बदलो',
    ])
  ) {
    return {
      intent: 'vision_flip_camera',
      responseText: localizedText(
        currentLanguage,
        'Switching camera lens.',
        'ಕ್ಯಾಮೆರಾ ಬದಲಾಯಿಸಲಾಗುತ್ತಿದೆ.',
        'कैमरा बदला जा रहा है।'
      ),
      action: { type: 'vision_flip_camera' },
      suggestedRoute: '/vision',
    };
  }

  if (
    includesAny(lower, [
      'close camera',
      'stop camera',
      'turn off camera',
      'ಕ್ಯಾಮೆರಾ ಮುಚ್ಚಿ',
      'कैमरा बंद करो',
    ])
  ) {
    return {
      intent: 'vision_close_camera',
      responseText: localizedText(
        currentLanguage,
        'Closing camera.',
        'ಕ್ಯಾಮೆರಾ ಮುಚ್ಚಲಾಗುತ್ತಿದೆ.',
        'कैमरा बंद किया जा रहा है।'
      ),
      action: { type: 'vision_close_camera' },
      suggestedRoute: '/vision',
    };
  }

  if (
    includesAny(lower, [
      'read text',
      'read label',
      'read sign',
      'read packaging',
      'scan text',
      'ಪಠ್ಯ ಓದಿ',
      'ಲೇಬಲ್ ಓದಿ',
      'टेक्स्ट पढ़ें',
      'लेबल पढ़ें',
    ])
  ) {
    return {
      intent: 'vision_read_text',
      responseText: localizedText(
        currentLanguage,
        'Setting AI Vision to Read Text mode.',
        'ಪಠ್ಯ ಓದುವ ಮೋಡ್‌ಗೆ ಹೊಂದಿಸಲಾಗುತ್ತಿದೆ.',
        'AI विज़न को टेक्स्ट पढ़ने के मोड पर सेट किया जा रहा है।'
      ),
      action: { type: 'vision_read_text' },
      suggestedRoute: '/vision',
    };
  }

  if (
    includesAny(lower, [
      'identify object',
      'identify item',
      'identify this',
      'what object is this',
      'what is this object',
      'ವಸ್ತು ಗುರುತಿಸಿ',
      'वस्तु पहचानो',
    ])
  ) {
    return {
      intent: 'vision_identify_object',
      responseText: localizedText(
        currentLanguage,
        'Setting AI Vision to Identify Item mode.',
        'ವಸ್ತು ಗುರುತಿಸುವ ಮೋಡ್‌ಗೆ ಹೊಂದಿಸಲಾಗುತ್ತಿದೆ.',
        'AI विज़न को वस्तु पहचानने के मोड पर सेट किया जा रहा है।'
      ),
      action: { type: 'vision_identify_object' },
      suggestedRoute: '/vision',
    };
  }

  if (
    includesAny(lower, [
      'read the image description',
      'read image description',
      'read description',
      'ಚಿತ್ರದ ವಿವರಣೆ ಓದಿ',
      'विवरण पढ़ें',
    ])
  ) {
    return {
      intent: 'vision_read_description',
      responseText: localizedText(
        currentLanguage,
        'Checking image description.',
        'ಚಿತ್ರದ ವಿವರಣೆಯನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.',
        'चित्र का विवरण जाँचा जा रहा है।'
      ),
      action: { type: 'vision_read_description' },
      suggestedRoute: '/vision',
    };
  }

  if (
    includesAny(lower, [
      'analyze this image',
      'analyze image',
      'describe my surroundings',
      'describe surroundings',
      'what is around me',
      "what's in front of me",
      'what is in front of me',
      'see what is in front',
      "see what's in front",
      'describe this picture',
      'describe picture',
      'describe photo',
      'what do you see',
      'ಸುತ್ತಮುತ್ತ',
      'ಮುಂದೆ ಏನಿದೆ',
      'मेरे सामने क्या है',
      'आसपास क्या है',
      'चित्र का वर्णन',
    ])
  ) {
    return {
      intent: 'vision_analyze',
      responseText: localizedText(
        currentLanguage,
        'Opening AI Vision to describe your image or surroundings.',
        'ನಿಮ್ಮ ಸುತ್ತಮುತ್ತಲನ್ನು ವಿವರಿಸಲು AI ವಿಷನ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'आपका परिवेश बताने के लिए AI विज़न खोल रहे हैं।'
      ),
      action: { type: 'vision_analyze' },
      suggestedRoute: '/vision',
    };
  }

  if (
    includesAny(lower, [
      'start camera',
      'open camera',
      'turn on camera',
      'ಕ್ಯಾಮೆರಾ ಪ್ರಾರಂಭಿಸಿ',
      'ಕ್ಯಾಮೆರಾ ತೆರೆಯಿರಿ',
      'कैमरा शुरू',
      'कैमरा खोलो',
    ])
  ) {
    return {
      intent: 'vision_start_camera',
      responseText: localizedText(
        currentLanguage,
        'AI Vision is ready. You can describe an image.',
        'AI ವಿಷನ್ ಸಿದ್ಧವಾಗಿದೆ. ನೀವು ಚಿತ್ರವನ್ನು ವಿವರಿಸಬಹುದು.',
        'AI विज़न तैयार है। आप किसी चित्र का विवरण सुन सकते हैं।'
      ),
      action: { type: 'vision_start_camera' },
      suggestedRoute: '/vision',
    };
  }

  if (
    includesAny(lower, [
      'ai vision',
      'visual assistance',
      'take me to the camera',
      'camera',
      'vision',
      'describe',
      'photo',
      'image',
      'ವಿಷನ್',
      'ಕ್ಯಾಮೆರಾ',
      'ಎಐ ವಿಷನ್',
      'एआई विज़न',
      'विज़न',
      'कैमरा',
    ])
  ) {
    return {
      intent: 'open_vision_info',
      responseText: localizedText(
        currentLanguage,
        'AI Vision is ready. You can describe an image.',
        'AI ವಿಷನ್ ಸಿದ್ಧವಾಗಿದೆ. ನೀವು ಚಿತ್ರವನ್ನು ವಿವರಿಸಬಹುದು.',
        'AI विज़न तैयार है। आप किसी चित्र का विवरण सुन सकते हैं।'
      ),
      action: { type: 'navigate', route: '/vision' },
      suggestedRoute: '/vision',
    };
  }

  // 11. Settings, History, Profile, Logout, Dashboard
  if (
    includesAny(lower, [
      'accessibility',
      'voice settings',
      'settings',
      'preferences',
      'ಸೆಟ್ಟಿಂಗ್ಸ್',
      'सेटिंग्स',
    ])
  ) {
    return {
      intent: 'open_settings',
      responseText: localizedText(
        currentLanguage,
        'Opening Accessibility Settings.',
        'ಪ್ರವೇಶಿಸುವಿಕೆ ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'एक्सेसिबिलिटी सेटिंग्स खोल रहे हैं।'
      ),
      action: { type: 'navigate', route: '/accessibility-settings' },
      suggestedRoute: '/accessibility-settings',
    };
  }

  if (
    includesAny(lower, [
      'history',
      'past chats',
      'conversations',
      'previous messages',
      'ಇತಿಹಾಸ',
      'इतिहास',
    ])
  ) {
    return {
      intent: 'open_history',
      responseText: localizedText(
        currentLanguage,
        'Opening Conversation History.',
        'ಸಂಭಾಷಣೆ ಇತಿಹಾಸವನ್ನು ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'बातचीत का इतिहास खोल रहे हैं।'
      ),
      action: { type: 'navigate', route: '/conversation-history' },
      suggestedRoute: '/conversation-history',
    };
  }

  if (
    includesAny(lower, [
      'log out',
      'logout',
      'sign out',
      'ಲಾಗ್ ಔಟ್',
      'ಸೈನ್ ಔಟ್',
      'लॉग आउट',
      'साइन आउट',
    ])
  ) {
    return {
      intent: 'logout',
      responseText: localizedText(
        currentLanguage,
        'Are you sure you want to sign out? Say yes to confirm or no to cancel.',
        'ನೀವು ಸೈನ್ ಔಟ್ ಆಗಲು ಖಚಿತವಾಗಿದ್ದೀರಾ? ದೃಢೀಕರಿಸಲು ಹೌದು ಅಥವಾ ರದ್ದುಗೊಳಿಸಲು ಬೇಡ ಎಂದು ಹೇಳಿ.',
        'क्या आप वाकई साइन आउट करना चाहते हैं? पुष्टि करने के लिए हाँ या रद्द करने के लिए नहीं कहें।'
      ),
      action: { type: 'logout' },
      suggestedRoute: '/profile',
      requiresConfirmation: true,
    };
  }

  if (
    includesAny(lower, [
      'profile',
      'my account',
      'user details',
      'ಪ್ರೊಫೈಲ್',
      'प्रोफ़ाइल',
    ])
  ) {
    return {
      intent: 'open_profile',
      responseText: localizedText(
        currentLanguage,
        'Opening your User Profile.',
        'ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'आपकी प्रोफ़ाइल खोल रहे हैं।'
      ),
      action: { type: 'navigate', route: '/profile' },
      suggestedRoute: '/profile',
    };
  }

  if (
    includesAny(lower, [
      'restart tutorial',
      'start tutorial',
      'open tutorial',
      'replay onboarding',
      'open onboarding',
      'ಟ್ಯುಟೋರಿಯಲ್',
      'ट्यूटोरियल',
    ])
  ) {
    return {
      intent: 'open_dashboard',
      responseText: localizedText(
        currentLanguage,
        'Opening the voice-guided tutorial.',
        'ಧ್ವನಿ-ಮಾರ್ಗದರ್ಶಿತ ಟ್ಯುಟೋರಿಯಲ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.',
        'वॉइस-गाइडेड ट्यूटोरियल खोल रहे हैं।'
      ),
      action: { type: 'navigate', route: '/onboarding' },
      suggestedRoute: '/onboarding',
    };
  }

  if (
    includesAny(lower, [
      'dashboard',
      'home',
      'main screen',
      'ಮುಖಪುಟ',
      'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
      'डैशबोर्ड',
      'होम',
    ])
  ) {
    return {
      intent: 'open_dashboard',
      responseText: localizedText(
        currentLanguage,
        'Returning to the main dashboard.',
        'ಮುಖ್ಯ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಹಿಂತಿರುಗಲಾಗುತ್ತಿದೆ.',
        'मुख्य डैशबोर्ड पर वापस जा रहे हैं।'
      ),
      action: { type: 'navigate', route: '/dashboard' },
      suggestedRoute: '/dashboard',
    };
  }

  // 12. Time & Date
  if (
    includesAny(lower, [
      'time',
      'date',
      'day is it',
      'today',
      'ಸಮಯ',
      'ದಿನಾಂಕ',
      'समय',
      'तारीख',
    ])
  ) {
    return {
      intent: 'tell_time_date',
      responseText: formatTimeDate(currentLanguage),
    };
  }

  // 13. Help
  if (
    includesAny(lower, [
      'help',
      'what can you do',
      'commands',
      'ಸಹಾಯ',
      'मदद',
      'क्या कर सकते',
    ])
  ) {
    return {
      intent: 'help',
      responseText: helpResponse(currentLanguage),
    };
  }

  // 13.5 Natural question directly on Document Assistant screen -> route to Document Q&A
  if (
    context.currentScreen === 'document-reader' &&
    (cleaned.endsWith('?') ||
      /^(what|when|where|who|whom|which|how|why|is|are|does|do|can|could|list|find|tell)\b/i.test(
        cleaned
      ))
  ) {
    return {
      intent: 'document_ask',
      responseText: localizedText(
        currentLanguage,
        'Searching your document for an answer.',
        'ಉತ್ತರಕ್ಕಾಗಿ ನಿಮ್ಮ ಡಾಕ್ಯುಮೆಂಟ್ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.',
        'उत्तर के लिए आपका दस्तावेज़ देखा जा रहा है।'
      ),
      action: { type: 'document_ask', question: cleaned },
      suggestedRoute: '/document-reader',
    };
  }

  // 14. Unrecognized / General conversational fallback
  return {
    intent: 'general_query',
    responseText: localizedText(
      currentLanguage,
      `I did not recognize a navigation or app command in "${cleaned}". Say "help" or "what can I do here?" to hear supported commands.`,
      `"${cleaned}" ಆಜ್ಞೆಯನ್ನು ಗುರುತಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಬೆಂಬಲಿತ ಆಜ್ಞೆಗಳಿಗಾಗಿ "ಸಹಾಯ" ಎಂದು ಹೇಳಿ.`,
      `"${cleaned}" के लिए कोई ऐप कमांड नहीं मिला। उपलब्ध कमांड सुनने के लिए "मदद" कहें।`
    ),
  };
}
