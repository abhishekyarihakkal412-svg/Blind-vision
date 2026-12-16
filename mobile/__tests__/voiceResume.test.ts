/// <reference types="jest" />
import {
  buildVoiceResumeSummaryForSpeech,
  extractResumeFieldFromSpeech,
  generateResumePdfTextPayload,
  VOICE_RESUME_QUESTIONS,
} from '@/services/voiceResumeService';

describe('Voice-Based Resume Creation & PDF Generation', () => {
  it('extracts all standard spoken resume fields accurately', () => {
    const nameRes = extractResumeFieldFromSpeech('My full name is Abhishek Kumar', 'fullName');
    expect(nameRes.matched).toBe(true);
    expect(nameRes.field).toBe('fullName');
    expect(nameRes.value).toBe('Abhishek Kumar');
    expect(nameRes.confirmationText).toContain('Spelled out:');

    const emailRes = extractResumeFieldFromSpeech(
      'My email address is xyz at gmail dot com',
      'email'
    );
    expect(emailRes.matched).toBe(true);
    expect(emailRes.field).toBe('email');
    expect(emailRes.value).toBe('xyz@gmail.com');
    expect(emailRes.confirmationText).toContain('Spelled out:');

    const phoneRes = extractResumeFieldFromSpeech('My phone number is 9876543210', 'phone');
    expect(phoneRes.matched).toBe(true);
    expect(phoneRes.field).toBe('phone');
    expect(phoneRes.value).toBe('9876543210');

    const eduRes = extractResumeFieldFromSpeech(
      'I completed my Bachelor of Engineering in Computer Science',
      'education'
    );
    expect(eduRes.matched).toBe(true);
    expect(eduRes.field).toBe('education');
    expect(eduRes.value).toContain('Bachelor of Engineering in Computer Science');

    const skillsRes = extractResumeFieldFromSpeech('I know Python, Java, React and SQL', 'skills');
    expect(skillsRes.matched).toBe(true);
    expect(skillsRes.field).toBe('skills');
    expect(skillsRes.value).toBe('Python, Java, React and SQL');

    const projRes = extractResumeFieldFromSpeech(
      'I completed an AI-based project called VisionMate',
      'projects'
    );
    expect(projRes.matched).toBe(true);
    expect(projRes.field).toBe('projects');
    expect(projRes.value).toContain('VisionMate');

    const expRes = extractResumeFieldFromSpeech(
      'I have completed an internship in web development',
      'experience'
    );
    expect(expRes.matched).toBe(true);
    expect(expRes.field).toBe('experience');
    expect(expRes.value).toContain('internship in web development');

    const objRes = extractResumeFieldFromSpeech(
      'My career objective is to become a software developer',
      'summary'
    );
    expect(objRes.matched).toBe(true);
    expect(objRes.field).toBe('summary');
    expect(objRes.value).toContain('become a software developer');
  });

  it('handles skipped questions and unclear speech safely without inventing data', () => {
    const skipped = extractResumeFieldFromSpeech('skip', 'certifications');
    expect(skipped.matched).toBe(true);
    expect(skipped.skipped).toBe(true);
    expect(skipped.value).toBe('');

    const unclear = extractResumeFieldFromSpeech(' ', 'fullName');
    expect(unclear.matched).toBe(false);
    expect(unclear.confirmationText).toContain('Please repeat');

    expect(VOICE_RESUME_QUESTIONS.length).toBe(9);
  });

  it('builds spoken review summary and generates a valid PDF 1.4 payload', () => {
    const summary = buildVoiceResumeSummaryForSpeech({
      fullName: 'Abhishek Kumar',
      targetRole: 'Software Developer',
      email: 'xyz@gmail.com',
      phone: '9876543210',
      summary: 'To become a software developer',
      skills: 'Python, Java, React, SQL',
      projects: 'VisionMate AI Assistant',
      experience: 'Web development internship',
      education: 'B.E. in Computer Science',
      certifications: 'AWS Cloud Practitioner',
    });
    expect(summary).toContain('Abhishek Kumar');
    expect(summary).toContain('Would you like to make any changes');

    const pdf = generateResumePdfTextPayload('ABHISHEK KUMAR\nSoftware Developer\nxyz@gmail.com');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.trim().endsWith('%%EOF')).toBe(true);
  });
});
