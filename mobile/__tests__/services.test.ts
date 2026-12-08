/// <reference types="jest" />
import {
  buildAuthHeaders,
  isRemoteToken,
} from '@/services/apiClient';
import {
  loginUser,
  registerUser,
  restoreSession,
  startGuestSession,
} from '@/services/authService';
import {
  askDocumentQuestion,
  formatFileSize,
  inferDocumentKind,
} from '@/services/documentService';
import { analyzeVisionImage } from '@/services/visionService';
import {
  createWorkTask,
  fetchWorkTasks,
  generateEmailDraft,
  generateResumeDraft,
  sortWorkTasks,
  toggleWorkTaskById,
} from '@/services/workService';
import { DocumentExtractionResult, WorkTask } from '@/types';

describe('VisionMate core services', () => {
  const originalApiUrl = process.env.EXPO_PUBLIC_API_URL;

  beforeEach(() => {
    delete process.env.EXPO_PUBLIC_API_URL;
  });

  afterAll(() => {
    if (originalApiUrl !== undefined) {
      process.env.EXPO_PUBLIC_API_URL = originalApiUrl;
    } else {
      delete process.env.EXPO_PUBLIC_API_URL;
    }
  });

  it('distinguishes local vs remote JWT tokens safely', () => {
    expect(isRemoteToken(undefined)).toBe(false);
    expect(isRemoteToken('phase1_guest_session')).toBe(false);
    expect(isRemoteToken('local_session_123')).toBe(false);
    expect(isRemoteToken('eyJhbGciOiJIUzI1NiJ9.payload.sig')).toBe(true);
    expect(buildAuthHeaders('local_session_123')).toEqual({});
    expect(buildAuthHeaders('eyJhbGciOiJIUzI1NiJ9.payload.sig')).toEqual({
      Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
    });
  });

  it('infers document formats and sizes accurately', () => {
    expect(inferDocumentKind('application/pdf', 'report.pdf')).toBe('pdf');
    expect(inferDocumentKind('image/png', 'scan.png')).toBe('image');
    expect(inferDocumentKind('text/plain', 'notes.txt')).toBe('text');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
  });

  it('answers local plain-text document questions accurately', async () => {
    const extraction: DocumentExtractionResult = {
      documentId: 'doc_1',
      fileName: 'schedule.txt',
      extractionMethod: 'plain-text',
      extractedText:
        'Accessibility review meeting is on Tuesday at 10 AM. Submit notes to Priya.',
      summary: 'Accessibility review meeting on Tuesday.',
      keyPoints: [],
      uncertaintyNote: 'Verify details.',
      isPreviewMode: false,
      language: 'en',
      extractedAt: new Date().toISOString(),
    };

    const qa = await askDocumentQuestion(
      extraction,
      'When is the accessibility review meeting?',
      'en'
    );
    expect(qa.answer).toContain('Tuesday');
  });

  it('includes uncertainty disclosure in vision preview mode', async () => {
    const result = await analyzeVisionImage(
      {
        uri: 'file:///photo.jpg',
        width: 1200,
        height: 900,
        source: 'camera',
      },
      'read-text',
      'en'
    );
    expect(result.isPreviewMode).toBe(true);
    expect(result.confidence).toBe('preview');
    expect(result.uncertaintyNote.length).toBeGreaterThan(20);
  });

  it('generates structured resume and email drafts and sorts tasks by priority', async () => {
    const resume = await generateResumeDraft(
      {
        fullName: 'Meera Nair',
        targetRole: 'Accessibility Tester',
        email: 'meera@example.com',
        phone: '',
        summary: '',
        skills: 'TalkBack, NVDA, TypeScript',
        experience: '2 years testing Android apps',
        education: 'B.E. Computer Science',
      },
      'en'
    );
    expect(resume.formattedText).toContain('MEERA NAIR');
    expect(resume.formattedText).toContain('• TalkBack');

    const email = await generateEmailDraft(
      {
        recipient: 'hr@example.com',
        subject: 'Application Follow-Up',
        purpose: 'Following up on my interview last week.',
        tone: 'formal',
        senderName: 'Meera Nair',
      },
      'en'
    );
    expect(email.subject).toBe('Application Follow-Up');
    expect(email.body).toContain('Following up on my interview last week.');

    const tasks: WorkTask[] = [
      {
        id: '1',
        title: 'Done task',
        priority: 'high',
        completed: true,
        createdAt: '2026-12-01T10:00:00Z',
      },
      {
        id: '2',
        title: 'Low task',
        priority: 'low',
        completed: false,
        createdAt: '2026-12-01T11:00:00Z',
      },
      {
        id: '3',
        title: 'High task',
        priority: 'high',
        completed: false,
        createdAt: '2026-12-01T09:00:00Z',
      },
    ];

    const sorted = sortWorkTasks(tasks);
    expect(sorted.map((t) => t.id)).toEqual(['3', '2', '1']);
  });

  it('registers, logs in, starts guest mode, and persists work tasks locally', async () => {
    const reg = await registerUser({
      fullName: 'Kiran Shetty',
      email: 'kiran@example.com',
      password: 'Password123',
      preferredLanguage: 'kn',
    });
    expect(reg.user.email).toBe('kiran@example.com');

    const loggedIn = await loginUser({
      email: 'kiran@example.com',
      password: 'Password123',
    });
    expect(loggedIn.user.fullName).toBe('Kiran Shetty');

    const guest = await startGuestSession('hi');
    expect(guest.user.isGuest).toBe(true);
    const restored = await restoreSession();
    expect(restored?.user.id).toBe('guest_local');

    await createWorkTask('Test TalkBack navigation', 'high');
    const fetched = await fetchWorkTasks();
    expect(fetched.length).toBeGreaterThanOrEqual(1);
    const toggled = await toggleWorkTaskById(fetched[0].id);
    expect(toggled[0].completed).toBe(true);
  });
});
