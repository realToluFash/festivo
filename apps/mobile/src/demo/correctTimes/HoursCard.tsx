import type { HoursRow } from '@soirely/api-client';
import type { ReactNode, RefObject } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { ShapeMark } from '../../components/StatusMark.tsx';
import { clockAt } from '../../kit/myNight.ts';
import { hoursWords } from '../../kit/shiftClock.ts';
import { clockedWords, markWords, trailWords } from '../../kit/staffHours.ts';
import { tokens } from '../../theme/tokens.ts';
import { FormHeading, PlainCard } from '../addingGuests/AddingGuestsFormParts.tsx';
import { LOOK, PillButton } from '../coverEditor/CoverEditorKit.tsx';
import { Pair, Rule, said } from '../guestPage/GuestPageParts.tsx';
import { AtFirstLine, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import type { Speech } from '../replyBy/replyByWords.ts';
import { Wording } from '../WholeLine.tsx';
import { scheduledLine } from './hoursWords.ts';

const INK2 = tokens.colorInkSecondary;

interface Fact {
  label: string;
  value: string;
  strong?: boolean;
}

function factsOf(speech: Speech, row: HoursRow, live: boolean): Fact[] {
  const { t, locale } = speech;

  return [
    { label: t('staffHours.scheduled'), value: scheduledLine(speech, row) },
    { label: t('staffHours.clocked'), value: clockedWords(t, row, live, locale) },
    ...(live
      ? []
      : [
          {
            label: t('staffHours.hours'),
            value: hoursWords(t, row.workedMinutes),
            strong: true,
          },
        ]),
  ];
}

export function HoursCard({
  row,
  live,
  across,
  speech,
  opener,
  correctSays,
  onCorrect,
}: {
  row: HoursRow;
  live: boolean;
  /** Its facts in one row beside the name; `tight` on an upright iPad. */
  across: 'wide' | 'tight' | null;
  speech: Speech;
  opener: RefObject<ViewInstance | null>;
  correctSays: string;
  /** Null for somebody who may only look. */
  onCorrect: (() => void) | null;
}) {
  const { t, locale } = speech;
  const stacked = useStacked();
  const facts = factsOf(speech, row, live);
  const id = `demo.hours.${row.shiftId}`;
  const under = (
    <>
      {trailWords(t, row, locale).map((line) => (
        <Quiet key={line}>{line}</Quiet>
      ))}
      <StateLine row={row} live={live} speech={speech} />
      {live && row.live === 'not_yet' && (
        <Quiet close>{t('staffHours.opensAt', { time: clockAt(row.opensAt, locale) })}</Quiet>
      )}
      {onCorrect != null && (
        <View style={styles.foot}>
          <PillButton
            ref={opener}
            label={t('staffHours.correct')}
            says={correctSays}
            glyph="edit"
            onPress={onCorrect}
            testID={`${id}.correct`}
          />
        </View>
      )}
    </>
  );

  if (across != null) {
    const tight = across === 'tight';

    return (
      <View style={[styles.card, styles.across]} testID={id}>
        <View style={[styles.row, tight && styles.rowTight]}>
          <View style={[styles.who, tight && styles.whoTight]}>
            <Words size={17} weight="semibold" accessible accessibilityRole="header">
              {row.name}
            </Words>
            {row.removed && <Removed speech={speech} testID={`${id}.removed`} />}
            <Words size={15} line={1.35} ink={INK2} accessible>
              {row.job}
            </Words>
          </View>
          {facts.map(({ label, value, strong = false }) => (
            <View
              key={label}
              style={[styles.column, tight && strong && styles.columnTight]}
              accessible
              accessibilityLabel={said([label, value])}
            >
              <Words size={13} ink={INK2}>
                {label}
              </Words>
              <Words size={15} line={1.35} weight={strong ? 'semibold' : 'regular'} figures>
                {value}
              </Words>
            </View>
          ))}
        </View>
        {under}
      </View>
    );
  }

  return (
    <View testID={id}>
      <PlainCard rows>
        <FormHeading
          glyph="user"
          title={row.name}
          end={
            <Wording size={15} ink={INK2} accessible style={stacked && styles.own}>
              {row.job}
            </Wording>
          }
        />
        {row.removed && (
          <View style={styles.line}>
            <Removed speech={speech} testID={`${id}.removed`} />
          </View>
        )}
        <View style={styles.facts}>
          {facts.map(({ label, value, strong = false }, at) => (
            <View key={label}>
              {at > 0 && <Rule />}
              <View style={styles.fact} accessible accessibilityLabel={said([label, value])}>
                <Pair label={label} value={value} strong={strong} />
              </View>
            </View>
          ))}
        </View>
        {under}
      </PlainCard>
    </View>
  );
}

function Quiet({ close = false, children }: { close?: boolean; children: string }) {
  return (
    <View style={[styles.line, close && styles.close]}>
      <Wording size={13} line={1.4} ink={INK2} accessible>
        {children}
      </Wording>
    </View>
  );
}

function Removed({ speech: { t }, testID }: { speech: Speech; testID: string }) {
  const side = useMarkSize(14);

  return (
    <View style={styles.state} testID={testID}>
      <AtFirstLine on words={13} line={1.4} mark={side}>
        <Glyph name="user" size={side} ink={INK2} />
      </AtFirstLine>
      <Words size={13} line={1.4} weight="semibold" ink={INK2} accessible style={styles.shrink}>
        {t('staffHours.removed')}
      </Words>
    </View>
  );
}

function stateOf({ t, locale }: Speech, row: HoursRow, live: boolean) {
  if (live && row.live === 'in')
    return { mark: 'yes', words: t('staffHours.clockedIn'), ink: tokens.colorAccent } as const;
  if (live && row.live === 'out')
    return { mark: 'ended', words: t('staffHours.clockedOut'), ink: INK2 } as const;
  if (live) return { mark: 'notyet', words: t('staffHours.notYet'), ink: INK2 } as const;
  const words = markWords(t, row, locale);
  if (words == null) return null;

  return row.mark === 'not_clocked_out'
    ? ({
        mark: 'notyet',
        words,
        ink: BOARD.colorReplyMaybe,
        says: BOARD.colorReplyMaybeInk,
      } as const)
    : ({ mark: 'ended', words, ink: INK2 } as const);
}

function StateLine({ row, live, speech }: { row: HoursRow; live: boolean; speech: Speech }) {
  const side = useMarkSize(14);
  const state = stateOf(speech, row, live);
  if (state == null) return null;

  return (
    <View style={[styles.line, styles.state]}>
      <AtFirstLine on words={13} line={1.4} mark={side}>
        <ShapeMark kind={state.mark} side={side} ink={state.ink} />
      </AtFirstLine>
      <Words
        size={13}
        line={1.4}
        weight="semibold"
        ink={'says' in state ? state.says : tokens.colorInk}
        accessible
        style={styles.shrink}
      >
        {state.words}
      </Words>
    </View>
  );
}

export function DayHeading({ children }: { children: string }) {
  return (
    <Wording size={14} line={1.25} weight="bold" ink={INK2} accessible heading style={styles.day}>
      {children}
    </Wording>
  );
}

export function SummaryCard({
  title,
  head,
  rest,
}: {
  title: string;
  head: string;
  rest: string | null;
}) {
  return (
    <View testID="demo.hours.summary">
      <PlainCard rows>
        <FormHeading glyph="clock" title={title} />
        <View style={styles.sum}>
          <Wording size={17} weight="semibold" figures accessible>
            {head}
          </Wording>
          {rest != null && (
            <Wording size={13} line={1.4} ink={INK2} accessible>
              {rest}
            </Wording>
          )}
        </View>
      </PlainCard>
    </View>
  );
}

export function LoadingCards({
  shapes,
}: {
  shapes: readonly (number | `${number}%`)[];
}): ReactNode {
  return [0, 1, 2].map((card) => (
    <PlainCard key={card} rows>
      <View style={styles.shapes}>
        {shapes.map((width, at) => (
          <View
            key={at}
            style={[styles.shape, { width, height: at === 0 ? 16 : at === 3 ? 12 : 14 }]}
          />
        ))}
      </View>
    </PlainCard>
  ));
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  own: { flexBasis: '100%' },
  day: { marginTop: 4, marginHorizontal: 4, marginBottom: -6 },
  card: {
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: LOOK.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  across: { paddingTop: 13, paddingHorizontal: 19, paddingBottom: 3 },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 24,
    paddingTop: 2,
    paddingBottom: 12,
  },
  who: { width: 200, gap: 3 },
  rowTight: { gap: 16 },
  whoTight: { width: 180 },
  column: { flex: 1, minWidth: 0, gap: 3 },
  columnTight: { flexGrow: 0, flexBasis: 88 },
  facts: { marginTop: 6 },
  fact: { minHeight: 48, justifyContent: 'center', paddingVertical: 12 },
  line: { paddingTop: 4, paddingBottom: 8 },
  close: { paddingTop: 0 },
  state: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  foot: {
    alignItems: 'flex-start',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: LOOK.hair,
  },
  sum: { gap: 4, paddingTop: 12, paddingBottom: 12 },
  shapes: { gap: 14, paddingTop: 6, paddingBottom: 14 },
  shape: { maxWidth: '100%', borderRadius: 8, backgroundColor: LOOK.soft },
});
