import { formatWallClock, formatWallDay } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { type ReactNode, type Ref, useRef } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { PrimaryButton, SecondaryButton } from '../../components/Buttons.tsx';
import { Field, TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { MomentBox } from '../../components/MomentPick.tsx';
import { Notice } from '../../components/Notice.tsx';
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
import { type Recovery, actionsOf, recordedFrom, wallOf } from './recoveryRules.ts';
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
        <Notice
          key={recovery.access}
          tone="attention"
          mark="!"
          body={t(
            recovery.access === 'staffLost' ? 'staffHours.readOnly' : 'eventsScreen.notFound',
          )}
          announce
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
          <Notice tone="attention" mark="!" body={words.changed} announce />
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
        <PrimaryButton
          ref={firstRef}
          label={label[first]}
          busy={busy[first]}
          onPress={press[first]}
          testID="recovery.action"
        />
      )}
      {second != null && (
        <SecondaryButton
          ref={secondRef}
          label={label[second]}
          off={busy[second]}
          stacked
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
    unknown: { tone: 'attention', mark: '!', body: words.unconfirmed },
    saved: { tone: 'done', mark: tokens.marks.done.glyph, body: words.saved },
    refused: { tone: 'broken', mark: tokens.marks.broken.glyph, body: words.refused },
  } as const;

  return (
    <Notice {...look[original]} announce interrupts takesFocus={takesFocus} answer={answered} />
  );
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

function CardHeading({ text, ref }: { text: string; ref?: Ref<TextHandle> }) {
  return (
    <Text
      ref={ref}
      size={PROPOSED.typeCardHeading.size}
      weight={PROPOSED.typeCardHeading.weight}
      wholeLines={PROPOSED.typeCardHeading.lineHeight}
      accessibilityRole="header"
    >
      {text}
    </Text>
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
  const rows = [
    { label: t('staffHours.clockIn'), at: times.clockIn, hint: hints?.in },
    { label: t('staffHours.clockOut'), at: times.clockOut, hint: hints?.out },
  ];

  return (
    <View ref={shown} style={styles.card} testID={testID}>
      {heading != null && <CardHeading ref={read} text={heading} />}
      {rows.map(({ label, at, hint }) => {
        const value = at == null ? t('staffHours.notRecorded') : momentWords(at, locale);
        const beside = hint === value ? null : hint;

        return (
          <View
            key={label}
            style={styles.row}
            accessible
            accessibilityLabel={[label, value, beside].filter((part) => part != null).join(', ')}
          >
            <Text
              wholeLines
              size={tokens.typeBodyPhone.size}
              weight="medium"
              style={styles.secondary}
            >
              {label}
            </Text>
            <Text
              wholeLines
              size={PROPOSED.typeControl.size}
              weight="semibold"
              style={styles.figures}
            >
              {value}
            </Text>
            {beside != null && (
              <Text wholeLines size={tokens.typeSmall.size} style={styles.secondary}>
                {beside}
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

export const timesOf = (draft: TimesDraft): Recorded => recordedFrom(draft);

const PROBLEM_KEYS: Record<Exclude<TimeProblem, null>, string> = {
  inBlank: 'staffHours.inBlank',
  outBlank: 'staffHours.outBlank',
  order: 'staffHours.order',
  long: 'staffHours.long',
};

/** The two times to edit: a section card each, the recorded value beside its name. */
export function TimesFields({
  heading,
  draft,
  hints,
  problem,
  attempt,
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

function TimeCard({
  name,
  hint,
  date,
  time,
  dateLine,
  timeLine,
  attempt,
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
  said: Said;
  onDate: () => void;
  onTime: (time: string) => void;
  testID: string;
}) {
  const stacked = useAccessibilitySizes();
  const dateBox = useRef(null);

  return (
    <View style={styles.card} testID={testID}>
      <View style={styles.head}>
        <CardHeading text={name} />
        <Text wholeLines size={tokens.typeSmall.size} weight="medium" style={styles.secondary}>
          {hint}
        </Text>
      </View>
      <View style={stacked ? styles.stacked : styles.pair}>
        <View style={stacked ? undefined : styles.half}>
          <Field label={t('staffHours.date')} error={dateLine} errorAttempt={attempt}>
            <View style={styles.dateRow}>
              <MomentBox
                ref={dateBox}
                label={t('staffHours.dateLabel', { field: name })}
                mode="date"
                value={date}
                locale={locale}
                height={48}
                wrong={dateLine != null}
                line={dateLine}
                onPress={onDate}
                testID={`${testID}.date`}
              />
            </View>
          </Field>
        </View>
        <View style={stacked ? undefined : styles.half}>
          <Field
            label={t('staffHours.time')}
            help={t('staffHours.timeHelp')}
            error={timeLine}
            errorAttempt={attempt}
          >
            <TextField
              value={time}
              onChangeText={onTime}
              wrong={timeLine != null}
              keyboardType="numbers-and-punctuation"
              autoCorrect={false}
              accessibilityLabel={`${name}, ${t('staffHours.time')}`}
              testID={`${testID}.time`}
            />
          </Field>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  status: { gap: tokens.spaceMd },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  lineBelow: { flexDirection: 'column', gap: tokens.spaceXs },
  shrink: { flex: 1, minWidth: 0 },
  words: { alignSelf: 'stretch' },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  fields: { gap: tokens.spaceLg },
  card: {
    gap: tokens.spaceLg,
    padding: tokens.spaceXl,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  row: { gap: tokens.spaceXxs },
  head: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: tokens.spaceSm,
  },
  pair: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  stacked: { gap: tokens.spaceLg },
  half: { flex: 1, minWidth: 0 },
  dateRow: { flexDirection: 'row' },
});
