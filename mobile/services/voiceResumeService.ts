import { ResumeInput } from '@/types';

export type VoiceResumeFieldKey =
  | 'fullName'
  | 'email'
  | 'phone'
  | 'education'
  | 'skills'
  | 'projects'
  | 'experience'
  | 'summary'
  | 'certifications';

export interface VoiceResumeQuestion {
  key: VoiceResumeFieldKey;
  label: string;
  prompt: string;
  requiresSpellingCheck?: boolean;
}

export const VOICE_RESUME_QUESTIONS: readonly VoiceResumeQuestion[] = [
  {
    key: 'fullName',
    label: 'Full Name',
    prompt: 'What is your full name?',
    requiresSpellingCheck: true,
  },
  {
    key: 'email',
    label: 'Email Address',
    prompt: 'What is your email address?',
    requiresSpellingCheck: true,
  },
  {
    key: 'phone',
    label: 'Phone Number',
    prompt: 'What is your phone number?',
  },
  {
    key: 'education',
    label: 'Education',
    prompt: 'Tell me about your education.',
  },
  {
    key: 'skills',
    label: 'Technical Skills',
    prompt: 'What are your technical skills?',
  },
  {
    key: 'projects',
    label: 'Projects',
    prompt: 'Tell me about your projects.',
  },
  {
    key: 'experience',
    label: 'Work Experience / Internships',
    prompt: 'Do you have any work experience or internships?',
  },
  {
    key: 'summary',
    label: 'Career Objective',
    prompt: 'What is your career objective?',
  },
  {
    key: 'certifications',
    label: 'Certifications & Achievements',
    prompt: 'Do you want to add certifications or achievements?',
  },
];

export interface VoiceResumeExtractionResult {
  matched: boolean;
  field?: VoiceResumeFieldKey;
  value?: string;
  confirmationText: string;
  skipped?: boolean;
}

function normalizeSpokenEmail(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/\b(?:at the rate of|at the rate|at)\b/g, '@')
    .replace(/\b(?:dot)\b/g, '.')
    .replace(/\b(?:underscore)\b/g, '_')
    .replace(/\b(?:hyphen|dash)\b/g, '-')
    .replace(/\s+/g, '');
  const emailMatch = cleaned.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
  return emailMatch ? emailMatch[0] : '';
}

function extractPhoneDigits(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  const match = digits.match(/(?:\+?\d[\d]{7,14})/);
  return match ? match[0] : '';
}

function spellOutForConfirmation(text: string): string {
  return text.split('').join(' ');
}

function stripLeadingPhrases(raw: string, patterns: RegExp[]): string {
  let result = raw.trim();
  for (const pat of patterns) {
    result = result.replace(pat, '').trim();
  }
  return result.replace(/[.]+$/, '').trim();
}

/**
 * Detects whether a spoken sentence belongs to a specific resume section
 * (even if spoken out of order) or fills the currently active question.
 */
export function extractResumeFieldFromSpeech(
  transcript: string,
  activeField?: VoiceResumeFieldKey
): VoiceResumeExtractionResult {
  const trimmed = transcript.trim();
  if (!trimmed || trimmed.length < 2) {
    return {
      matched: false,
      confirmationText: 'I could not hear that clearly. Please repeat your answer.',
    };
  }

  const lower = trimmed.toLowerCase();

  if (
    /^(?:skip|pass|next|none|no|nothing|not applicable|n\/a)$/i.test(lower) ||
    /\bskip this\b/.test(lower)
  ) {
    return {
      matched: true,
      field: activeField,
      value: '',
      skipped: true,
      confirmationText: 'Skipped this section.',
    };
  }

  // 1. Explicit Email detection
  if (
    /\b(?:email|e-mail|mail id|gmail|outlook|yahoo)\b/i.test(lower) ||
    /@/.test(lower) ||
    /\b[a-z0-9._%+-]+\s+(?:at|@)\s+[a-z0-9.-]+\s+(?:dot|\.)\s+[a-z]{2,}\b/i.test(lower)
  ) {
    const candidate = stripLeadingPhrases(trimmed, [
      /^(?:my\s+)?(?:email(?:\s+address)?|mail(?:\s+id)?)\s+(?:is|:)\s*/i,
    ]);
    const email = normalizeSpokenEmail(candidate);
    if (email) {
      return {
        matched: true,
        field: 'email',
        value: email,
        confirmationText: `Your email address has been saved as ${email}. Spelled out: ${spellOutForConfirmation(email)}. Say Edit Answer if any letter needs correction.`,
      };
    }
    if (activeField === 'email') {
      return {
        matched: false,
        confirmationText:
          'I could not detect a valid email address. Please repeat your email address clearly, for example, xyz at gmail dot com.',
      };
    }
  }

  // 2. Explicit Phone Number detection
  if (/\b(?:phone|mobile|contact|number|call)\b/i.test(lower) || (activeField === 'phone' && /\d{7,}/.test(trimmed.replace(/\s+/g, '')))) {
    const phone = extractPhoneDigits(trimmed);
    if (phone) {
      return {
        matched: true,
        field: 'phone',
        value: phone,
        confirmationText: `Your phone number has been saved as ${phone}.`,
      };
    }
    if (activeField === 'phone') {
      return {
        matched: false,
        confirmationText: 'I could not hear a valid phone number. Please repeat your digits clearly.',
      };
    }
  }

  // 3. Explicit Full Name detection
  if (/^(?:my\s+)?(?:full\s+)?name\s+is\b/i.test(lower) || /^i\s+am\s+[a-z]/i.test(lower)) {
    const name = stripLeadingPhrases(trimmed, [
      /^(?:my\s+)?(?:full\s+)?name\s+is\s+/i,
      /^i\s+am\s+/i,
    ]);
    if (name.length >= 2) {
      return {
        matched: true,
        field: 'fullName',
        value: name,
        confirmationText: `Your full name has been saved as ${name}. Spelled out: ${spellOutForConfirmation(name)}. Say Edit Answer if the spelling needs correction.`,
      };
    }
  }

  // 4. Explicit Career Objective / Summary
  if (/\b(?:career\s+objective|objective\s+is|my\s+goal\s+is|career\s+summary)\b/i.test(lower)) {
    const value = stripLeadingPhrases(trimmed, [
      /^(?:my\s+)?(?:career\s+)?(?:objective|goal|summary)\s+(?:is\s+to\s+|is\s+)?/i,
    ]);
    const finalVal = /^become\b/i.test(value) ? `To ${value}` : value;
    return {
      matched: true,
      field: 'summary',
      value: finalVal,
      confirmationText: `Your career objective has been saved as: ${finalVal}.`,
    };
  }

  // 5. Explicit Technical Skills
  if (/\b(?:i\s+know|technical\s+skills|my\s+skills|skills\s+are|proficient\s+in)\b/i.test(lower)) {
    const value = stripLeadingPhrases(trimmed, [
      /^(?:i\s+know|my\s+technical\s+skills\s+are|technical\s+skills\s+are|my\s+skills\s+are|skills\s+are|i\s+am\s+proficient\s+in)\s+/i,
    ]);
    return {
      matched: true,
      field: 'skills',
      value,
      confirmationText: `Your technical skills have been saved as: ${value}.`,
    };
  }

  // 6. Explicit Projects
  if (/\b(?:project|projects|built\s+an?|developed\s+an?|completed\s+an?\s+.*project)\b/i.test(lower)) {
    const value = stripLeadingPhrases(trimmed, [
      /^(?:my\s+projects?\s+(?:are|is)|i\s+(?:have\s+)?completed\s+(?:a|an)\s+|i\s+built\s+)\s*/i,
    ]);
    return {
      matched: true,
      field: 'projects',
      value: value || trimmed,
      confirmationText: `Your projects have been saved as: ${value || trimmed}.`,
    };
  }

  // 7. Explicit Experience / Internships
  if (/\b(?:internship|interned|work\s+experience|worked\s+at|worked\s+as|years?\s+of\s+experience)\b/i.test(lower)) {
    const value = stripLeadingPhrases(trimmed, [
      /^(?:i\s+have\s+completed\s+(?:an?\s+)?|my\s+experience\s+is\s+)/i,
    ]);
    return {
      matched: true,
      field: 'experience',
      value: value || trimmed,
      confirmationText: `Your experience has been saved as: ${value || trimmed}.`,
    };
  }

  // 8. Explicit Education
  if (/\b(?:bachelor|master|b\.?e\.?|b\.?tech|m\.?tech|degree|graduated|university|college|diploma|computer\s+science|engineering|education)\b/i.test(lower)) {
    const value = stripLeadingPhrases(trimmed, [
      /^(?:i\s+(?:have\s+)?completed\s+(?:my\s+)?|my\s+education\s+is\s+)/i,
    ]);
    return {
      matched: true,
      field: 'education',
      value: value || trimmed,
      confirmationText: `Your education has been saved as: ${value || trimmed}.`,
    };
  }

  // 9. Explicit Certifications / Achievements
  if (/\b(?:certificate|certification|certifications|achievement|achievements|award|won)\b/i.test(lower)) {
    return {
      matched: true,
      field: 'certifications',
      value: trimmed,
      confirmationText: `Your certifications and achievements have been saved as: ${trimmed}.`,
    };
  }

  // 10. Fallback to active question if user gave a direct answer without prefix
  if (activeField) {
    const q = VOICE_RESUME_QUESTIONS.find((item) => item.key === activeField);
    const label = q?.label ?? activeField;
    if (activeField === 'fullName') {
      return {
        matched: true,
        field: 'fullName',
        value: trimmed,
        confirmationText: `Your full name has been saved as ${trimmed}. Spelled out: ${spellOutForConfirmation(trimmed)}. Say Edit Answer if the spelling needs correction.`,
      };
    }
    return {
      matched: true,
      field: activeField,
      value: trimmed,
      confirmationText: `Your ${label.toLowerCase()} has been saved as: ${trimmed}.`,
    };
  }

  return {
    matched: false,
    confirmationText:
      'I could not identify which resume section that belongs to. Please repeat clearly, for example, My full name is, or I know Python and Java.',
  };
}

export function buildVoiceResumeSummaryForSpeech(input: ResumeInput): string {
  const parts: string[] = ['Here is a summary of your resume details.'];
  if (input.fullName.trim()) parts.push(`Full Name: ${input.fullName.trim()}.`);
  if (input.email.trim()) parts.push(`Email: ${input.email.trim()}.`);
  if (input.phone.trim()) parts.push(`Phone: ${input.phone.trim()}.`);
  if (input.education.trim()) parts.push(`Education: ${input.education.trim()}.`);
  if (input.skills.trim()) parts.push(`Technical Skills: ${input.skills.trim()}.`);
  if (input.projects?.trim()) parts.push(`Projects: ${input.projects.trim()}.`);
  if (input.experience.trim()) parts.push(`Experience: ${input.experience.trim()}.`);
  if (input.summary.trim()) parts.push(`Career Objective: ${input.summary.trim()}.`);
  if (input.certifications?.trim()) {
    parts.push(`Certifications and Achievements: ${input.certifications.trim()}.`);
  }
  parts.push('Would you like to make any changes before generating your resume?');
  return parts.join(' ');
}

/**
 * Wraps resume text into PDF-safe ASCII lines and emits a valid PDF 1.4 document
 * without requiring native print modules.
 */
export function generateResumePdfTextPayload(formattedResumeText: string): string {
  const safeAscii = formattedResumeText
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/\r\n/g, '\n');

  const wrappedLines: string[] = [];
  for (const rawLine of safeAscii.split('\n')) {
    if (rawLine.length <= 82) {
      wrappedLines.push(rawLine);
    } else {
      let rest = rawLine;
      while (rest.length > 82) {
        let cut = rest.lastIndexOf(' ', 82);
        if (cut <= 0) cut = 82;
        wrappedLines.push(rest.slice(0, cut));
        rest = rest.slice(cut).trimStart();
      }
      if (rest) wrappedLines.push(rest);
    }
  }

  const linesPerPage = 48;
  const pageChunks: string[][] = [];
  for (let i = 0; i < wrappedLines.length; i += linesPerPage) {
    pageChunks.push(wrappedLines.slice(i, i + linesPerPage));
  }
  if (pageChunks.length === 0) {
    pageChunks.push(['Resume']);
  }

  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Font
  const pageObjIds: number[] = [];
  const nextIdStart = 4;

  pageChunks.forEach((chunk, idx) => {
    const pageObjId = nextIdStart + idx * 2;
    const contentObjId = pageObjId + 1;
    pageObjIds.push(pageObjId);

    const streamLines = ['BT', '/F1 11 Tf', '50 760 Td', '14 TL'];
    for (const line of chunk) {
      const escaped = line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
      streamLines.push(`(${escaped}) Tj T*`);
    }
    streamLines.push('ET');
    const stream = streamLines.join('\n');

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  });

  const header = '%PDF-1.4\n';
  const obj1 = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  const obj2 = `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`;
  const obj3 = `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`;

  const allObjs = [obj1, obj2, obj3, ...objects];
  const offsets: number[] = [0];
  let body = header;
  for (const o of allObjs) {
    offsets.push(body.length);
    body += o;
  }

  const xrefPos = body.length;
  let xref = `xref\n0 ${allObjs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= allObjs.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${allObjs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return body + xref + trailer;
}
