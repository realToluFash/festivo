import { type RefObject, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { SelectBox } from '../../components/EventEdits.tsx';
import { TextField } from '../../components/Field.tsx';
import { DoneLine, Legend } from '../../components/FormLayers.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { FocusedBodyScroll, FocusedScreen, TextAction } from '../../components/Summary.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  type GuestDraft,
  LANGUAGES,
  type RequiredState,
  emailShapeWrong,
  guestMarks,
  guestStart,
  missingOf,
  spokenLabel,
  summaryOf,
} from './requiredFieldsRules.ts';
import { MarkedField, MissingSummary, choiceSheet } from './RequiredParts.tsx';

const COMPANIONS_MOST = 10;

/** Add guest as sc-190500 marks it: Full name is the one required field; the others carry no pill. */
export function AddGuestRequired({
  open,
  start,
  opener,
  onClose,
}: {
  open: boolean;
  start: RequiredState;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<GuestDraft>(() => guestStart(start));
  const [tried, setTried] = useState(start !== 'start');
  const [attempt, setAttempt] = useState(start === 'start' ? 0 : 1);
  const [toTop, setToTop] = useState(0);
  const [choosing, setChoosing] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const missing = missingOf(guestMarks(draft));
  const summary = tried ? summaryOf(missing) : null;
  const nameEmpty = tried && draft.fullName.trim() === '';
  const emailWrong = tried && emailShapeWrong(draft.email);
  const change = (part: Partial<GuestDraft>) => {
    setDraft({ ...draft, ...part });
    setAdded(null);
  };
  const add = () => {
    Keyboard.dismiss();
    setTried(true);
    if (missing.length > 0) {
      setAttempt(attempt + 1);
      setToTop(toTop + 1);
      return;
    }
    if (emailShapeWrong(draft.email)) return;
    setAdded(draft.fullName.trim());
  };

  return (
    <FocusedScreen
      open={open}
      title="Add guest"
      verb={{ label: 'Add guest', on: true, onPress: add, testID: 'required.addGuest.add' }}
      onCancel={onClose}
      cancelTestID="required.addGuest.cancel"
      opener={opener}
      over={
        choosing
          ? choiceSheet(
              'Language',
              LANGUAGES,
              draft.language,
              (language) => {
                change({ language });
                setChoosing(false);
              },
              () => setChoosing(false),
            )
          : null
      }
      toTop={toTop}
      fills
      testID="required.addGuest"
    >
      <FocusedBodyScroll
        style={styles.fill}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {summary != null && <MissingSummary summary={summary} attempt={attempt} />}
        {added != null && <DoneLine text={`Added ${added}. The demo keeps the form.`} />}
        <MarkedField label="Full name" required error={nameEmpty ? 'Enter their full name.' : null}>
          <TextField
            value={draft.fullName}
            onChangeText={(fullName) => change({ fullName })}
            wrong={nameEmpty}
            autoCapitalize="words"
            autoCorrect={false}
            accessibilityLabel={spokenLabel('Full name', true)}
            testID="required.addGuest.fullName"
          />
        </MarkedField>
        <MarkedField
          label="Greet as"
          required={false}
          help="How messages greet them, such as Auntie Bisi or Dr. Okafor. Leave it blank to use their full name."
        >
          <TextField
            value={draft.greetAs}
            onChangeText={(greetAs) => change({ greetAs })}
            autoCorrect={false}
            accessibilityLabel="Greet as"
            testID="required.addGuest.greetAs"
          />
        </MarkedField>
        <MarkedField
          label="Email address"
          required={false}
          error={
            emailWrong
              ? 'That does not look like an email address. Check it has an @ and a domain.'
              : null
          }
        >
          <TextField
            value={draft.email}
            onChangeText={(email) => change({ email })}
            wrong={emailWrong}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Email address"
            testID="required.addGuest.email"
          />
        </MarkedField>
        <MarkedField label="Mobile number" required={false} help="United Kingdom, +44">
          <TextField
            value={draft.mobile}
            onChangeText={(mobile) => change({ mobile })}
            keyboardType="phone-pad"
            accessibilityLabel="Mobile number"
            testID="required.addGuest.mobile"
          />
        </MarkedField>
        <MarkedField label="Language" required={false}>
          <SelectBox
            label="Language"
            value={draft.language}
            placeholder="Not set"
            onPress={() => setChoosing(true)}
            testID="required.addGuest.language"
          />
        </MarkedField>
        <View style={styles.tight}>
          <Legend
            text="Companions"
            line={
              draft.companions.length === 0
                ? 'None yet'
                : `${draft.companions.length} of ${COMPANIONS_MOST}`
            }
          />
          {draft.companions.map((name, at) => {
            const label = `Companion ${at + 1}`;

            return (
              <MarkedField key={label} label={label} required={false}>
                <View style={styles.row}>
                  <View style={styles.grow}>
                    <TextField
                      value={name}
                      placeholder="Unnamed place"
                      onChangeText={(next) =>
                        change({
                          companions: draft.companions.map((one, i) => (i === at ? next : one)),
                        })
                      }
                      autoCapitalize="words"
                      autoCorrect={false}
                      accessibilityLabel={label}
                      testID={`required.addGuest.companion.${at}`}
                    />
                  </View>
                  <TextAction
                    label="Remove"
                    onPress={() =>
                      change({ companions: draft.companions.filter((_, i) => i !== at) })
                    }
                    accessibilityLabel={`Remove ${label}`}
                    testID={`required.addGuest.companion.${at}.remove`}
                  />
                </View>
              </MarkedField>
            );
          })}
          {draft.companions.length < COMPANIONS_MOST && (
            <TextAction
              label="Add a companion"
              glyph="plus"
              onPress={() => change({ companions: [...draft.companions, ''] })}
              testID="required.addGuest.addCompanion"
            />
          )}
        </View>
      </FocusedBodyScroll>
    </FocusedScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1, flexShrink: 1 },
  body: {
    gap: tokens.spaceXxl,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.space5xl,
  },
  tight: { gap: tokens.spaceLg },
  row: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  grow: { flex: 1, minWidth: 0 },
});
