import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/constants';
import { useAccessibility, useMemory, useVoiceCommands } from '@/hooks';
import { safeGoBack } from '@/services';
import { MemoryExtractionDraft, MemoryNote } from '@/types';
import {
  AccessibleButton,
  AccessibleInput,
  AccessibleScreen,
  AccessibleSwitchRow,
  AccessibleText,
  ConfirmDialog,
} from '@/components';

type MemorySectionTab =
  | 'overview'
  | 'create'
  | 'voice'
  | 'search'
  | 'recent'
  | 'contacts'
  | 'important'
  | 'categories'
  | 'updated';

const SECTION_ITEMS: { id: MemorySectionTab; label: string }[] = [
  { id: 'overview', label: 'All Sections' },
  { id: 'create', label: 'Create New Note' },
  { id: 'voice', label: 'Voice Note' },
  { id: 'search', label: 'Search Memories' },
  { id: 'recent', label: 'Recent Memories' },
  { id: 'contacts', label: 'Saved Contacts' },
  { id: 'important', label: 'Important Information' },
  { id: 'categories', label: 'Categories' },
  { id: 'updated', label: 'Recently Updated' },
];

function formatShortDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toLocaleString();
}

/**
 * VisionMate Smart Memory Dashboard.
 * Provides accessible voice-based & manual note creation, natural-language recall,
 * category browsing, offline cached access, and confirmation-gated updates/deletes.
 */
export function SmartMemoryScreen() {
  const { palette, announce, stopSpeaking, triggerHaptic } = useAccessibility();
  const { registerScreenActions, startListening } = useVoiceCommands();
  const {
    memories,
    allCategories,
    isLoading,
    isOffline,
    pendingSyncCount,
    lastAnswerText,
    extractFromVoice,
    saveMemory,
    editMemory,
    removeMemory,
    recallMemories,
    refreshMemories,
  } = useMemory();

  const [activeSection, setActiveSection] = useState<MemorySectionTab>('overview');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  // Manual create / edit form state
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteCategory, setNoteCategory] = useState('General Notes');
  const [customCategory, setCustomCategory] = useState('');
  const [isImportant, setIsImportant] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Voice note extraction & confirmation state
  const [voiceInputText, setVoiceInputText] = useState('');
  const [voiceDraft, setVoiceDraft] = useState<MemoryExtractionDraft | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);

  // Search / recall state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<MemoryNote[]>([]);
  const [searchSpokenAnswer, setSearchSpokenAnswer] = useState('');
  const [isSearching, setIsSearching] = useState(false);

  // Confirmation dialogs
  const [pendingDeleteNote, setPendingDeleteNote] = useState<MemoryNote | null>(null);
  const [pendingVoiceSaveConfirm, setPendingVoiceSaveConfirm] = useState(false);

  const memoriesRef = useRef({
    memories,
    lastAnswerText,
    searchSpokenAnswer,
    announce,
    stopSpeaking,
  });
  memoriesRef.current = {
    memories,
    lastAnswerText,
    searchSpokenAnswer,
    announce,
    stopSpeaking,
  };

  useEffect(() => {
    announce('Smart Memory ready. Remember Everything. Retrieve Anything.');
  }, [announce]);

  useEffect(() => {
    const unregister = registerScreenActions('smart-memory', {
      describeScreen: () =>
        'You are on Smart Memory. Remember Everything. Retrieve Anything.',
      logout: undefined,
    });
    return unregister;
  }, [registerScreenActions]);

  const savedContacts = useMemo(
    () => memories.filter((item) => item.category === 'Contacts and Phone Numbers'),
    [memories]
  );

  const importantMemories = useMemo(
    () => memories.filter((item) => item.isImportant),
    [memories]
  );

  const recentlyUpdated = useMemo(
    () =>
      [...memories].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      ),
    [memories]
  );

  const categoryFilteredMemories = useMemo(() => {
    if (selectedCategory === 'All') {
      return memories;
    }
    return memories.filter((item) => item.category === selectedCategory);
  }, [memories, selectedCategory]);

  const resetForm = useCallback(() => {
    setEditingNoteId(null);
    setNoteTitle('');
    setNoteContent('');
    setNoteCategory('General Notes');
    setCustomCategory('');
    setIsImportant(false);
  }, []);

  const handleSaveManualNote = useCallback(async () => {
    const trimmedContent = noteContent.trim();
    if (!trimmedContent) {
      announce('Please enter note content before saving.');
      return;
    }
    const chosenCategory = customCategory.trim() || noteCategory || 'General Notes';
    const finalTitle = noteTitle.trim() || trimmedContent.slice(0, 60);
    setIsSaving(true);
    try {
      if (editingNoteId) {
        await editMemory(editingNoteId, {
          title: finalTitle,
          content: trimmedContent,
          category: chosenCategory,
          isImportant,
        });
        announce(`${finalTitle} has been updated successfully.`);
      } else {
        await saveMemory({
          title: finalTitle,
          content: trimmedContent,
          category: chosenCategory,
          isImportant,
        });
        announce(`${finalTitle} has been saved successfully.`);
      }
      await triggerHaptic('success');
      resetForm();
    } catch {
      announce('Could not save your memory note. Please try again.');
    } finally {
      setIsSaving(false);
    }
  }, [
    announce,
    customCategory,
    editMemory,
    editingNoteId,
    isImportant,
    noteCategory,
    noteContent,
    noteTitle,
    resetForm,
    saveMemory,
    triggerHaptic,
  ]);

  const handleExtractVoiceNote = useCallback(async () => {
    const text = voiceInputText.trim();
    if (!text) {
      announce('Speak or type what you want VisionMate to remember.');
      return;
    }
    setIsExtracting(true);
    try {
      const draft = await extractFromVoice(text);
      setVoiceDraft(draft);
      setPendingVoiceSaveConfirm(true);
      announce(
        `I prepared a memory titled ${draft.title} under ${draft.category}. Confirm to save it.`
      );
    } catch {
      announce('Could not extract note details. Please try again.');
    } finally {
      setIsExtracting(false);
    }
  }, [announce, extractFromVoice, voiceInputText]);

  const handleConfirmVoiceSave = useCallback(async () => {
    if (!voiceDraft) return;
    setPendingVoiceSaveConfirm(false);
    setIsSaving(true);
    try {
      await saveMemory({
        title: voiceDraft.title,
        content: voiceDraft.content,
        category: voiceDraft.category,
        keywords: voiceDraft.keywords,
        isImportant: voiceDraft.isImportant,
      });
      await triggerHaptic('success');
      announce(`${voiceDraft.title} has been saved successfully.`);
      setVoiceDraft(null);
      setVoiceInputText('');
    } catch {
      announce('Failed to save the voice note.');
    } finally {
      setIsSaving(false);
    }
  }, [announce, saveMemory, triggerHaptic, voiceDraft]);

  const handleSearch = useCallback(async () => {
    const q = searchQuery.trim();
    if (!q) {
      announce('Please enter or speak a question to search your memories.');
      return;
    }
    setIsSearching(true);
    try {
      const result = await recallMemories(q);
      setSearchMatches(result.matches.map((m) => m.memory));
      setSearchSpokenAnswer(result.answerText);
      announce(result.answerText);
    } catch {
      announce('Unable to search your memories right now.');
    } finally {
      setIsSearching(false);
    }
  }, [announce, recallMemories, searchQuery]);

  const handleEditPress = useCallback(
    (note: MemoryNote) => {
      setEditingNoteId(note.memoryId);
      setNoteTitle(note.title);
      setNoteContent(note.content);
      setNoteCategory(note.category);
      setIsImportant(note.isImportant);
      setActiveSection('create');
      announce(`Editing ${note.title}. ${note.content}`);
    },
    [announce]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDeleteNote) return;
    const target = pendingDeleteNote;
    setPendingDeleteNote(null);
    await removeMemory(target.memoryId);
    await triggerHaptic('success');
    announce(`${target.title} has been deleted.`);
  }, [announce, pendingDeleteNote, removeMemory, triggerHaptic]);

  const renderNoteCard = (note: MemoryNote) => (
    <View
      key={note.memoryId}
      style={[
        styles.noteCard,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
      accessible
      accessibilityLabel={`${note.title}, category ${note.category}${
        note.isImportant ? ', important' : ''
      }. ${note.content}`}
    >
      <View style={styles.noteHeader}>
        <AccessibleText variant="body" style={styles.noteTitle}>
          {note.title}
        </AccessibleText>
        {note.isImportant ? (
          <View style={[styles.badge, { backgroundColor: palette.primary }]}>
            <AccessibleText variant="caption" style={{ color: palette.primaryText }}>
              Important
            </AccessibleText>
          </View>
        ) : null}
      </View>
      <AccessibleText variant="body">{note.content}</AccessibleText>
      <AccessibleText variant="caption" tone="muted">
        {note.category} • Updated {formatShortDate(note.updatedAt)}
      </AccessibleText>
      <View style={styles.noteActions}>
        <AccessibleButton
          label="Read"
          variant="secondary"
          fullWidth={false}
          onPress={() => announce(`${note.title}. ${note.content}`)}
          accessibilityHint="Reads this saved memory aloud"
          style={styles.smallActionBtn}
        />
        <AccessibleButton
          label="Edit"
          variant="outline"
          fullWidth={false}
          onPress={() => handleEditPress(note)}
          accessibilityHint="Loads this memory into the editor"
          style={styles.smallActionBtn}
        />
        <AccessibleButton
          label="Delete"
          variant="danger"
          fullWidth={false}
          onPress={() => {
            announce(`Confirm deleting ${note.title}. ${note.content}`);
            setPendingDeleteNote(note);
          }}
          accessibilityHint="Asks confirmation before deleting this memory"
          style={styles.smallActionBtn}
        />
      </View>
    </View>
  );

  const showSection = (id: MemorySectionTab) =>
    activeSection === 'overview' || activeSection === id;

  return (
    <AccessibleScreen title="Smart Memory">
      <View style={styles.headerBlock}>
        <View style={styles.headerTopRow}>
          <AccessibleButton
            label="Back"
            variant="outline"
            icon="arrow-back-outline"
            fullWidth={false}
            onPress={() => safeGoBack('/dashboard', '/smart-memory')}
            accessibilityLabel="Go back"
            accessibilityHint="Returns to the previous screen"
            style={styles.backButton}
          />
        </View>
        <View style={styles.headerTextWrap}>
          <AccessibleText
            variant="title"
            style={styles.headerTitle}
            accessibilityLabel="Smart Memory"
          >
            Smart Memory
          </AccessibleText>
          <AccessibleText
            variant="body"
            tone="muted"
            style={styles.headerSubtitle}
          >
            Remember Everything. Retrieve Anything.
          </AccessibleText>
        </View>
      </View>
      {/* Connectivity & Audio Bar */}
      <View
        style={[
          styles.statusBanner,
          { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
        ]}
      >
        <AccessibleText variant="caption">
          Status: {isOffline ? 'Offline (Using local cache)' : 'Online & Synced'}
          {pendingSyncCount > 0 ? ` • ${pendingSyncCount} pending sync` : ''}
        </AccessibleText>
        <View style={styles.bannerButtons}>
          <AccessibleButton
            label="Speak Command"
            variant="primary"
            fullWidth={false}
            onPress={() => startListening()}
            accessibilityHint="Activates the voice assistant for Smart Memory commands"
            style={styles.smallActionBtn}
          />
          <AccessibleButton
            label="Repeat"
            variant="secondary"
            fullWidth={false}
            onPress={() =>
              announce(
                searchSpokenAnswer ||
                  lastAnswerText ||
                  'No previous Smart Memory answer to repeat.'
              )
            }
            accessibilityHint="Repeats the last spoken memory response"
            style={styles.smallActionBtn}
          />
          <AccessibleButton
            label="Stop Audio"
            variant="outline"
            fullWidth={false}
            onPress={stopSpeaking}
            accessibilityHint="Stops speech playback immediately"
            style={styles.smallActionBtn}
          />
          <AccessibleButton
            label={isLoading ? 'Syncing...' : 'Sync Now'}
            variant="outline"
            fullWidth={false}
            onPress={() => {
              void refreshMemories();
              announce('Refreshing saved memories.');
            }}
            accessibilityHint="Synchronizes local memories with the server"
            style={styles.smallActionBtn}
          />
        </View>
      </View>

      {/* Dashboard Section Navigation */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabScroll}
        contentContainerStyle={styles.tabRow}
        accessibilityLabel="Smart Memory dashboard sections"
      >
        {SECTION_ITEMS.map((item) => {
          const selected = activeSection === item.id;
          return (
            <Pressable
              key={item.id}
              onPress={() => {
                setActiveSection(item.id);
                announce(`Showing ${item.label}`);
              }}
              style={[
                styles.tabChip,
                {
                  backgroundColor: selected ? palette.primary : palette.surface,
                  borderColor: selected ? palette.primary : palette.border,
                },
              ]}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={item.label}
            >
              <AccessibleText
                variant="caption"
                style={{ color: selected ? palette.primaryText : palette.textPrimary }}
              >
                {item.label}
              </AccessibleText>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* 1. Create New Note */}
      {showSection('create') ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
        >
          <AccessibleText variant="heading">
            {editingNoteId ? 'Edit Memory Note' : '1. Create New Note'}
          </AccessibleText>
          <AccessibleInput
            label="Note Title"
            value={noteTitle}
            onChangeText={setNoteTitle}
            placeholder="e.g. Rahul Phone Number"
          />
          <AccessibleInput
            label="Note Content"
            value={noteContent}
            onChangeText={setNoteContent}
            placeholder="Enter phone number, address, deadline, or personal note"
            multiline
          />
          <AccessibleText variant="caption" tone="muted">
            Category: {customCategory.trim() || noteCategory}
          </AccessibleText>
          <View style={styles.chipWrap} accessibilityLabel="Note category options">
            {allCategories.map((cat) => {
              const selected = noteCategory === cat && !customCategory.trim();
              return (
                <Pressable
                  key={cat}
                  onPress={() => {
                    setNoteCategory(cat);
                    setCustomCategory('');
                  }}
                  style={[
                    styles.catChip,
                    {
                      backgroundColor: selected
                        ? palette.primary
                        : palette.surface,
                      borderColor: selected ? palette.primary : palette.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Category ${cat}`}
                  accessibilityHint={`Assigns ${cat} to this memory note`}
                >
                  <AccessibleText
                    variant="caption"
                    style={{
                      color: selected
                        ? palette.primaryText
                        : palette.textPrimary,
                    }}
                  >
                    {cat}
                  </AccessibleText>
                </Pressable>
              );
            })}
          </View>
          <AccessibleInput
            label="Or Create Custom Category"
            value={customCategory}
            onChangeText={setCustomCategory}
            placeholder="Optional custom category name"
          />
          <AccessibleSwitchRow
            title="Mark as Important Information"
            description="Pin this memory to your Important Information section"
            value={isImportant}
            onValueChange={setIsImportant}
          />
          <View style={styles.bannerButtons}>
            <AccessibleButton
              label={isSaving ? 'Saving...' : editingNoteId ? 'Update Note' : 'Save Note'}
              fullWidth={!editingNoteId}
              onPress={handleSaveManualNote}
              disabled={isSaving}
            />
            {editingNoteId ? (
              <AccessibleButton
                label="Cancel Edit"
                variant="outline"
                fullWidth={false}
                onPress={resetForm}
              />
            ) : null}
          </View>
        </View>
      ) : null}

      {/* 2. Voice Note */}
      {showSection('voice') ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
        >
          <AccessibleText variant="heading">2. Voice Note</AccessibleText>
          <AccessibleText variant="body" tone="muted">
            Say commands like "Remember Rahul's phone number is 9876543210" or type a
            dictated sentence below to extract and confirm.
          </AccessibleText>
          <AccessibleInput
            label="Dictated Voice Note"
            value={voiceInputText}
            onChangeText={setVoiceInputText}
            placeholder="Remember that my assignment is due on Friday"
            multiline
          />
          <View style={styles.bannerButtons}>
            <AccessibleButton
              label={isExtracting ? 'Analyzing...' : 'Extract & Preview'}
              fullWidth={false}
              onPress={handleExtractVoiceNote}
              disabled={isExtracting}
            />
            <AccessibleButton
              label="Use Microphone"
              variant="secondary"
              fullWidth={false}
              onPress={() => startListening()}
            />
          </View>
        </View>
      ) : null}

      {/* 3. Search Memories */}
      {showSection('search') ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
        >
          <AccessibleText variant="heading">3. Search Memories</AccessibleText>
          <AccessibleInput
            label="Ask a natural-language question"
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="What is Rahul's phone number?"
          />
          <AccessibleButton
            label={isSearching ? 'Searching...' : 'Ask Smart Memory'}
            onPress={handleSearch}
            disabled={isSearching}
          />
          {searchSpokenAnswer ? (
            <View
              style={[
                styles.answerBox,
                { backgroundColor: palette.surface, borderColor: palette.primary },
              ]}
              accessible
              accessibilityLiveRegion="polite"
            >
              <AccessibleText variant="body">{searchSpokenAnswer}</AccessibleText>
            </View>
          ) : null}
          {searchMatches.map(renderNoteCard)}
        </View>
      ) : null}

      {/* 4. Recent Memories */}
      {showSection('recent') ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
        >
          <AccessibleText variant="heading">4. Recent Memories</AccessibleText>
          {memories.length === 0 ? (
            <AccessibleText variant="body" tone="muted">
              No saved memories yet.
            </AccessibleText>
          ) : (
            memories.slice(0, 5).map(renderNoteCard)
          )}
        </View>
      ) : null}

      {/* 5. Saved Contacts */}
      {showSection('contacts') ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
        >
          <AccessibleText variant="heading">5. Saved Contacts</AccessibleText>
          {savedContacts.length === 0 ? (
            <AccessibleText variant="body" tone="muted">
              No saved contact notes yet.
            </AccessibleText>
          ) : (
            savedContacts.map(renderNoteCard)
          )}
        </View>
      ) : null}

      {/* 6. Important Information */}
      {showSection('important') ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
        >
          <AccessibleText variant="heading">6. Important Information</AccessibleText>
          {importantMemories.length === 0 ? (
            <AccessibleText variant="body" tone="muted">
              No notes marked important yet.
            </AccessibleText>
          ) : (
            importantMemories.map(renderNoteCard)
          )}
        </View>
      ) : null}

      {/* 7. Categories */}
      {showSection('categories') ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
        >
          <AccessibleText variant="heading">7. Categories</AccessibleText>
          <View style={styles.chipWrap} accessibilityLabel="Filter memories by category">
            {['All', ...allCategories].map((cat) => {
              const selected = selectedCategory === cat;
              return (
                <Pressable
                  key={cat}
                  onPress={() => {
                    setSelectedCategory(cat);
                    announce(`Showing category ${cat}`);
                  }}
                  style={[
                    styles.catChip,
                    {
                      backgroundColor: selected
                        ? palette.primary
                        : palette.surface,
                      borderColor: selected ? palette.primary : palette.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Filter by category ${cat}`}
                  accessibilityHint={`Displays saved memories under ${cat}`}
                >
                  <AccessibleText
                    variant="caption"
                    style={{
                      color: selected
                        ? palette.primaryText
                        : palette.textPrimary,
                    }}
                  >
                    {cat}
                  </AccessibleText>
                </Pressable>
              );
            })}
          </View>
          {categoryFilteredMemories.map(renderNoteCard)}
        </View>
      ) : null}

      {/* 8. Recently Updated */}
      {showSection('updated') ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
        >
          <AccessibleText variant="heading">8. Recently Updated</AccessibleText>
          {recentlyUpdated.slice(0, 5).map(renderNoteCard)}
        </View>
      ) : null}

      <ConfirmDialog
        visible={Boolean(pendingDeleteNote)}
        title="Delete Memory"
        message={
          pendingDeleteNote
            ? `Are you sure you want to delete "${pendingDeleteNote.title}"?`
            : ''
        }
        confirmLabel="Delete"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          setPendingDeleteNote(null);
          announce('Deletion cancelled.');
        }}
      />

      <ConfirmDialog
        visible={pendingVoiceSaveConfirm && Boolean(voiceDraft)}
        title="Confirm Voice Note"
        message={
          voiceDraft
            ? `Save "${voiceDraft.title}" under ${voiceDraft.category}?\n\n${voiceDraft.content}`
            : ''
        }
        confirmLabel="Save Memory"
        onConfirm={handleConfirmVoiceSave}
        onCancel={() => {
          setPendingVoiceSaveConfirm(false);
          announce('Voice note cancelled.');
        }}
      />
    </AccessibleScreen>
  );
}

const styles = StyleSheet.create({
  statusBanner: {
    width: '100%',
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  bannerButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  tabScroll: {
    width: '100%',
    flexGrow: 0,
  },
  tabRow: {
    gap: SPACING.sm,
    paddingBottom: SPACING.md,
  },
  tabChip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  headerBlock: {
    width: '100%',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  headerTopRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  backButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: SPACING.md,
  },
  headerTextWrap: {
    width: '100%',
    gap: SPACING.xs,
  },
  headerTitle: {
    width: '100%',
  },
  headerSubtitle: {
    width: '100%',
  },
  card: {
    width: '100%',
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.md,
    marginBottom: SPACING.md,
  },
  chipWrap: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  catChip: {
    minHeight: MIN_TOUCH_TARGET,
    maxWidth: '100%',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    justifyContent: 'center',
  },
  noteCard: {
    width: '100%',
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  noteHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  noteTitle: {
    fontWeight: '700',
    flex: 1,
  },
  badge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  noteActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  smallActionBtn: {
    minHeight: MIN_TOUCH_TARGET,
  },
  answerBox: {
    borderWidth: 2,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
});
