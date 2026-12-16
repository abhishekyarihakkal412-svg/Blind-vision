import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import {
  askDocumentQuestion,
  buildStructuredPages,
  extractAndSummarizeDocument,
  fetchRecentDocuments,
  formatFileSize,
  inferDocumentKind,
  readStoredDocumentById,
  recordConversationTurn,
  speakText,
  stopSpeech,
} from '@/services';
import {
  DocumentExtractionResult,
  DocumentListEntry,
  DocumentPage,
  DocumentQaTurn,
  SelectedDocumentFile,
} from '@/types';
import { useAccessibility } from './AccessibilityContext';
import { useAuth } from './AuthContext';

export type ActiveDocumentSpeechSection =
  | 'summary'
  | 'full-text'
  | 'headings'
  | 'tables'
  | 'answer'
  | null;

/**
 * Manages document picking (PDF, image, text), recent document retrieval,
 * structured page/paragraph/heading/table parsing, pause/resume TTS playback,
 * summarization, document Q&A, and privacy clear controls.
 */
export function useDocumentAssistant() {
  const { settings, announce, triggerHaptic } = useAccessibility();
  const { session } = useAuth();

  const [selectedDocument, setSelectedDocument] =
    useState<SelectedDocumentFile | null>(null);
  const [extractionResult, setExtractionResult] =
    useState<DocumentExtractionResult | null>(null);
  const [recentDocuments, setRecentDocuments] = useState<DocumentListEntry[]>([]);
  const [qaTurns, setQaTurns] = useState<DocumentQaTurn[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isAskingQuestion, setIsAskingQuestion] = useState(false);
  const [activeSpeechSection, setActiveSpeechSection] =
    useState<ActiveDocumentSpeechSection>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [currentParagraphIndex, setCurrentParagraphIndex] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');

  const readingSessionRef = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const resultRef = useRef<DocumentExtractionResult | null>(null);
  resultRef.current = extractionResult;
  const pageIdxRef = useRef(0);
  pageIdxRef.current = currentPageIndex;
  const paraIdxRef = useRef(0);
  paraIdxRef.current = currentParagraphIndex;

  const pages: DocumentPage[] = useMemo(() => {
    if (!extractionResult) return [];
    if (extractionResult.pages && extractionResult.pages.length > 0) {
      return extractionResult.pages;
    }
    return buildStructuredPages(extractionResult.extractedText);
  }, [extractionResult]);

  const currentPage: DocumentPage | null = pages[currentPageIndex] ?? null;

  const refreshRecentDocuments = useCallback(async () => {
    const items = await fetchRecentDocuments(session?.accessToken).catch(
      () => []
    );
    setRecentDocuments(items);
  }, [session?.accessToken]);

  useEffect(() => {
    refreshRecentDocuments();
    return () => {
      readingSessionRef.current += 1;
      stopSpeech();
    };
  }, [refreshRecentDocuments]);

  const stopAudio = useCallback(() => {
    readingSessionRef.current += 1;
    stopSpeech();
    setActiveSpeechSection(null);
    setIsPaused(false);
  }, []);

  const pauseReading = useCallback(() => {
    readingSessionRef.current += 1;
    stopSpeech();
    setActiveSpeechSection(null);
    setIsPaused(true);
    announce(
      `Paused on page ${pageIdxRef.current + 1}, paragraph ${paraIdxRef.current + 1}.`,
      { speak: settingsRef.current.voiceFeedbackEnabled }
    );
  }, [announce]);

  const speakSection = useCallback(
    (section: Exclude<ActiveDocumentSpeechSection, null>, text: string) => {
      if (!text.trim()) return;
      readingSessionRef.current += 1;
      setIsPaused(false);
      if (!settingsRef.current.voiceFeedbackEnabled) {
        announce(text, { speak: false });
        return;
      }

      setActiveSpeechSection(section);
      speakText(text, {
        language: settingsRef.current.language,
        rate: settingsRef.current.speechRate,
        volume: settingsRef.current.speechVolume ?? 1,
        interrupt: true,
        onDone: () => setActiveSpeechSection(null),
        onError: () => setActiveSpeechSection(null),
      });
    },
    [announce]
  );

  /**
   * Speaks extracted text paragraph-by-paragraph and page-by-page so Pause/Resume,
   * Repeat Paragraph, and Jump to Page track exact position reliably on Android & Web.
   */
  const playFromPosition = useCallback(
    (startPageIdx: number, startParaIdx: number, announcePageHeader = true) => {
      const res = resultRef.current;
      const docPages =
        res?.pages && res.pages.length > 0
          ? res.pages
          : res
            ? buildStructuredPages(res.extractedText)
            : [];
      if (docPages.length === 0) return;

      const safePage = Math.max(0, Math.min(startPageIdx, docPages.length - 1));
      const paras =
        docPages[safePage].paragraphs.length > 0
          ? docPages[safePage].paragraphs
          : [docPages[safePage].text];
      const safePara = Math.max(0, Math.min(startParaIdx, paras.length - 1));

      setCurrentPageIndex(safePage);
      setCurrentParagraphIndex(safePara);
      setIsPaused(false);

      const sessionToken = ++readingSessionRef.current;

      const splitIntoSpeechChunks = (text: string, maxLen = 1200): string[] => {
        if (text.length <= maxLen) return [text];
        const parts: string[] = [];
        let remaining = text.trim();
        while (remaining.length > maxLen) {
          let cut = remaining.lastIndexOf('. ', maxLen);
          if (cut < maxLen * 0.4) cut = remaining.lastIndexOf(' ', maxLen);
          if (cut < maxLen * 0.3) cut = maxLen;
          parts.push(remaining.slice(0, cut + 1).trim());
          remaining = remaining.slice(cut + 1).trim();
        }
        if (remaining) parts.push(remaining);
        return parts;
      };

      const speakStep = (
        pIdx: number,
        paraIdx: number,
        includePageAnnouncement: boolean,
        isInitialInterrupt: boolean
      ) => {
        if (sessionToken !== readingSessionRef.current) return;
        const page = docPages[pIdx];
        if (!page) {
          setActiveSpeechSection(null);
          return;
        }
        const pageParas =
          page.paragraphs.length > 0 ? page.paragraphs : [page.text];
        if (paraIdx >= pageParas.length) {
          if (pIdx + 1 < docPages.length) {
            speakStep(pIdx + 1, 0, true, false);
          } else {
            setActiveSpeechSection(null);
          }
          return;
        }

        setCurrentPageIndex(pIdx);
        setCurrentParagraphIndex(paraIdx);
        pageIdxRef.current = pIdx;
        paraIdxRef.current = paraIdx;

        const prefix =
          includePageAnnouncement && docPages.length > 1
            ? `Page ${page.pageNumber} of ${docPages.length}. `
            : '';
        const chunk = `${prefix}${pageParas[paraIdx]}`;

        if (!settingsRef.current.voiceFeedbackEnabled) {
          announce(chunk, { speak: false });
          return;
        }

        const subChunks = splitIntoSpeechChunks(chunk);
        const speakSubChunk = (subIdx: number, interruptNow: boolean) => {
          if (sessionToken !== readingSessionRef.current) return;
          if (subIdx >= subChunks.length) {
            speakStep(pIdx, paraIdx + 1, false, false);
            return;
          }
          setActiveSpeechSection('full-text');
          speakText(subChunks[subIdx], {
            language: settingsRef.current.language,
            rate: settingsRef.current.speechRate,
            volume: settingsRef.current.speechVolume ?? 1,
            interrupt: interruptNow,
            onDone: () => {
              if (sessionToken !== readingSessionRef.current) return;
              speakSubChunk(subIdx + 1, false);
            },
            onError: () => {
              if (sessionToken === readingSessionRef.current) {
                setActiveSpeechSection(null);
              }
            },
          });
        };

        speakSubChunk(0, isInitialInterrupt);
      };

      speakStep(safePage, safePara, announcePageHeader, true);
    },
    [announce]
  );

  const resumeReading = useCallback(() => {
    playFromPosition(pageIdxRef.current, paraIdxRef.current, false);
  }, [playFromPosition]);

  const goToPage = useCallback(
    (pageNumber: number): { ok: boolean; message: string } => {
      if (pages.length === 0) {
        return { ok: false, message: 'Please select a document first.' };
      }
      if (pageNumber < 1 || pageNumber > pages.length) {
        const msg = `Page ${pageNumber} is out of range. This document has ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}.`;
        announce(msg);
        return { ok: false, message: msg };
      }
      playFromPosition(pageNumber - 1, 0, true);
      return {
        ok: true,
        message: `Reading page ${pageNumber} of ${pages.length}.`,
      };
    },
    [announce, pages.length, playFromPosition]
  );

  const nextPage = useCallback(() => {
    if (pages.length === 0) {
      return { ok: false, message: 'Please select a document first.' };
    }
    if (pageIdxRef.current + 1 >= pages.length) {
      const msg = `You are already on the last page (${pages.length} of ${pages.length}).`;
      announce(msg);
      return { ok: false, message: msg };
    }
    return goToPage(pageIdxRef.current + 2);
  }, [announce, goToPage, pages.length]);

  const prevPage = useCallback(() => {
    if (pages.length === 0) {
      return { ok: false, message: 'Please select a document first.' };
    }
    if (pageIdxRef.current <= 0) {
      const msg = 'You are already on page 1.';
      announce(msg);
      return { ok: false, message: msg };
    }
    return goToPage(pageIdxRef.current);
  }, [announce, goToPage, pages.length]);

  const repeatCurrentParagraph = useCallback(() => {
    const page = pages[pageIdxRef.current];
    if (!page) {
      return { ok: false, message: 'Please select a document first.' };
    }
    const paras = page.paragraphs.length > 0 ? page.paragraphs : [page.text];
    const para = paras[paraIdxRef.current] ?? paras[0] ?? page.text;
    speakSection('full-text', para);
    return { ok: true, message: para };
  }, [pages, speakSection]);

  const nextParagraph = useCallback(() => {
    const page = pages[pageIdxRef.current];
    if (!page) return { ok: false, message: 'Please select a document first.' };
    const paras = page.paragraphs.length > 0 ? page.paragraphs : [page.text];
    if (paraIdxRef.current + 1 < paras.length) {
      playFromPosition(pageIdxRef.current, paraIdxRef.current + 1, false);
      return { ok: true, message: 'Reading next paragraph.' };
    }
    if (pageIdxRef.current + 1 < pages.length) {
      playFromPosition(pageIdxRef.current + 1, 0, true);
      return { ok: true, message: 'Moving to next page.' };
    }
    const msg = 'You have reached the end of the document.';
    announce(msg);
    return { ok: false, message: msg };
  }, [announce, pages, playFromPosition]);

  const prevParagraph = useCallback(() => {
    const page = pages[pageIdxRef.current];
    if (!page) return { ok: false, message: 'Please select a document first.' };
    if (paraIdxRef.current > 0) {
      playFromPosition(pageIdxRef.current, paraIdxRef.current - 1, false);
      return { ok: true, message: 'Reading previous paragraph.' };
    }
    if (pageIdxRef.current > 0) {
      const prevParas = pages[pageIdxRef.current - 1].paragraphs;
      playFromPosition(
        pageIdxRef.current - 1,
        Math.max(0, prevParas.length - 1),
        true
      );
      return { ok: true, message: 'Moved to previous page.' };
    }
    const msg = 'You are at the start of the document.';
    announce(msg);
    return { ok: false, message: msg };
  }, [announce, pages, playFromPosition]);

  const getHeadingsSummaryText = useCallback((): string => {
    if (!extractionResult) return 'Please select a document first.';
    const headings =
      extractionResult.headings && extractionResult.headings.length > 0
        ? extractionResult.headings
        : pages.flatMap((p) => p.headings);
    if (headings.length === 0) {
      return 'No distinct section headings were detected in this document.';
    }
    return `Detected ${headings.length} ${headings.length === 1 ? 'heading' : 'headings'}: ${headings.map((h, i) => `${i + 1}. ${h}`).join('. ')}.`;
  }, [extractionResult, pages]);

  const getTablesSummaryText = useCallback((): string => {
    if (!extractionResult) return 'Please select a document first.';
    const tables =
      extractionResult.tables && extractionResult.tables.length > 0
        ? extractionResult.tables
        : pages.flatMap((p) => p.tables);
    if (tables.length === 0) {
      return 'No multi-column tables were detected in this document.';
    }
    return `Detected ${tables.length} ${tables.length === 1 ? 'table' : 'tables'}. ${tables.map((t, i) => `Table ${i + 1}: ${t.replace(/\n/g, '. Row: ')}`).join('. ')}`;
  }, [extractionResult, pages]);

  const processSelectedFile = useCallback(
    async (doc: SelectedDocumentFile) => {
      setSelectedDocument(doc);
      setExtractionResult(null);
      setQaTurns([]);
      setCurrentPageIndex(0);
      setCurrentParagraphIndex(0);
      setIsPaused(false);
      setErrorMessage('');
      setIsProcessing(true);
      stopAudio();
      announce(
        `Selected ${doc.name}, ${formatFileSize(doc.sizeBytes)}. Uploading and extracting text, please wait...`
      );

      try {
        const result = await extractAndSummarizeDocument(
          doc,
          settingsRef.current.language,
          session?.accessToken
        );
        setExtractionResult(result);
        setCurrentPageIndex(0);
        setCurrentParagraphIndex(0);
        triggerHaptic('success');
        refreshRecentDocuments();
        recordConversationTurn({
          source: 'document',
          title: doc.name,
          userText: `Uploaded document: ${doc.name}`,
          assistantText: result.summary,
          language: result.language,
        }).catch(() => {});
        const totalPages = result.pageCount ?? result.pages?.length ?? 1;
        speakSection(
          'summary',
          `I have processed your document ${doc.name}. Your document contains ${totalPages} ${totalPages === 1 ? 'page' : 'pages'}. What would you like me to read? You can choose: Read Page Summary, Read Exact Original Content, Read Both, Read Important Points Only, Select a Specific Page, or Read the Entire Document.`
        );
      } catch (err) {
        triggerHaptic('error');
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to extract text from this document.';
        setErrorMessage(message);
        announce(message);
      } finally {
        setIsProcessing(false);
      }
    },
    [
      announce,
      refreshRecentDocuments,
      session?.accessToken,
      speakSection,
      stopAudio,
      triggerHaptic,
    ]
  );

  const loadRecentDocument = useCallback(
    async (entry: DocumentListEntry) => {
      setErrorMessage('');
      setIsProcessing(true);
      stopAudio();
      announce(`Opening ${entry.fileName}. Extracting content, please wait...`);

      const doc: SelectedDocumentFile = {
        id: entry.documentId,
        name: entry.fileName,
        uri: '',
        mimeType: entry.mimeType,
        sizeBytes: entry.sizeBytes,
        kind: inferDocumentKind(entry.mimeType, entry.fileName),
      };
      setSelectedDocument(doc);

      try {
        const result = await readStoredDocumentById(
          entry,
          settingsRef.current.language,
          session?.accessToken
        );
        setExtractionResult(result);
        setQaTurns([]);
        setCurrentPageIndex(0);
        setCurrentParagraphIndex(0);
        triggerHaptic('success');
        const totalPages = result.pageCount ?? result.pages?.length ?? 1;
        speakSection(
          'summary',
          `Loaded ${entry.fileName}, ${totalPages} ${totalPages === 1 ? 'page' : 'pages'}. ${result.summary}`
        );
      } catch (err) {
        triggerHaptic('error');
        const msg =
          err instanceof Error ? err.message : 'Could not load document.';
        setErrorMessage(msg);
        announce(msg);
      } finally {
        setIsProcessing(false);
      }
    },
    [announce, session?.accessToken, speakSection, stopAudio, triggerHaptic]
  );

  const pickDocument = useCallback(async () => {
    setErrorMessage('');
    stopAudio();

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*', 'text/plain'],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const asset = result.assets[0];
      const mimeType = asset.mimeType ?? 'application/octet-stream';
      const doc: SelectedDocumentFile = {
        id: `doc_${Date.now()}`,
        name: asset.name || `document_${Date.now()}`,
        uri: asset.uri,
        mimeType,
        sizeBytes: asset.size,
        kind: inferDocumentKind(mimeType, asset.name),
        webFile: asset.file,
        base64: asset.base64,
      };

      triggerHaptic('medium');
      await processSelectedFile(doc);
    } catch (err) {
      triggerHaptic('error');
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to open the document picker.';
      setErrorMessage(message);
      announce(message);
    }
  }, [announce, processSelectedFile, stopAudio, triggerHaptic]);

  const pickImagePage = useCallback(async () => {
    setErrorMessage('');
    stopAudio();

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.85,
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const asset = result.assets[0];
      const fileName = asset.fileName ?? `page_${Date.now()}.jpg`;
      const mimeType = asset.mimeType ?? 'image/jpeg';

      const doc: SelectedDocumentFile = {
        id: `doc_img_${Date.now()}`,
        name: fileName,
        uri: asset.uri,
        mimeType,
        sizeBytes: asset.fileSize,
        kind: 'image',
      };

      triggerHaptic('medium');
      await processSelectedFile(doc);
    } catch (err) {
      triggerHaptic('error');
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to select an image page from your device.';
      setErrorMessage(message);
      announce(message);
    }
  }, [announce, processSelectedFile, stopAudio, triggerHaptic]);

  const askQuestion = useCallback(
    async (questionText: string, silentSpeak = false) => {
      const trimmed = questionText.trim();
      if (!trimmed || !extractionResult) return null;

      setIsAskingQuestion(true);
      setErrorMessage('');
      stopAudio();
      if (!silentSpeak) {
        announce('Searching document for your answer...');
      }

      try {
        const turn = await askDocumentQuestion(
          extractionResult,
          trimmed,
          settingsRef.current.language,
          session?.accessToken
        );
        setQaTurns((prev) => [...prev, turn]);
        triggerHaptic('success');
        if (!silentSpeak) {
          speakSection('answer', `${turn.answer} ${turn.confidenceNote}`);
        }
        return turn;
      } catch (err) {
        triggerHaptic('error');
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to answer that question right now.';
        setErrorMessage(message);
        if (!silentSpeak) announce(message);
        return null;
      } finally {
        setIsAskingQuestion(false);
      }
    },
    [
      announce,
      extractionResult,
      session?.accessToken,
      speakSection,
      stopAudio,
      triggerHaptic,
    ]
  );

  const clearDocument = useCallback(() => {
    stopAudio();
    setSelectedDocument(null);
    setExtractionResult(null);
    setQaTurns([]);
    setCurrentPageIndex(0);
    setCurrentParagraphIndex(0);
    setErrorMessage('');
    announce('Uploaded document and Q&A history cleared.', {
      speak: settingsRef.current.voiceFeedbackEnabled,
    });
  }, [announce, stopAudio]);

  return {
    selectedDocument,
    extractionResult,
    recentDocuments,
    pages,
    currentPage,
    currentPageIndex,
    currentParagraphIndex,
    qaTurns,
    isProcessing,
    isAskingQuestion,
    activeSpeechSection,
    isPaused,
    errorMessage,
    pickDocument,
    pickImagePage,
    loadRecentDocument,
    playFromPosition,
    pauseReading,
    resumeReading,
    goToPage,
    nextPage,
    prevPage,
    repeatCurrentParagraph,
    nextParagraph,
    prevParagraph,
    getHeadingsSummaryText,
    getTablesSummaryText,
    askQuestion,
    speakSection,
    stopAudio,
    clearDocument,
  };
}
