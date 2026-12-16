export type EmailTone = 'formal' | 'friendly' | 'concise';

export type WorkTaskPriority = 'high' | 'medium' | 'low';

export interface WorkTask {
  id: string;
  title: string;
  notes?: string;
  priority: WorkTaskPriority;
  dueLabel?: string;
  completed: boolean;
  createdAt: string;
}

export interface EmailDraftInput {
  recipient: string;
  subject: string;
  purpose: string;
  tone: EmailTone;
  senderName?: string;
}

export interface EmailDraft {
  id: string;
  recipient: string;
  subject: string;
  body: string;
  generatedAt: string;
  isPreviewMode: boolean;
}

export interface ResumeInput {
  fullName: string;
  targetRole: string;
  email: string;
  phone: string;
  summary: string;
  skills: string;
  experience: string;
  education: string;
  projects?: string;
  certifications?: string;
}

export interface ResumeDraft {
  id: string;
  formattedText: string;
  generatedAt: string;
  isPreviewMode: boolean;
}

