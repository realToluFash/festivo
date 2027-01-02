import { type PickedPerson, nameKey, savedAs } from '@soirely/domain';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextField } from '../../components/Field.tsx';
import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { RadioMark } from '../../components/RadioMark.tsx';
import { ReadOut, useReadOut } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { Helper } from '../coverEditor/CoverEditorKit.tsx';
import { Hairline, Mark, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { useArrival } from '../layerHooks.ts';
import { Bar, Foot, Layer, LayerBody, SmallSheet } from './AddingGuestsLayer.tsx';
import { Card, ErrorLine, QUIET, TickBox, WideButton } from './AddingGuestsParts.tsx';
import { type Row, fieldsOf, offeredAt } from './addingGuestsRules.ts';
import { CONTACTS, TICKED } from './addingGuestsSample.ts';
import type { Source } from './addingGuestsStates.ts';
import { numberLabel } from './addingGuestsWords.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';

function written(number: string): string {
  return savedAs(fieldsOf(number)) ?? number;
}

/** Soirely's own list, for an Android that gives access to contacts and has no picker for many. */
export function ChoosePeople({
  covered,
  arrives,
  onCancel,
  onReview,
}: {
  covered: boolean;
  arrives: boolean;
  onCancel: () => void;
  onReview: (people: readonly PickedPerson[]) => void;
}) {
  const { t } = useSpeech();
  const title = useArrival(covered);
  const [typed, setTyped] = useState('');
  const [ticked, setTicked] = useState<ReadonlySet<number>>(() => new Set(TICKED));
  const [refused, setRefused] = useState(false);
  const found = CONTACTS.map((person, at) => ({ person, at })).filter(({ person }) =>
    nameKey(person.name).includes(nameKey(typed)),
  );
  const pickedNow = t('fromContacts.picked', { count: ticked.size });
  useReadOut(pickedNow, { quietAtMount: true, interrupts: true });
  const press = (at: number) => {
    setRefused(false);
    setTicked((was) => {
      const now = new Set(was);
      if (!now.delete(at)) now.add(at);

      return now;
    });
  };
  const review = () => {
    if (ticked.size === 0) setRefused(true);
    else onReview(CONTACTS.filter((_, at) => ticked.has(at)));
  };

  return (
    <Layer
      size="review"
      covered={covered}
      arrives={arrives}
      onEscape={onCancel}
      testID="demo.addingGuests.choose"
    >
      <Bar
        title={t('fromContacts.choosePeople')}
        titleRef={title}
        onCancel={onCancel}
        testID="demo.addingGuests.choose"
      />
      <LayerBody foot={tokens.space3xl}>
        <Search typed={typed} onTyped={setTyped} />
        <View style={styles.picked}>
          <Words size={15} weight="semibold" figures accessible>
            {pickedNow}
          </Words>
          <Helper>{t('fromContacts.onlyTicked')}</Helper>
        </View>
        {found.length > 0 && (
          <Card style={styles.list}>
            {found.map(({ person, at }, index) => (
              <View key={at}>
                {index > 0 && <Hairline inset={48} />}
                <Person person={person} on={ticked.has(at)} at={at} onPress={() => press(at)} />
              </View>
            ))}
          </Card>
        )}
      </LayerBody>
      <Foot>
        {refused && (
          <View style={styles.refused}>
            <ReadOut words={t('fromContacts.tickOne')} interrupts>
              <ErrorLine words={t('fromContacts.tickOne')} />
            </ReadOut>
          </View>
        )}
        <WideButton
          label={t('fromContacts.review', { count: ticked.size })}
          kind="main"
          onPress={review}
          testID="demo.addingGuests.choose.review"
        />
      </Foot>
    </Layer>
  );
}

function Search({ typed, onTyped }: { typed: string; onTyped: (typed: string) => void }) {
  const { t } = useSpeech();
  const box = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(box);
  const mark = useMarkSize(20);

  return (
    <View ref={box} {...watch}>
      <TextField
        value={typed}
        onChangeText={onTyped}
        placeholder={t('fromContacts.search')}
        placeholderTextColor={tokens.colorInkSecondary}
        accessibilityLabel={t('fromContacts.search')}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        style={[styles.search, { paddingLeft: 15 + mark + 10 }]}
        testID="demo.addingGuests.choose.search"
      />
      <View style={styles.searchMark} pointerEvents="none">
        <Mark name="search" size={mark} ink={tokens.colorInkSecondary} weight={2.2} />
      </View>
    </View>
  );
}

function Person({
  person,
  on,
  at,
  onPress,
}: {
  person: PickedPerson;
  on: boolean;
  at: number;
  onPress: () => void;
}) {
  const number = person.numbers[0] == null ? null : written(person.numbers[0].number);
  const lines = [person.name, number].filter((line) => line != null && line !== '');

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.person, pressed && styles.pressed]}
      accessibilityRole="checkbox"
      accessibilityLabel={lines.join(', ')}
      accessibilityState={{ checked: on }}
      testID={`demo.addingGuests.choose.${at + 1}`}
    >
      <View style={styles.grow}>
        <Words size={17}>{lines[0]}</Words>
        {lines[1] != null && (
          <Words size={15} ink={tokens.colorInkSecondary} figures>
            {lines[1]}
          </Words>
        )}
      </View>
      <TickBox on={on} />
    </Pressable>
  );
}

const STAND_IN = [
  [true, 147],
  [true, 175],
  [false, 119],
  [true, 161],
  [false, 140],
  [true, 189],
  [false, 112],
  [true, 154],
  [true, 140],
  [false, 168],
] as const;

const STAND_IN_SEARCH = 36;
const STAND_IN_GAP = 8;
const STAND_IN_ROW = 53;
const STAND_IN_TALL = STAND_IN_SEARCH + STAND_IN_GAP + STAND_IN.length * STAND_IN_ROW;
const NOTE_DOWN = 195;

const PICKER_NOTE = {
  one: 'Drawn by Android 16 and earlier where access to contacts is refused. Soirely draws none of it. One person at a time, with no permission to ask for. Soirely sees only the person picked.',
  many: 'Drawn by iOS, and by Android 17 and later. Soirely draws none of it. Many people at once, with no permission to ask for. Soirely sees only the people picked.',
} as const;

/** A grey place-holder for what iOS and Android draw themselves. Its words are the board's and are not Soirely's, so they stay in English. */
export function PickerStandIn({
  gives,
  onCancel,
  onDone,
}: {
  gives: 'one' | 'many';
  onCancel: () => void;
  onDone: () => void;
}) {
  const phone = useShellLayout() === 'phone';
  const heading = useArrival(false);
  const stacked = useStacked();
  const { bottom } = useSafeAreaInsets();
  const note = (
    <View
      style={[styles.standInNote, stacked ? styles.standInNoteAbove : styles.standInNoteOver]}
      accessible
      testID="demo.addingGuests.picker.note"
    >
      <Words size={17} weight="bold">
        The phone’s own picker
      </Words>
      <Words size={15} line={1.45} ink={tokens.colorInkSecondary}>
        {PICKER_NOTE[gives]}
      </Words>
    </View>
  );

  return (
    <View style={[StyleSheet.absoluteFill, styles.scrim, !phone && styles.centred]}>
      <View
        style={[styles.standIn, phone ? styles.standInPhone : styles.standInPad]}
        accessibilityViewIsModal
        onAccessibilityEscape={onCancel}
        testID="demo.addingGuests.picker"
      >
        <View style={styles.standInBar}>
          <StandInButton
            label="Cancel"
            onPress={onCancel}
            testID="demo.addingGuests.picker.cancel"
          />
          <Words
            ref={heading}
            size={17}
            weight="bold"
            ink={tokens.colorInkSecondary}
            accessible
            accessibilityRole="header"
          >
            Contacts
          </Words>
          <StandInButton
            label="Done"
            bold
            onPress={onDone}
            testID="demo.addingGuests.picker.done"
          />
        </View>
        <ScrollView
          style={styles.standInBody}
          contentContainerStyle={{ minHeight: STAND_IN_TALL, paddingBottom: phone ? bottom : 0 }}
          persistentScrollbar={stacked}
          testID="demo.addingGuests.picker.body"
        >
          <View style={styles.standInSearch} />
          {stacked && note}
          {STAND_IN.map(([on, width], at) => (
            <View key={at} style={styles.standInRow}>
              {(gives === 'one' ? at === 0 : on) ? (
                <View
                  style={[styles.standInDot, styles.standInDotOn]}
                  testID="demo.addingGuests.picker.picked"
                />
              ) : (
                <View style={styles.standInDot} />
              )}
              <View style={[styles.standInName, { width }]} />
            </View>
          ))}
          {!stacked && note}
        </ScrollView>
      </View>
    </View>
  );
}

function StandInButton({
  label,
  bold = false,
  onPress,
  testID,
}: {
  label: string;
  bold?: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.standInButton, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <Words size={17} weight={bold ? 'semibold' : 'regular'} ink={tokens.colorInkSecondary}>
        {label}
      </Words>
    </Pressable>
  );
}

/** The tick is the sheet's own until Use this number: any other way out leaves the row as it was. */
export function NumberSheet({
  row,
  source,
  startsAt,
  onUse,
  onClose,
}: {
  row: Row;
  source: Source;
  startsAt: number | null;
  onUse: (at: number) => void;
  onClose: () => void;
}) {
  const { t } = useSpeech();
  const [ticked, setTicked] = useState(() => startsAt ?? offeredAt(row));

  return (
    <SmallSheet
      title={t('fromContacts.chooseNumber')}
      onClose={onClose}
      testID="demo.addingGuests.number"
    >
      <View style={styles.numbers}>
        <Words size={15} line={1.4} ink={tokens.colorInkSecondary} accessible style={styles.only}>
          {t('fromContacts.onlyChosen')}
        </Words>
        <Card style={[styles.list, styles.numberList]}>
          {row.numbers.map((one, at) => (
            <View key={one.number}>
              {at > 0 && <Hairline />}
              <Offered
                number={written(one.number)}
                label={numberLabel(t, source, one, at)}
                on={ticked === at}
                onPress={() => setTicked(at)}
                testID={`demo.addingGuests.number.${at + 1}`}
              />
            </View>
          ))}
        </Card>
        <WideButton
          label={t('fromContacts.useThisNumber')}
          kind={ticked == null ? 'off' : 'main'}
          onPress={() => ticked != null && onUse(ticked)}
          testID="demo.addingGuests.number.use"
        />
      </View>
    </SmallSheet>
  );
}

function Offered({
  number,
  label,
  on,
  onPress,
  testID,
}: {
  number: string;
  label: string;
  on: boolean;
  onPress: () => void;
  testID: string;
}) {
  const disc = useMarkSize(28);
  const mark = useMarkSize(16);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.offered, pressed && styles.pressed]}
      accessibilityRole="radio"
      accessibilityLabel={`${label}, ${number}`}
      accessibilityState={{ checked: on }}
      testID={testID}
    >
      <View style={[styles.disc, { width: disc, height: disc, borderRadius: disc / 2 }]}>
        <Mark name="device" size={mark} ink={tokens.colorInkSecondary} weight={2.2} />
      </View>
      <View style={styles.grow}>
        <Words size={17} weight={on ? 'semibold' : 'regular'} figures>
          {number}
        </Words>
        <Words size={15} ink={tokens.colorInkSecondary}>
          {label}
        </Words>
      </View>
      <RadioMark on={on} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  grow: { flex: 1, minWidth: 0 },
  scrim: { backgroundColor: tokens.scrimDialog },
  centred: { alignItems: 'center', justifyContent: 'center' },
  search: {
    minHeight: 48,
    paddingRight: 12,
    borderWidth: 1.5,
    borderRadius: 14,
  },
  searchMark: { position: 'absolute', left: 15, top: 0, bottom: 0, justifyContent: 'center' },
  picked: { gap: 1, paddingTop: 12, paddingBottom: 10, paddingHorizontal: 4 },
  list: { paddingHorizontal: 15 },
  person: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  refused: { paddingHorizontal: 4, paddingBottom: 10 },
  standIn: { overflow: 'hidden', backgroundColor: tokens.colorCard },
  standInPhone: { flex: 1, marginTop: 110, borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  standInPad: { width: 540, maxWidth: '92%', height: 743, maxHeight: '90%', borderRadius: 24 },
  standInBar: {
    minHeight: 55,
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 16,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  standInButton: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  standInBody: { flex: 1 },
  standInSearch: {
    height: STAND_IN_SEARCH,
    marginBottom: STAND_IN_GAP,
    marginHorizontal: 20,
    borderRadius: 10,
    backgroundColor: tokens.colorNeutralFill,
  },
  standInRow: {
    height: STAND_IN_ROW,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#E3E3EA',
  },
  standInDot: {
    width: 22,
    height: 22,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 11,
  },
  standInDotOn: { borderWidth: 0, backgroundColor: '#5B5B6B' },
  standInName: { height: 12, borderRadius: 6, backgroundColor: QUIET },
  standInNote: {
    gap: 4,
    paddingVertical: 18,
    paddingHorizontal: 18,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: tokens.colorFieldBorder,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
  },
  // Drawn over the rows but laid out after them: native leaves an absolute note out of what scrolls.
  standInNoteOver: { marginTop: NOTE_DOWN - STAND_IN_TALL, marginHorizontal: 28 },
  standInNoteAbove: { marginTop: 4, marginBottom: 12, marginHorizontal: 20 },
  numbers: { gap: 12, paddingTop: 4, paddingHorizontal: 20 },
  numberList: { paddingVertical: 4 },
  only: { paddingHorizontal: 4 },
  offered: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  disc: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorNeutralFill,
  },
});
