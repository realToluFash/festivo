import { type ReactNode, type RefObject, useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { type CalendarMonth, daysBetween } from '@soirely/domain';

import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { FootScroll } from '../phoneFoot.tsx';
import type { Block } from './agendaRules.ts';
import { LeftOut } from './CalendarDay.tsx';
import { CalendarRow } from './CalendarRow.tsx';
import { dayAloud, emptyDaySaid, farOff, monthSaid, shortDay } from './calendarSpeech.ts';
import type { Hidden, Row } from './dayRules.ts';
import type { Reading } from './rowWords.ts';
import { type AgendaHandle, type AgendaPlace, cardOf, useAgendaPlace } from './useAgendaPlace.ts';

export interface AgendaProps {
  blocks: readonly Block[];
  /** The block at the top as it opens, or null to open at the page's own top. */
  from: string | null;
  /** A screen reader starts on the block it opens at. */
  focuses: boolean;
  /** Opened by a link: a place near the list’s end has no room made under it. */
  opening: boolean;
  /** The page's head, where it scrolls away with the list. */
  head: ReactNode;
  foot: number;
  side: number;
  phone: boolean;
  reading: Reading;
  hiddenOf: (day: string) => Hidden | null;
  /** A month with nothing in it: what it says, and its way on. */
  renderEmpty: (month: CalendarMonth) => ReactNode;
  onMonth: (month: CalendarMonth) => void;
  onOpen: (row: Row) => void;
  onShowAll: () => void;
  leftRef: RefObject<AgendaPlace | null>;
  ref: RefObject<AgendaHandle | null>;
}

function DayHead({
  day,
  reading: { speech, today },
  onHead,
}: {
  day: string;
  reading: Reading;
  onHead: (day: string, node: TextHandle | null) => void;
}) {
  const { t, language } = speech;
  const isToday = day === today;
  const far = farOff(daysBetween(today, day), speech);
  const date = shortDay(day, today, language);
  const aloud = dayAloud(day, language);
  const ref = useCallback((node: TextHandle | null) => onHead(day, node), [day, onHead]);
  const big = useStacked();

  return (
    <Words
      ref={ref}
      size={14}
      line={1.35}
      weight="bold"
      ink={isToday ? tokens.colorAccent : tokens.colorInk}
      accessible
      accessibilityRole="header"
      accessibilityLabel={isToday ? t('calendar.todayDay', { day: aloud }) : `${aloud}, ${far}`}
      style={styles.dayHead}
      testID={`calendar.agenda.${day}`}
    >
      {isToday ? t('calendar.today') : date}
      <Words size={13} line={1.35} ink={tokens.colorInkSecondary}>
        {`${big ? '\n' : ' · '}${isToday ? date : far}`}
      </Words>
    </Words>
  );
}

type Held = Extract<Block, { kind: 'day' }>;

/** The days with something on them, one after another, a card to a month. */
export function CalendarAgenda({
  blocks,
  from,
  focuses,
  opening,
  head,
  foot,
  side,
  phone,
  reading,
  hiddenOf,
  renderEmpty,
  onMonth,
  onOpen,
  onShowAll,
  leftRef,
  ref,
}: AgendaProps) {
  const { speech, show } = reading;
  const big = useStacked();
  const { scroll, tail, onHead, onPlaced, ...scrolls } = useAgendaPlace({
    blocks,
    from,
    focuses,
    opening,
    onMonth,
    leftRef,
    ref,
  });

  const months: { key: string; days: Held[]; lead: Block | null; empty: Block | null }[] = [];
  for (const block of blocks) {
    if (block.kind === 'day') {
      const last = months.at(-1);
      if (last == null || block.opens)
        months.push({ key: cardOf(block.day), days: [block], lead: null, empty: null });
      else last.days.push(block);
    } else
      months.push({
        key: block.key,
        days: [],
        lead: block.kind === 'month' ? block : null,
        empty: block.kind === 'empty' ? block : null,
      });
  }

  return (
    <FootScroll
      ref={scroll}
      foot={foot + tail}
      style={styles.grow}
      contentContainerStyle={[
        styles.list,
        { paddingHorizontal: side, gap: phone ? tokens.spaceLg : tokens.spaceXl },
      ]}
      {...scrolls}
      scrollEventThrottle={16}
      scrollsToTop={phone}
      testID="calendar.agenda"
    >
      {head}
      {months.map(({ key, days: held, lead, empty }) =>
        lead?.kind === 'month' ? (
          <View key={key} onLayout={onPlaced(key)} style={!phone && styles.narrow}>
            <Words
              size={17}
              line={1.25}
              weight="bold"
              tracking={-0.01}
              accessible
              accessibilityRole="header"
              style={styles.month}
            >
              {monthSaid(lead.month, speech.language)}
            </Words>
          </View>
        ) : empty?.kind === 'empty' ? (
          <View
            key={key}
            onLayout={onPlaced(key)}
            style={!phone && styles.narrow}
            testID={`calendar.agenda.${key}`}
          >
            {renderEmpty(empty.month)}
          </View>
        ) : (
          <View key={key} onLayout={onPlaced(key)} style={[styles.card, !phone && styles.narrow]}>
            {held.map(({ day, rows, opens }) => {
              const hidden = rows.length === 0 ? hiddenOf(day) : null;

              return (
                <View key={day} onLayout={onPlaced(day)}>
                  <View style={opens && big && styles.opens}>
                    <DayHead {...{ day, reading }} onHead={onHead} />
                  </View>
                  {rows.length === 0 && (
                    <Words
                      size={14}
                      line={1.4}
                      ink={tokens.colorInkSecondary}
                      accessible
                      style={styles.nothing}
                    >
                      {emptyDaySaid(show, speech)}
                    </Words>
                  )}
                  {hidden != null && <LeftOut tight {...{ hidden, reading, onShowAll }} />}
                  {rows.map((row, index) => (
                    <CalendarRow
                      key={row.key}
                      first={index === 0}
                      narrow={phone}
                      {...{ row, reading, onOpen }}
                    />
                  ))}
                </View>
              );
            })}
          </View>
        ),
      )}
    </FootScroll>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minHeight: 0 },
  list: { paddingTop: 0 },
  narrow: { width: '100%', maxWidth: 640 },
  card: {
    paddingTop: tokens.spaceXs,
    paddingBottom: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: BOARD.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: '0 1px 2px rgba(13,13,18,0.05)',
  },
  opens: { paddingTop: tokens.spaceXxs },
  month: { marginTop: tokens.spaceXxs, marginBottom: -tokens.spaceXxs },
  dayHead: { paddingTop: tokens.spaceMd, paddingBottom: tokens.spaceHair },
  nothing: { minHeight: 36, paddingTop: tokens.spaceXs },
});
