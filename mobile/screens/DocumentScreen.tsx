import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { RADIUS, SPACING, VALID_SPEECH_RATES } from '@/constants';
import { useAccessibility, useDocumentAssistant, useVoiceCommands } from '@/hooks';
import { formatFileSize, safeGoBack } from '@/services';
import {
  AccessibleButton,
  AccessibleInput,
  AccessibleScreen,
  AccessibleText,
  SafetyNoticeBanner,
} from '@/components';
import { DocumentExtractionMethod } from '@/types';

const SUGGESTED_QUESTIONS = [
  'What is the main topic of this document?',
  'Are there any important dates or deadlines?',
  'What amounts or numbers are mentioned?',
];

function getMethodLabel(method: DocumentExtractionMethod): string {
  switch (method) {
    case 'pdf-text':
      return 'PDF Text Extraction';
    case 'tesseract-ocr':
      return 'Tesseract OCR';
    case 'gemini-ocr':
      return 'Gemini Vision OCR';
    case 'plain-text':
      return 'Local Plain Text';
    case 'preview':
      return 'Offline Preview Mode';
  }
}

/**
 * Accessible Document Assistant Screen.
 * Supports PDF/image/text upload, recent documents, page-by-page & paragraph
 * playback with Pause/Resume/Repeat/Jump, headings & tables readout, summarization, and Q&A.
 */
export function DocumentScreen() {
  const { palette, settings, updateSettings, scaleFont, triggerHaptic, announce } =
    useAccessibility();
  const { registerScreenActions } = useVoiceCommands();
  const {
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
  } = useDocumentAssistant();

  const [questionInput, setQuestionInput] = useState('');
  const [pageJumpInput, setPageJumpInput] = useState('');
  const [showFullText, setShowFullText] = useState(true);

  useEffect(() => {
    announce(
      'Document Assistant ready. Upload a PDF or image, or say Upload a document, Read my PDF, or Summarize this document.'
    );
  }, [announce]);

  const docRef = useRef({
    selectedDocument,
    extractionResult,
    pages,
    currentPageIndex,
    currentParagraphIndex,
    isPaused,
    errorMessage,
    pickDocument,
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
    clearDocument,
  });
  docRef.current = {
    selectedDocument,
    extractionResult,
    pages,
    currentPageIndex,
    currentParagraphIndex,
    isPaused,
    errorMessage,
    pickDocument,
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
    clearDocument,
  };

  useEffect(() => {
    return registerScreenActions('document-reader', {
      describeScreen: () =>
        docRef.current.extractionResult
          ? `You are on Document Assistant viewing ${docRef.current.selectedDocument?.name ?? 'a document'}, page ${docRef.current.currentPageIndex + 1} of ${docRef.current.pages.length}. Say: Read my PDF, Next page, Previous page, Go to page 2, Pause, Resume, Repeat paragraph, Read headings, Read tables, Summarize this document, or ask any question directly.`
          : 'You are on Document Assistant. No document is selected yet. Say: Upload a document, or Go back.',
      hasActiveDocument: () => Boolean(docRef.current.selectedDocument),
      uploadDocument: async () => {
        await docRef.current.pickDocument();
        if (docRef.current.errorMessage) {
          return {
            success: false,
            spokenMessage: docRef.current.errorMessage,
            errorCode: 'action_failed',
          };
        }
        return {
          success: true,
          alreadySpoken: Boolean(docRef.current.extractionResult),
          spokenMessage: docRef.current.selectedDocument
            ? `Loaded ${docRef.current.selectedDocument.name}.`
            : 'Document picker closed.',
        };
      },
      readDocument: async () => {
        const res = docRef.current.extractionResult;
        if (!res) {
          return {
            success: false,
            spokenMessage: 'Please select a document first.',
            errorCode: 'missing_document',
          };
        }
        docRef.current.playFromPosition(
          docRef.current.currentPageIndex,
          docRef.current.currentParagraphIndex,
          true
        );
        return {
          success: true,
          alreadySpoken: true,
          spokenMessage: `Reading ${res.fileName} from page ${docRef.current.currentPageIndex + 1}.`,
        };
      },
      nextPage: async () => {
        const res = docRef.current.nextPage();
        return {
          success: res.ok,
          alreadySpoken: res.ok,
          spokenMessage: res.message,
          errorCode: docRef.current.extractionResult ? undefined : 'missing_document',
        };
      },
      prevPage: async () => {
        const res = docRef.current.prevPage();
        return {
          success: res.ok,
          alreadySpoken: res.ok,
          spokenMessage: res.message,
          errorCode: docRef.current.extractionResult ? undefined : 'missing_document',
        };
      },
      jumpToPage: async (pageNumber: number) => {
        const res = docRef.current.goToPage(pageNumber);
        return {
          success: res.ok,
          alreadySpoken: res.ok,
          spokenMessage: res.message,
          errorCode: docRef.current.extractionResult ? undefined : 'missing_document',
        };
      },
      pauseDocument: async () => {
        if (!docRef.current.extractionResult) {
          return {
            success: false,
            spokenMessage: 'Please select a document first.',
            errorCode: 'missing_document',
          };
        }
        docRef.current.pauseReading();
        return {
          success: true,
          alreadySpoken: true,
          spokenMessage: `Paused on page ${docRef.current.currentPageIndex + 1}.`,
        };
      },
      resumeDocument: async () => {
        if (!docRef.current.extractionResult) {
          return {
            success: false,
            spokenMessage: 'Please select a document first.',
            errorCode: 'missing_document',
          };
        }
        docRef.current.resumeReading();
        return {
          success: true,
          alreadySpoken: true,
          spokenMessage: `Resuming from page ${docRef.current.currentPageIndex + 1}, paragraph ${docRef.current.currentParagraphIndex + 1}.`,
        };
      },
      repeatParagraph: async () => {
        const res = docRef.current.repeatCurrentParagraph();
        return {
          success: res.ok,
          alreadySpoken: res.ok,
          spokenMessage: res.message,
          errorCode: docRef.current.extractionResult ? undefined : 'missing_document',
        };
      },
      nextParagraph: async () => {
        const res = docRef.current.nextParagraph();
        return {
          success: res.ok,
          alreadySpoken: res.ok,
          spokenMessage: res.message,
          errorCode: docRef.current.extractionResult ? undefined : 'missing_document',
        };
      },
      prevParagraph: async () => {
        const res = docRef.current.prevParagraph();
        return {
          success: res.ok,
          alreadySpoken: res.ok,
          spokenMessage: res.message,
          errorCode: docRef.current.extractionResult ? undefined : 'missing_document',
        };
      },
      readHeadings: async () => {
        const text = docRef.current.getHeadingsSummaryText();
        return {
          success: Boolean(docRef.current.extractionResult),
          spokenMessage: text,
          errorCode: docRef.current.extractionResult ? undefined : 'missing_document',
        };
      },
      readTables: async () => {
        const text = docRef.current.getTablesSummaryText();
        return {
          success: Boolean(docRef.current.extractionResult),
          spokenMessage: text,
          errorCode: docRef.current.extractionResult ? undefined : 'missing_document',
        };
      },
      getDocumentInfo: async () => {
        const doc = docRef.current.selectedDocument;
        const res = docRef.current.extractionResult;
        if (!doc || !res) {
          return {
            success: false,
            spokenMessage: 'No document is currently loaded. Say Upload a document to choose one.',
            errorCode: 'missing_document',
          };
        }
        const headingCount = res.headings?.length ?? 0;
        const tableCount = res.tables?.length ?? 0;
        return {
          success: true,
          spokenMessage: `Loaded ${doc.name}, ${docRef.current.pages.length} ${docRef.current.pages.length === 1 ? 'page' : 'pages'}, ${headingCount} headings, ${tableCount} tables, currently on page ${docRef.current.currentPageIndex + 1}, paragraph ${docRef.current.currentParagraphIndex + 1}.`,
        };
      },
      summarizeDocument: async () => {
        const res = docRef.current.extractionResult;
        if (!res) {
          return {
            success: false,
            spokenMessage: 'Please select a document first.',
            errorCode: 'missing_document',
          };
        }
        return {
          success: true,
          spokenMessage: `${res.summary} ${res.uncertaintyNote}`,
        };
      },
      askDocument: async (question?: string) => {
        if (!docRef.current.extractionResult) {
          return {
            success: false,
            spokenMessage: 'Please select a document first.',
            errorCode: 'missing_document',
          };
        }
        const cleanedQ = (question ?? '').trim();
        if (!cleanedQ) {
          return {
            success: true,
            spokenMessage: `Document "${docRef.current.selectedDocument?.name}" is ready. Speak or type your specific question now.`,
          };
        }
        const turn = await docRef.current.askQuestion(cleanedQ, true);
        if (!turn) {
          return {
            success: false,
            spokenMessage:
              docRef.current.errorMessage || 'Could not answer that question.',
            errorCode: 'ai_unavailable',
          };
        }
        return {
          success: true,
          spokenMessage: `${turn.answer} ${turn.confidenceNote}`,
        };
      },
      deleteDocument: async () => {
        if (!docRef.current.selectedDocument) {
          return {
            success: false,
            spokenMessage: 'Please select a document first.',
            errorCode: 'missing_document',
          };
        }
        docRef.current.clearDocument();
        return {
          success: true,
          spokenMessage: 'Document removed from screen memory.',
        };
      },
    });
  }, [registerScreenActions]);

  const handleAsk = async () => {
    const trimmed = questionInput.trim();
    if (!trimmed) return;
    setQuestionInput('');
    await askQuestion(trimmed);
  };

  return (
    <AccessibleScreen title="Document Reader" keyboardAware>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <AccessibleButton
          label="Back"
          variant="outline"
          icon="arrow-back"
          fullWidth={false}
          onPress={() => {
            stopAudio();
            safeGoBack('/dashboard', '/document-reader');
          }}
          style={styles.compactBtn}
        />

        <AccessibleText variant="heading" style={styles.screenTitle}>
          Document Reader
        </AccessibleText>

        {selectedDocument ? (
          <AccessibleButton
            label="Clear"
            variant="ghost"
            icon="trash-outline"
            fullWidth={false}
            onPress={clearDocument}
            accessibilityHint="Deletes the uploaded document and Q&A history from memory."
            style={styles.compactBtn}
          />
        ) : (
          <View style={styles.placeholderSpace} />
        )}
      </View>

      {/* Document Upload & Privacy Disclosure */}
      <SafetyNoticeBanner
        title="How Document Processing Works"
        message="Choose a PDF, image of printed text, or text file. Files are processed only when you upload them for reading, OCR, and Q&A, and you can clear them anytime."
        tone="info"
      />

      {/* Upload Actions */}
      <View style={styles.uploadActions}>
        <AccessibleButton
          label="Upload PDF or Document"
          variant="primary"
          icon="document-text-outline"
          disabled={isProcessing}
          onPress={pickDocument}
          accessibilityHint="Opens the file picker for PDFs, document images, or text files."
        />
        <AccessibleButton
          label="Pick Page Image From Photos"
          variant="secondary"
          icon="image-outline"
          disabled={isProcessing}
          onPress={pickImagePage}
          accessibilityHint="Opens your photo gallery to select a photo of a printed page for OCR."
        />
      </View>

      {/* Recent Stored Documents (voice/quick reopen without OS file explorer) */}
      {!selectedDocument && recentDocuments.length > 0 ? (
        <View
          style={[
            styles.sectionCard,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              borderWidth: palette.highContrast ? 2 : 1.25,
            },
          ]}
        >
          <AccessibleText variant="label" tone="accent" bold style={styles.cardTitle}>
            Recent Uploaded Documents
          </AccessibleText>
          <View style={styles.navCol}>
            {recentDocuments.slice(0, 4).map((entry) => (
              <AccessibleButton
                key={entry.documentId}
                label={`Open ${entry.fileName}${entry.pageCount ? ` (${entry.pageCount} pages)` : ''}`}
                variant="outline"
                icon="folder-open-outline"
                onPress={() => loadRecentDocument(entry)}
              />
            ))}
          </View>
        </View>
      ) : null}

      {/* Accessible Error Banner */}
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

      {/* Selected File Card */}
      {selectedDocument ? (
        <View
          accessible
          accessibilityLabel={`Selected file: ${selectedDocument.name}, ${selectedDocument.kind} format, ${formatFileSize(selectedDocument.sizeBytes)}`}
          style={[
            styles.fileCard,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              borderWidth: palette.highContrast ? 2 : 1.25,
            },
          ]}
        >
          <View style={styles.fileRow}>
            <View
              style={[
                styles.fileIconBox,
                { backgroundColor: palette.surfaceElevated },
              ]}
            >
              <Ionicons
                name={
                  selectedDocument.kind === 'pdf'
                    ? 'document-outline'
                    : selectedDocument.kind === 'image'
                      ? 'image-outline'
                      : 'reader-outline'
                }
                size={scaleFont(26)}
                color={palette.secondary}
              />
            </View>
            <View style={styles.flexText}>
              <AccessibleText variant="subheading" numberOfLines={2}>
                {selectedDocument.name}
              </AccessibleText>
              <AccessibleText variant="caption" tone="secondary">
                {selectedDocument.kind.toUpperCase()} •{' '}
                {formatFileSize(selectedDocument.sizeBytes)}
              </AccessibleText>
            </View>
          </View>
        </View>
      ) : null}

      {/* Processing Indicator */}
      {isProcessing ? (
        <View
          accessibilityLiveRegion="polite"
          style={[
            styles.loadingCard,
            {
              backgroundColor: palette.surface,
              borderColor: palette.primary,
            },
          ]}
        >
          <ActivityIndicator size="large" color={palette.primary} />
          <AccessibleText variant="subheading" center>
            Extracting text and generating summary...
          </AccessibleText>
        </View>
      ) : null}

      {/* Extraction & Summary Results */}
      {extractionResult && !isProcessing ? (
        <>
          {/* Summary Card */}
          <View
            accessibilityLiveRegion="polite"
            style={[
              styles.sectionCard,
              {
                backgroundColor: palette.surface,
                borderColor: palette.primary,
                borderWidth: palette.highContrast ? 2 : 1.5,
              },
            ]}
          >
            <View style={styles.badgeRow}>
              <View
                style={[
                  styles.methodPill,
                  {
                    backgroundColor: palette.surfaceElevated,
                    borderColor: palette.border,
                  },
                ]}
              >
                <AccessibleText variant="caption" tone="accent" bold>
                  {getMethodLabel(extractionResult.extractionMethod)}
                </AccessibleText>
              </View>
            </View>

            <AccessibleText variant="heading" style={styles.cardTitle}>
              Document Summary
            </AccessibleText>
            <AccessibleText variant="heading" accessibilityRole="header" style={styles.cardTitle}>
              Page {currentPageIndex + 1} – Summary
            </AccessibleText>

            {currentPage?.mainTopic ? (
              <AccessibleText variant="caption" tone="accent" bold style={{ marginBottom: 4 }}>
                Main Topic: {currentPage.mainTopic}
              </AccessibleText>
            ) : null}

            <AccessibleText variant="body" style={styles.summaryText}>
              {currentPage?.summary || extractionResult.summary}
            </AccessibleText>

            {(currentPage?.keyPoints && currentPage.keyPoints.length > 0
              ? currentPage.keyPoints
              : extractionResult.keyPoints
            ).length > 0 ? (
              <View style={styles.keyPointsBox}>
                <AccessibleText variant="label" tone="accent" bold>
                  IMPORTANT POINTS (PAGE {currentPageIndex + 1})
                </AccessibleText>
                {(currentPage?.keyPoints && currentPage.keyPoints.length > 0
                  ? currentPage.keyPoints
                  : extractionResult.keyPoints
                ).map((point, index) => (
                  <AccessibleText
                    key={`${index}_${point.slice(0, 12)}`}
                    variant="body"
                    tone="secondary"
                    style={styles.bulletItem}
                  >
                    • {point}
                  </AccessibleText>
                ))}
              </View>
            ) : null}

            <View
              style={[
                styles.uncertaintyBox,
                {
                  backgroundColor: palette.surfaceElevated,
                  borderColor: palette.warning,
                },
              ]}
            >
              <Ionicons
                name="information-circle-outline"
                size={scaleFont(18)}
                color={palette.warning}
                style={styles.uncertaintyIcon}
              />
              <AccessibleText
                variant="caption"
                tone="secondary"
                style={styles.flexText}
              >
                {extractionResult.uncertaintyNote}
              </AccessibleText>
            </View>

            {activeSpeechSection === 'summary' ? (
              <AccessibleButton
                label="Stop Reading Summary"
                variant="outline"
                icon="stop-circle-outline"
                onPress={stopAudio}
              />
            ) : (
              <AccessibleButton
                label="Read Page Summary"
                variant="primary"
                icon="volume-high-outline"
                onPress={() =>
                  speakSection(
                    'summary',
                    `Page ${currentPageIndex + 1} summary. ${currentPage?.summary || extractionResult.summary}`
                  )
                }
              />
            )}

            <View style={{ gap: SPACING.xs, marginTop: SPACING.sm }}>
              <AccessibleText variant="label" tone="accent" bold>
                WHAT WOULD YOU LIKE ME TO READ?
              </AccessibleText>
              <View style={styles.navRow}>
                <AccessibleButton
                  label="Read Exact Content"
                  variant="secondary"
                  icon="document-text-outline"
                  onPress={() =>
                    speakSection(
                      'full-text',
                      `Page ${currentPageIndex + 1} exact original content. ${currentPage?.exactContent || currentPage?.text || extractionResult.extractedText}`
                    )
                  }
                  style={styles.navHalf}
                />
                <AccessibleButton
                  label="Read Both"
                  variant="secondary"
                  icon="layers-outline"
                  onPress={() =>
                    speakSection(
                      'summary',
                      `Page ${currentPageIndex + 1} summary: ${currentPage?.summary || extractionResult.summary}. Exact original content: ${currentPage?.exactContent || currentPage?.text || extractionResult.extractedText}`
                    )
                  }
                  style={styles.navHalf}
                />
              </View>
              <View style={styles.navRow}>
                <AccessibleButton
                  label="Important Points Only"
                  variant="outline"
                  icon="list-outline"
                  onPress={() => {
                    const pts =
                      currentPage?.keyPoints && currentPage.keyPoints.length > 0
                        ? currentPage.keyPoints
                        : extractionResult.keyPoints;
                    speakSection(
                      'summary',
                      pts.length > 0
                        ? `Important points on page ${currentPageIndex + 1}: ${pts.join('. ')}`
                        : `No separate key points detected on page ${currentPageIndex + 1}.`
                    );
                  }}
                  style={styles.navHalf}
                />
                <AccessibleButton
                  label={`Speed (${settings.speechRate}x)`}
                  variant="outline"
                  icon="speedometer-outline"
                  onPress={() => {
                    const idx = VALID_SPEECH_RATES.indexOf(settings.speechRate);
                    const nextRate = VALID_SPEECH_RATES[(idx + 1) % VALID_SPEECH_RATES.length];
                    void updateSettings({ speechRate: nextRate });
                    announce(`Reading speed changed to ${nextRate}x.`, {
                      speak: true,
                      interrupt: true,
                      rate: nextRate,
                    });
                  }}
                  style={styles.navHalf}
                />
              </View>
            </View>
          </View>

          {/* Structured Page & Paragraph Reader Card */}
          <View
            style={[
              styles.sectionCard,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                borderWidth: palette.highContrast ? 2 : 1.25,
              },
            ]}
          >
            <View style={styles.cardHeaderRow}>
              <AccessibleText variant="heading" accessibilityRole="header">
                Exact Original Content (Page {currentPageIndex + 1})
              </AccessibleText>
              <AccessibleButton
                label={showFullText ? 'Hide' : 'Show'}
                variant="ghost"
                fullWidth={false}
                onPress={() => setShowFullText((prev) => !prev)}
                style={styles.inlineToggle}
              />
            </View>

            <AccessibleText variant="caption" tone="accent" bold style={styles.cardTitle}>
              Page {currentPageIndex + 1} of {Math.max(1, pages.length)} • Paragraph{' '}
              {currentParagraphIndex + 1} of{' '}
              {Math.max(1, currentPage?.paragraphs.length ?? 1)}
            </AccessibleText>

            {showFullText ? (
              <View
                style={[
                  styles.extractedTextBox,
                  {
                    backgroundColor: palette.surfaceElevated,
                    borderColor: palette.border,
                  },
                ]}
              >
                <AccessibleText variant="body" selectable>
                  {currentPage?.exactContent || currentPage?.text || extractionResult.extractedText}
                </AccessibleText>
              </View>
            ) : null}

            <View style={styles.navCol}>
              <View style={styles.navRow}>
                {activeSpeechSection === 'full-text' ? (
                  <AccessibleButton
                    label="Pause"
                    variant="outline"
                    icon="pause-circle-outline"
                    onPress={pauseReading}
                    style={styles.navHalf}
                  />
                ) : (
                  <AccessibleButton
                    label={isPaused ? 'Resume Reading' : 'Read Page Aloud'}
                    variant="primary"
                    icon="play-circle-outline"
                    onPress={
                      isPaused
                        ? resumeReading
                        : () => playFromPosition(currentPageIndex, 0, true)
                    }
                    style={styles.navHalf}
                  />
                )}

                <AccessibleButton
                  label="Repeat Paragraph"
                  variant="secondary"
                  icon="refresh-outline"
                  onPress={repeatCurrentParagraph}
                  style={styles.navHalf}
                />
              </View>

              <View style={styles.navRow}>
                <AccessibleButton
                  label="Prev Paragraph"
                  variant="outline"
                  icon="chevron-back"
                  onPress={prevParagraph}
                  style={styles.navHalf}
                />
                <AccessibleButton
                  label="Next Paragraph"
                  variant="outline"
                  icon="chevron-forward"
                  iconPosition="right"
                  onPress={nextParagraph}
                  style={styles.navHalf}
                />
              </View>

              {pages.length > 1 ? (
                <>
                  <View style={styles.navRow}>
                    <AccessibleButton
                      label="Previous Page"
                      variant="outline"
                      icon="arrow-back"
                      onPress={prevPage}
                      style={styles.navHalf}
                    />
                    <AccessibleButton
                      label="Next Page"
                      variant="outline"
                      icon="arrow-forward"
                      iconPosition="right"
                      onPress={nextPage}
                      style={styles.navHalf}
                    />
                  </View>

                  <View style={styles.navRow}>
                    <View style={styles.navHalf}>
                      <AccessibleInput
                        label={`Jump to Page (1-${pages.length})`}
                        value={pageJumpInput}
                        onChangeText={setPageJumpInput}
                        keyboardType="number-pad"
                        placeholder="e.g. 2"
                        returnKeyType="go"
                        onSubmitEditing={() => {
                          const num = parseInt(pageJumpInput, 10);
                          if (!Number.isNaN(num)) {
                            setPageJumpInput('');
                            goToPage(num);
                          }
                        }}
                      />
                    </View>
                    <AccessibleButton
                      label="Go to Page"
                      variant="secondary"
                      fullWidth={false}
                      onPress={() => {
                        const num = parseInt(pageJumpInput, 10);
                        if (!Number.isNaN(num)) {
                          setPageJumpInput('');
                          goToPage(num);
                        }
                      }}
                    />
                  </View>
                </>
              ) : null}

              <View style={styles.navRow}>
                <AccessibleButton
                  label={`Headings (${extractionResult.headings?.length ?? 0})`}
                  variant="outline"
                  icon="list-outline"
                  onPress={() => speakSection('headings', getHeadingsSummaryText())}
                  style={styles.navHalf}
                />
                <AccessibleButton
                  label={`Tables (${extractionResult.tables?.length ?? 0})`}
                  variant="outline"
                  icon="grid-outline"
                  onPress={() => speakSection('tables', getTablesSummaryText())}
                  style={styles.navHalf}
                />
              </View>
            </View>
          </View>

          {/* Document Q&A Card */}
          <View
            style={[
              styles.sectionCard,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                borderWidth: palette.highContrast ? 2 : 1.25,
              },
            ]}
          >
            <AccessibleText variant="heading" style={styles.cardTitle}>
              Ask About This Document
            </AccessibleText>

            <View style={styles.chipsWrap}>
              {SUGGESTED_QUESTIONS.map((q) => (
                <Pressable
                  key={q}
                  onPress={() => {
                    triggerHaptic('light');
                    askQuestion(q);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Ask question: ${q}`}
                  style={({ pressed }) => [
                    styles.questionChip,
                    {
                      backgroundColor: pressed
                        ? palette.surfacePressed
                        : palette.surfaceElevated,
                      borderColor: palette.border,
                      borderWidth: palette.highContrast ? 2 : 1,
                    },
                  ]}
                >
                  <AccessibleText variant="caption" bold>
                    {q}
                  </AccessibleText>
                </Pressable>
              ))}
            </View>

            <AccessibleInput
              label="Your Question"
              value={questionInput}
              onChangeText={setQuestionInput}
              placeholder="Ask anything about this document..."
              leftIcon="help-circle-outline"
              returnKeyType="send"
              onSubmitEditing={handleAsk}
            />

            <AccessibleButton
              label="Ask Document"
              variant="primary"
              icon="chatbubble-ellipses-outline"
              loading={isAskingQuestion}
              disabled={!questionInput.trim()}
              onPress={handleAsk}
            />

            {qaTurns.length > 0 ? (
              <View style={styles.qaList}>
                {qaTurns.map((turn) => (
                  <View
                    key={turn.id}
                    accessible
                    accessibilityLabel={`Question: ${turn.question}. Answer: ${turn.answer}. ${turn.confidenceNote}`}
                    style={[
                      styles.qaCard,
                      {
                        backgroundColor: palette.surfaceElevated,
                        borderColor: palette.primary,
                      },
                    ]}
                  >
                    <AccessibleText variant="caption" tone="accent" bold>
                      Q: {turn.question}
                    </AccessibleText>
                    <AccessibleText variant="body" style={styles.qaAnswer}>
                      {turn.answer}
                    </AccessibleText>
                    <AccessibleText variant="caption" tone="muted">
                      {turn.confidenceNote}
                    </AccessibleText>
                    <AccessibleButton
                      label={
                        activeSpeechSection === 'answer'
                          ? 'Stop Audio'
                          : 'Read Answer Aloud'
                      }
                      variant="ghost"
                      icon="volume-high-outline"
                      fullWidth={false}
                      onPress={() => {
                        if (activeSpeechSection === 'answer') {
                          stopAudio();
                        } else {
                          speakSection(
                            'answer',
                            `${turn.answer} ${turn.confidenceNote}`
                          );
                        }
                      }}
                      style={styles.readAnswerBtn}
                    />
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        </>
      ) : null}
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
  uploadActions: {
    gap: SPACING.sm,
    marginBottom: SPACING.md,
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
  fileCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  fileIconBox: {
    width: 52,
    height: 52,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    padding: SPACING.lg,
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  sectionCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md + 2,
    marginBottom: SPACING.md,
  },
  badgeRow: {
    flexDirection: 'row',
    marginBottom: SPACING.sm,
  },
  methodPill: {
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
  },
  cardTitle: {
    marginBottom: SPACING.xs,
  },
  summaryText: {
    marginBottom: SPACING.md,
  },
  keyPointsBox: {
    gap: 4,
    marginBottom: SPACING.md,
  },
  bulletItem: {
    marginTop: 2,
  },
  uncertaintyBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.sm + 2,
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  uncertaintyIcon: {
    marginRight: 8,
    marginTop: 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  inlineToggle: {
    minHeight: 40,
    paddingHorizontal: SPACING.sm,
  },
  extractedTextBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  questionChip: {
    minHeight: 42,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    justifyContent: 'center',
  },
  qaList: {
    marginTop: SPACING.md,
    gap: SPACING.sm,
  },
  qaCard: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.md,
  },
  qaAnswer: {
    marginVertical: 6,
  },
  readAnswerBtn: {
    alignSelf: 'flex-start',
    minHeight: 42,
    paddingHorizontal: 0,
    marginTop: 4,
  },
  navCol: {
    gap: SPACING.sm,
  },
  navRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    alignItems: 'center',
  },
  navHalf: {
    flex: 1,
  },
});

