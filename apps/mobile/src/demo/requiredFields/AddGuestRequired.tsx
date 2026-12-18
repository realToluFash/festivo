import { type RefObject, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { SelectBox } from '../../components/EventEdits.tsx';
import { Field, TextField } from '../../components/Field.tsx';
import { DoneLine, Legend } from '../../components/FormLayers.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { FocusedBodyScroll, FocusedScreen, TextAction } from '../../components/Summary.tsx';
import { tokens } from '../../theme/tokens.ts';
import { NO_NEEDS, NW, type Needs } from '../guests/GuestNeeds.ts';
import { NeedsSection } from '../guests/GuestNeedsParts.tsx';
import {
  type GuestDraft,
  type RequiredState,
  guestCheck,
  guestFieldRequired,
  guestProblems,
  guestReadLine,
  guestStart,
  markOf,
  summaryOf,
} from './requiredFieldsRules.ts';
import { MissingSummary, choiceSheet } from './RequiredParts.tsx';

const COMPANIONS_MOST = 10;
const LANGUAGES = ['English', 'Español', 'Français', 'Português'] as const;
const WORDS: Record<string, string> = {
  blank: 'Enter their full name.',
  tooLong: 'Shorten the name to 200 characters or fewer.',
  greetAsTooLong: 'Shorten the greeting to 40 characters or fewer.',
  emailShape: 'That does not look like an email address. Check it has an @ and a domain.',
  phoneTooShort: 'That number is too short for the United Kingdom.',
  phoneTooLong: 'That number is too long for the United Kingdom.',
  noCountry: 'Choose the country this number is from.',
};

/** Add guest as sc-190500 marks it: the product's Field carries Required in its pill where the rules need a value, and the others carry nothing. */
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
  const [needs, setNeeds] = useState<Needs>(NO_NEEDS);
  const [needsOpen, setNeedsOpen] = useState(false);
  const now = guestCheck(draft);
  const summary = tried ? summaryOf(now) : null;
  const problems = tried ? guestProblems(draft) : {};
  const [said, setSaid] = useState<string | null>(null);
  useReadOut(said, { answer: attempt });
  const words = (key: string): string | null => {
    const problem = problems[key];
    if (problem == null) return null;

    return typeof problem === 'string' ? (WORDS[problem] ?? problem) : problem.refused;
  };
  const mark = (key: string) => markOf(guestFieldRequired(key));
  const change = (part: Partial<GuestDraft>) => {
    setDraft({ ...draft, ...part });
    setAdded(null);
  };
  const add = () => {
    Keyboard.dismiss();
    setTried(true);
    if (now.missing.length + now.others.length > 0) {
      setAttempt(attempt + 1);
      setSaid(guestReadLine(now));
      if (now.missing.length > 0) setToTop(toTop + 1);
      return;
    }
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
        <Field
          label="Full name"
          pill={mark('fullName')}
          error={words('fullName')}
          errorAttempt={attempt}
        >
          <TextField
            value={draft.fullName}
            onChangeText={(fullName) => change({ fullName })}
            wrong={problems.fullName != null}
            autoCapitalize="words"
            autoCorrect={false}
            accessibilityLabel="Full name"
            testID="required.addGuest.fullName"
          />
        </Field>
        <Field
          label="Greet as"
          pill={mark('greetAs')}
          error={words('greetAs')}
          errorAttempt={attempt}
          help="How messages greet them, such as Auntie Bisi or Dr. Okafor. Leave it blank to use their full name."
        >
          <TextField
            value={draft.greetAs}
            onChangeText={(greetAs) => change({ greetAs })}
            wrong={problems.greetAs != null}
            autoCorrect={false}
            accessibilityLabel="Greet as"
            testID="required.addGuest.greetAs"
          />
        </Field>
        <Field label="Group">
          <SelectBox
            label="Group"
            value="No group"
            onPress={() => {}}
            testID="required.addGuest.group"
          />
        </Field>
        <Field
          label="Email address"
          pill={mark('email')}
          error={words('email')}
          errorAttempt={attempt}
        >
          <TextField
            value={draft.email}
            onChangeText={(email) => change({ email })}
            wrong={problems.email != null}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Email address"
            testID="required.addGuest.email"
          />
        </Field>
        <Field
          label="Mobile number"
          pill={mark('mobile')}
          error={words('mobile')}
          errorAttempt={attempt}
          help="United Kingdom, +44"
        >
          <TextField
            value={draft.mobile}
            onChangeText={(mobile) => change({ mobile })}
            wrong={problems.mobile != null}
            keyboardType="phone-pad"
            accessibilityLabel="Mobile number"
            testID="required.addGuest.mobile"
          />
        </Field>
        <Field label="Language">
          <SelectBox
            label="Language"
            value={draft.language}
            placeholder="Not set"
            onPress={() => setChoosing(true)}
            testID="required.addGuest.language"
          />
        </Field>
        <NeedsSection
          title={NW.needs}
          needs={needs}
          onChange={setNeeds}
          open={needsOpen}
          onToggle={() => setNeedsOpen(!needsOpen)}
          lines={{}}
          testID="required.addGuest.needs"
        />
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
              <Field
                key={label}
                label={label}
                error={words(`companion-${at}`)}
                errorAttempt={attempt}
              >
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
                      wrong={problems[`companion-${at}`] != null}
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
              </Field>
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
