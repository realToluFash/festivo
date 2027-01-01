import { NEED_NOTE_MAXIMUM } from '@soirely/api-client';
import { GREET_AS_MAXIMUM, GUEST_NAME_MAXIMUM, ownLanguageName } from '@soirely/domain';
import { type ReactNode, type RefObject, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { useReadOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { counterWords } from '../addGuest/guestFormRules.ts';
import { formSays } from '../addGuest/guestFormWords.ts';
import type { FormFields } from '../addGuest/useGuestForm.ts';
import type { Compared } from '../editGuest/editGuestRules.ts';
import { Helper, Notice } from '../coverEditor/CoverEditorKit.tsx';
import {
  Chevron,
  Hairline,
  Mark,
  PillWords,
  TintDisc,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { Choice, FormCard, FormHeading, PlainCard } from './AddingGuestsFormParts.tsx';
import {
  Box,
  Card,
  Counter,
  ErrorLine,
  Labelled,
  NumberFields,
  UNWATCHED,
} from './AddingGuestsParts.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';
import { NameTip, useFitsHelper, useGuidance } from './AddingGuestsTip.tsx';
import { story } from './addingGuestsWords.ts';

interface CardProps {
  form: FormFields;
  /** Where the screen reader goes back to once what a press opened has closed. */
  onFrom: (from: ViewInstance | null) => void;
  /** What stands under a field that two hosts have each changed. */
  under?: (field: Compared) => ReactNode;
}

export function WhoCard({
  form,
  onFrom,
  under,
  startsTip = false,
  startsGreetTip = false,
  adds = true,
}: CardProps & {
  startsTip?: boolean;
  startsGreetTip?: boolean;
  /** The guest is new, so the name has its help. */
  adds?: boolean;
}) {
  const { t } = useSpeech();
  const { draft, marked } = form;
  const [tip, setTip] = useState(startsTip);
  const group = useRef<ViewInstance>(null);
  const known = form.groups.some((one) => one.name === draft.group);
  const both = `${formSays(t, 'nameEnough')} ${formSays(t, 'sendsNothing')}`;
  const { fits, measure } = useFitsHelper(both);

  return (
    <FormCard cardRef={marked.cards.who} glyph="person" title={formSays(t, 'who')}>
      <Labelled
        label={t('account.fullName')}
        required
        blockRef={marked.blocks.fullName}
        error={marked.lineOf('fullName')}
        typed={draft.fullName}
        help={adds && fits ? both : null}
        counter={counterWords(t, draft.fullName, GUEST_NAME_MAXIMUM)}
        under={
          adds ? (
            <>
              {!fits && <NameTip open={tip} onOpen={setTip} />}
              {measure}
            </>
          ) : (
            under?.('fullName')
          )
        }
        raised={tip && !fits}
      >
        <Box
          label={t('account.fullName')}
          required
          isName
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
        blockRef={marked.blocks.greetAs}
        error={marked.lineOf('greetAs')}
        typed={draft.greetAs}
        guidance={{
          words: t('guestList.greetAsHint'),
          of: t('guestList.greetAs'),
          startsOpen: startsGreetTip,
          onOpen: () => setTip(false),
          testID: 'demo.addingGuests.form.greetTip',
        }}
        counter={counterWords(t, draft.greetAs, GREET_AS_MAXIMUM)}
        under={under?.('greetAs')}
      >
        <Box
          label={t('guestList.greetAs')}
          isName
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
        under={under?.('group')}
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

const WAY_DISC = 28;
const WAY_GAP = 12;

export function WaysCard({
  readsContacts,
  refused,
  onContacts,
  onPaste,
}: {
  readsContacts: boolean;
  refused: boolean;
  onContacts: () => void;
  onPaste: () => void;
}) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const disc = { width: useMarkSize(WAY_DISC) };
  /** What Soirely reads of every contact is said before the phone asks, so it is never behind a mark. */
  const guided = useGuidance(
    readsContacts
      ? null
      : {
          words: t('fromContacts.line'),
          of: t('fromContacts.button'),
          atRowEnd: true,
          testID: 'demo.addingGuests.form.contactsTip',
        },
  );
  const line = readsContacts ? story(t, 'readsContacts') : guided.help;

  return (
    <View style={styles.ways}>
      <Card style={styles.waysCard}>
        <View style={styles.wayMarked}>
          <Pressable
            onPress={onContacts}
            style={({ pressed }) => [styles.way, styles.grow, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('fromContacts.button')}
            testID="demo.addingGuests.form.contacts"
          >
            <View style={[styles.wayGlyph, disc]}>
              <TintDisc glyph="users" />
            </View>
            <Wording size={17} weight="semibold" style={styles.grow}>
              {t('fromContacts.button')}
            </Wording>
            <Chevron />
          </Pressable>
          {guided.mark}
        </View>
        <Hairline />
        <View style={[styles.way, styles.wayPaste, stacked && styles.wayStacked]}>
          <View style={[styles.wayLine, stacked && styles.wayFills]}>
            <View style={[styles.wayGlyph, disc]}>
              <TintDisc glyph="clipboard" />
            </View>
            <Wording size={17} weight="semibold" style={stacked ? styles.grow : styles.wayWords}>
              {t('pastedGuests.button')}
            </Wording>
          </View>
          <PastePill onPress={onPaste} from={stacked ? disc.width + WAY_GAP : 0} />
        </View>
      </Card>
      <View style={styles.hint} testID="demo.addingGuests.form.contactsLine">
        <View>
          {line != null && <Helper whole>{line}</Helper>}
          {guided.tip}
        </View>
      </View>
      {refused && (
        <Notice
          kind="heed"
          words={t('fromContacts.refused')}
          whole
          testID="demo.addingGuests.form.refused"
        />
      )}
    </View>
  );
}

export function ContactCard({
  form,
  onFrom,
  under,
  numberHelp,
}: CardProps & { numberHelp?: string | undefined }) {
  const { t } = useSpeech();
  const { draft, marked } = form;
  const language = useRef<ViewInstance>(null);

  return (
    <FormCard cardRef={marked.cards.contact} glyph="mail" title={formSays(t, 'contact')}>
      <Labelled
        label={t('guestList.emailAddress')}
        blockRef={marked.blocks.email}
        error={marked.lineOf('email')}
        typed={draft.email}
        under={under?.('email')}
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
        blockRef={marked.blocks.mobile}
        error={marked.lineOf('mobile')}
        typed={draft.number}
        help={numberHelp}
        under={under?.('mobile')}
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
      <Labelled
        label={t('language.label')}
        guidance={{
          words: t('guestList.languageHint'),
          of: t('language.label'),
          testID: 'demo.addingGuests.form.languageTip',
        }}
        under={under?.('language')}
      >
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
  blockRef,
  cardRef,
  onNote,
  onLeft,
  under,
  testID,
}: {
  note: string;
  error: string | null;
  fieldRef: RefObject<TextInputInstance | null>;
  blockRef: RefObject<ViewInstance | null>;
  cardRef: RefObject<ViewInstance | null>;
  onNote: (typed: string) => void;
  onLeft: () => void;
  under?: ReactNode;
  testID: string;
}) {
  const { t } = useSpeech();
  const box = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(box);
  const stacked = useStacked();
  const counter = counterWords(t, note, NEED_NOTE_MAXIMUM);
  const title = t('guestNeeds.privateNote');
  const guided = useGuidance({
    words: t('guestNeeds.noteHint'),
    of: title,
    testID: `${testID}.noteTip`,
  });
  useReadOut(error, { quietAtMount: true, afterTyping: note });

  return (
    <PlainCard cardRef={cardRef}>
      <FormHeading glyph="lock" title={title} end={guided.mark} />
      <View ref={box} {...watch} {...(stacked && UNWATCHED)} style={styles.note}>
        <View ref={blockRef} style={styles.noteBlock}>
          <Box
            multiline
            label={title}
            value={note}
            error={error}
            fieldRef={fieldRef}
            onChangeText={onNote}
            onBlur={onLeft}
            testID={`${testID}.note`}
          />
          {error != null && <ErrorLine words={error} />}
        </View>
        {guided.help != null && <Helper whole>{guided.help}</Helper>}
        {guided.tip}
        {counter != null && <Counter words={counter} />}
        {under}
      </View>
    </PlainCard>
  );
}

/** `from`: how far in it stands under the words it belongs to. */
function PastePill({ onPress, from }: { onPress: () => void; from: number }) {
  const { t } = useSpeech();
  const mark = useMarkSize(16);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.paste, { marginLeft: from }, pressed && styles.pressed]}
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
  way: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: WAY_GAP,
    paddingVertical: 4,
  },
  wayMarked: { flexDirection: 'row', alignItems: 'center' },
  wayPaste: { minHeight: 48, flexWrap: 'wrap', paddingTop: 0 },
  wayGlyph: { alignItems: 'center' },
  wayWords: { flexGrow: 1, flexShrink: 1 },
  wayLine: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: WAY_GAP },
  wayStacked: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'flex-start', gap: 4 },
  wayFills: { width: '100%' },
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
  note: { gap: 6, paddingTop: 14 },
  noteBlock: { gap: 6 },
});
