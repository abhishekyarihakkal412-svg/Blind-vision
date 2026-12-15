import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { RADIUS, SPACING } from '@/constants';
import { useAccessibility, useConversationHistory, useVoiceCommands } from '@/hooks';
import { safeGoBack } from '@/services';
import type { HistoryFilter } from '@/hooks/useConversationHistory';
import {
  AccessibleButton,
  AccessibleScreen,
  AccessibleText,
  ConfirmDialog,
  SafetyNoticeBanner,
} from '@/components';
import { ConversationSource } from '@/types';

const FILTER_OPTIONS: { value: HistoryFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'voice', label: 'Voice' },
  { value: 'vision', label: 'Vision' },
  { value: 'document', label: 'Document' },
  { value: 'work', label: 'Work' },
];

function getSourceIcon(
  source: ConversationSource
): keyof typeof Ionicons.glyphMap {
  switch (source) {
    case 'voice':
      return 'mic-outline';
    case 'vision':
      return 'eye-outline';
    case 'document':
      return 'document-text-outline';
    case 'work':
      return 'briefcase-outline';
  }
}

/**
 * Phase 5 Conversation History Screen.
 * Displays saved VisionMate sessions, supports spoken replay, filtering,
 * and individual or bulk data deletion controls.
 */
export function ConversationHistoryScreen() {
  const { palette, scaleFont, triggerHaptic } = useAccessibility();
  const {
    records,
    filteredRecords,
    filter,
    setFilter,
    isLoading,
    speakingId,
    readRecordAloud,
    stopAudio,
    deleteRecord,
    clearAll,
  } = useConversationHistory();

  const { registerScreenActions } = useVoiceCommands();
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  useEffect(() => {
    return registerScreenActions('conversation-history', {
      describeScreen: () =>
        `You are on Conversation History with ${records.length} saved ${records.length === 1 ? 'record' : 'records'}. Say: Go back, Go to home, or Open AI Vision.`,
    });
  }, [records.length, registerScreenActions]);

  return (
    <AccessibleScreen title="Conversation History">
      {/* Top Bar */}
      <View style={styles.topBar}>
        <AccessibleButton
          label="Back"
          variant="outline"
          icon="arrow-back"
          fullWidth={false}
          onPress={() => {
            stopAudio();
            safeGoBack('/dashboard', '/conversation-history');
          }}
          style={styles.compactBtn}
        />

        <AccessibleText variant="heading" style={styles.screenTitle}>
          History
        </AccessibleText>

        {records.length > 0 ? (
          <AccessibleButton
            label="Clear All"
            variant="ghost"
            icon="trash-outline"
            fullWidth={false}
            onPress={() => setShowClearConfirm(true)}
            accessibilityHint="Deletes all saved conversations after confirmation."
            style={styles.compactBtn}
          />
        ) : (
          <View style={styles.placeholderSpace} />
        )}
      </View>

      <SafetyNoticeBanner
        title="Privacy & History Control"
        message="You can listen to past assistant exchanges, remove individual conversations, or erase your entire history anytime."
        tone="info"
      />

      {/* Filter Row */}
      <View style={styles.filterRow} accessibilityRole="tablist">
        {FILTER_OPTIONS.map((opt) => {
          const isSelected = filter === opt.value;
          return (
            <Pressable
              key={opt.value}
              onPress={() => {
                triggerHaptic('light');
                setFilter(opt.value);
              }}
              accessibilityRole="tab"
              accessibilityLabel={`Filter by ${opt.label}`}
              accessibilityState={{ selected: isSelected }}
              style={[
                styles.filterChip,
                {
                  backgroundColor: isSelected
                    ? palette.primary
                    : palette.surface,
                  borderColor: isSelected ? palette.primary : palette.border,
                  borderWidth: palette.highContrast ? 2 : 1,
                },
              ]}
            >
              <AccessibleText
                variant="caption"
                bold={isSelected}
                tone={isSelected ? 'onPrimary' : 'primary'}
              >
                {opt.label}
              </AccessibleText>
            </Pressable>
          );
        })}
      </View>

      {/* History List */}
      {isLoading ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <AccessibleText variant="body" tone="secondary">
            Loading conversation history...
          </AccessibleText>
        </View>
      ) : filteredRecords.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <AccessibleText variant="subheading" style={styles.emptyTitle}>
            No Saved Conversations
          </AccessibleText>
          <AccessibleText variant="body" tone="secondary">
            Interactions from Voice Assistant, AI Vision, and Document Reader
            will appear here for easy spoken replay.
          </AccessibleText>
          <AccessibleButton
            label="Open Voice Assistant"
            variant="primary"
            icon="mic-outline"
            onPress={() => router.push('/voice-assistant')}
            style={styles.emptyBtn}
          />
        </View>
      ) : (
        filteredRecords.map((record) => {
          const isSpeakingThis = speakingId === record.id;
          const dateLabel = new Date(record.updatedAt).toLocaleString();

          return (
            <View
              key={record.id}
              style={[
                styles.recordCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: isSpeakingThis
                    ? palette.primary
                    : palette.border,
                  borderWidth: palette.highContrast ? 2 : 1.25,
                },
              ]}
            >
              <View style={styles.recordHeader}>
                <View
                  style={[
                    styles.sourceIcon,
                    { backgroundColor: palette.surfaceElevated },
                  ]}
                >
                  <Ionicons
                    name={getSourceIcon(record.source)}
                    size={scaleFont(22)}
                    color={palette.secondary}
                  />
                </View>

                <View style={styles.flexText}>
                  <AccessibleText variant="subheading" numberOfLines={2}>
                    {record.title}
                  </AccessibleText>
                  <AccessibleText variant="caption" tone="muted">
                    {record.source.toUpperCase()} • {record.messages.length}{' '}
                    messages • {dateLabel}
                  </AccessibleText>
                </View>
              </View>

              <View style={styles.messagesList}>
                {record.messages.slice(-4).map((msg) => (
                  <View
                    key={msg.id}
                    style={[
                      styles.msgRow,
                      { backgroundColor: palette.surfaceElevated },
                    ]}
                  >
                    <AccessibleText
                      variant="caption"
                      tone={msg.role === 'user' ? 'muted' : 'accent'}
                      bold
                    >
                      {msg.role === 'user' ? 'YOU' : 'VISIONMATE'}
                    </AccessibleText>
                    <AccessibleText variant="body">{msg.text}</AccessibleText>
                  </View>
                ))}
              </View>

              <View style={styles.recordActions}>
                {isSpeakingThis ? (
                  <AccessibleButton
                    label="Stop Audio"
                    variant="outline"
                    icon="stop-circle-outline"
                    onPress={stopAudio}
                    style={styles.actionBtn}
                  />
                ) : (
                  <AccessibleButton
                    label="Read Aloud"
                    variant="secondary"
                    icon="volume-high-outline"
                    onPress={() => readRecordAloud(record)}
                    style={styles.actionBtn}
                  />
                )}

                <AccessibleButton
                  label="Delete"
                  variant="danger"
                  icon="trash-outline"
                  onPress={() => deleteRecord(record.id)}
                  style={styles.actionBtn}
                />
              </View>
            </View>
          );
        })
      )}

      <ConfirmDialog
        visible={showClearConfirm}
        title="Clear All Conversation History"
        message="This permanently removes all saved conversation entries from this device. Continue?"
        confirmLabel="Clear All"
        cancelLabel="Cancel"
        destructive
        onConfirm={async () => {
          setShowClearConfirm(false);
          await clearAll();
        }}
        onCancel={() => setShowClearConfirm(false)}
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
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  filterChip: {
    minHeight: 42,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1.25,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  emptyTitle: {
    marginBottom: 2,
  },
  emptyBtn: {
    marginTop: SPACING.sm,
  },
  recordCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  recordHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: SPACING.sm,
  },
  sourceIcon: {
    width: 46,
    height: 46,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  flexText: {
    flex: 1,
  },
  messagesList: {
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  msgRow: {
    borderRadius: RADIUS.sm,
    padding: SPACING.sm + 2,
    gap: 2,
  },
  recordActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  actionBtn: {
    flex: 1,
  },
});

