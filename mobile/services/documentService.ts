import { Platform } from 'react-native';
import {
  DocumentExtractionMethod,
  DocumentExtractionResult,
  DocumentKind,
  DocumentListEntry,
  DocumentPage,
  DocumentQaTurn,
  SelectedDocumentFile,
  SupportedLanguage,
} from '@/types';
import {
  buildAuthHeaders,
  getApiBaseUrl,
  parseErrorResponse,
} from './apiClient';

interface BackendUploadResponse {
  document_id?: string;
  documentId?: string;
}

interface BackendPageItem {
  page_number?: number;
  pageNumber?: number;
  text?: string;
  exact_content?: string;
  exactContent?: string;
  summary?: string;
  main_topic?: string;
  mainTopic?: string;
  key_points?: string[];
  keyPoints?: string[];
  headings?: string[];
  paragraphs?: string[];
  tables?: string[];
}

interface BackendReadResponse {
  extracted_text?: string;
  extractedText?: string;
  summary?: string;
  key_points?: string[];
  keyPoints?: string[];
  extraction_method?: DocumentExtractionMethod;
  extractionMethod?: DocumentExtractionMethod;
  uncertainty_note?: string;
  uncertaintyNote?: string;
  page_count?: number;
  pageCount?: number;
  pages?: BackendPageItem[];
  headings?: string[];
  tables?: string[];
  was_truncated?: boolean;
  wasTruncated?: boolean;
}

interface BackendListItem {
  document_id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  page_count?: number | null;
  created_at: string;
}

interface BackendAskResponse {
  answer?: string;
  confidence_note?: string;
  confidenceNote?: string;
}

function splitParagraphsLocal(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  const blocks = normalized
    .split(/\n\s*\n+/)
    .map((b) =>
      b
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .join(' ')
    )
    .filter(Boolean);
  if (blocks.length > 1) return blocks;
  const lines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.length > 0 ? lines : [normalized];
}

function extractHeadingsLocal(text: string): string[] {
  const seen = new Set<string>();
  const headings: string[] = [];
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line || line.length > 85 || line.startsWith('[Page ')) continue;
    const isMd = line.startsWith('#');
    const isNum = /^(?:\d+(?:\.\d+)*[.)]\s+|[A-Z]\.\s+)[A-Za-z0-9]/.test(line);
    const isCaps =
      line.length >= 4 &&
      line === line.toUpperCase() &&
      /[A-Za-z]/.test(line) &&
      !line.includes('|');
    const isColon = line.endsWith(':') && line.length <= 60;
    if (isMd || isNum || isCaps || isColon) {
      const cleaned = line.replace(/^#+/, '').replace(/:$/, '').trim();
      if (cleaned && !seen.has(cleaned)) {
        seen.add(cleaned);
        headings.push(cleaned);
      }
    }
  }
  return headings.slice(0, 25);
}

function extractTablesLocal(text: string): string[] {
  const tables: string[] = [];
  let rows: string[] = [];
  const flush = () => {
    if (rows.length >= 2) tables.push(rows.join('\n'));
    rows = [];
  };
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    let cells: string[] = [];
    if (line.includes('|')) {
      cells = line
        .replace(/^\|+|\|+$/g, '')
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
    } else if (line.includes('\t')) {
      cells = line
        .split('\t')
        .map((c) => c.trim())
        .filter(Boolean);
    } else if (/\s{3,}/.test(line)) {
      cells = line
        .split(/\s{3,}/)
        .map((c) => c.trim())
        .filter(Boolean);
    }
    if (cells.length >= 2) {
      rows.push(cells.join(' | '));
    } else {
      flush();
    }
  }
  flush();
  return tables.slice(0, 10);
}

export function buildStructuredPages(rawText: string): DocumentPage[] {
  const matches = Array.from(rawText.matchAll(/\[Page\s+(\d+)\]\s*\n?/gi));
  if (matches.length === 0) {
    return [
      {
        pageNumber: 1,
        text: rawText.trim(),
        headings: extractHeadingsLocal(rawText),
        paragraphs: splitParagraphsLocal(rawText),
        tables: extractTablesLocal(rawText),
      },
    ];
  }

  const pages: DocumentPage[] = [];
  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const pageNum = Number(match[1]) || i + 1;
    const start = (match.index ?? 0) + match[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? rawText.length) : rawText.length;
    const body = rawText.slice(start, end).trim();
    if (body) {
      pages.push({
        pageNumber: pageNum,
        text: body,
        headings: extractHeadingsLocal(body),
        paragraphs: splitParagraphsLocal(body),
        tables: extractTablesLocal(body),
      });
    }
  }
  return pages.length > 0
    ? pages
    : [
      {
        pageNumber: 1,
        text: rawText.trim(),
        headings: extractHeadingsLocal(rawText),
        paragraphs: splitParagraphsLocal(rawText),
        tables: extractTablesLocal(rawText),
      },
    ];
}

function normalizeBackendPages(
  readJson: BackendReadResponse,
  extractedText: string
): DocumentPage[] {
  if (Array.isArray(readJson.pages) && readJson.pages.length > 0) {
    return readJson.pages.map((p, idx) => {
      const exact = (p.exactContent ?? p.exact_content ?? p.text ?? '').trim();
      return {
        pageNumber: p.pageNumber ?? p.page_number ?? idx + 1,
        text: exact,
        exactContent: exact,
        summary: p.summary?.trim() || undefined,
        mainTopic: p.mainTopic ?? p.main_topic ?? undefined,
        keyPoints: p.keyPoints ?? p.key_points ?? [],
        headings: p.headings ?? extractHeadingsLocal(exact),
        paragraphs:
          p.paragraphs && p.paragraphs.length > 0
            ? p.paragraphs
            : splitParagraphsLocal(exact),
        tables: p.tables ?? extractTablesLocal(exact),
      };
    });
  }
  return buildStructuredPages(extractedText);
}

export function inferDocumentKind(
  mimeType?: string,
  fileName?: string
): DocumentKind {
  const mime = (mimeType ?? '').toLowerCase();
  const name = (fileName ?? '').toLowerCase();

  if (mime.includes('pdf') || name.endsWith('.pdf')) return 'pdf';
  if (
    mime.startsWith('image/') ||
    /\.(png|jpe?g|webp|bmp|gif|tiff?)$/.test(name)
  ) {
    return 'image';
  }
  if (mime.startsWith('text/') || /\.(txt|md|csv|log)$/.test(name)) {
    return 'text';
  }
  return 'other';
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'Unknown size';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getLocalizedDocUncertainty(
  language: SupportedLanguage,
  isPreview: boolean
): string {
  if (language === 'kn') {
    return isPreview
      ? 'ಪೂರ್ವವೀಕ್ಷಣೆ ಮೋಡ್: PDF ಮತ್ತು ಚಿತ್ರಗಳಿಗಾಗಿ ನೇರ Tesseract OCR ಹಾಗೂ Gemini ಸಾರಾಂಶವು ಹಂತ 6 FastAPI ಬ್ಯಾಕೆಂಡ್‌ನಲ್ಲಿ ಸಂಪರ್ಕಗೊಳ್ಳುತ್ತದೆ. ಪ್ರಮುಖ ದಾಖಲೆ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
      : 'OCR ಮತ್ತು AI ಸಾರಾಂಶಗಳು ಮಸುಕಾದ ಪಠ್ಯ ಅಥವಾ ಕೋಷ್ಟಕಗಳಲ್ಲಿ ದೋಷಗಳನ್ನು ಹೊಂದಿರಬಹುದು. ಪ್ರಮುಖ ಸಂಖ್ಯೆಗಳು ಮತ್ತು ದಿನಾಂಕಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.';
  }
  if (language === 'hi') {
    return isPreview
      ? 'प्रीव्यू मोड: PDF और छवियों के लिए लाइव Tesseract OCR तथा Gemini सारांश चरण 6 FastAPI बैकएंड से जुड़ेंगे। महत्वपूर्ण दस्तावेज़ विवरण सत्यापित करें।'
      : 'OCR और AI सारांश धुंधले टेक्स्ट या तालिकाओं में त्रुटि कर सकते हैं। कृपया महत्वपूर्ण संख्याओं और तारीखों की पुष्टि करें।';
  }
  return isPreview
    ? 'Preview mode: Server-side PDF text extraction, Tesseract OCR, and Gemini summaries connect via Phase 6 FastAPI (/api/document/upload, /read, /ask). Always verify important legal, medical, or financial details.'
    : 'OCR and AI-generated summaries may misread faded text, handwriting, or complex tables. Always verify critical numbers, names, and dates.';
}

async function tryReadPlainTextLocally(
  doc: SelectedDocumentFile
): Promise<string | null> {
  if (doc.kind !== 'text') return null;
  try {
    if (Platform.OS === 'web' && doc.webFile) {
      return await doc.webFile.text();
    }
    const response = await fetch(doc.uri);
    if (!response.ok) return null;
    return await response.text();
  } catch {
    return null;
  }
}

function summarizePlainText(text: string): {
  summary: string;
  keyPoints: string[];
} {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  const sentences = normalized
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (sentences.length === 0) {
    return {
      summary: 'The uploaded text file is empty.',
      keyPoints: [],
    };
  }

  const keyPoints = sentences.slice(0, 4);
  const summary =
    sentences.slice(0, 3).join(' ') +
    (sentences.length > 3 ? ` (Showing summary of ${sentences.length} lines/sentences.)` : '');

  return { summary, keyPoints };
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = 65000
): Promise<Response> {
  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;
  try {
    return await fetch(url, {
      ...options,
      signal: controller?.signal,
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Uploads a document (PDF, image, or text) to the FastAPI backend when configured,
 * handles plain-text extraction locally as fallback, or returns Preview Mode when offline.
 */
export async function extractAndSummarizeDocument(
  doc: SelectedDocumentFile,
  language: SupportedLanguage,
  accessToken?: string
): Promise<DocumentExtractionResult> {
  if (doc.sizeBytes && doc.sizeBytes > 10 * 1024 * 1024) {
    throw new Error(
      'This file exceeds the 10 MB limit. Please select a smaller PDF or page image.'
    );
  }

  const apiBaseUrl = getApiBaseUrl();

  if (apiBaseUrl) {
    try {
      const formData = new FormData();
      if (Platform.OS === 'web') {
        if (doc.webFile) {
          formData.append('file', doc.webFile, doc.name);
        } else {
          const blobRes = await fetch(doc.uri);
          const blob = await blobRes.blob();
          formData.append('file', blob, doc.name);
        }
      } else {
        formData.append('file', {
          uri: doc.uri,
          name: doc.name,
          type: doc.mimeType,
        } as unknown as Blob);
      }
      formData.append('language', language);

      const headers = buildAuthHeaders(accessToken);

      const uploadRes = await fetchWithTimeout(`${apiBaseUrl}/api/document/upload`, {
        method: 'POST',
        headers,
        body: formData,
      });

      if (!uploadRes.ok) {
        const msg = await parseErrorResponse(
          uploadRes,
          `Document upload failed (${uploadRes.status}).`
        );
        throw new Error(msg);
      }

      const uploadJson = (await uploadRes.json()) as BackendUploadResponse;
      const documentId = uploadJson.documentId ?? uploadJson.document_id;
      if (!documentId) {
        throw new Error('Backend did not return a document ID.');
      }

      const readRes = await fetchWithTimeout(`${apiBaseUrl}/api/document/read`, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ document_id: documentId, language }),
      });

      if (!readRes.ok) {
        const msg = await parseErrorResponse(
          readRes,
          `Document extraction failed (${readRes.status}).`
        );
        throw new Error(msg);
      }

      const readJson = (await readRes.json()) as BackendReadResponse;
      const extractedText =
        readJson.extractedText ??
        readJson.extracted_text ??
        'No readable text was detected in this document.';
      const pages = normalizeBackendPages(readJson, extractedText);
      const headings =
        readJson.headings && readJson.headings.length > 0
          ? readJson.headings
          : pages.flatMap((p) => p.headings);
      const tables =
        readJson.tables && readJson.tables.length > 0
          ? readJson.tables
          : pages.flatMap((p) => p.tables);

      return {
        documentId,
        fileName: doc.name,
        extractionMethod:
          readJson.extractionMethod ??
          readJson.extraction_method ??
          (doc.kind === 'pdf' ? 'pdf-text' : 'tesseract-ocr'),
        extractedText,
        summary:
          readJson.summary ??
          'Document processed. Use Read Page Aloud to listen to the extracted content.',
        keyPoints: readJson.keyPoints ?? readJson.key_points ?? [],
        uncertaintyNote:
          readJson.uncertaintyNote ??
          readJson.uncertainty_note ??
          getLocalizedDocUncertainty(language, false),
        isPreviewMode: false,
        language,
        extractedAt: new Date().toISOString(),
        pageCount: readJson.pageCount ?? readJson.page_count ?? pages.length,
        pages,
        headings,
        tables,
        wasTruncated: readJson.wasTruncated ?? readJson.was_truncated ?? false,
      };
    } catch (err) {
      const localFallbackText = await tryReadPlainTextLocally(doc);
      if (localFallbackText !== null) {
        const content = localFallbackText || 'No readable text found in file.';
        const { summary, keyPoints } = summarizePlainText(content);
        const pages = buildStructuredPages(content);
        return {
          documentId: doc.id,
          fileName: doc.name,
          extractionMethod: 'plain-text',
          extractedText: content,
          summary,
          keyPoints,
          uncertaintyNote:
            'Extracted locally from plain text file because the backend server was unreachable.',
          isPreviewMode: false,
          language,
          extractedAt: new Date().toISOString(),
          pageCount: pages.length,
          pages,
          headings: pages.flatMap((p) => p.headings),
          tables: pages.flatMap((p) => p.tables),
          wasTruncated: false,
        };
      }

      const rawMsg = err instanceof Error ? err.message : '';
      if (
        err instanceof Error &&
        (err.name === 'AbortError' ||
          /failed to fetch|network request failed/i.test(rawMsg))
      ) {
        throw new Error(
          err.name === 'AbortError'
            ? 'Document extraction timed out. Try a smaller PDF or single page image.'
            : `Cannot reach the VisionMate backend server at ${apiBaseUrl}. Ensure FastAPI is running on port 8000.`
        );
      }
      throw err;
    }
  }

  // Local plain-text extraction works directly without backend
  const localText = await tryReadPlainTextLocally(doc);
  if (localText !== null) {
    const content = localText || 'No readable text found in file.';
    const { summary, keyPoints } = summarizePlainText(content);
    const pages = buildStructuredPages(content);
    return {
      documentId: doc.id,
      fileName: doc.name,
      extractionMethod: 'plain-text',
      extractedText: content,
      summary,
      keyPoints,
      uncertaintyNote:
        'Extracted locally from plain text file. Verify important details directly.',
      isPreviewMode: false,
      language,
      extractedAt: new Date().toISOString(),
      pageCount: pages.length,
      pages,
      headings: pages.flatMap((p) => p.headings),
      tables: pages.flatMap((p) => p.tables),
      wasTruncated: false,
    };
  }

  const kindLabel =
    doc.kind === 'pdf'
      ? 'PDF document'
      : doc.kind === 'image'
        ? 'image for OCR'
        : 'document';

  const previewText =
    `Selected ${kindLabel}: "${doc.name}" (${formatFileSize(doc.sizeBytes)}).\n\n` +
    `Phase 4 Preview Mode is active because no FastAPI backend URL (EXPO_PUBLIC_API_URL) is configured yet. ` +
    `In Phase 6, this file will be uploaded to POST /api/document/upload and processed with Tesseract OCR / PDF text extraction via POST /api/document/read.`;

  const previewPages = buildStructuredPages(previewText);
  return {
    documentId: doc.id,
    fileName: doc.name,
    extractionMethod: 'preview',
    extractedText: previewText,
    summary: `Preview ready for "${doc.name}" (${formatFileSize(doc.sizeBytes)}). Start the FastAPI server to run live OCR and PDF extraction.`,
    keyPoints: [
      `File detected: ${doc.name} (${doc.kind.toUpperCase()})`,
      `File size: ${formatFileSize(doc.sizeBytes)}`,
      'Supported via FastAPI: PDF text extraction & Tesseract/Gemini OCR',
    ],
    uncertaintyNote: getLocalizedDocUncertainty(language, true),
    isPreviewMode: true,
    language,
    extractedAt: new Date().toISOString(),
    pageCount: previewPages.length,
    pages: previewPages,
    headings: [],
    tables: [],
    wasTruncated: false,
  };
}

export async function fetchRecentDocuments(
  accessToken?: string
): Promise<DocumentListEntry[]> {
  const apiBaseUrl = getApiBaseUrl();
  if (!apiBaseUrl) return [];

  const res = await fetch(`${apiBaseUrl}/api/document`, {
    method: 'GET',
    headers: buildAuthHeaders(accessToken),
  });
  if (!res.ok) return [];
  const rows = (await res.json()) as BackendListItem[];
  return rows.map((row) => ({
    documentId: row.document_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    pageCount: row.page_count,
    createdAt: row.created_at,
  }));
}

export async function readStoredDocumentById(
  entry: DocumentListEntry,
  language: SupportedLanguage,
  accessToken?: string
): Promise<DocumentExtractionResult> {
  const apiBaseUrl = getApiBaseUrl();
  if (!apiBaseUrl) {
    throw new Error('Backend URL is not configured.');
  }
  const readRes = await fetch(`${apiBaseUrl}/api/document/read`, {
    method: 'POST',
    headers: {
      ...buildAuthHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ document_id: entry.documentId, language }),
  });
  if (!readRes.ok) {
    const msg = await parseErrorResponse(
      readRes,
      `Document extraction failed (${readRes.status}).`
    );
    throw new Error(msg);
  }
  const readJson = (await readRes.json()) as BackendReadResponse;
  const extractedText =
    readJson.extractedText ??
    readJson.extracted_text ??
    'No readable text was detected in this document.';
  const pages = normalizeBackendPages(readJson, extractedText);
  return {
    documentId: entry.documentId,
    fileName: entry.fileName,
    extractionMethod:
      readJson.extractionMethod ?? readJson.extraction_method ?? 'pdf-text',
    extractedText,
    summary: readJson.summary ?? '',
    keyPoints: readJson.keyPoints ?? readJson.key_points ?? [],
    uncertaintyNote:
      readJson.uncertaintyNote ??
      readJson.uncertainty_note ??
      getLocalizedDocUncertainty(language, false),
    isPreviewMode: false,
    language,
    extractedAt: new Date().toISOString(),
    pageCount: readJson.pageCount ?? readJson.page_count ?? pages.length,
    pages,
    headings: readJson.headings ?? pages.flatMap((p) => p.headings),
    tables: readJson.tables ?? pages.flatMap((p) => p.tables),
    wasTruncated: readJson.wasTruncated ?? readJson.was_truncated ?? false,
  };
}

/**
 * Answers a user question about the uploaded document.
 * Calls POST /api/document/ask when EXPO_PUBLIC_API_URL is configured;
 * otherwise performs transparent keyword matching on locally extracted text.
 */
export async function askDocumentQuestion(
  extraction: DocumentExtractionResult,
  question: string,
  language: SupportedLanguage,
  accessToken?: string
): Promise<DocumentQaTurn> {
  const trimmedQuestion = question.trim();
  const apiBaseUrl = getApiBaseUrl();

  if (apiBaseUrl && !extraction.isPreviewMode && extraction.extractionMethod !== 'plain-text') {
    try {
      const res = await fetchWithTimeout(
        `${apiBaseUrl}/api/document/ask`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...buildAuthHeaders(accessToken),
          },
          body: JSON.stringify({
            document_id: extraction.documentId,
            question: trimmedQuestion,
            language,
          }),
        },
        30000
      );

      if (res.ok) {
        const data = (await res.json()) as BackendAskResponse;
        return {
          id: `qa_${Date.now()}`,
          question: trimmedQuestion,
          answer:
            data.answer ||
            'I could not find a clear answer to that question in the document.',
          confidenceNote:
            data.confidenceNote ??
            data.confidence_note ??
            'Verify this answer against the original document.',
          timestamp: new Date().toISOString(),
        };
      }
    } catch {
      // Fall back cleanly to local keyword search over extracted text
    }
  }

  if (extraction.isPreviewMode) {
    return {
      id: `qa_${Date.now()}`,
      question: trimmedQuestion,
      answer:
        `Question received: "${trimmedQuestion}". Live Q&A over PDF and OCR-scanned images requires the Phase 6 FastAPI backend (POST /api/document/ask). For immediate local Q&A testing, you can also upload a .txt file.`,
      confidenceNote: 'Preview Mode — backend OCR/QA connects in Phase 6.',
      timestamp: new Date().toISOString(),
    };
  }

  // Local sentence search over plain-text documents
  const words = trimmedQuestion
    .toLowerCase()
    .replace(/[^a-z0-9\u0C80-\u0CFF\u0900-\u097F\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const sentences = extraction.extractedText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const scored = sentences
    .map((sentence) => {
      const lower = sentence.toLowerCase();
      const hits = words.filter((w) => lower.includes(w)).length;
      return { sentence, hits };
    })
    .filter((item) => item.hits > 0)
    .sort((a, b) => b.hits - a.hits);

  const answer =
    scored.length > 0
      ? scored
        .slice(0, 2)
        .map((item) => item.sentence)
        .join(' ')
      : `I could not find a direct match for "${trimmedQuestion}" in "${extraction.fileName}".`;

  return {
    id: `qa_${Date.now()}`,
    question: trimmedQuestion,
    answer,
    confidenceNote:
      scored.length > 0
        ? 'Matched directly from the uploaded text. Verify surrounding lines for full context.'
        : 'No matching keywords found in the extracted text.',
    timestamp: new Date().toISOString(),
  };
}

