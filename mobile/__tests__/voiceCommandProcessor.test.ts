/// <reference types="jest" />
import {
  parseWakeWordUtterance,
  processVoiceCommand,
} from '@/services/voiceCommandProcessor';
import { VoiceConversationContext } from '@/types';

describe('processVoiceCommand & multilingual natural language NLU', () => {
  it('routes direct navigation commands to the right screens', () => {
    expect(processVoiceCommand('Open accessibility settings', 'en', 1).action).toEqual({
      type: 'navigate',
      route: '/accessibility-settings',
    });
    expect(processVoiceCommand('Open AI vision', 'en', 1).action).toEqual({
      type: 'navigate',
      route: '/vision',
    });
    expect(processVoiceCommand('Scan a PDF document', 'en', 1).action).toEqual({
      type: 'navigate',
      route: '/document-reader',
    });
    expect(processVoiceCommand('Open work assistant', 'en', 1).action).toEqual({
      type: 'navigate',
      route: '/work-assistant',
    });
    expect(processVoiceCommand('Show conversation history', 'en', 1).action).toEqual({
      type: 'navigate',
      route: '/conversation-history',
    });
    expect(processVoiceCommand('Open my profile', 'en', 1).action).toEqual({
      type: 'navigate',
      route: '/profile',
    });
    expect(processVoiceCommand('Open voice assistant', 'en', 1).action).toEqual({
      type: 'navigate',
      route: '/voice-assistant',
    });
    expect(processVoiceCommand('Go to home', 'en', 1).action).toEqual({
      type: 'navigate',
      route: '/dashboard',
    });
    expect(processVoiceCommand('Go back', 'en', 1).action).toEqual({
      type: 'go_back',
    });
  });

  it('understands natural language phrasings for AI Vision, Documents, Work, and Settings', () => {
    for (const phrase of [
      "I want to see what's in front of me.",
      'Tell me what is around me.',
      'Can you describe this picture?',
    ]) {
      const res = processVoiceCommand(phrase, 'en', 1);
      expect(res.intent).toBe('vision_analyze');
      expect(res.suggestedRoute).toBe('/vision');
    }

    expect(processVoiceCommand('Start visual assistance.', 'en', 1).suggestedRoute).toBe(
      '/vision'
    );
    expect(processVoiceCommand('Take me to the camera.', 'en', 1).suggestedRoute).toBe(
      '/vision'
    );

    expect(processVoiceCommand('Read my PDF', 'en', 1).intent).toBe('document_read');
    expect(processVoiceCommand('Summarize this document', 'en', 1).intent).toBe(
      'document_summarize'
    );
    expect(processVoiceCommand('Upload a document', 'en', 1).intent).toBe(
      'document_upload'
    );

    expect(processVoiceCommand('Create my resume', 'en', 1).intent).toBe(
      'work_create_resume'
    );
    expect(processVoiceCommand('Draft an email', 'en', 1).intent).toBe(
      'work_draft_email'
    );
    expect(processVoiceCommand('Show my tasks', 'en', 1).intent).toBe(
      'work_show_tasks'
    );

    expect(processVoiceCommand('Enable dark mode', 'en', 1).action).toEqual({
      type: 'set_theme_mode',
      themeMode: 'dark',
    });
    expect(processVoiceCommand('Enable light mode', 'en', 1).action).toEqual({
      type: 'set_theme_mode',
      themeMode: 'light',
    });
    expect(processVoiceCommand('Increase speech volume', 'en', 1, {}, 0.7).action).toEqual({
      type: 'set_speech_volume',
      volume: 0.85,
    });
    expect(processVoiceCommand('What can I do here?', 'en', 1).intent).toBe(
      'explain_current_screen'
    );
  });

  it('extracts voice task creation commands', () => {
    const res = processVoiceCommand('Add task submit medical claim', 'en', 1);
    expect(res.intent).toBe('create_task');
    expect(res.action).toEqual({
      type: 'create_task',
      title: 'submit medical claim',
    });
    expect(res.suggestedRoute).toBe('/work-assistant');
  });

  it('handles Kannada and Hindi commands and language switching', () => {
    const knSwitch = processVoiceCommand('Switch language to Kannada', 'en', 1);
    expect(knSwitch.action).toEqual({ type: 'set_language', language: 'kn' });

    const hiSwitch = processVoiceCommand('Change language to Hindi', 'kn', 1);
    expect(hiSwitch.action).toEqual({ type: 'set_language', language: 'hi' });

    const knVision = processVoiceCommand('AI Vision ತೆರೆಯಿರಿ', 'kn', 1);
    expect(knVision.suggestedRoute).toBe('/vision');

    const hiVision = processVoiceCommand('AI Vision खोलो', 'hi', 1);
    expect(hiVision.suggestedRoute).toBe('/vision');

    const knBack = processVoiceCommand('ಹಿಂದಕ್ಕೆ ಹೋಗಿ', 'kn', 1);
    expect(knBack.intent).toBe('go_back');

    const hiDoc = processVoiceCommand('दस्तावेज़ पढ़ें', 'hi', 1);
    expect(hiDoc.intent).toBe('document_read');
  });

  it('understands contextual follow-ups and pending confirmations', () => {
    const repeatContext: VoiceConversationContext = {
      lastAssistantResponse: 'Current time is 2:30 PM.',
    };
    const repeatRes = processVoiceCommand('Repeat that', 'en', 1, repeatContext);
    expect(repeatRes.intent).toBe('follow_up_repeat');
    expect(repeatRes.responseText).toBe('Current time is 2:30 PM.');

    const fontContext: VoiceConversationContext = {
      lastIntent: 'change_font_size',
    };
    const biggerRes = processVoiceCommand('Make it larger', 'en', 1.2, fontContext);
    expect(biggerRes.action).toEqual({ type: 'set_font_scale', fontScale: 1.4 });

    const contrastContext: VoiceConversationContext = {
      lastIntent: 'toggle_high_contrast',
      lastHighContrastChange: true,
    };
    const undoRes = processVoiceCommand('Turn it off', 'en', 1, contrastContext);
    expect(undoRes.action).toEqual({ type: 'set_high_contrast', enabled: false });

    const routeContext: VoiceConversationContext = {
      lastSuggestedRoute: '/work-assistant',
    };
    const openRes = processVoiceCommand('Open it', 'en', 1, routeContext);
    expect(openRes.action).toEqual({
      type: 'navigate',
      route: '/work-assistant',
    });

    const confirmRes = processVoiceCommand('Yes', 'en', 1, {
      hasPendingConfirmation: true,
    });
    expect(confirmRes.intent).toBe('confirm_action');

    const cancelRes = processVoiceCommand('No', 'en', 1, {
      hasPendingConfirmation: true,
    });
    expect(cancelRes.intent).toBe('cancel_action');
  });

  it('recognizes Smart Voice Navigation intents in English, Kannada, and Hindi', () => {
    const hospital = processVoiceCommand('Take me to the nearest hospital', 'en', 1);
    expect(hospital.intent).toBe('nav_find_place');
    expect(hospital.suggestedRoute).toBe('/navigation');

    const bus = processVoiceCommand('Find the nearest bus stop', 'en', 1);
    expect(bus.intent).toBe('nav_find_place');

    const college = processVoiceCommand('Navigate to my college', 'en', 1);
    expect(college.intent).toBe('nav_find_place');

    const repeat = processVoiceCommand('Repeat the last direction', 'en', 1);
    expect(repeat.intent).toBe('nav_repeat_instruction');

    const where = processVoiceCommand('Where am I now?', 'en', 1);
    expect(where.intent).toBe('nav_where_am_i');

    const howFar = processVoiceCommand('How far is my destination?', 'en', 1);
    expect(howFar.intent).toBe('nav_how_far');

    const stop = processVoiceCommand('Stop navigation', 'en', 1);
    expect(stop.intent).toBe('nav_stop');
    expect(stop.requiresConfirmation).toBe(true);

    const opt = processVoiceCommand('Select option 1', 'en', 1, {
      currentScreen: 'navigation',
    });
    expect(opt.intent).toBe('nav_select_option');
    expect(opt.params?.optionIndex).toBe(1);

    const knNav = processVoiceCommand('ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಗೆ ಕರೆದೊಯ್ಯಿರಿ', 'kn', 1);
    expect(knNav.intent).toBe('nav_find_place');

    const hiNav = processVoiceCommand('नजदीकी अस्पताल ले चलो', 'hi', 1);
    expect(hiNav.intent).toBe('nav_find_place');

    expect(processVoiceCommand('Find nearby hospitals', 'en', 1).intent).toBe('nav_find_place');
    expect(processVoiceCommand('Find nearby bus stops', 'en', 1).intent).toBe('nav_find_place');
    expect(processVoiceCommand('Find nearby restaurants', 'en', 1).intent).toBe('nav_find_place');
    expect(processVoiceCommand('Find nearby pharmacies', 'en', 1).intent).toBe('nav_find_place');
    expect(processVoiceCommand('Find the nearest ATM', 'en', 1).intent).toBe('nav_find_place');
    expect(processVoiceCommand('Find nearby railway stations', 'en', 1).intent).toBe('nav_find_place');
    const nearestAvail = processVoiceCommand('Tell me the nearest available place', 'en', 1);
    expect(nearestAvail.intent).toBe('nav_find_place');
    expect(nearestAvail.params?.query).toBe('nearest_available');
    expect(processVoiceCommand('Repeat nearby places', 'en', 1).intent).toBe('nav_repeat_nearby');

    const enableHandsFree = processVoiceCommand('Start continuous listening', 'en', 1);
    expect(enableHandsFree.intent).toBe('toggle_continuous_listening');
    expect(enableHandsFree.params?.enabled).toBe(true);

    const disableHandsFree = processVoiceCommand('Stop continuous listening', 'en', 1);
    expect(disableHandsFree.intent).toBe('toggle_continuous_listening');
    expect(disableHandsFree.params?.enabled).toBe(false);

    const wakeToggle = processVoiceCommand('Disable wake word', 'en', 1);
    expect(wakeToggle.intent).toBe('toggle_wake_word');
    expect(wakeToggle.params?.enabled).toBe(false);
  });

  it('detects Hey VisionMate / VisionMate wake words across English, Kannada, and Hindi', () => {
    expect(parseWakeWordUtterance('Hey VisionMate')).toEqual({
      detected: true,
      wakePhrase: 'hey visionmate',
      remainingCommand: '',
    });
    expect(parseWakeWordUtterance('Hey VisionMate, find nearby hospitals')).toEqual({
      detected: true,
      wakePhrase: 'hey visionmate',
      remainingCommand: 'find nearby hospitals',
    });
    expect(parseWakeWordUtterance('VisionMate open settings')).toEqual({
      detected: true,
      wakePhrase: 'visionmate',
      remainingCommand: 'open settings',
    });
    expect(parseWakeWordUtterance('ಹೇ ವಿಷನ್‌ಮೇಟ್').detected).toBe(true);
    expect(parseWakeWordUtterance('हे विज़नमेट नजदीकी अस्पताल ले चलो')).toEqual({
      detected: true,
      wakePhrase: 'हे विज़नमेट',
      remainingCommand: 'नजदीकी अस्पताल ले चलो',
    });
    expect(parseWakeWordUtterance('someone is talking nearby')).toEqual({
      detected: false,
      remainingCommand: '',
    });
  });

  it('understands contact calling, relationship aliases, emergency SOS, and 2x speech rate commands', () => {
    expect(processVoiceCommand('Call Abhishek.', 'en', 1).action).toEqual({
      type: 'call_contact',
      query: 'Abhishek',
    });
    expect(processVoiceCommand('Call my father.', 'en', 1).action).toEqual({
      type: 'call_contact',
      query: 'father',
    });
    expect(processVoiceCommand('Call my mother.', 'en', 1).action).toEqual({
      type: 'call_contact',
      query: 'mother',
    });
    expect(processVoiceCommand('Call my brother.', 'en', 1).action).toEqual({
      type: 'call_contact',
      query: 'brother',
    });
    expect(processVoiceCommand('Redial last number.', 'en', 1).intent).toBe('redial_last');

    for (const sosPhrase of [
      'VisionMate, emergency.',
      'I need help.',
      'Send my location to my family.',
      'SOS.',
    ]) {
      const sosRes = processVoiceCommand(sosPhrase, 'en', 1);
      expect(sosRes.intent).toBe('emergency_sos');
      expect(sosRes.requiresConfirmation).toBe(true);
    }

    expect(processVoiceCommand('Stop sharing location', 'en', 1).intent).toBe(
      'emergency_stop_sharing'
    );

    const rate2x = processVoiceCommand('Set speech rate to 2x.', 'en', 1, {}, 0.85, 1.25);
    expect(rate2x.intent).toBe('change_speech_rate');
    expect(rate2x.action).toEqual({ type: 'set_speech_rate', speechRate: 2 });
    expect(rate2x.responseText).toBe('Speech rate changed to 2x.');

    const rate175 = processVoiceCommand('Set speech rate to 1.75x', 'en', 1, {}, 0.85, 1.25);
    expect(rate175.action).toEqual({ type: 'set_speech_rate', speechRate: 1.75 });

    expect(processVoiceCommand('Test speech', 'en', 1).intent).toBe('test_speech');

    for (const backPhrase of [
      'Go back.',
      'Previous page.',
      'Back.',
      'Return to previous screen.',
      'Navigate back.',
    ]) {
      const backRes = processVoiceCommand(backPhrase, 'en', 1);
      expect(backRes.intent).toBe('go_back');
      expect(backRes.action).toEqual({ type: 'go_back' });
      expect(backRes.responseText).toBe('Going back.');
    }
  });
});
