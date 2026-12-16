import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Share } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearCompletedWorkTasks,
  createWorkTask,
  fetchWorkTasks,
  generateEmailDraft,
  generateResumeDraft,
  generateResumePdfTextPayload,
  removeWorkTaskById,
  speakText,
  stopSpeech,
  toggleWorkTaskById,
} from '@/services';
import {
  EmailDraft,
  EmailDraftInput,
  ResumeDraft,
  ResumeInput,
  WorkTask,
  WorkTaskPriority,
} from '@/types';
import { useAccessibility } from './AccessibilityContext';
import { useAuth } from './AuthContext';

export type PendingWorkExternalAction =
  | {
      type: 'open-email-app';
      title: string;
      message: string;
      recipient: string;
      subject: string;
      body: string;
    }
  | {
      type: 'share-resume';
      title: string;
      message: string;
      resumeText: string;
    }
  | {
      type: 'export-pdf-resume';
      title: string;
      message: string;
      resumeText: string;
      fileName: string;
    };

/**
 * Manages Work Assistant tasks, professional email drafting, resume generation,
 * spoken playback, and mandatory confirmation before external actions.
 */
export function useWorkAssistant() {
  const { settings, announce, triggerHaptic } = useAccessibility();
  const { session } = useAuth();

  const [tasks, setTasks] = useState<WorkTask[]>([]);
  const [emailDraft, setEmailDraft] = useState<EmailDraft | null>(null);
  const [resumeDraft, setResumeDraft] = useState<ResumeDraft | null>(null);
  const [isGeneratingEmail, setIsGeneratingEmail] = useState(false);
  const [isGeneratingResume, setIsGeneratingResume] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [pendingAction, setPendingAction] =
    useState<PendingWorkExternalAction | null>(null);

  useEffect(() => {
    fetchWorkTasks(session?.accessToken).then(setTasks).catch(() => {});
    return () => {
      stopSpeech();
    };
  }, [session?.accessToken]);

  const stopAudio = useCallback(() => {
    stopSpeech();
    setIsSpeaking(false);
  }, []);

  const readAloud = useCallback(
    (text: string) => {
      if (!text.trim()) return;
      if (!settings.voiceFeedbackEnabled) {
        announce(text, { speak: false });
        return;
      }
      setIsSpeaking(true);
      speakText(text, {
        language: settings.language,
        rate: settings.speechRate,
        volume: settings.speechVolume ?? 1,
        interrupt: true,
        onDone: () => setIsSpeaking(false),
        onError: () => setIsSpeaking(false),
      });
    },
    [announce, settings.language, settings.speechRate, settings.speechVolume, settings.voiceFeedbackEnabled]
  );

  const addTask = useCallback(
    async (title: string, priority: WorkTaskPriority, notes?: string) => {
      setErrorMessage('');
      try {
        const updated = await createWorkTask(
          title,
          priority,
          notes,
          undefined,
          session?.accessToken
        );
        setTasks(updated);
        triggerHaptic('success');
        announce(`Task added: ${title.trim()}.`);
      } catch (err) {
        triggerHaptic('error');
        const msg = err instanceof Error ? err.message : 'Unable to add task.';
        setErrorMessage(msg);
        announce(msg);
      }
    },
    [announce, session?.accessToken, triggerHaptic]
  );

  const toggleTask = useCallback(
    async (taskId: string) => {
      const updated = await toggleWorkTaskById(taskId, session?.accessToken);
      setTasks(updated);
      triggerHaptic('light');
    },
    [session?.accessToken, triggerHaptic]
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      const updated = await removeWorkTaskById(taskId, session?.accessToken);
      setTasks(updated);
      triggerHaptic('light');
      announce('Task removed.', { speak: false });
    },
    [announce, session?.accessToken, triggerHaptic]
  );

  const clearCompleted = useCallback(async () => {
    const updated = await clearCompletedWorkTasks(session?.accessToken);
    setTasks(updated);
    triggerHaptic('light');
    announce('Completed tasks cleared.', { speak: false });
  }, [announce, session?.accessToken, triggerHaptic]);

  const readTasksAloud = useCallback(() => {
    const openTasks = tasks.filter((t) => !t.completed);
    if (openTasks.length === 0) {
      readAloud('You have no pending tasks in your Work Assistant.');
      return;
    }
    const spokenList = openTasks
      .map(
        (task, index) =>
          `${index + 1}. ${task.priority} priority: ${task.title}${task.notes ? `. Note: ${task.notes}` : ''}`
      )
      .join('. ');
    readAloud(
      `You have ${openTasks.length} pending ${openTasks.length === 1 ? 'task' : 'tasks'}. ${spokenList}`
    );
  }, [readAloud, tasks]);

  const buildEmailDraft = useCallback(
    async (input: EmailDraftInput, silentSpeak = false): Promise<EmailDraft | null> => {
      setErrorMessage('');
      setIsGeneratingEmail(true);
      stopAudio();
      try {
        const draft = await generateEmailDraft(
          {
            ...input,
            senderName: input.senderName || session?.user.fullName,
          },
          settings.language,
          session?.accessToken
        );
        setEmailDraft(draft);
        triggerHaptic('success');
        if (!silentSpeak) {
          readAloud(
            `Email draft ready. Subject: ${draft.subject}. ${draft.body}`
          );
        }
        return draft;
      } catch (err) {
        triggerHaptic('error');
        const msg =
          err instanceof Error ? err.message : 'Unable to draft email.';
        setErrorMessage(msg);
        if (!silentSpeak) announce(msg);
        return null;
      } finally {
        setIsGeneratingEmail(false);
      }
    },
    [
      announce,
      readAloud,
      session?.accessToken,
      session?.user.fullName,
      settings.language,
      stopAudio,
      triggerHaptic,
    ]
  );

  const buildResume = useCallback(
    async (input: ResumeInput, silentSpeak = false): Promise<ResumeDraft | null> => {
      setErrorMessage('');
      setIsGeneratingResume(true);
      stopAudio();
      try {
        const draft = await generateResumeDraft(
          input,
          settings.language,
          session?.accessToken
        );
        setResumeDraft(draft);
        triggerHaptic('success');
        if (!silentSpeak) {
          readAloud(
            `Resume generated for ${input.fullName}. ${draft.formattedText}`
          );
        }
        return draft;
      } catch (err) {
        triggerHaptic('error');
        const msg =
          err instanceof Error ? err.message : 'Unable to generate resume.';
        setErrorMessage(msg);
        if (!silentSpeak) announce(msg);
        return null;
      } finally {
        setIsGeneratingResume(false);
      }
    },
    [
      announce,
      readAloud,
      session?.accessToken,
      settings.language,
      stopAudio,
      triggerHaptic,
    ]
  );

  const requestOpenEmailApp = useCallback(
    (draft: EmailDraft) => {
      const recipientLabel = draft.recipient || 'unspecified recipient';
      setPendingAction({
        type: 'open-email-app',
        title: 'Confirm Opening Email App',
        message: `VisionMate never sends emails automatically. Open your email app with this draft to "${recipientLabel}" and subject "${draft.subject}"?`,
        recipient: draft.recipient,
        subject: draft.subject,
        body: draft.body,
      });
    },
    []
  );

  const requestShareResume = useCallback((draft: ResumeDraft) => {
    setPendingAction({
      type: 'share-resume',
      title: 'Confirm Sharing Resume',
      message:
        'Do you want to open the share dialog to export or copy your resume text?',
      resumeText: draft.formattedText,
    });
  }, []);

  const requestExportPdfResume = useCallback((draft: ResumeDraft, fullName: string) => {
    const safeName = (fullName || 'Resume').replace(/[^a-zA-Z0-9_-]+/g, '_');
    setPendingAction({
      type: 'export-pdf-resume',
      title: 'Confirm Save & Export PDF Resume',
      message: `Generate and save VisionMate_${safeName}.pdf on your device?`,
      resumeText: draft.formattedText,
      fileName: `VisionMate_${safeName}.pdf`,
    });
  }, []);

  const confirmPendingAction = useCallback(async () => {
    const action = pendingAction;
    setPendingAction(null);
    if (!action) return;

    try {
      if (action.type === 'open-email-app') {
        const mailtoUrl = `mailto:${encodeURIComponent(action.recipient)}?subject=${encodeURIComponent(action.subject)}&body=${encodeURIComponent(action.body)}`;
        await Linking.openURL(mailtoUrl);
      } else if (action.type === 'share-resume') {
        await Share.share({
          title: 'VisionMate Resume Draft',
          message: action.resumeText,
        });
      } else if (action.type === 'export-pdf-resume') {
        const pdfPayload = generateResumePdfTextPayload(action.resumeText);
        await AsyncStorage.setItem('@visionmate/last_saved_resume_pdf', pdfPayload).catch(() => {});
        if (Platform.OS === 'web' && typeof document !== 'undefined') {
          const blob = new Blob([pdfPayload], { type: 'application/pdf' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = action.fileName;
          a.click();
          URL.revokeObjectURL(url);
          announce(`PDF resume saved as ${action.fileName}.`, { speak: true, interrupt: true });
        } else {
          await Share.share({
            title: action.fileName,
            message: action.resumeText,
          });
          announce(`Resume saved and ready to share as ${action.fileName}.`, {
            speak: true,
            interrupt: true,
          });
        }
      }
    } catch {
      const msg =
        'Could not launch external app on this device. You can select and copy the draft text directly.';
      setErrorMessage(msg);
      announce(msg);
    }
  }, [announce, pendingAction]);

  const cancelPendingAction = useCallback(() => {
    setPendingAction(null);
  }, []);

  return {
    tasks,
    emailDraft,
    setEmailDraft,
    resumeDraft,
    isGeneratingEmail,
    isGeneratingResume,
    isSpeaking,
    errorMessage,
    pendingAction,
    addTask,
    toggleTask,
    deleteTask,
    clearCompleted,
    readTasksAloud,
    buildEmailDraft,
    buildResume,
    readAloud,
    stopAudio,
    requestOpenEmailApp,
    requestShareResume,
    requestExportPdfResume,
    confirmPendingAction,
    cancelPendingAction,
  };
}

