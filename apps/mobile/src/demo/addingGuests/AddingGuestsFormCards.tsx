import { useRef } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { NoteBox } from '../../components/EventEdits.tsx';
import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { tokens } from '../../theme/tokens.ts';
import type { GuestDraft } from '../addGuest/guestFormRules.ts';
import { formSays } from '../addGuest/guestFormWords.ts';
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
import { Box, Card, Labelled, NumberFields } from './AddingGuestsParts.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

interface CardProps {
  draft: GuestDraft;
  onChange: (next: Partial<GuestDraft>) => void;
  onElsewhere: (what: string) => void;
}

export function WhoCard({ draft, onChange, onElsewhere }: CardProps) {
  const { t } = useSpeech();

  return (
    <FormCard glyph="person" title={formSays(t, 'who')}>
      <Labelled
        label={t('account.fullName')}
        required
        help={`${formSays(t, 'nameEnough')} ${formSays(t, 'sendsNothing')}`}
      >
        <Box
          label={t('account.fullName')}
          required
          value={draft.fullName}
          onChangeText={(fullName) => onChange({ fullName })}
          autoCapitalize="words"
          testID="demo.addingGuests.form.name"
        />
      </Labelled>
      <Labelled label={t('guestList.greetAs')} help={t('guestList.greetAsHint')}>
        <Box
          label={t('guestList.greetAs')}
          value={draft.greetAs}
          onChangeText={(greetAs) => onChange({ greetAs })}
          autoCapitalize="words"
          testID="demo.addingGuests.form.greet"
        />
      </Labelled>
      <Labelled label={t('guestGroups.group')}>
        <Choice
          label={t('guestGroups.group')}
          shown={draft.group ?? t('guestGroups.noGroup')}
          onPress={() => onElsewhere(t('guestGroups.group'))}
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

export function ContactCard({ draft, onChange, onElsewhere }: CardProps) {
  const { t } = useSpeech();

  return (
    <FormCard glyph="mail" title={formSays(t, 'contact')}>
      <Labelled label={t('guestList.emailAddress')}>
        <Box
          label={t('guestList.emailAddress')}
          value={draft.email}
          onChangeText={(email) => onChange({ email })}
          keyboardType="email-address"
          autoCapitalize="none"
          testID="demo.addingGuests.form.email"
        />
      </Labelled>
      <Labelled label={t('guestList.mobileNumber')}>
        <NumberFields
          label={t('guestList.mobileNumber')}
          country={draft.country}
          number={draft.number}
          onCountry={(country) => onChange({ country })}
          onNumber={(number) => onChange({ number })}
          testID="demo.addingGuests.form"
        />
      </Labelled>
      <Labelled label={t('language.label')} help={t('guestList.languageHint')}>
        <Choice
          label={t('language.label')}
          shown={t('guestList.languageNotSet')}
          onPress={() => onElsewhere(t('language.label'))}
          testID="demo.addingGuests.form.language"
        />
      </Labelled>
    </FormCard>
  );
}

export function PrivateNote({ note, onNote }: { note: string; onNote: (typed: string) => void }) {
  const { t } = useSpeech();
  const box = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(box);

  return (
    <PlainCard>
      <FormHeading glyph="lock" title={t('guestNeeds.privateNote')} />
      <View ref={box} {...watch} style={styles.note}>
        <NoteBox
          value={note}
          onChangeText={onNote}
          accessibilityLabel={t('guestNeeds.privateNote')}
          testID="demo.addingGuests.form.note"
        />
        <Helper>{t('guestNeeds.noteHint')}</Helper>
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
