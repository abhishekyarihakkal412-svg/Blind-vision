import React, { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/constants';
import { useAccessibility, useAuth, useVoiceCommands, useWorkAssistant } from '@/hooks';
import {
  ActiveVoiceSession,
  VOICE_RESUME_QUESTIONS,
  VoiceResumeFieldKey,
  buildVoiceResumeSummaryForSpeech,
  extractResumeFieldFromSpeech,
  requestMicrophonePermission,
  safeGoBack,
  startSpeechRecognitionSession,
} from '@/services';
import {
  AccessibleButton,
  AccessibleInput,
  AccessibleScreen,
  AccessibleText,
  ConfirmDialog,
  SafetyNoticeBanner,
} from '@/components';
import { EmailTone, WorkTaskPriority } from '@/types';

type WorkTab = 'tasks' | 'email' | 'resume';

const PRIORITY_OPTIONS: { value: WorkTaskPriority; label: string }[] = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

const TONE_OPTIONS: { value: EmailTone; label: string }[] = [
  { value: 'formal', label: 'Formal' },
  { value: 'friendly', label: 'Friendly' },
  { value: 'concise', label: 'Concise' },
];

/**
 * Phase 5 Professional Work Assistant Screen.
 * Provides accessible Task Organizer, Professional Email Drafter, and Resume Builder.
 * Always requires explicit confirmation before any external email or share action.
 */
export function WorkAssistantScreen() {
  const { palette, scaleFont, triggerHaptic, announce } = useAccessibility();
  const { session } = useAuth();
  const { registerScreenActions } = useVoiceCommands();
  const {
    tasks,
    emailDraft,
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
  } = useWorkAssistant();

  const [activeTab, setActiveTab] = useState<WorkTab>('tasks');

  useEffect(() => {
    announce(
      'Work Assistant ready. Manage tasks, draft emails, or build your resume. Say Show my tasks, Create my resume, or Draft an email.'
    );
  }, [announce]);

  // Task form state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskNotes, setTaskNotes] = useState('');
  const [taskPriority, setTaskPriority] = useState<WorkTaskPriority>('medium');

  // Email form state
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [purpose, setPurpose] = useState('');
  const [tone, setTone] = useState<EmailTone>('formal');

  // Resume form state
  const [fullName, setFullName] = useState(
    session?.user.isGuest ? '' : session?.user.fullName ?? ''
  );
  const [targetRole, setTargetRole] = useState('');
  const [resumeEmail, setResumeEmail] = useState(
    session?.user.isGuest ? '' : session?.user.email ?? ''
  );
  const [phone, setPhone] = useState('');
  const [summary, setSummary] = useState('');
  const [skills, setSkills] = useState('');
  const [projects, setProjects] = useState('');
  const [experience, setExperience] = useState('');
  const [education, setEducation] = useState('');
  const [certifications, setCertifications] = useState('');

  // Voice-based conversational resume creation state
  const [voiceResumeActive, setVoiceResumeActive] = useState(false);
  const [voiceQuestionIndex, setVoiceQuestionIndex] = useState(0);
  const [isVoiceListening, setIsVoiceListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceStatusNote, setVoiceStatusNote] = useState('');
  const [showGenerateResumeConfirm, setShowGenerateResumeConfirm] = useState(false);
  const voiceSessionRef = useRef<ActiveVoiceSession | null>(null);

  const workRef = useRef({
    tasks,
    emailDraft,
    resumeDraft,
    activeTab,
    recipient,
    subject,
    purpose,
    tone,
    fullName,
    targetRole,
    resumeEmail,
    phone,
    summary,
    skills,
    experience,
    education,
    errorMessage,
    buildEmailDraft,
    buildResume,
    addTask,
  });
  workRef.current = {
    tasks,
    emailDraft,
    resumeDraft,
    activeTab,
    recipient,
    subject,
    purpose,
    tone,
    fullName,
    targetRole,
    resumeEmail,
    phone,
    summary,
    skills,
    experience,
    education,
    errorMessage,
    buildEmailDraft,
    buildResume,
    addTask,
  };

  useEffect(() => {
    return registerScreenActions('work-assistant', {
      describeScreen: () =>
        `You are on Professional Work Assistant (${workRef.current.activeTab} tab). Say: Show my tasks, Create a new task, Create my resume, Draft an email, Send email, or Go to home.`,
      hasEmailDraft: () => Boolean(workRef.current.emailDraft),
      showTasks: async () => {
        setActiveTab('tasks');
        const open = workRef.current.tasks.filter((t) => !t.completed);
        if (open.length === 0) {
          return {
            success: true,
            spokenMessage: 'Tasks tab opened. You have no pending tasks right now.',
          };
        }
        const summaryText = open
          .slice(0, 5)
          .map((t, i) => `${i + 1}. ${t.title}`)
          .join('. ');
        return {
          success: true,
          spokenMessage: `Showing ${open.length} pending ${open.length === 1 ? 'task' : 'tasks'}. ${summaryText}`,
        };
      },
      createTask: async (title: string) => {
        setActiveTab('tasks');
        await workRef.current.addTask(title, 'medium');
        return {
          success: true,
          spokenMessage: `Task added: ${title}.`,
        };
      },
      createResume: async () => {
        setActiveTab('resume');
        const w = workRef.current;
        if (w.fullName.trim() && w.targetRole.trim() && w.skills.trim()) {
          const generated = await w.buildResume(
            {
              fullName: w.fullName.trim(),
              targetRole: w.targetRole.trim(),
              email: w.resumeEmail.trim(),
              phone: w.phone.trim(),
              summary: w.summary.trim(),
              skills: w.skills.trim(),
              experience: w.experience.trim(),
              education: w.education.trim(),
            },
            true
          );
          if (!generated) {
            return {
              success: false,
              spokenMessage:
                w.errorMessage || 'Could not generate resume right now.',
              errorCode: 'action_failed',
            };
          }
          return {
            success: true,
            spokenMessage: `Resume generated for ${w.fullName.trim()}. ${generated.formattedText}`,
          };
        }
        return {
          success: true,
          spokenMessage:
            'Resume builder is open. Enter your name, target role, and key skills to generate your resume.',
        };
      },
      draftEmail: async () => {
        setActiveTab('email');
        const w = workRef.current;
        if (w.purpose.trim()) {
          const draft = await w.buildEmailDraft(
            {
              recipient: w.recipient.trim(),
              subject: w.subject.trim(),
              purpose: w.purpose.trim(),
              tone: w.tone,
            },
            true
          );
          if (!draft) {
            return {
              success: false,
              spokenMessage: w.errorMessage || 'Unable to generate email draft.',
              errorCode: 'action_failed',
            };
          }
          return {
            success: true,
            spokenMessage: `Email draft ready. Subject: ${draft.subject}. ${draft.body}`,
          };
        }
        return {
          success: true,
          spokenMessage:
            'Email drafter is open. Enter recipient, subject, and purpose to generate a draft.',
        };
      },
      sendEmail: async () => {
        const draft = workRef.current.emailDraft;
        if (!draft) {
          return {
            success: false,
            spokenMessage: 'No email draft is available yet. Please draft an email first.',
            errorCode: 'missing_email_draft',
          };
        }
        const mailtoUrl = `mailto:${encodeURIComponent(draft.recipient)}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`;
        await Linking.openURL(mailtoUrl);
        return {
          success: true,
          spokenMessage: 'Opening your email app with your reviewed draft.',
        };
      },
      setWorkField: async (field: string, value: string) => {
        const cleanedVal = value.trim();
        if (!cleanedVal) {
          return {
            success: false,
            spokenMessage: 'Please say the value you want to enter.',
            errorCode: 'action_failed',
          };
        }
        switch (field) {
          case 'recipient':
            setActiveTab('email');
            setRecipient(cleanedVal);
            return {
              success: true,
              spokenMessage: `Email recipient set to ${cleanedVal}. Say Set subject to, or Draft an email.`,
            };
          case 'subject':
            setActiveTab('email');
            setSubject(cleanedVal);
            return {
              success: true,
              spokenMessage: `Email subject set to ${cleanedVal}. Say Set purpose to, or Draft an email.`,
            };
          case 'purpose':
            setActiveTab('email');
            setPurpose(cleanedVal);
            return {
              success: true,
              spokenMessage: `Email purpose updated. Say Draft an email to generate it now.`,
            };
          case 'fullName':
            setActiveTab('resume');
            setFullName(cleanedVal);
            return {
              success: true,
              spokenMessage: `Resume full name set to ${cleanedVal}.`,
            };
          case 'targetRole':
            setActiveTab('resume');
            setTargetRole(cleanedVal);
            return {
              success: true,
              spokenMessage: `Resume target role set to ${cleanedVal}.`,
            };
          case 'skills':
            setActiveTab('resume');
            setSkills(cleanedVal);
            return {
              success: true,
              spokenMessage: `Resume skills updated to ${cleanedVal}.`,
            };
          case 'experience':
            setActiveTab('resume');
            setExperience(cleanedVal);
            return {
              success: true,
              spokenMessage: 'Resume experience updated.',
            };
          default:
            setActiveTab('resume');
            setEducation(cleanedVal);
            return {
              success: true,
              spokenMessage: 'Resume education updated.',
            };
        }
      },
      readWorkDraft: async (draftType?: 'email' | 'resume') => {
        const w = workRef.current;
        const targetType =
          draftType ?? (w.activeTab === 'resume' ? 'resume' : 'email');
        if (targetType === 'resume') {
          setActiveTab('resume');
          if (!w.resumeDraft) {
            return {
              success: false,
              spokenMessage:
                'No resume draft generated yet. Dictate your name, target role, and skills, or tap Build Resume.',
              errorCode: 'action_failed',
            };
          }
          return {
            success: true,
            spokenMessage: `Resume draft: ${w.resumeDraft.formattedText}`,
          };
        }
        setActiveTab('email');
        if (!w.emailDraft) {
          return {
            success: false,
            spokenMessage:
              'No email draft generated yet. Dictate recipient, subject, or purpose first, then say Draft an email.',
            errorCode: 'missing_email_draft',
          };
        }
        return {
          success: true,
          spokenMessage: `Email to ${w.emailDraft.recipient || 'unspecified recipient'}. Subject: ${w.emailDraft.subject}. ${w.emailDraft.body}`,
        };
      },
    });
  }, [registerScreenActions]);

  const handleAddTask = async () => {
    if (!taskTitle.trim()) return;
    const title = taskTitle;
    const notes = taskNotes;
    setTaskTitle('');
    setTaskNotes('');
    await addTask(title, taskPriority, notes);
  };

  const completedCount = tasks.filter((t) => t.completed).length;

  const applyVoiceField = (field: VoiceResumeFieldKey, value: string) => {
    switch (field) {
      case 'fullName':
        setFullName(value);
        break;
      case 'email':
        setResumeEmail(value);
        break;
      case 'phone':
        setPhone(value);
        break;
      case 'education':
        setEducation(value);
        break;
      case 'skills':
        setSkills(value);
        break;
      case 'projects':
        setProjects(value);
        break;
      case 'experience':
        setExperience(value);
        break;
      case 'summary':
        setSummary(value);
        break;
      case 'certifications':
        setCertifications(value);
        break;
    }
  };

  const stopVoiceResumeCapture = () => {
    voiceSessionRef.current?.stop();
    voiceSessionRef.current = null;
    setIsVoiceListening(false);
  };

  const handleStartVoiceResume = async () => {
    const perm = await requestMicrophonePermission();
    if (perm.status !== 'granted') {
      const msg =
        perm.errorMessage ||
        'Microphone permission is required for voice resume creation. Please allow microphone access in device settings.';
      setVoiceStatusNote(msg);
      announce(msg, { speak: true, interrupt: true });
      return;
    }
    setVoiceResumeActive(true);
    setVoiceQuestionIndex(0);
    setVoiceTranscript('');
    const firstQ = VOICE_RESUME_QUESTIONS[0];
    const intro = `Please tell me your resume details one by one. ${firstQ.prompt}`;
    setVoiceStatusNote(intro);
    announce(intro, { speak: true, interrupt: true });
  };

  const handleStartSpeakingAnswer = async () => {
    stopAudio();
    const perm = await requestMicrophonePermission();
    if (perm.status !== 'granted') {
      const msg =
        perm.errorMessage ||
        'Microphone permission was denied. Please enable microphone access.';
      setVoiceStatusNote(msg);
      announce(msg, { speak: true, interrupt: true });
      return;
    }
    stopVoiceResumeCapture();
    setVoiceTranscript('');
    setIsVoiceListening(true);
    const activeQ = VOICE_RESUME_QUESTIONS[voiceQuestionIndex];
    voiceSessionRef.current = startSpeechRecognitionSession('en', {
      onPartialResult: (partial: string) => setVoiceTranscript(partial),
      onFinalResult: (finalText: string) => {
        setIsVoiceListening(false);
        voiceSessionRef.current = null;
        setVoiceTranscript(finalText);
        const extracted = extractResumeFieldFromSpeech(finalText, activeQ?.key);
        if (!extracted.matched || !extracted.field) {
          setVoiceStatusNote(extracted.confirmationText);
          announce(extracted.confirmationText, { speak: true, interrupt: true });
          return;
        }
        if (!extracted.skipped && extracted.value !== undefined) {
          applyVoiceField(extracted.field, extracted.value);
        }
        const nextIdx = voiceQuestionIndex + 1;
        if (nextIdx < VOICE_RESUME_QUESTIONS.length) {
          setVoiceQuestionIndex(nextIdx);
          const nextPrompt = `${extracted.confirmationText} Next question: ${VOICE_RESUME_QUESTIONS[nextIdx].prompt}`;
          setVoiceStatusNote(nextPrompt);
          announce(nextPrompt, { speak: true, interrupt: true });
        } else {
          const summarySpeech = `${extracted.confirmationText} ${buildVoiceResumeSummaryForSpeech({
            fullName,
            targetRole,
            email: resumeEmail,
            phone,
            summary,
            skills,
            projects,
            experience,
            education,
            certifications,
            ...(extracted.field === 'certifications' && extracted.value
              ? { certifications: extracted.value }
              : {}),
          })}`;
          setVoiceStatusNote(summarySpeech);
          announce(summarySpeech, { speak: true, interrupt: true });
        }
      },
      onError: (errMsg: string) => {
        setIsVoiceListening(false);
        voiceSessionRef.current = null;
        const msg = errMsg || 'Speech recognition failed. Please tap Start Speaking and try again.';
        setVoiceStatusNote(msg);
        announce(msg, { speak: true, interrupt: true });
      },
      onEnd: () => {
        setIsVoiceListening(false);
      },
    });
  };

  const handleRepeatVoiceQuestion = () => {
    const activeQ = VOICE_RESUME_QUESTIONS[voiceQuestionIndex];
    if (!activeQ) return;
    setVoiceStatusNote(activeQ.prompt);
    announce(activeQ.prompt, { speak: true, interrupt: true, force: true });
  };

  const handleSkipVoiceQuestion = () => {
    stopVoiceResumeCapture();
    const nextIdx = voiceQuestionIndex + 1;
    if (nextIdx < VOICE_RESUME_QUESTIONS.length) {
      setVoiceQuestionIndex(nextIdx);
      const msg = `Skipped. ${VOICE_RESUME_QUESTIONS[nextIdx].prompt}`;
      setVoiceStatusNote(msg);
      announce(msg, { speak: true, interrupt: true });
    } else {
      const reviewMsg = buildVoiceResumeSummaryForSpeech({
        fullName,
        targetRole,
        email: resumeEmail,
        phone,
        summary,
        skills,
        projects,
        experience,
        education,
        certifications,
      });
      setVoiceStatusNote(reviewMsg);
      announce(reviewMsg, { speak: true, interrupt: true });
    }
  };

  const handleEditPreviousAnswer = () => {
    stopVoiceResumeCapture();
    const targetIdx = Math.max(0, voiceQuestionIndex - 1);
    setVoiceQuestionIndex(targetIdx);
    const q = VOICE_RESUME_QUESTIONS[targetIdx];
    const msg = `Editing ${q.label}. ${q.prompt} Tap Start Speaking to give your new answer.`;
    setVoiceStatusNote(msg);
    announce(msg, { speak: true, interrupt: true });
  };

  return (
    <AccessibleScreen title="Work Assistant" keyboardAware>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <AccessibleButton
          label="Back"
          variant="outline"
          icon="arrow-back"
          fullWidth={false}
          onPress={() => {
            stopAudio();
            safeGoBack('/dashboard', '/work-assistant');
          }}
          style={styles.compactBtn}
        />
        <AccessibleText variant="heading" style={styles.screenTitle}>
          Work Assistant
        </AccessibleText>
        <View style={styles.placeholderSpace} />
      </View>

      {/* Confirmation Safety Disclosure */}
      <SafetyNoticeBanner
        title="Confirmation Required"
        message="VisionMate drafts resumes, emails, and tasks for your review. It never sends emails or submits forms automatically without your confirmation."
        tone="info"
      />

      {/* Tab Bar */}
      <View style={styles.tabRow} accessibilityRole="tablist">
        {(
          [
            { id: 'tasks', label: 'Tasks', icon: 'checkbox-outline' },
            { id: 'email', label: 'Email Draft', icon: 'mail-outline' },
            { id: 'resume', label: 'Resume', icon: 'document-outline' },
          ] as const
        ).map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <Pressable
              key={tab.id}
              onPress={() => {
                triggerHaptic('light');
                setActiveTab(tab.id);
              }}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: isSelected }}
              style={[
                styles.tabChip,
                {
                  backgroundColor: isSelected
                    ? palette.primary
                    : palette.surface,
                  borderColor: isSelected ? palette.primary : palette.border,
                  borderWidth: palette.highContrast ? 2 : 1,
                },
              ]}
            >
              <Ionicons
                name={tab.icon}
                size={scaleFont(18)}
                color={isSelected ? palette.primaryText : palette.textSecondary}
              />
              <AccessibleText
                variant="caption"
                bold={isSelected}
                tone={isSelected ? 'onPrimary' : 'primary'}
              >
                {tab.label}
              </AccessibleText>
            </Pressable>
          );
        })}
      </View>

      {/* Error Banner */}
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
          <Ionicons
            name="alert-circle"
            size={scaleFont(20)}
            color={palette.danger}
            style={styles.errorIcon}
          />
          <AccessibleText variant="body" tone="danger" style={styles.flexText}>
            {errorMessage}
          </AccessibleText>
        </View>
      ) : null}

      {/* TASKS TAB */}
      {activeTab === 'tasks' && (
        <View>
          <View
            style={[
              styles.card,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                borderWidth: palette.highContrast ? 2 : 1.25,
              },
            ]}
          >
            <AccessibleText variant="heading" style={styles.cardTitle}>
              Add Personal Task
            </AccessibleText>

            <AccessibleInput
              label="Task Title"
              value={taskTitle}
              onChangeText={setTaskTitle}
              placeholder="e.g. Prepare project status update"
              leftIcon="checkmark-circle-outline"
              required
            />

            <AccessibleInput
              label="Notes (Optional)"
              value={taskNotes}
              onChangeText={setTaskNotes}
              placeholder="Any helpful details or deadline"
              leftIcon="create-outline"
            />

            <AccessibleText variant="label" style={styles.subLabel}>
              Priority
            </AccessibleText>
            <View style={styles.optionRow} accessibilityRole="radiogroup">
              {PRIORITY_OPTIONS.map((opt) => {
                const selected = taskPriority === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      triggerHaptic('light');
                      setTaskPriority(opt.value);
                    }}
                    accessibilityRole="radio"
                    accessibilityLabel={`${opt.label} priority`}
                    accessibilityState={{ selected, checked: selected }}
                    style={[
                      styles.optionChip,
                      {
                        backgroundColor: selected
                          ? palette.surfaceElevated
                          : palette.background,
                        borderColor: selected
                          ? palette.primary
                          : palette.border,
                        borderWidth: selected || palette.highContrast ? 2 : 1,
                      },
                    ]}
                  >
                    <AccessibleText variant="caption" bold={selected} center>
                      {opt.label}
                    </AccessibleText>
                  </Pressable>
                );
              })}
            </View>

            <AccessibleButton
              label="Add Task"
              variant="primary"
              icon="add-circle-outline"
              disabled={!taskTitle.trim()}
              onPress={handleAddTask}
            />
          </View>

          <View style={styles.tasksHeader}>
            <AccessibleText variant="heading">
              Your Tasks ({tasks.length})
            </AccessibleText>
            {isSpeaking ? (
              <AccessibleButton
                label="Stop"
                variant="outline"
                icon="stop-circle-outline"
                fullWidth={false}
                onPress={stopAudio}
                style={styles.compactBtn}
              />
            ) : (
              <AccessibleButton
                label="Read Aloud"
                variant="outline"
                icon="volume-high-outline"
                fullWidth={false}
                onPress={readTasksAloud}
                style={styles.compactBtn}
              />
            )}
          </View>

          {tasks.length === 0 ? (
            <View
              style={[
                styles.card,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                },
              ]}
            >
              <AccessibleText variant="body" tone="secondary">
                No tasks yet. Add one above or say “Add task review schedule” in
                the Voice Assistant.
              </AccessibleText>
            </View>
          ) : (
            tasks.map((task) => (
              <View
                key={task.id}
                style={[
                  styles.taskRow,
                  {
                    backgroundColor: palette.surface,
                    borderColor: task.completed
                      ? palette.border
                      : palette.primary,
                    borderWidth: palette.highContrast ? 2 : 1.25,
                  },
                ]}
              >
                <Pressable
                  onPress={() => toggleTask(task.id)}
                  accessibilityRole="checkbox"
                  accessibilityLabel={`${task.title}, ${task.priority} priority`}
                  accessibilityState={{ checked: task.completed }}
                  style={styles.taskToggleArea}
                >
                  <Ionicons
                    name={task.completed ? 'checkbox' : 'square-outline'}
                    size={scaleFont(26)}
                    color={
                      task.completed ? palette.success : palette.secondary
                    }
                  />
                  <View style={styles.flexText}>
                    <AccessibleText
                      variant="subheading"
                      style={task.completed ? styles.completedText : undefined}
                    >
                      {task.title}
                    </AccessibleText>
                    <AccessibleText variant="caption" tone="muted">
                      {task.priority.toUpperCase()} PRIORITY
                      {task.notes ? ` • ${task.notes}` : ''}
                    </AccessibleText>
                  </View>
                </Pressable>

                <Pressable
                  onPress={() => deleteTask(task.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete task ${task.title}`}
                  style={styles.deleteIconBtn}
                >
                  <Ionicons
                    name="trash-outline"
                    size={scaleFont(22)}
                    color={palette.danger}
                  />
                </Pressable>
              </View>
            ))
          )}

          {completedCount > 0 ? (
            <AccessibleButton
              label={`Clear Completed Tasks (${completedCount})`}
              variant="secondary"
              icon="trash-bin-outline"
              onPress={clearCompleted}
              style={styles.clearCompletedBtn}
            />
          ) : null}
        </View>
      )}

      {/* EMAIL DRAFT TAB */}
      {activeTab === 'email' && (
        <View>
          <View
            style={[
              styles.card,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                borderWidth: palette.highContrast ? 2 : 1.25,
              },
            ]}
          >
            <AccessibleText variant="heading" style={styles.cardTitle}>
              Draft Professional Email
            </AccessibleText>

            <AccessibleInput
              label="Recipient Name or Email"
              value={recipient}
              onChangeText={setRecipient}
              placeholder="manager@example.com or Hiring Manager"
              keyboardType="email-address"
              autoCapitalize="none"
              leftIcon="person-outline"
            />

            <AccessibleInput
              label="Subject"
              value={subject}
              onChangeText={setSubject}
              placeholder="e.g. Request for Accessible Document Format"
              leftIcon="mail-outline"
            />

            <AccessibleInput
              label="What Should the Email Say?"
              value={purpose}
              onChangeText={setPurpose}
              placeholder="Describe key points you want included..."
              multiline
              numberOfLines={4}
              leftIcon="chatbox-outline"
              required
            />

            <AccessibleText variant="label" style={styles.subLabel}>
              Tone
            </AccessibleText>
            <View style={styles.optionRow} accessibilityRole="radiogroup">
              {TONE_OPTIONS.map((opt) => {
                const selected = tone === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      triggerHaptic('light');
                      setTone(opt.value);
                    }}
                    accessibilityRole="radio"
                    accessibilityLabel={`${opt.label} tone`}
                    accessibilityState={{ selected, checked: selected }}
                    style={[
                      styles.optionChip,
                      {
                        backgroundColor: selected
                          ? palette.surfaceElevated
                          : palette.background,
                        borderColor: selected
                          ? palette.primary
                          : palette.border,
                        borderWidth: selected || palette.highContrast ? 2 : 1,
                      },
                    ]}
                  >
                    <AccessibleText variant="caption" bold={selected} center>
                      {opt.label}
                    </AccessibleText>
                  </Pressable>
                );
              })}
            </View>

            <AccessibleButton
              label="Generate Email Draft"
              variant="primary"
              icon="sparkles-outline"
              loading={isGeneratingEmail}
              onPress={() =>
                buildEmailDraft({ recipient, subject, purpose, tone })
              }
            />
          </View>

          {emailDraft ? (
            <View
              accessibilityLiveRegion="polite"
              style={[
                styles.card,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.primary,
                  borderWidth: palette.highContrast ? 2 : 1.5,
                },
              ]}
            >
              <AccessibleText variant="caption" tone="accent" bold>
                {emailDraft.isPreviewMode
                  ? 'LOCAL EMAIL DRAFT'
                  : 'AI EMAIL DRAFT'}
              </AccessibleText>
              <AccessibleText variant="heading" style={styles.cardTitle}>
                {emailDraft.subject}
              </AccessibleText>
              {emailDraft.recipient ? (
                <AccessibleText variant="caption" tone="secondary">
                  To: {emailDraft.recipient}
                </AccessibleText>
              ) : null}

              <View
                style={[
                  styles.draftBox,
                  {
                    backgroundColor: palette.surfaceElevated,
                    borderColor: palette.border,
                  },
                ]}
              >
                <AccessibleText variant="body" selectable>
                  {emailDraft.body}
                </AccessibleText>
              </View>

              <View style={styles.draftActions}>
                {isSpeaking ? (
                  <AccessibleButton
                    label="Stop Reading"
                    variant="outline"
                    icon="stop-circle-outline"
                    onPress={stopAudio}
                  />
                ) : (
                  <AccessibleButton
                    label="Read Draft Aloud"
                    variant="secondary"
                    icon="volume-high-outline"
                    onPress={() =>
                      readAloud(
                        `Subject: ${emailDraft.subject}. ${emailDraft.body}`
                      )
                    }
                  />
                )}

                <AccessibleButton
                  label="Open in Email App (Confirm First)"
                  variant="primary"
                  icon="open-outline"
                  onPress={() => requestOpenEmailApp(emailDraft)}
                />
              </View>
            </View>
          ) : null}
        </View>
      )}

      {/* RESUME BUILDER TAB */}
      {activeTab === 'resume' && (
        <View>
          <View
            style={[
              styles.card,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                borderWidth: palette.highContrast ? 2 : 1.25,
              },
            ]}
          >
            <AccessibleText variant="heading" style={styles.cardTitle}>
              Build Resume From Your Details
            </AccessibleText>

            <AccessibleButton
              label="Create My Resume by Voice"
              variant="secondary"
              icon="mic-outline"
              onPress={handleStartVoiceResume}
              accessibilityLabel="Create My Resume by Voice"
              accessibilityHint="Starts a guided question-by-question voice interview to fill your resume without typing."
              style={{ marginBottom: SPACING.md }}
            />

            {voiceResumeActive ? (
              <View
                accessibilityLiveRegion="polite"
                style={[
                  styles.draftBox,
                  {
                    backgroundColor: palette.surfaceElevated,
                    borderColor: palette.primary,
                    borderWidth: 1.5,
                    marginBottom: SPACING.md,
                  },
                ]}
              >
                <AccessibleText variant="caption" tone="accent" bold>
                  VOICE RESUME STUDIO • QUESTION {voiceQuestionIndex + 1} OF {VOICE_RESUME_QUESTIONS.length}
                </AccessibleText>
                <AccessibleText variant="subheading" bold style={{ marginTop: 4 }}>
                  {VOICE_RESUME_QUESTIONS[voiceQuestionIndex]?.prompt}
                </AccessibleText>
                {voiceTranscript ? (
                  <AccessibleText variant="caption" tone="secondary" style={{ marginTop: 4 }}>
                    Heard: {voiceTranscript}
                  </AccessibleText>
                ) : null}
                {voiceStatusNote ? (
                  <AccessibleText variant="caption" tone="muted" style={{ marginTop: 4 }}>
                    {voiceStatusNote}
                  </AccessibleText>
                ) : null}

                <View style={{ gap: SPACING.xs, marginTop: SPACING.sm }}>
                  <AccessibleButton
                    label={isVoiceListening ? 'Listening... Tap to Stop' : 'Start Speaking'}
                    variant={isVoiceListening ? 'danger' : 'primary'}
                    icon={isVoiceListening ? 'stop-circle-outline' : 'mic-outline'}
                    onPress={() => {
                      if (isVoiceListening) {
                        stopVoiceResumeCapture();
                      } else {
                        void handleStartSpeakingAnswer();
                      }
                    }}
                    accessibilityLabel={isVoiceListening ? 'Stop Listening' : 'Start Speaking'}
                  />
                  <AccessibleButton
                    label="Stop Speaking"
                    variant="outline"
                    icon="volume-mute-outline"
                    onPress={stopAudio}
                    accessibilityLabel="Stop Speaking"
                  />
                  <AccessibleButton
                    label="Repeat Question"
                    variant="secondary"
                    icon="refresh-outline"
                    onPress={handleRepeatVoiceQuestion}
                    accessibilityLabel="Repeat Question"
                  />
                  <AccessibleButton
                    label="Edit Answer"
                    variant="secondary"
                    icon="create-outline"
                    onPress={handleEditPreviousAnswer}
                    accessibilityLabel="Edit Answer"
                  />
                  <AccessibleButton
                    label="Skip"
                    variant="ghost"
                    icon="play-skip-forward-outline"
                    onPress={handleSkipVoiceQuestion}
                    accessibilityLabel="Skip current question"
                  />
                  <AccessibleButton
                    label="Read Extracted Details Aloud"
                    variant="outline"
                    icon="volume-high-outline"
                    onPress={() =>
                      readAloud(
                        buildVoiceResumeSummaryForSpeech({
                          fullName,
                          targetRole,
                          email: resumeEmail,
                          phone,
                          summary,
                          skills,
                          projects,
                          experience,
                          education,
                          certifications,
                        })
                      )
                    }
                    accessibilityLabel="Read Extracted Details Aloud"
                  />
                </View>
              </View>
            ) : null}

            <AccessibleInput
              label="Full Name"
              value={fullName}
              onChangeText={setFullName}
              placeholder="Your full name"
              leftIcon="person-outline"
              required
            />
            <AccessibleInput
              label="Target Job Role"
              value={targetRole}
              onChangeText={setTargetRole}
              placeholder="e.g. Accessibility QA Analyst"
              leftIcon="briefcase-outline"
              required
            />
            <AccessibleInput
              label="Email"
              value={resumeEmail}
              onChangeText={setResumeEmail}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              leftIcon="mail-outline"
            />
            <AccessibleInput
              label="Phone (Optional)"
              value={phone}
              onChangeText={setPhone}
              placeholder="+91 ..."
              keyboardType="phone-pad"
              leftIcon="call-outline"
            />
            <AccessibleInput
              label="Career Summary"
              value={summary}
              onChangeText={setSummary}
              placeholder="2-3 sentences about your background"
              multiline
              numberOfLines={3}
            />
            <AccessibleInput
              label="Skills (Comma-separated)"
              value={skills}
              onChangeText={setSkills}
              placeholder="e.g. Screen Reader Testing, Python, Communication"
            />
            <AccessibleInput
              label="Projects"
              value={projects}
              onChangeText={setProjects}
              placeholder="Key academic or personal projects"
              multiline
              numberOfLines={3}
            />
            <AccessibleInput
              label="Experience"
              value={experience}
              onChangeText={setExperience}
              placeholder="Role, organization, dates, and achievements"
              multiline
              numberOfLines={4}
            />
            <AccessibleInput
              label="Education"
              value={education}
              onChangeText={setEducation}
              placeholder="Degree, institution, graduation year"
              multiline
              numberOfLines={2}
            />
            <AccessibleInput
              label="Certifications & Achievements (Optional)"
              value={certifications}
              onChangeText={setCertifications}
              placeholder="Awards, certificates, hackathons"
              multiline
              numberOfLines={2}
            />

            <AccessibleButton
              label="Generate Resume"
              variant="primary"
              icon="document-text-outline"
              loading={isGeneratingResume}
              onPress={() => setShowGenerateResumeConfirm(true)}
            />
          </View>

          {resumeDraft ? (
            <View
              accessibilityLiveRegion="polite"
              style={[
                styles.card,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.primary,
                  borderWidth: palette.highContrast ? 2 : 1.5,
                },
              ]}
            >
              <AccessibleText variant="caption" tone="accent" bold>
                {resumeDraft.isPreviewMode
                  ? 'STRUCTURED RESUME DRAFT'
                  : 'AI RESUME DRAFT'}
              </AccessibleText>
              <AccessibleText variant="heading" style={styles.cardTitle}>
                Resume Preview
              </AccessibleText>

              <View
                style={[
                  styles.draftBox,
                  {
                    backgroundColor: palette.surfaceElevated,
                    borderColor: palette.border,
                  },
                ]}
              >
                <AccessibleText variant="body" selectable>
                  {resumeDraft.formattedText}
                </AccessibleText>
              </View>

              <View style={styles.draftActions}>
                {isSpeaking ? (
                  <AccessibleButton
                    label="Stop Reading"
                    variant="outline"
                    icon="stop-circle-outline"
                    onPress={stopAudio}
                  />
                ) : (
                  <AccessibleButton
                    label="Read Resume Aloud"
                    variant="secondary"
                    icon="volume-high-outline"
                    onPress={() => readAloud(resumeDraft.formattedText)}
                  />
                )}

                <AccessibleButton
                  label="Save & Download PDF Resume (Confirm First)"
                  variant="secondary"
                  icon="download-outline"
                  onPress={() => requestExportPdfResume(resumeDraft, fullName)}
                  accessibilityLabel="Save and download PDF resume"
                />

                <AccessibleButton
                  label="Share or Export Resume (Confirm First)"
                  variant="primary"
                  icon="share-outline"
                  onPress={() => requestShareResume(resumeDraft)}
                />
              </View>
            </View>
          ) : null}
        </View>
      )}

      {/* Confirmation before generating final resume */}
      <ConfirmDialog
        visible={showGenerateResumeConfirm}
        title="Confirm Resume Generation"
        message={`Generate your formatted resume for ${fullName || 'you'}? You can preview, save as PDF, or edit any section afterwards.`}
        confirmLabel="Generate Resume"
        cancelLabel="Review Details"
        onConfirm={() => {
          setShowGenerateResumeConfirm(false);
          void buildResume({
            fullName,
            targetRole,
            email: resumeEmail,
            phone,
            summary,
            skills,
            projects,
            experience,
            education,
            certifications,
          });
        }}
        onCancel={() => setShowGenerateResumeConfirm(false)}
      />

      {/* Mandatory Confirmation Dialog before External Actions */}
      <ConfirmDialog
        visible={pendingAction !== null}
        title={pendingAction?.title ?? 'Confirm Action'}
        message={pendingAction?.message ?? ''}
        confirmLabel="Yes, Continue"
        cancelLabel="Cancel"
        onConfirm={confirmPendingAction}
        onCancel={cancelPendingAction}
      />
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
  tabRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  tabChip: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET - 4,
    borderRadius: RADIUS.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.xs,
  },
  errorPanel: {
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  errorIcon: {
    marginRight: SPACING.sm,
  },
  flexText: {
    flex: 1,
  },
  card: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md + 2,
    marginBottom: SPACING.md,
  },
  cardTitle: {
    marginBottom: SPACING.sm,
  },
  subLabel: {
    marginBottom: SPACING.xs,
  },
  optionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  optionChip: {
    flex: 1,
    minHeight: 48,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xs,
  },
  tasksHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  taskRow: {
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  taskToggleArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  completedText: {
    textDecorationLine: 'line-through',
    opacity: 0.7,
  },
  deleteIconBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: SPACING.xs,
  },
  clearCompletedBtn: {
    marginTop: SPACING.xs,
    marginBottom: SPACING.md,
  },
  draftBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.md,
    marginTop: SPACING.sm,
    marginBottom: SPACING.md,
  },
  draftActions: {
    gap: SPACING.sm,
  },
});

