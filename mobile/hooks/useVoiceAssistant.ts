import { useVoiceCommands } from './VoiceCommandContext';

/**
 * Exposes the unified Voice Assistant controller backed by VoiceCommandContext
 * and the centralized VoiceCommandHandler action registry.
 */
export function useVoiceAssistant() {
  return useVoiceCommands();
}
