import { formatEventDate, formatWallClock, formatWallDay } from '@soirely/domain';
import type { TFunction } from 'i18next';
import type { ReactNode, Ref } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { Field, TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { useFocusOnAnswer } from '../../components/Screen.tsx';
import { TurningMark } from '../../components/Summary.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { useMarkSide } from '../../components/markSide.ts';
import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { PROPOSED } from '../pagePattern/pagePatternTokens.ts';
import type { Recorded, TimeProblem, TimesDraft } from '../shiftClock/clock.ts';
import { type HoursRow, recordedOf } from '../shiftClock/staffHoursModel.ts';
import { type Recovery, actionsOf, wallOf } from './recoveryRules.ts';
import { ClockTile, SheetButton, SheetCard, SheetNotice } from './RecoveryControls.tsx';
import type { RecoveryWords } from './recoveryWords.ts';

export interface Said {
  t: TFunction;
  locale: string;
  words: RecoveryWords;
}

function momentWords(at: number, locale: string): string {
  const { date, time } = wallOf(at);

  return `${formatWallDay(date, locale)}, ${formatWallClock(time, locale)}`;
}

export function shiftWords(one: HoursRow, { t, locale }: Said): string {
  const start = wallOf(one.start);
  const end = wallOf(one.end);

  return t('staffHours.correctSub', {
    job: one.job,
    range: t('staffHours.range', {
      start: momentWords(one.start, locale),
      end:
        start.date === end.date ? formatWallClock(end.time, locale) : momentWords(one.end, locale),
    }),
  });
}

/** What was recorded, before any correction. */
export function hintsOf(
  one: HoursRow,
  stillOn: boolean,
  { t, locale }: Said,
): { in: string; out: string } {
  const was = recordedOf(one);
  const at = (minutes: number) => formatWallClock(wallOf(minutes).time, locale);

  return {
    in:
      was.clockIn == null
        ? t('staffHours.notRecorded')
        : t('staffHours.recorded', { time: at(was.clockIn) }),
    out:
      was.clockOut != null
        ? t('staffHours.recorded', { time: at(was.clockOut) })
        : stillOn
          ? t('staffHours.notRecorded')
          : t('staffHours.notRecordedOut', { end: at(one.end) }),
  };
}

/** Where the original stands and, apart from it, that the shift has changed; then the one action, which keeps its place as its words change. */
export function RecoveryStatus({
  recovery,
  answered,
  takesFocus,
  firstRef,
  secondRef,
  said,
  onCheck,
  onLatest,
}: {
  recovery: Recovery;
  /** Counts the answers, so an unchanged outcome is said again and a settled one is said once. */
  answered: number;
  /** The last answer took away the action under screen reader focus, so the result has it now. */
  takesFocus: boolean;
  firstRef: Ref<ViewInstance>;
  secondRef: Ref<ViewInstance>;
  said: Said;
  onCheck: () => void;
  onLatest: () => void;
}) {
  const { t, words } = said;
  const actions = actionsOf(recovery);
  const press = { check: onCheck, latest: onLatest };
  const label = { check: words.check, latest: t('eventEdit.showLatest') };
  const busy = { check: recovery.check === 'checking', latest: recovery.latest === 'loading' };
  const [first, second] = actions;
  const lostAccess = recovery.access !== 'allowed';

  return (
    <View style={styles.status} testID="recovery.status">
      {lostAccess ? (
        <SheetNotice
          key={recovery.access}
          look="denied"
          words={t(
            recovery.access === 'staffLost' ? 'staffHours.readOnly' : 'eventsScreen.notFound',
          )}
          takesFocus={takesFocus}
          answer={answered}
        />
      ) : (
        <Original
          key={recovery.original}
          recovery={recovery}
          answered={answered}
          takesFocus={takesFocus}
          words={words}
        />
      )}
      {recovery.original === 'unknown' && !lostAccess && (
        <StatusLine
          turning={recovery.check === 'checking'}
          words={
            recovery.check === 'checking'
              ? words.checking
              : recovery.check === 'unavailable'
                ? words.unavailable
                : null
          }
          testID="recovery.checkLine"
        />
      )}
      {recovery.shiftChanged && !lostAccess && (
        <>
          <SheetNotice look="attention" words={words.changed} />
          <StatusLine
            turning={recovery.latest === 'loading'}
            words={
              recovery.latest === 'loading'
                ? t('staffHours.loading')
                : recovery.latest === 'failed'
                  ? words.loadFailed
                  : null
            }
            testID="recovery.latestLine"
          />
        </>
      )}
      {first != null && (
        <SheetButton
          ref={firstRef}
          label={label[first]}
          busy={busy[first]}
          onPress={press[first]}
          testID="recovery.action"
        />
      )}
      {second != null && (
        <SheetButton
          second
          ref={secondRef}
          label={label[second]}
          off={busy[second]}
          onPress={press[second]}
          testID="recovery.second"
        />
      )}
    </View>
  );
}

function Original({
  recovery,
  answered,
  takesFocus,
  words,
}: {
  recovery: Recovery;
  answered: number;
  takesFocus: boolean;
  words: RecoveryWords;
}) {
  const { original } = recovery;
  const look = {
    unknown: { look: 'attention', words: words.unconfirmed },
    saved: { look: 'done', words: words.saved },
    refused: { look: 'broken', words: words.refused },
  } as const;

  return <SheetNotice {...look[original]} interrupts takesFocus={takesFocus} answer={answered} />;
}

function StatusLine({
  turning,
  words,
  testID,
}: {
  turning: boolean;
  words: string | null;
  testID: string;
}) {
  const side = useMarkSide(18, 2).width;
  const above = useAccessibilitySizes();
  useReadOut(words);
  if (words == null) return null;

  return (
    <View
      style={[styles.line, above && styles.lineBelow]}
      accessible
      accessibilityLabel={words}
      testID={testID}
    >
      {turning ? (
        <TurningMark side={side} />
      ) : (
        <Glyph name="alert" size={side} ink={tokens.colorAttentionText} weight={2.2} />
      )}
      <View style={above ? styles.words : styles.shrink}>
        <Text wholeLines size={tokens.typeBodyPhone.size} weight="medium">
          {words}
        </Text>
      </View>
    </View>
  );
}

function CardHeading({
  text,
  tile = false,
  ref,
}: {
  text: string;
  tile?: boolean;
  ref?: Ref<TextHandle>;
}) {
  return (
    <View style={tile ? styles.head : styles.headAlone}>
      {tile && <ClockTile />}
      <Text
        ref={ref}
        size={PROPOSED.typeCardHeading.size}
        weight={PROPOSED.typeCardHeading.weight}
        wholeLines={PROPOSED.typeCardHeading.lineHeight}
        accessibilityRole="header"
      >
        {text}
      </Text>
    </View>
  );
}

/** Two times to read. Headed only where the other set is on screen too. */
export function TimesCard({
  heading,
  times,
  hints,
  shownBy,
  said,
  testID,
}: {
  heading?: string | undefined;
  times: Recorded;
  hints?: { in: string; out: string } | undefined;
  /** The load that brought this card: its heading takes the focus Show the latest had. */
  shownBy?: number | undefined;
  said: Said;
  testID: string;
}) {
  const { t, locale } = said;
  const { shown, read } = useFocusOnAnswer<TextHandle>(shownBy);
  const large = useAccessibilitySizes();
  const rows = [
    { label: t('staffHours.clockIn'), at: times.clockIn, hint: hints?.in },
    { label: t('staffHours.clockOut'), at: times.clockOut, hint: hints?.out },
  ];

  return (
    <SheetCard ref={shown} reads={heading == null} testID={testID}>
      {heading != null && <CardHeading ref={read} text={heading} tile />}
      {rows.map(({ label, at, hint }, index) => {
        const value = at == null ? t('staffHours.notRecorded') : momentWords(at, locale);
        const under = hint === value ? null : hint;

        return (
          <View key={label}>
            {index > 0 && <View style={styles.rule} />}
            <View
              style={styles.row}
              accessible
              accessibilityLabel={[label, value, under].filter((part) => part != null).join(', ')}
            >
              <View style={styles.pairOfWords}>
                <Text
                  size={PROPOSED.typeControl.size}
                  wholeLines={PROPOSED.typeControl.lineHeight}
                  style={styles.rowLabel}
                >
                  {label}
                </Text>
                <Text
                  size={PROPOSED.typeControl.size}
                  weight="semibold"
                  wholeLines={PROPOSED.typeControl.lineHeight}
                  style={large ? styles.figures : [styles.figures, styles.rowValue]}
                >
                  {value}
                </Text>
              </View>
              {under != null && <Hint words={under} />}
            </View>
          </View>
        );
      })}
    </SheetCard>
  );
}

function Hint({ words }: { words: string }) {
  return (
    <Text size={tokens.typeSmall.size} muted wholeLines={1.4} style={styles.figures}>
      {words}
    </Text>
  );
}

const PROBLEM_KEYS: Record<Exclude<TimeProblem, null>, string> = {
  inBlank: 'staffHours.inBlank',
  outBlank: 'staffHours.outBlank',
  order: 'staffHours.order',
  long: 'staffHours.long',
};

/** The two times to edit: a section card each, the recorded value under its name. */
export function TimesFields({
  heading,
  draft,
  hints,
  problem,
  attempt,
  submitting,
  shownBy,
  said,
  onDraft,
  onPickDate,
}: {
  heading?: string | undefined;
  draft: TimesDraft;
  hints: { in: string; out: string };
  problem: { field: 'in' | 'out'; problem: TimeProblem } | null;
  attempt: number;
  submitting: boolean;
  shownBy?: number | undefined;
  said: Said;
  onDraft: (draft: TimesDraft) => void;
  onPickDate: (side: 'in' | 'out') => void;
}) {
  const { t, locale } = said;
  const { shown, read } = useFocusOnAnswer<TextHandle>(shownBy);
  const lineOf = (side: 'in' | 'out') =>
    problem?.field === side && problem.problem != null ? t(PROBLEM_KEYS[problem.problem]) : null;
  const long = problem?.problem === 'long';
  const side = (key: 'in' | 'out'): ReactNode => {
    const name = t(key === 'in' ? 'staffHours.clockIn' : 'staffHours.clockOut');
    const line = lineOf(key);

    return (
      <TimeCard
        name={name}
        hint={hints[key]}
        date={key === 'in' ? draft.inDate : draft.outDate}
        time={key === 'in' ? draft.inTime : draft.outTime}
        dateLine={long ? line : null}
        timeLine={long ? null : line}
        attempt={attempt}
        submitting={submitting}
        said={{ ...said, locale }}
        onDate={() => onPickDate(key)}
        onTime={(time) => onDraft({ ...draft, [key === 'in' ? 'inTime' : 'outTime']: time })}
        testID={`recovery.${key}`}
      />
    );
  };

  return (
    <View ref={shown} style={styles.fields} testID="recovery.fields">
      {heading != null && <CardHeading ref={read} text={heading} />}
      {side('in')}
      {side('out')}
    </View>
  );
}

function DateBox({
  label,
  words,
  line,
  submitting,
  onPress,
  testID,
}: {
  label: string;
  words: string;
  /** Read after the box while it is wrong: the line under it. */
  line: string | null;
  submitting: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.dateBox,
        line != null && styles.dateWrong,
        pressed && styles.pressed,
      ]}
      onPress={submitting ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: submitting }}
      accessibilityLabel={`${label}, ${words}`}
      {...(line == null ? {} : { accessibilityHint: line })}
      testID={testID}
    >
      <Text size={PROPOSED.typeControl.size} accessible={false} style={styles.figures}>
        {words}
      </Text>
      <Glyph name="calendar" size={useMarkSide(18, 2).width} ink={tokens.colorInkSecondary} />
    </Pressable>
  );
}

function TimeCard({
  name,
  hint,
  date,
  time,
  dateLine,
  timeLine,
  attempt,
  submitting,
  said: { t, locale },
  onDate,
  onTime,
  testID,
}: {
  name: string;
  hint: string;
  date: string;
  time: string;
  dateLine: string | null;
  timeLine: string | null;
  attempt: number;
  submitting: boolean;
  said: Said;
  onDate: () => void;
  onTime: (time: string) => void;
  testID: string;
}) {
  const stacked = useAccessibilitySizes();

  return (
    <SheetCard testID={testID}>
      <CardHeading text={name} tile />
      <Hint words={hint} />
      <View style={stacked ? styles.stacked : styles.pair}>
        <View style={stacked ? undefined : styles.half}>
          <Field label={t('staffHours.date')} error={dateLine} errorAttempt={attempt}>
            <DateBox
              label={t('staffHours.dateLabel', { field: name })}
              words={
                date === ''
                  ? t('eventForm.notChosen')
                  : formatEventDate(`${date}T12:00:00Z`, 'UTC', locale)
              }
              line={dateLine}
              submitting={submitting}
              onPress={onDate}
              testID={`${testID}.date`}
            />
          </Field>
        </View>
        <View style={stacked ? undefined : styles.time}>
          <Field
            label={t('staffHours.time')}
            help={t('staffHours.timeHelp')}
            error={timeLine}
            errorAttempt={attempt}
          >
            <TextField
              value={time}
              onChangeText={onTime}
              submitting={submitting}
              wrong={timeLine != null}
              keyboardType="numbers-and-punctuation"
              autoCorrect={false}
              accessibilityLabel={t('staffHours.time')}
              style={styles.timeBox}
              testID={`${testID}.time`}
            />
          </Field>
        </View>
      </View>
    </SheetCard>
  );
}

const styles = StyleSheet.create({
  status: { gap: tokens.spaceXl },
  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    marginTop: -tokens.spaceXxs,
    paddingHorizontal: tokens.spaceXxs,
  },
  lineBelow: { flexDirection: 'column' },
  shrink: { flex: 1, minWidth: 0 },
  words: { alignSelf: 'stretch' },
  figures: { fontVariant: ['tabular-nums'] },
  fields: { gap: tokens.spaceXl },
  head: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    marginBottom: tokens.spaceXs,
  },
  headAlone: { paddingHorizontal: tokens.spaceXxs },
  rule: { height: 1, backgroundColor: tokens.colorNeutralFill },
  row: { minHeight: 48, gap: tokens.spaceHair, paddingVertical: tokens.spaceLg },
  pairOfWords: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: tokens.spaceLg,
    rowGap: tokens.spaceHair,
  },
  rowLabel: { flexGrow: 1 },
  rowValue: { marginLeft: 'auto', textAlign: 'right' },
  pair: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
    paddingBottom: tokens.spaceLg,
  },
  stacked: { gap: tokens.spaceLg, paddingTop: tokens.spaceSm, paddingBottom: tokens.spaceLg },
  half: { flex: 1, minWidth: 0 },
  time: { width: 120 },
  timeBox: { minHeight: 48, fontSize: PROPOSED.typeControl.size },
  dateBox: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceXs,
    paddingLeft: tokens.spaceLg,
    paddingRight: tokens.spaceMd,
    borderWidth: 1,
    borderRadius: tokens.radiusField,
    borderColor: tokens.colorFieldBorder,
    backgroundColor: tokens.colorCard,
  },
  dateWrong: { borderColor: tokens.colorBroken },
  pressed: { opacity: tokens.opacityPressed },
});
