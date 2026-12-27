import { NEED_NOTE_MAXIMUM } from '@soirely/api-client';
import { GREET_AS_MAXIMUM, ownLanguageName } from '@soirely/domain';
import { type RefObject, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { NoteBox } from '../../components/EventEdits.tsx';
import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { useReadOut } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { counterWords } from '../addGuest/guestFormRules.ts';
import { formSays } from '../addGuest/guestFormWords.ts';
import type { GuestForm } from '../addGuest/useGuestForm.ts';
import { Helper, Notice } from '../coverEditor/CoverEditorKit.tsx';
import {
  Chevron,
  Hairline,
  Mark,
  PillWords,
  TintDisc,
  Words,
  useMarkSize,
} from '../overviewStages/StageMarks.tsx';
import { Choice, FormCard, FormHeading, PlainCard } from './AddingGuestsFormParts.tsx';
import { Box, Card, Counter, ErrorLine, Labelled, NumberFields } from './AddingGuestsParts.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';
import { NameTip } from './AddingGuestsTip.tsx';

interface CardProps {
  form: GuestForm;
  /** Where the screen reader goes back to once what a press opened has closed. */
  onFrom: (from: ViewInstance | null) => void;
}

export function WhoCard({
  form,
  onFrom,
  startsTip,
}: CardProps & {
  startsTip: boolean;
}) {
  const { t } = useSpeech();
  const { draft, marked } = form;
  const upright = useShellLayout() === 'portrait';
  const [tip, setTip] = useState(startsTip);
  const group = useRef<ViewInstance>(null);
  const known = form.groups.some((one) => one.name === draft.group);
  const both = `${formSays(t, 'nameEnough')} ${formSays(t, 'sendsNothing')}`;

  return (
    <FormCard glyph="person" title={formSays(t, 'who')}>
      <Labelled
        label={t('account.fullName')}
        required
        error={marked.lineOf('fullName')}
        typed={draft.fullName}
        help={upright ? both : null}
        under={upright ? null : <NameTip open={tip} onOpen={setTip} />}
        raised={tip}
      >
        <Box
          label={t('account.fullName')}
          required
          value={draft.fullName}
          error={marked.lineOf('fullName')}
          fieldRef={marked.refs.fullName}
          onChangeText={(fullName) => form.typed({ fullName })}
          onBlur={() => form.left('fullName')}
          autoCapitalize="words"
          testID="demo.addingGuests.form.name"
        />
      </Labelled>
      <Labelled
        label={t('guestList.greetAs')}
        error={marked.lineOf('greetAs')}
        typed={draft.greetAs}
        help={t('guestList.greetAsHint')}
        counter={counterWords(t, draft.greetAs, GREET_AS_MAXIMUM)}
      >
        <Box
          label={t('guestList.greetAs')}
          value={draft.greetAs}
          error={marked.lineOf('greetAs')}
          fieldRef={marked.refs.greetAs}
          onChangeText={(greetAs) => form.typed({ greetAs })}
          onFocus={() => setTip(false)}
          onBlur={() => form.left('greetAs')}
          autoCapitalize="words"
          testID="demo.addingGuests.form.greet"
        />
      </Labelled>
      <Labelled
        label={t('guestGroups.group')}
        help={
          draft.group == null || known ? null : t('guestGroups.madeOnSave', { name: draft.group })
        }
      >
        <Choice
          ref={group}
          label={t('guestGroups.group')}
          shown={draft.group ?? t('guestGroups.noGroup')}
          chosen={draft.group != null}
          onPress={() => {
            setTip(false);
            onFrom(group.current);
            form.open('group');
          }}
          testID="demo.addingGuests.form.group"
        />
      </Labelled>
    </FormCard>
  );
}

export function WaysCard({
  refused,
  onContacts,
  onPaste,
}: {
  refused: boolean;
  onContacts: () => void;
  onPaste: () => void;
}) {
  const { t } = useSpeech();

  return (
    <View style={styles.ways}>
      <Card style={styles.waysCard}>
        <Pressable
          onPress={onContacts}
          style={({ pressed }) => [styles.way, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('fromContacts.button')}
          testID="demo.addingGuests.form.contacts"
        >
          <View style={styles.wayGlyph}>
            <TintDisc glyph="users" />
          </View>
          <Words size={17} weight="semibold" style={styles.grow}>
            {t('fromContacts.button')}
          </Words>
          <Chevron />
        </Pressable>
        <Hairline />
        <View style={[styles.way, styles.wayPaste]}>
          <View style={styles.wayGlyph}>
            <TintDisc glyph="clipboard" />
          </View>
          <Words size={17} weight="semibold" style={styles.wayWords}>
            {t('pastedGuests.button')}
          </Words>
          <PastePill onPress={onPaste} />
        </View>
      </Card>
      <View style={styles.hint}>
        <Helper>{t('fromContacts.line')}</Helper>
      </View>
      {refused && (
        <Notice
          kind="heed"
          words={t('fromContacts.refused')}
          testID="demo.addingGuests.form.refused"
        />
      )}
    </View>
  );
}

export function ContactCard({ form, onFrom }: CardProps) {
  const { t } = useSpeech();
  const { draft, marked } = form;
  const language = useRef<ViewInstance>(null);

  return (
    <FormCard glyph="mail" title={formSays(t, 'contact')}>
      <Labelled
        label={t('guestList.emailAddress')}
        error={marked.lineOf('email')}
        typed={draft.email}
      >
        <Box
          label={t('guestList.emailAddress')}
          value={draft.email}
          error={marked.lineOf('email')}
          fieldRef={marked.refs.email}
          onChangeText={(email) => form.typed({ email })}
          onBlur={() => form.left('email')}
          keyboardType="email-address"
          autoCapitalize="none"
          testID="demo.addingGuests.form.email"
        />
      </Labelled>
      <Labelled
        label={t('guestList.mobileNumber')}
        error={marked.lineOf('mobile')}
        typed={draft.number}
      >
        <NumberFields
          label={t('guestList.mobileNumber')}
          country={draft.country}
          number={draft.number}
          error={marked.lineOf('mobile')}
          fieldRef={marked.refs.mobile}
          onCountry={(country) => form.pressed({ country })}
          onNumber={(number) => form.typed({ number })}
          onLeft={() => form.left('mobile')}
          testID="demo.addingGuests.form"
        />
      </Labelled>
      <Labelled label={t('language.label')} help={t('guestList.languageHint')}>
        <Choice
          ref={language}
          label={t('language.label')}
          shown={ownLanguageName(draft.language) ?? t('guestList.languageNotSet')}
          chosen={draft.language != null}
          onPress={() => {
            onFrom(language.current);
            form.open('language');
          }}
          testID="demo.addingGuests.form.language"
        />
      </Labelled>
    </FormCard>
  );
}

/** One person's own note: the guest's, and each companion's in their own sheet. */
export function PrivateNote({
  note,
  error,
  fieldRef,
  onNote,
  onLeft,
  testID,
}: {
  note: string;
  error: string | null;
  fieldRef: RefObject<TextInputInstance | null>;
  onNote: (typed: string) => void;
  onLeft: () => void;
  testID: string;
}) {
  const { t } = useSpeech();
  const box = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(box);
  const counter = counterWords(t, note, NEED_NOTE_MAXIMUM);
  useReadOut(error, { quietAtMount: true, afterTyping: note });

  return (
    <PlainCard>
      <FormHeading glyph="lock" title={t('guestNeeds.privateNote')} />
      <View
        ref={box}
        {...watch}
        onBlur={() => {
          watch.onBlur();
          onLeft();
        }}
        style={styles.note}
      >
        <NoteBox
          ref={fieldRef}
          value={note}
          wrong={error != null}
          onChangeText={onNote}
          accessibilityLabel={t('guestNeeds.privateNote')}
          testID={`${testID}.note`}
        />
        {error != null && <ErrorLine words={error} />}
        <Helper>{t('guestNeeds.noteHint')}</Helper>
        {counter != null && <Counter words={counter} />}
      </View>
    </PlainCard>
  );
}

function PastePill({ onPress }: { onPress: () => void }) {
  const { t } = useSpeech();
  const mark = useMarkSize(16);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.paste, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={formSays(t, 'paste')}
      testID="demo.addingGuests.form.paste"
    >
      <Mark name="clipboard" size={mark} ink={tokens.colorInk} weight={2.2} />
      <PillWords size={15} line={1.2} weight="semibold">
        {formSays(t, 'paste')}
      </PillWords>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  grow: { flex: 1, minWidth: 0 },
  ways: { gap: 8 },
  waysCard: { paddingHorizontal: 15, paddingVertical: 1 },
  way: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  wayPaste: { minHeight: 48, flexWrap: 'wrap', paddingTop: 0 },
  wayGlyph: { width: 28, alignItems: 'center' },
  wayWords: { flexGrow: 1, flexShrink: 1 },
  hint: { paddingHorizontal: 4 },
  paste: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 22,
    backgroundColor: tokens.colorNeutralFill,
  },
  note: { gap: 8, paddingTop: 10 },
});
