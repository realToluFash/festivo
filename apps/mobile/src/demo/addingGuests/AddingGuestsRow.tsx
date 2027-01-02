import { MOST_COMPANIONS, savedAs, stepPlaces } from '@soirely/domain';
import { type RefObject, memo, useEffect, useRef } from 'react';
import {
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Helper } from '../coverEditor/CoverEditorKit.tsx';
import {
  PillWords,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { WholeLine } from '../WholeLine.tsx';
import { NextButton } from './AddingGuestsColumn.tsx';
import {
  Box,
  Card,
  Checkbox,
  Labelled,
  LinkButton,
  NumberFields,
  QUIET,
  Round,
  StatePill,
  WideButton,
} from './AddingGuestsParts.tsx';
import {
  type Judged,
  type Match,
  type RemoveSaid,
  type Row,
  type RowEnd,
  offeredAt,
} from './addingGuestsRules.ts';
import type { Source } from './addingGuestsStates.ts';
import {
  entryOf,
  noticeOf,
  numberLine,
  placeOf,
  problemLines,
  removeWords,
  story,
} from './addingGuestsWords.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';

interface FieldRefs {
  input: RefObject<TextInputInstance | null>;
  /** The field with its label and its reason. */
  block: RefObject<ViewInstance | null>;
  /** The number under its country's code. */
  row?: RefObject<ViewInstance | null>;
}

export interface RowHandle {
  card: RefObject<ViewInstance | null>;
  heading: RefObject<TextHandle | null>;
  /** The first field that holds the row up. */
  field: () => FieldRefs | null;
}

export interface RowActions {
  onRow: (key: string, next: Partial<Omit<Row, 'key'>>) => void;
  onRemove: (key: string) => void;
  onNumbers: (key: string) => void;
  onNext: (key: string) => void;
  onSkip: () => void;
  register: (key: string, handle: RowHandle | null) => void;
  onAt: (key: string, y: number) => void;
}

interface RowProps {
  one: Judged;
  count: number;
  source: Source;
  removal: RemoveSaid;
  /** Frozen under an unconfirmed save: nothing in it can be pressed. */
  frozen: boolean;
  /** The review is one column: the row's fields say whose they are. */
  column: boolean;
  end: RowEnd;
  actions: RowActions;
}

function sameMatch(a: Match | null, b: Match | null): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** Typing in one of 250 rows draws that row again, and not the other 249. */
export const ReviewRow = memo(
  function ReviewRow(props: RowProps) {
    const { one, actions } = props;
    const { row, match, fix } = one;
    const card = useRef<ViewInstance>(null);
    const heading = useRef<TextHandle>(null);
    const name = useFieldRefs();
    const number = { ...useFieldRefs(), row: useRef<ViewInstance>(null) };
    const email = useFieldRefs();
    const fields = useRef({ name, number, email });
    const problems = useRef(one.problems);
    const { register, onAt } = actions;
    const shut = !props.frozen && !row.open && match == null && !fix;

    useEffect(() => {
      problems.current = one.problems;
    }, [one.problems]);

    useEffect(() => {
      const { name, number, email } = fields.current;
      register(row.key, {
        card,
        heading,
        field: () =>
          problems.current.name != null
            ? name
            : problems.current.number
              ? number
              : problems.current.email
                ? email
                : null,
      });

      return () => register(row.key, null);
    }, [register, row.key]);

    return (
      <View
        ref={card}
        onLayout={(event) => onAt(row.key, event.nativeEvent.layout.y)}
        testID={`demo.addingGuests.row.${one.place}`}
      >
        <Card wrong={fix}>
          {props.frozen ? (
            <FrozenRow {...props} />
          ) : shut ? (
            <ShutRow {...props} heading={heading} />
          ) : (
            <OpenRow {...props} heading={heading} fields={{ name, number, email }} />
          )}
        </Card>
      </View>
    );
  },
  (a, b) =>
    a.one.row === b.one.row &&
    a.one.place === b.one.place &&
    a.one.included === b.one.included &&
    a.count === b.count &&
    a.source === b.source &&
    a.frozen === b.frozen &&
    a.column === b.column &&
    a.end === b.end &&
    a.actions === b.actions &&
    a.removal.kind === b.removal.kind &&
    sameMatch(a.one.match, b.one.match),
);

function useFieldRefs() {
  return { input: useRef<TextInputInstance>(null), block: useRef<ViewInstance>(null) };
}

function contactOf(row: Row): string[] {
  const number = savedAs(row) ?? row.number.trim();

  return [number, row.email.trim()].filter((part) => part !== '');
}

function useNumberLine(row: Row, source: Source): string | null {
  const { t } = useSpeech();
  const at = offeredAt(row);

  return at == null ? null : numberLine(t, source, row, at);
}

const OWN_LINES_ABOVE = 1.15;

function breaksAfterAt(part: string): string {
  return part.replace('@', '@\u200b');
}

function Contact({ row, source }: { row: Row; source: Source }) {
  const parts = contactOf(row);
  const ownLines = useTextScale() > OWN_LINES_ABOVE;
  const line = useNumberLine(row, source);

  return (
    <>
      <Words size={17} weight="semibold">
        {row.name}
      </Words>
      <View style={ownLines ? undefined : styles.reached}>
        {parts.map((part, at) => (
          <Words key={part} size={15} ink={tokens.colorInkSecondary} figures style={styles.under}>
            {ownLines ? breaksAfterAt(part) : at < parts.length - 1 ? `${part} ·` : part}
          </Words>
        ))}
      </View>
      {line != null && (
        <Words size={13} ink={tokens.colorInkSecondary} style={styles.line}>
          {line}
        </Words>
      )}
    </>
  );
}

function useSaid({ one, count, source }: RowProps): string {
  const { t } = useSpeech();
  const { row, place } = one;
  const line = useNumberLine(row, source);

  return [
    t('fromContacts.rowSays', { name: row.name, index: place, count }).replace(/\.$/u, ''),
    ...contactOf(row),
    line,
    row.places > 0 ? t('fromContacts.placesNow', { count: row.places }) : null,
  ]
    .filter((part) => part != null)
    .join('. ');
}

function PlacesPill({ places, under = false }: { places: number; under?: boolean }) {
  return (
    <View
      style={[styles.placesPill, under && styles.placesUnder]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <PillWords size={13} line={1.2} weight="bold" figures>
        {`+${places}`}
      </PillWords>
    </View>
  );
}

function ShutRow({ heading, ...props }: RowProps & { heading: RefObject<TextHandle | null> }) {
  const { one, source, actions } = props;
  const { row } = one;
  const said = useSaid(props);
  const chevron = useMarkSize(18);
  const stacked = useStacked();

  return (
    <Pressable
      ref={heading}
      onPress={() => actions.onRow(row.key, { open: true })}
      style={({ pressed }) => [styles.shut, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={said}
      accessibilityState={{ expanded: false }}
      testID={`demo.addingGuests.row.${one.place}.open`}
    >
      <View style={styles.grow}>
        <Contact row={row} source={source} />
        {stacked && row.places > 0 && <PlacesPill places={row.places} under />}
      </View>
      {!stacked && row.places > 0 && <PlacesPill places={row.places} />}
      <Glyph name="down" size={chevron} ink={tokens.colorInkTertiary} weight={2.2} />
    </Pressable>
  );
}

function Heading({
  one,
  count,
  frozen,
  heading,
}: RowProps & { heading?: RefObject<TextHandle | null> }) {
  const { t, countryName } = useSpeech();
  const { row, match, fix, place } = one;
  const lines = problemLines(t, one.problems, countryName, row.country);
  const whole = useStacked() || frozen;
  const pill = match == null ? null : match.kind === 'list' ? story(t, 'onList') : story(t, 'same');
  const said = [
    t('fromContacts.rowSays', { name: row.name.trim(), index: place, count }),
    fix
      ? t('fromContacts.rowToFix', {
          problems: [lines.name, lines.number, lines.email]
            .filter((line) => line != null)
            .join(' '),
        })
      : null,
    pill,
  ].filter((part) => part != null);

  return (
    <View style={[styles.headingWords, whole && styles.headingWhole]}>
      <Words
        ref={heading ?? null}
        size={13}
        weight="semibold"
        ink={tokens.colorInkSecondary}
        figures
        accessible
        accessibilityRole="header"
        accessibilityLabel={said.join(' ').replace(/^[,،\s]+/u, '')}
      >
        {t('fromContacts.ofPicked', { index: place, count })}
      </Words>
      {fix && <StatePill jewel="ruby" words={t('fromContacts.toFix')} />}
      {pill != null && <StatePill jewel="topaz" words={pill} />}
    </View>
  );
}

function OnTheList({ match }: { match: Match }) {
  const { t } = useSpeech();
  if (match.kind !== 'list') return null;

  return (
    <View style={styles.entries}>
      {match.entries.map((entry, at) => {
        const { name, line } = entryOf(t, entry);

        return (
          <View key={at} accessible accessibilityLabel={name == null ? line : `${name}. ${line}`}>
            {name != null && (
              <Words size={13} line={1.38} weight="semibold">
                {name}
              </Words>
            )}
            <Words size={13} line={1.38} ink={tokens.colorInkSecondary}>
              {line}
            </Words>
          </View>
        );
      })}
    </View>
  );
}

function Include({ one, frozen, actions }: RowProps) {
  const { t } = useSpeech();
  const { row } = one;

  return (
    <Checkbox
      on={row.anyway}
      label={story(t, 'include')}
      spoken={story(t, 'includeSaid', { name: row.name.trim() })}
      locked={frozen}
      onPress={() => actions.onRow(row.key, { anyway: !row.anyway })}
      testID={`demo.addingGuests.row.${one.place}.include`}
    />
  );
}

/** While a save is unconfirmed the rows are shown as they were sent, with nothing to press. */
function FrozenRow(props: RowProps) {
  const { one, source } = props;
  const { row, match } = one;
  const said = useSaid(props);
  const stacked = useStacked();
  const pilled = match == null && row.places > 0;

  return (
    <View style={match == null ? styles.shut : styles.frozenMatch}>
      {match != null && (
        <View style={styles.frozenHeading}>
          <Heading {...props} />
        </View>
      )}
      <View style={match == null && styles.grow} accessible accessibilityLabel={said}>
        <Contact row={row} source={source} />
        {stacked && pilled && <PlacesPill places={row.places} under />}
      </View>
      {!stacked && pilled && <PlacesPill places={row.places} />}
      {match != null && (
        <View style={styles.frozenEntries}>
          <OnTheList match={match} />
          <Include {...props} />
        </View>
      )}
    </View>
  );
}

function OpenRow(
  props: RowProps & {
    heading: RefObject<TextHandle | null>;
    fields: Record<'name' | 'number' | 'email', FieldRefs>;
  },
) {
  const { one, source, removal, actions, heading, fields, column, end } = props;
  const { row, match, fix, included, place } = one;
  const { t, countryName } = useSpeech();
  const chevron = useMarkSize(18);
  const id = `demo.addingGuests.row.${place}`;
  const saved = savedAs(row);
  const line = useNumberLine(row, source);
  const lines = problemLines(t, included ? one.problems : NO_PROBLEMS, countryName, row.country);
  const several = row.numbers.length > 1;
  const stacked = useStacked();
  const placesNow = t('fromContacts.placesNow', { count: row.places });
  const named = row.name.trim() === '' ? t('account.fullName') : row.name.trim();
  useReadOut(placesNow, { quietAtMount: true, interrupts: true });
  const change = (next: Partial<Omit<Row, 'key'>>) => actions.onRow(row.key, next);
  const whose = column ? placeOf(t, row.name, place, props.count) : null;
  const shown = whose == null ? {} : { place: whose.shown };
  const said = (label: string) => whose?.said(label) ?? label;

  return (
    <View style={styles.open}>
      <View style={[styles.heading, stacked && styles.headingWraps]}>
        <Heading {...props} heading={heading} />
        <View style={styles.headingEnd}>
          <LinkButton
            label={t('guestList.remove')}
            spoken={removeWords(t, removal)}
            onPress={() => actions.onRemove(row.key)}
            testID={`${id}.remove`}
          />
          {match == null && !fix && (
            <Pressable
              onPress={() => change({ open: false })}
              hitSlop={{ top: 0, bottom: 0, left: 8, right: 12 }}
              style={({ pressed }) => [styles.shutBy, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={t('fromContacts.rowSays', {
                name: row.name.trim(),
                index: place,
                count: props.count,
              })}
              accessibilityState={{ expanded: true }}
              testID={`${id}.close`}
            >
              <Glyph name="up" size={chevron} ink={tokens.colorInkTertiary} weight={2.2} />
            </Pressable>
          )}
        </View>
      </View>
      {match != null && (
        <View style={styles.match}>
          <Words size={15} line={1.4} accessible>
            {noticeOf(t, match, row.anyway)}
          </Words>
          <OnTheList match={match} />
          <Include {...props} />
        </View>
      )}
      <View style={styles.fields}>
        <Labelled
          label={t('account.fullName')}
          {...shown}
          blockRef={fields.name.block}
          required
          error={lines.name}
          typed={row.name}
        >
          <Box
            label={said(t('account.fullName'))}
            required
            value={row.name}
            onChangeText={(name) => change({ name })}
            autoCapitalize="words"
            autoCorrect={false}
            isName
            error={lines.name}
            fieldRef={fields.name.input}
            testID={`${id}.name`}
          />
        </Labelled>
        <View>
          <Labelled
            label={t('guestList.mobileNumber')}
            {...shown}
            blockRef={fields.number.block}
            error={lines.number}
            typed={row.number}
            help={saved == null ? null : t('fromContacts.savedAs', { number: saved })}
          >
            <NumberFields
              label={said(t('guestList.mobileNumber'))}
              country={row.country}
              number={row.number}
              error={lines.number}
              fieldRef={fields.number.input}
              {...(fields.number.row == null ? {} : { rowRef: fields.number.row })}
              onCountry={(country) => change({ country })}
              onNumber={(number) => change({ number })}
              testID={id}
            />
          </Labelled>
          {line != null && (
            <View style={styles.numberLine}>
              <Helper>{line}</Helper>
            </View>
          )}
          {lines.number != null && (
            <LinkButton
              label={t('fromContacts.clearNumber')}
              onPress={() => change({ number: '' })}
              style={styles.clear}
              testID={`${id}.clearNumber`}
            />
          )}
          {several && (
            <LinkButton
              label={t('fromContacts.chooseAnother')}
              onPress={() => actions.onNumbers(row.key)}
              style={[styles.choose, line == null && styles.chooseAlone]}
              testID={`${id}.numbers`}
            />
          )}
        </View>
        <View>
          <Labelled
            label={t('guestList.emailAddress')}
            {...shown}
            blockRef={fields.email.block}
            error={lines.email}
            typed={row.email}
          >
            <Box
              label={said(t('guestList.emailAddress'))}
              value={row.email}
              onChangeText={(email) => change({ email })}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              error={lines.email}
              fieldRef={fields.email.input}
              testID={`${id}.email`}
            />
          </Labelled>
          {lines.email != null && (
            <LinkButton
              label={t('fromContacts.clearEmail')}
              onPress={() => change({ email: '' })}
              style={styles.clear}
              testID={`${id}.clearEmail`}
            />
          )}
        </View>
        <View style={styles.places}>
          {stacked ? (
            <WholeLine size={15} weight="semibold" style={styles.placesLine}>
              {t('fromContacts.places')}
            </WholeLine>
          ) : (
            <Words size={15} weight="semibold" style={styles.placesWords}>
              {t('fromContacts.places')}
            </Words>
          )}
          <View style={styles.stepper}>
            <Round
              glyph="minus"
              label={t('fromContacts.fewer', { name: named })}
              off={row.places === 0}
              onPress={() => change({ places: stepPlaces(row.places, -1) })}
              testID={`${id}.fewer`}
            />
            <View style={styles.placesNow} accessible accessibilityLabel={placesNow}>
              <Words size={17} weight="bold" figures>
                {String(row.places)}
              </Words>
            </View>
            <Round
              glyph="plus"
              label={t('fromContacts.more', { name: named })}
              off={row.places >= MOST_COMPANIONS}
              onPress={() => change({ places: stepPlaces(row.places, 1) })}
              testID={`${id}.more`}
            />
          </View>
        </View>
        {end === 'next' && (
          <NextButton onPress={() => actions.onNext(row.key)} testID={`${id}.next`} />
        )}
        {end === 'skip' && (
          <WideButton
            label={story(t, 'skip')}
            kind="tint"
            style={styles.skip}
            onPress={actions.onSkip}
            testID={`${id}.skip`}
          />
        )}
      </View>
    </View>
  );
}

const NO_PROBLEMS = { name: null, number: false, email: false } as const;

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  grow: { flex: 1, minWidth: 0 },
  shut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 15,
  },
  reached: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 4 },
  under: { marginTop: 1 },
  line: { marginTop: 3 },
  placesPill: {
    minHeight: 24,
    justifyContent: 'center',
    paddingHorizontal: 9,
    borderWidth: 1,
    borderColor: QUIET,
    borderRadius: 12,
  },
  placesUnder: { alignSelf: 'flex-start', marginTop: 6 },
  open: { paddingHorizontal: 15, paddingTop: 2, paddingBottom: 15 },
  heading: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  headingWraps: { flexWrap: 'wrap', rowGap: 0 },
  headingEnd: { flexDirection: 'row', alignItems: 'center', gap: 12, marginLeft: 'auto' },
  headingWords: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 4,
  },
  // Yoga takes an only child that grows and shrinks as 0 wide, and then nothing wraps. In a frozen row's column it would be 0 tall.
  headingWhole: { flexBasis: 'auto', flexShrink: 0, maxWidth: '100%' },
  shutBy: { minHeight: 44, justifyContent: 'center', marginLeft: 10 },
  match: { gap: 4, paddingBottom: 6 },
  entries: { gap: 4 },
  fields: { gap: 20, paddingTop: 8 },
  numberLine: { marginTop: 11 },
  clear: { marginTop: 4, marginBottom: -12 },
  choose: { marginBottom: -8 },
  chooseAlone: { marginTop: 11 },
  places: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 8,
    rowGap: 8,
  },
  placesWords: { flexShrink: 1 },
  placesLine: { width: '100%' },
  skip: { paddingHorizontal: 12 },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  placesNow: { minWidth: 44, alignItems: 'center' },
  frozenMatch: { paddingHorizontal: 15, paddingTop: 11, paddingBottom: 6, gap: 4 },
  frozenHeading: { paddingBottom: 5 },
  frozenEntries: { gap: 2, paddingTop: 3 },
});
