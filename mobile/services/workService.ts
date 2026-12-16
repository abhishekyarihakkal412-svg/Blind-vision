import {
  EmailDraft,
  EmailDraftInput,
  ResumeDraft,
  ResumeInput,
  SupportedLanguage,
  WorkTask,
  WorkTaskPriority,
} from '@/types';
import {
  buildAuthHeaders,
  getApiBaseUrl,
  isRemoteToken,
  parseErrorResponse,
} from './apiClient';
import { loadWorkTasks, saveWorkTasks } from './storage';

interface BackendResumeResponse {
  formatted_text?: string;
  formattedText?: string;
}

interface BackendEmailResponse {
  subject?: string;
  body?: string;
}

interface BackendTaskOut {
  id: string;
  title: string;
  notes?: string | null;
  priority: WorkTaskPriority;
  completed: boolean;
  created_at: string;
}

function mapBackendTask(item: BackendTaskOut): WorkTask {
  return {
    id: item.id,
    title: item.title,
    notes: item.notes ?? undefined,
    priority: item.priority,
    completed: item.completed,
    createdAt: item.created_at,
  };
}

const PRIORITY_RANK: Record<WorkTaskPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export function sortWorkTasks(tasks: WorkTask[]): WorkTask[] {
  return [...tasks].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    const rankDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (rankDiff !== 0) return rankDiff;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export async function fetchWorkTasks(
  accessToken?: string | null
): Promise<WorkTask[]> {
  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    try {
      const res = await fetch(`${baseUrl}/api/work/tasks`, {
        headers: buildAuthHeaders(accessToken),
      });
      if (res.ok) {
        const items = (await res.json()) as BackendTaskOut[];
        const sorted = sortWorkTasks(items.map(mapBackendTask));
        await saveWorkTasks(sorted);
        return sorted;
      }
    } catch {
      // Fall back to local cache if backend is temporarily unreachable
    }
  }
  const tasks = await loadWorkTasks();
  return sortWorkTasks(tasks);
}

export async function createWorkTask(
  title: string,
  priority: WorkTaskPriority = 'medium',
  notes?: string,
  dueLabel?: string,
  accessToken?: string | null
): Promise<WorkTask[]> {
  const trimmedTitle = title.trim();
  if (!trimmedTitle) {
    throw new Error('Please enter a task title.');
  }

  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    const res = await fetch(`${baseUrl}/api/work/tasks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...buildAuthHeaders(accessToken),
      },
      body: JSON.stringify({
        title: trimmedTitle,
        notes: notes?.trim() || null,
        priority,
      }),
    });
    if (res.ok) {
      return fetchWorkTasks(accessToken);
    }
  }

  const existing = await loadWorkTasks();
  const nextTask: WorkTask = {
    id: `task_${Date.now()}`,
    title: trimmedTitle,
    notes: notes?.trim() || undefined,
    priority,
    dueLabel: dueLabel?.trim() || undefined,
    completed: false,
    createdAt: new Date().toISOString(),
  };
  const updated = sortWorkTasks([nextTask, ...existing]);
  await saveWorkTasks(updated);
  return updated;
}

export async function toggleWorkTaskById(
  taskId: string,
  accessToken?: string | null
): Promise<WorkTask[]> {
  const existing = await loadWorkTasks();
  const target = existing.find((t) => t.id === taskId);
  const nextCompleted = target ? !target.completed : true;

  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    const res = await fetch(`${baseUrl}/api/work/tasks/${taskId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...buildAuthHeaders(accessToken),
      },
      body: JSON.stringify({ completed: nextCompleted }),
    });
    if (res.ok) {
      return fetchWorkTasks(accessToken);
    }
  }

  const updated = sortWorkTasks(
    existing.map((task) =>
      task.id === taskId ? { ...task, completed: !task.completed } : task
    )
  );
  await saveWorkTasks(updated);
  return updated;
}

export async function removeWorkTaskById(
  taskId: string,
  accessToken?: string | null
): Promise<WorkTask[]> {
  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    const res = await fetch(`${baseUrl}/api/work/tasks/${taskId}`, {
      method: 'DELETE',
      headers: buildAuthHeaders(accessToken),
    });
    if (res.ok || res.status === 204) {
      return fetchWorkTasks(accessToken);
    }
  }

  const existing = await loadWorkTasks();
  const updated = sortWorkTasks(existing.filter((task) => task.id !== taskId));
  await saveWorkTasks(updated);
  return updated;
}

export async function clearCompletedWorkTasks(
  accessToken?: string | null
): Promise<WorkTask[]> {
  const existing = await loadWorkTasks();
  const completed = existing.filter((t) => t.completed);

  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    await Promise.all(
      completed.map((t) =>
        fetch(`${baseUrl}/api/work/tasks/${t.id}`, {
          method: 'DELETE',
          headers: buildAuthHeaders(accessToken),
        }).catch(() => {})
      )
    );
    return fetchWorkTasks(accessToken);
  }

  const updated = sortWorkTasks(existing.filter((task) => !task.completed));
  await saveWorkTasks(updated);
  return updated;
}

export async function clearAllWorkTasks(): Promise<void> {
  await saveWorkTasks([]);
}

/**
 * Generates a structured professional resume strictly from user-provided information.
 */
export async function generateResumeDraft(
  input: ResumeInput,
  language: SupportedLanguage,
  accessToken?: string
): Promise<ResumeDraft> {
  if (!input.fullName.trim()) {
    throw new Error('Please enter your full name to generate a resume.');
  }
  const effectiveRole =
    input.targetRole.trim() ||
    (input.summary.trim() || input.education.trim() || input.skills.trim()
      ? 'Candidate'
      : '');
  if (!effectiveRole) {
    throw new Error('Please enter your target job role.');
  }

  const apiBaseUrl = getApiBaseUrl();
  if (apiBaseUrl) {
    const res = await fetch(`${apiBaseUrl}/api/work/resume`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...buildAuthHeaders(accessToken),
      },
      body: JSON.stringify({
        full_name: input.fullName.trim(),
        target_role: effectiveRole,
        email: input.email.trim(),
        phone: input.phone.trim(),
        summary: input.summary.trim(),
        skills: input.skills.trim(),
        experience: [
          input.experience.trim(),
          input.projects?.trim() ? `Projects: ${input.projects.trim()}` : '',
          input.certifications?.trim()
            ? `Certifications & Achievements: ${input.certifications.trim()}`
            : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
        education: input.education.trim(),
        language,
      }),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(
        res,
        `Resume generation failed (${res.status}).`
      );
      throw new Error(msg);
    }

    const data = (await res.json()) as BackendResumeResponse;
    const text = data.formattedText ?? data.formatted_text;
    if (text) {
      return {
        id: `resume_${Date.now()}`,
        formattedText: text,
        generatedAt: new Date().toISOString(),
        isPreviewMode: false,
      };
    }
  }

  const contactParts = [input.email.trim(), input.phone.trim()].filter(Boolean);
  const skillsList = input.skills
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const sections: string[] = [
    input.fullName.trim().toUpperCase(),
    effectiveRole,
    contactParts.length > 0 ? contactParts.join(' | ') : '',
    '',
    'CAREER OBJECTIVE',
    input.summary.trim() ||
      `Motivated ${effectiveRole} focused on delivering reliable, high-quality work.`,
  ];

  if (skillsList.length > 0) {
    sections.push('', 'TECHNICAL SKILLS', skillsList.map((s) => `• ${s}`).join('\n'));
  }

  if (input.projects?.trim()) {
    sections.push('', 'PROJECTS', input.projects.trim());
  }

  if (input.experience.trim()) {
    sections.push('', 'EXPERIENCE', input.experience.trim());
  }

  if (input.education.trim()) {
    sections.push('', 'EDUCATION', input.education.trim());
  }

  if (input.certifications?.trim()) {
    sections.push('', 'CERTIFICATIONS & ACHIEVEMENTS', input.certifications.trim());
  }

  return {
    id: `resume_${Date.now()}`,
    formattedText: sections.filter((line) => line !== undefined).join('\n'),
    generatedAt: new Date().toISOString(),
    isPreviewMode: !apiBaseUrl,
  };
}

/**
 * Drafts a professional email. Never sends emails automatically.
 */
export async function generateEmailDraft(
  input: EmailDraftInput,
  language: SupportedLanguage,
  accessToken?: string
): Promise<EmailDraft> {
  if (!input.purpose.trim()) {
    throw new Error('Please describe what you want the email to say.');
  }

  const subjectLine =
    input.subject.trim() || 'Follow-up Regarding Our Discussion';
  const apiBaseUrl = getApiBaseUrl();

  if (apiBaseUrl) {
    const res = await fetch(`${apiBaseUrl}/api/work/email/draft`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...buildAuthHeaders(accessToken),
      },
      body: JSON.stringify({
        recipient: input.recipient.trim(),
        subject: subjectLine,
        purpose: input.purpose.trim(),
        tone: input.tone,
        sender_name: input.senderName?.trim(),
        language,
      }),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(
        res,
        `Email draft failed (${res.status}).`
      );
      throw new Error(msg);
    }

    const data = (await res.json()) as BackendEmailResponse;
    if (data.body) {
      return {
        id: `email_${Date.now()}`,
        recipient: input.recipient.trim(),
        subject: data.subject ?? subjectLine,
        body: data.body,
        generatedAt: new Date().toISOString(),
        isPreviewMode: false,
      };
    }
  }

  const recipientName = input.recipient.includes('@')
    ? input.recipient.split('@')[0]
    : input.recipient.trim() || 'Team';

  const greeting =
    input.tone === 'friendly'
      ? `Hi ${recipientName},`
      : `Dear ${recipientName},`;

  const opening =
    input.tone === 'concise'
      ? ''
      : input.tone === 'friendly'
        ? 'I hope you are doing well.\n\n'
        : 'I hope this message finds you well.\n\n';

  const closing =
    input.tone === 'concise'
      ? 'Best regards,'
      : input.tone === 'friendly'
        ? 'Warm regards,'
        : 'Sincerely,';

  const sender = input.senderName?.trim() || 'VisionMate User';

  const body =
    `${greeting}\n\n` +
    `${opening}` +
    `${input.purpose.trim()}\n\n` +
    `Please let me know if you need any additional details.\n\n` +
    `${closing}\n${sender}`;

  return {
    id: `email_${Date.now()}`,
    recipient: input.recipient.trim(),
    subject: subjectLine,
    body,
    generatedAt: new Date().toISOString(),
    isPreviewMode: !apiBaseUrl,
  };
}
