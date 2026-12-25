import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/constants';
import { useAccessibility, useEmergency } from '@/hooks';
import { loadAllDeviceContactsWithPhones } from '@/services';
import { ContactMatch, EmergencyContactPriority, EmergencyShareDuration } from '@/types';
import { AccessibleButton } from './AccessibleButton';
import { AccessibleInput } from './AccessibleInput';
import { AccessibleSwitchRow } from './AccessibleSwitchRow';
import { AccessibleText } from './AccessibleText';

const RELATIONSHIPS = ['Father', 'Mother', 'Brother', 'Sister', 'Spouse', 'Family'] as const;
const SHARE_DURATIONS: EmergencyShareDuration[] = [15, 30, 60];

interface EmergencyContactsSectionProps {
  showOpenSosLink?: boolean;
  onOpenSosScreen?: () => void;
}

/**
 * Reusable accessible section for managing trusted family emergency contacts,
 * importing contacts from the phone, configuring sharing consent and duration,
 * and safely testing emergency alerts without notifying family members.
 */
export function EmergencyContactsSection({
  showOpenSosLink = false,
  onOpenSosScreen,
}: EmergencyContactsSectionProps) {
  const { palette, announce, triggerHaptic, scaleFont } = useAccessibility();
  const {
    contacts,
    preferences,
    addContact,
    removeContact,
    updatePreferences,
    runTestAlert,
  } = useEmergency();

  const [nameInput, setNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [relationshipInput, setRelationshipInput] = useState<string>('Family');
  const [priorityInput, setPriorityInput] = useState<EmergencyContactPriority>('primary');
  const [formFeedback, setFormFeedback] = useState('');

  const [pickerVisible, setPickerVisible] = useState(false);
  const [deviceContacts, setDeviceContacts] = useState<ContactMatch[]>([]);
  const [pickerFilter, setPickerFilter] = useState('');
  const [pickerLoading, setPickerLoading] = useState(false);

  const filteredDeviceContacts = useMemo(() => {
    const q = pickerFilter.trim().toLowerCase();
    if (!q) return deviceContacts.slice(0, 50);
    return deviceContacts
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phoneNumber.includes(q) ||
          (c.relationship ?? '').toLowerCase().includes(q)
      )
      .slice(0, 50);
  }, [deviceContacts, pickerFilter]);

  const handleAddManualContact = async () => {
    const trimmedName = nameInput.trim();
    const trimmedPhone = phoneInput.trim();
    if (!trimmedName || !trimmedPhone) {
      const msg = 'Please enter both the family member name and phone number.';
      setFormFeedback(msg);
      triggerHaptic('error');
      announce(msg, { speak: true, interrupt: true });
      return;
    }

    await addContact({
      name: trimmedName,
      phone: trimmedPhone,
      relationship: relationshipInput,
      priority: priorityInput,
      source: 'manual',
    });
    setNameInput('');
    setPhoneInput('');
    const okMsg = `Added ${trimmedName} as your ${relationshipInput} emergency contact.`;
    setFormFeedback(okMsg);
    triggerHaptic('success');
    announce(okMsg, { speak: true, interrupt: true });
  };

  const handleOpenDeviceContactPicker = async () => {
    setFormFeedback('');
    setPickerLoading(true);
    announce('Requesting contacts permission to choose a trusted family member.', {
      speak: true,
      interrupt: true,
    });
    const result = await loadAllDeviceContactsWithPhones();
    setPickerLoading(false);

    if (result.permissionStatus !== 'granted') {
      const msg =
        result.permissionMessage ||
        'Contacts permission is required to pick a contact from your phone.';
      setFormFeedback(msg);
      triggerHaptic('error');
      announce(msg, { speak: true, interrupt: true });
      return;
    }

    if (result.contacts.length === 0) {
      const emptyMsg = 'No phone contacts with phone numbers were found on this device.';
      setFormFeedback(emptyMsg);
      announce(emptyMsg, { speak: true, interrupt: true });
      return;
    }

    setDeviceContacts(result.contacts);
    setPickerFilter('');
    setPickerVisible(true);
    announce(
      `Loaded ${result.contacts.length} phone contacts. Select a contact to add as an emergency contact.`,
      { speak: true, interrupt: true }
    );
  };

  const handleSelectDeviceContact = async (item: ContactMatch) => {
    setPickerVisible(false);
    await addContact({
      name: item.name,
      phone: item.phoneNumber,
      relationship: relationshipInput,
      source: 'device',
    });
    const okMsg = `Added ${item.name} from phone contacts as ${relationshipInput}.`;
    setFormFeedback(okMsg);
    triggerHaptic('success');
    announce(okMsg, { speak: true, interrupt: true });
  };

  const handleRemove = async (id: string, name: string) => {
    await removeContact(id);
    const msg = `Removed ${name} from emergency contacts.`;
    setFormFeedback(msg);
    triggerHaptic('light');
    announce(msg, { speak: true, interrupt: true });
  };

  return (
    <View style={styles.container}>
      <AccessibleText variant="label" style={styles.sectionTitle}>
        Emergency Contacts & SOS
      </AccessibleText>
      <AccessibleText variant="caption" tone="secondary" style={styles.helperText}>
        Configure trusted family members for Emergency SOS and explicit time-limited live location sharing.
      </AccessibleText>

      {showOpenSosLink && onOpenSosScreen ? (
        <AccessibleButton
          label="Open Emergency SOS Controls"
          variant="danger"
          icon="alert-circle-outline"
          onPress={onOpenSosScreen}
          accessibilityLabel="Open Emergency SOS Controls"
          accessibilityHint="Opens the Emergency SOS screen to send or stop live location sharing"
          style={styles.sosLinkBtn}
        />
      ) : null}

      {/* Saved Emergency Contacts List */}
      {contacts.length === 0 ? (
        <View
          accessible
          accessibilityRole="text"
          style={[
            styles.emptyCard,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <AccessibleText variant="body" tone="secondary">
            No trusted emergency contacts added yet.
          </AccessibleText>
        </View>
      ) : (
        <View style={styles.contactList}>
          {contacts.map((item) => (
            <View
              key={item.id}
              style={[
                styles.contactCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.primary,
                  borderWidth: palette.highContrast ? 2 : 1.25,
                },
              ]}
            >
              <View
                accessible
                accessibilityLabel={`${item.name}, ${item.relationship}, phone ${item.phone}`}
                style={styles.contactInfo}
              >
                <AccessibleText variant="subheading" bold>
                  {item.name}
                </AccessibleText>
                <AccessibleText variant="caption" tone="accent" bold>
                  {item.relationship}
                </AccessibleText>
                <AccessibleText variant="caption" tone="secondary">
                  {item.phone}
                </AccessibleText>
              </View>
              <AccessibleButton
                label="Remove"
                variant="outline"
                icon="trash-outline"
                fullWidth={false}
                onPress={() => void handleRemove(item.id, item.name)}
                accessibilityLabel={`Remove ${item.name} from emergency contacts`}
                style={styles.removeBtn}
              />
            </View>
          ))}
        </View>
      )}

      {/* Relationship Picker for New Contact */}
      <AccessibleText variant="caption" bold style={styles.subLabel}>
        Relationship Label
      </AccessibleText>
      <View style={styles.chipWrap} accessibilityRole="radiogroup">
        {RELATIONSHIPS.map((rel) => {
          const selected = relationshipInput === rel;
          return (
            <Pressable
              key={rel}
              onPress={() => {
                setRelationshipInput(rel);
                triggerHaptic('light');
                announce(`Relationship ${rel} selected.`, { speak: false });
              }}
              accessibilityRole="radio"
              accessibilityLabel={`Relationship ${rel}`}
              accessibilityState={{ selected, checked: selected }}
              style={[
                styles.chip,
                {
                  backgroundColor: selected
                    ? palette.surfaceElevated
                    : palette.surface,
                  borderColor: selected ? palette.primary : palette.border,
                  borderWidth: selected || palette.highContrast ? 2 : 1,
                },
              ]}
            >
              <AccessibleText variant="caption" bold={selected}>
                {rel}
              </AccessibleText>
            </Pressable>
          );
        })}
      </View>

      {/* Priority Selector */}
      <AccessibleText variant="caption" bold style={styles.subLabel}>
        Emergency Contact Priority
      </AccessibleText>
      <View style={styles.chipWrap} accessibilityRole="radiogroup">
        {(['primary', 'secondary', 'other'] as const).map((prio) => {
          const selected = priorityInput === prio;
          const label = prio === 'primary' ? 'Primary' : prio === 'secondary' ? 'Secondary' : 'Other';
          return (
            <Pressable
              key={prio}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`Priority ${label}`}
              onPress={() => {
                triggerHaptic('light');
                setPriorityInput(prio);
              }}
              style={[
                styles.chip,
                {
                  backgroundColor: selected
                    ? palette.surfaceElevated
                    : palette.surface,
                  borderColor: selected ? palette.primary : palette.border,
                  borderWidth: selected || palette.highContrast ? 2 : 1,
                },
              ]}
            >
              <AccessibleText variant="caption" bold={selected}>
                {label}
              </AccessibleText>
            </Pressable>
          );
        })}
      </View>

      {/* Manual Contact Add */}
      <AccessibleInput
        label="Family Member Name"
        placeholder="e.g. Abhishek or Father"
        value={nameInput}
        onChangeText={setNameInput}
        accessibilityHint="Enter the trusted contact name"
      />
      <AccessibleInput
        label="Phone Number"
        placeholder="e.g. +91 9876543210"
        value={phoneInput}
        onChangeText={setPhoneInput}
        keyboardType="phone-pad"
        accessibilityHint="Enter the mobile phone number with country code if applicable"
      />

      <View style={styles.buttonGroup}>
        <AccessibleButton
          label="Add Trusted Contact"
          variant="primary"
          icon="person-add-outline"
          onPress={() => void handleAddManualContact()}
          accessibilityLabel="Add Trusted Contact"
        />
        <AccessibleButton
          label="Select from Phone Contacts"
          variant="secondary"
          icon="book-outline"
          loading={pickerLoading}
          onPress={() => void handleOpenDeviceContactPicker()}
          accessibilityLabel="Select from Phone Contacts"
          accessibilityHint="Requests contacts permission and lets you pick a saved phone contact"
        />
      </View>

      {formFeedback ? (
        <AccessibleText
          variant="caption"
          tone="accent"
          accessibilityLiveRegion="polite"
          style={styles.feedbackText}
        >
          {formFeedback}
        </AccessibleText>
      ) : null}

      {/* Emergency Privacy Consent & Preferences */}
      <AccessibleSwitchRow
        title="Consent to Live Location Sharing"
        description="Required before SOS can share your GPS coordinates with trusted contacts. Never tracks continuously in the background."
        icon="shield-checkmark-outline"
        value={preferences.locationSharingConsent}
        onValueChange={(value) => {
          void updatePreferences({ locationSharingConsent: value });
          announce(
            value
              ? 'Emergency live location sharing consent enabled.'
              : 'Emergency live location sharing consent disabled.',
            { speak: true, interrupt: true }
          );
        }}
      />

      <AccessibleSwitchRow
        title="One-Tap SOS Button Control"
        description="When enabled, pressing the big SOS button starts SOS immediately without an extra confirmation popup. Voice SOS always asks confirmation."
        icon="flash-outline"
        value={preferences.allowDirectSosButton}
        onValueChange={(value) => {
          void updatePreferences({ allowDirectSosButton: value });
          announce(
            value
              ? 'One-tap SOS button enabled.'
              : 'Extra confirmation dialog enabled for the SOS button.',
            { speak: true, interrupt: true }
          );
        }}
      />

      <AccessibleText variant="caption" bold style={styles.subLabel}>
        Live Sharing Duration Limit
      </AccessibleText>
      <View style={styles.durationRow} accessibilityRole="radiogroup">
        {SHARE_DURATIONS.map((mins) => {
          const selected = preferences.shareDurationMinutes === mins;
          return (
            <Pressable
              key={mins}
              onPress={() => {
                triggerHaptic('light');
                void updatePreferences({ shareDurationMinutes: mins });
                announce(`Emergency sharing duration limit set to ${mins} minutes.`, {
                  speak: true,
                  interrupt: true,
                });
              }}
              accessibilityRole="radio"
              accessibilityLabel={`${mins} minutes`}
              accessibilityState={{ selected, checked: selected }}
              style={[
                styles.durationChip,
                {
                  backgroundColor: selected
                    ? palette.surfaceElevated
                    : palette.surface,
                  borderColor: selected ? palette.primary : palette.border,
                  borderWidth: selected || palette.highContrast ? 2 : 1,
                },
              ]}
            >
              <AccessibleText variant="caption" bold={selected} center>
                {mins} min
              </AccessibleText>
            </Pressable>
          );
        })}
      </View>

      <AccessibleButton
        label="Test Emergency Alert (No Real Alert Sent)"
        variant="outline"
        icon="checkmark-circle-outline"
        onPress={() => {
          void runTestAlert();
        }}
        accessibilityLabel="Test Emergency Alert without sending a real notification"
        accessibilityHint="Validates trusted contacts, consent, and location permission safely"
        style={styles.testAlertBtn}
      />

      {/* Device Contacts Selection Modal */}
      <Modal
        visible={pickerVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setPickerVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            accessibilityViewIsModal
            style={[
              styles.modalCard,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.primary,
                borderWidth: 2,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <AccessibleText variant="heading" style={styles.modalTitle}>
                Pick Family Contact
              </AccessibleText>
              <AccessibleButton
                label="Close"
                variant="outline"
                fullWidth={false}
                onPress={() => setPickerVisible(false)}
                accessibilityLabel="Close contact picker"
              />
            </View>

            <AccessibleInput
              label="Filter Contacts"
              placeholder="Search name or phone..."
              value={pickerFilter}
              onChangeText={setPickerFilter}
            />

            <FlatList
              data={filteredDeviceContacts}
              keyExtractor={(item) => item.id}
              style={styles.modalList}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => void handleSelectDeviceContact(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${item.name}, ${item.phoneNumber}`}
                  style={({ pressed }) => [
                    styles.pickerRow,
                    {
                      backgroundColor: pressed
                        ? palette.surfacePressed
                        : palette.surface,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <View style={styles.pickerTextCol}>
                    <AccessibleText variant="subheading" bold>
                      {item.name}
                    </AccessibleText>
                    <AccessibleText variant="caption" tone="secondary">
                      {item.phoneNumber}
                    </AccessibleText>
                  </View>
                  <Ionicons
                    name="add-circle-outline"
                    size={scaleFont(24)}
                    color={palette.primary}
                  />
                </Pressable>
              )}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: SPACING.sm,
    marginBottom: SPACING.md,
  },
  sectionTitle: {
    marginBottom: 4,
  },
  helperText: {
    marginBottom: SPACING.sm,
  },
  sosLinkBtn: {
    marginBottom: SPACING.md,
  },
  emptyCard: {
    borderRadius: RADIUS.md,
    borderWidth: 1.25,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  contactList: {
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  contactCard: {
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  contactInfo: {
    flex: 1,
    gap: 2,
  },
  removeBtn: {
    minWidth: 100,
  },
  subLabel: {
    marginBottom: SPACING.xs,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
  },
  buttonGroup: {
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  feedbackText: {
    marginBottom: SPACING.sm,
  },
  durationRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  durationChip: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.sm,
  },
  testAlertBtn: {
    marginBottom: SPACING.md,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: SPACING.md,
  },
  modalCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  modalTitle: {
    flex: 1,
  },
  modalList: {
    marginTop: SPACING.xs,
  },
  pickerRow: {
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.md,
    borderWidth: 1.25,
    padding: SPACING.md,
    marginBottom: SPACING.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  pickerTextCol: {
    flex: 1,
  },
});
