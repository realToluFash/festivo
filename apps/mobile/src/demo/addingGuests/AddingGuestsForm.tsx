import { type ReactNode, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { NoteBox } from '../../components/EventEdits.tsx';
import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { useShell, useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { FIRST_ALLERGENS } from '../addGuest/addGuestRules.ts';
import { ALLERGENS } from '../guests/GuestNeeds.ts';
import { Helper, KitMark, Notice, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import {
  Chevron,
  Hairline,
  Mark,
  Tile,
  TintDisc,
  Words,
  useMarkSize,
} from '../overviewStages/StageMarks.tsx';
import type { StageGlyph } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Bar, Layer, LayerBody, useArrival } from './AddingGuestsLayer.tsx';
import {
  Box,
  Card,
  Labelled,
  LinkButton,
  NumberFields,
  PillWords,
  QUIET,
} from './AddingGuestsParts.tsx';
import { ORG_COUNTRY } from './addingGuestsRules.ts';
import { FORM_WORDS } from './addingGuestsWords.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';

const DIETS = [
  'vegetarian',
  'vegan',
  'pescatarian',
  'halal',
  'kosher',
  'no_pork',
  'no_beef',
  'no_alcohol',
  'other',
] as const;
const ACCESS = [
  'step_free',
  'near_exit',
  'hearing_loop',
  'sign_language',
  'wheelchair_space',
  'other',
] as const;

/** Add guest as these boards draw it. The two ways in work; the rest of the form is sc-190516's own demo. */
export function AddGuestForm({
  refused,
  covered,
  away,
  arrives,
  onCancel,
  onContacts,
  onPaste,
}: {
  /** Access to contacts was refused on an older Android: one person at a time. */
  refused: boolean;
  covered: boolean;
  away: boolean;
  arrives: boolean;
  onCancel: () => void;
  onContacts: () => void;
  onPaste: () => void;
}) {
  const { t } = useSpeech();
  const { layout, tell } = useShell();
  const beside = layout === 'landscape';
  const title = useArrival(covered || away);
  const [name, setName] = useState('');
  const [greet, setGreet] = useState('');
  const [email, setEmail] = useState('');
  const [number, setNumber] = useState('');
  const [country, setCountry] = useState(ORG_COUNTRY);
  const [note, setNote] = useState('');
  const elsewhere = (what: string) => tell(`${what} is not part of this demo.`);

  const who = (
    <FormCard glyph="person" title={FORM_WORDS.who}>
      <Labelled label={t('account.fullName')} required help={FORM_WORDS.nameHelp}>
        <Box
          label={t('account.fullName')}
          required
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          testID="demo.addingGuests.form.name"
        />
      </Labelled>
      <Labelled label={t('guestList.greetAs')} help={t('guestList.greetAsHint')}>
        <Box
          label={t('guestList.greetAs')}
          value={greet}
          onChangeText={setGreet}
          autoCapitalize="words"
          testID="demo.addingGuests.form.greet"
        />
      </Labelled>
      <Labelled label={t('guestGroups.group')}>
        <Choice
          label={t('guestGroups.group')}
          shown={t('guestGroups.noGroup')}
          onPress={() => elsewhere(t('guestGroups.group'))}
          testID="demo.addingGuests.form.group"
        />
      </Labelled>
    </FormCard>
  );
  const ways = (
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
  const contact = (
    <FormCard glyph="mail" title={FORM_WORDS.contact}>
      <Labelled label={t('guestList.emailAddress')}>
        <Box
          label={t('guestList.emailAddress')}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          testID="demo.addingGuests.form.email"
        />
      </Labelled>
      <Labelled label={t('guestList.mobileNumber')}>
        <NumberFields
          label={t('guestList.mobileNumber')}
          country={country}
          number={number}
          onCountry={setCountry}
          onNumber={setNumber}
          testID="demo.addingGuests.form"
        />
      </Labelled>
      <Labelled label={t('language.label')} help={t('guestList.languageHint')}>
        <Choice
          label={t('language.label')}
          shown={t('guestList.languageNotSet')}
          onPress={() => elsewhere(t('language.label'))}
          testID="demo.addingGuests.form.language"
        />
      </Labelled>
    </FormCard>
  );

  return (
    <Layer
      size="form"
      covered={covered}
      away={away}
      arrives={arrives}
      onEscape={onCancel}
      testID="demo.addingGuests.form"
    >
      <Bar
        title={t('guestList.addGuest')}
        titleRef={title}
        onCancel={onCancel}
        ruled={layout !== 'phone'}
        end={<AddVerb onPress={() => elsewhere(t('guestList.addGuest'))} />}
        testID="demo.addingGuests.form"
      />
      <LayerBody foot={tokens.space5xl} testID="demo.addingGuests.form.body">
        <View style={beside ? styles.columns : styles.stack}>
          <View style={[styles.cards, beside ? styles.half : styles.whole]}>
            {who}
            {ways}
            {contact}
          </View>
          <View style={[styles.cards, beside ? styles.half : styles.whole]}>
            <NeedsCard />
            <Card style={styles.formCard}>
              <FormHeading glyph="users" title={t('guestList.companionsTitle')} />
              <LinkButton
                label={t('guestList.addCompanion')}
                glyph="plus"
                style={styles.addCompanion}
                onPress={() => elsewhere(t('guestList.addCompanion'))}
                testID="demo.addingGuests.form.companions.add"
              />
            </Card>
            <PrivateNote note={note} onNote={setNote} />
          </View>
        </View>
      </LayerBody>
    </Layer>
  );
}

function FormCard({
  glyph,
  title,
  children,
}: {
  glyph: StageGlyph;
  title: string;
  children: ReactNode;
}) {
  const phone = useShellLayout() === 'phone';

  return (
    <Card style={styles.formCard}>
      <FormHeading glyph={glyph} title={title} />
      <View style={[styles.formFields, !phone && styles.formFieldsPad]}>{children}</View>
    </Card>
  );
}

function FormHeading({ glyph, title, end }: { glyph: StageGlyph; title: string; end?: ReactNode }) {
  return (
    <View style={styles.formHeading}>
      <Tile glyph={glyph} colour={BOARD.colorGuests} />
      <Words
        size={17}
        weight="bold"
        accessible
        accessibilityRole="header"
        style={styles.formHeadingWords}
      >
        {title}
      </Words>
      {end}
    </View>
  );
}

function AddVerb({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.verb, jewelled('violet', 14), pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={FORM_WORDS.add}
      testID="demo.addingGuests.form.add"
    >
      <PillWords size={16} line={1.2} weight="semibold" ink={tokens.colorInkOnDark}>
        {FORM_WORDS.add}
      </PillWords>
    </Pressable>
  );
}

function PastePill({ onPress }: { onPress: () => void }) {
  const mark = useMarkSize(16);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.paste, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={FORM_WORDS.paste}
      testID="demo.addingGuests.form.paste"
    >
      <Mark name="clipboard" size={mark} ink={tokens.colorInk} weight={2.2} />
      <PillWords size={15} line={1.2} weight="semibold">
        {FORM_WORDS.paste}
      </PillWords>
    </Pressable>
  );
}

function Choice({
  label,
  shown,
  onPress,
  testID,
}: {
  label: string;
  shown: string;
  onPress: () => void;
  testID: string;
}) {
  const chevron = useMarkSize(18);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${shown}`}
      testID={testID}
    >
      <Words size={17} line={1.2} ink={tokens.colorInkSecondary} style={styles.grow}>
        {shown}
      </Words>
      <Mark name="down" size={chevron} ink={tokens.colorInkSecondary} weight={2.2} />
    </Pressable>
  );
}

function NeedsCard() {
  const { t } = useSpeech();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [all, setAll] = useState(false);
  const press = (code: string) =>
    setTicked((was) => {
      const now = new Set(was);
      if (!now.delete(code)) now.add(code);

      return now;
    });
  const rest = ALLERGENS.filter((code) => code !== 'other' && !FIRST_ALLERGENS.includes(code));
  const allergens = [...FIRST_ALLERGENS, ...(all ? rest : []), 'other'] as const;
  const sections = [
    {
      key: 'allergy',
      title: t('guestNeeds.allergies'),
      hint: `${t('guestNeeds.allergiesHint')} ${FORM_WORDS.allergiesFirst}`,
      chips: allergens.map((code) => ({ code, words: t(`guestNeeds.allergen.${code}`) })),
    },
    {
      key: 'diet',
      title: t('guestNeeds.diet'),
      hint: t('guestNeeds.dietHint'),
      chips: DIETS.map((code) => ({ code, words: t(`guestNeeds.dietName.${code}`) })),
    },
    {
      key: 'access',
      title: t('guestNeeds.access'),
      hint: t('guestNeeds.accessHint'),
      chips: ACCESS.map((code) => ({ code, words: t(`guestNeeds.accessName.${code}`) })),
    },
  ];
  const noted = ticked.size;

  return (
    <Card style={styles.formCard}>
      <FormHeading
        glyph="clipboard"
        title={t('guestNeeds.needs')}
        end={
          <Words size={13} ink={tokens.colorInkSecondary} accessible>
            {noted === 0 ? t('guestNeeds.noneRecorded') : t('guestNeeds.noted', { count: noted })}
          </Words>
        }
      />
      {sections.map((section, at) => (
        <View key={section.key}>
          {at > 0 && <Hairline />}
          <View style={[styles.needs, at === 0 && styles.needsFirst]}>
            <Words size={15} weight="semibold" accessible accessibilityRole="header">
              {section.title}
            </Words>
            <Helper>{section.hint}</Helper>
            <View style={styles.chips}>
              {section.chips.map(({ code, words }) => {
                const id = `${section.key}.${code}`;

                return (
                  <Chip
                    key={id}
                    words={words}
                    on={ticked.has(id)}
                    onPress={() => press(id)}
                    testID={`demo.addingGuests.form.${id}`}
                  />
                );
              })}
            </View>
            {section.key === 'allergy' && !all && (
              <LinkButton
                label={FORM_WORDS.showAll(ALLERGENS.length - 1)}
                glyph="down"
                style={styles.allOf}
                onPress={() => setAll(true)}
                testID="demo.addingGuests.form.allergy.all"
              />
            )}
          </View>
        </View>
      ))}
    </Card>
  );
}

function PrivateNote({ note, onNote }: { note: string; onNote: (typed: string) => void }) {
  const { t } = useSpeech();
  const box = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(box);

  return (
    <Card style={styles.formCard}>
      <FormHeading glyph="lock" title={t('guestNeeds.privateNote')} />
      <View style={styles.note}>
        <View ref={box} {...watch}>
          <NoteBox
            value={note}
            onChangeText={onNote}
            accessibilityLabel={t('guestNeeds.privateNote')}
            testID="demo.addingGuests.form.note"
          />
        </View>
        <Helper>{t('guestNeeds.noteHint')}</Helper>
      </View>
    </Card>
  );
}

function Chip({
  words,
  on,
  onPress,
  testID,
}: {
  words: string;
  on: boolean;
  onPress: () => void;
  testID: string;
}) {
  const mark = useMarkSize(15);

  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}
      accessibilityRole="checkbox"
      accessibilityLabel={words}
      accessibilityState={{ checked: on }}
      testID={testID}
    >
      {on && <KitMark name="tick" size={mark} ink={tokens.colorAccent} weight={2.8} />}
      <PillWords
        size={15}
        line={1.2}
        weight={on ? 'semibold' : 'regular'}
        ink={on ? tokens.colorAccent : tokens.colorInk}
        style={styles.chipWords}
      >
        {words}
      </PillWords>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  grow: { flex: 1, minWidth: 0 },
  cards: { gap: 18 },
  stack: { flexDirection: 'column', alignItems: 'stretch', gap: 18 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  whole: { flexGrow: 0, width: '100%' },
  half: { flexGrow: 1, width: '48%' },
  formCard: { paddingTop: 13, paddingHorizontal: 15, paddingBottom: 17 },
  formHeading: {
    minHeight: 28,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
    rowGap: 4,
    paddingLeft: 3,
  },
  formHeadingWords: { flexGrow: 1, flexShrink: 1 },
  formFields: { gap: 20, paddingTop: 15 },
  formFieldsPad: { gap: 18 },
  ways: { gap: 8 },
  waysCard: { paddingHorizontal: 15, paddingVertical: 1 },
  way: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  wayPaste: { minHeight: 48, flexWrap: 'wrap', paddingTop: 0 },
  wayGlyph: { width: 28, alignItems: 'center' },
  wayWords: { flexGrow: 1, flexShrink: 1 },
  hint: { paddingHorizontal: 4 },
  verb: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 18,
  },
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
  choice: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 13,
    paddingRight: 11,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    borderRadius: tokens.radiusField,
    backgroundColor: tokens.colorCard,
  },
  needs: { gap: 3, paddingTop: 7, paddingBottom: 10 },
  needsFirst: { paddingTop: 14, paddingBottom: 6 },
  allOf: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  addCompanion: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, marginTop: 6 },
  note: { gap: 8, paddingTop: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 5 },
  chip: {
    minHeight: 36,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: QUIET,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
  },
  chipOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccentTint },
  chipWords: { flexShrink: 1 },
});
