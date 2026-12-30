import { useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { useArrival } from '../layerHooks.ts';
import { DottedParts, Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Wording } from '../WholeLine.tsx';
import { CalendarLayer } from './CalendarLayer.tsx';
import { CloseButton, TextAction } from './CalendarParts.tsx';
import { CalendarRow } from './CalendarRow.tsx';
import { countsSaid, dayTitle, emptyDaySaid, hiddenSaid } from './calendarSpeech.ts';
import { type Hidden, type Row, countsOf } from './dayRules.ts';
import type { Reading } from './rowWords.ts';

export interface DayHeld {
  day: string;
  rows: readonly Row[];
  /** What Show has left out of a day it has emptied. */
  hidden: Hidden | null;
}

export interface DayProps extends DayHeld {
  reading: Reading;
  onOpen: (row: Row) => void;
  onShowAll: () => void;
  onClose: () => void;
}

/** What Show has left out of a day that has nothing else, and the way to see it. */
export function LeftOut({
  hidden,
  reading: { speech },
  tight = false,
  onShowAll,
}: {
  hidden: Hidden;
  reading: Reading;
  tight?: boolean;
  onShowAll: () => void;
}) {
  return (
    <View style={[styles.leftOut, tight && styles.leftOutTight]}>
      <Words
        size={14}
        line={1.4}
        weight="medium"
        ink={tokens.colorInkSecondary}
        accessible
        style={styles.leftOutWords}
      >
        {hiddenSaid(hidden, speech)}
      </Words>
      <TextAction
        label={speech.t('guestList.paste.showAll')}
        onPress={onShowAll}
        testID="calendar.day.showAll"
      />
    </View>
  );
}

/** What a day holds under Show: its counts over its rows, or that it has none. */
function DayBody({
  rows,
  hidden,
  reading,
  narrow,
  flat,
  onOpen,
  onShowAll,
}: Omit<DayProps, 'day' | 'onClose'> & {
  narrow: boolean;
  /** In a panel, which is a card already. */
  flat: boolean;
}) {
  const { speech, show, now } = reading;
  const stacked = useStacked();
  if (rows.length === 0)
    return (
      <View style={flat ? styles.emptied : [styles.card, styles.emptied, styles.emptiedCard]}>
        <Wording size={16} line={1.35} weight="semibold" accessible>
          {emptyDaySaid(show, speech)}
        </Wording>
        {hidden != null && <LeftOut {...{ hidden, reading, onShowAll }} />}
      </View>
    );
  const counts = countsSaid(countsOf(rows, now), show, speech);

  return (
    <>
      <View accessible accessibilityLabel={counts.join(', ')} testID="calendar.day.counts">
        {flat || stacked ? (
          <DottedParts parts={counts} size={14} line={1.4} weight="medium" />
        ) : (
          <Words size={14} line={1.4} weight="medium" ink={tokens.colorInkSecondary} figures>
            {counts.join(' · ')}
          </Words>
        )}
      </View>
      <View style={!flat && styles.card}>
        {rows.map((row, index) => (
          <CalendarRow key={row.key} first={index === 0} {...{ row, narrow, reading, onOpen }} />
        ))}
      </View>
    </>
  );
}

/** A day over the month: a sheet on a phone, a dialog on an iPad upright. */
export function DayLayer({ phone, onClose, ...day }: DayProps & { phone: boolean }) {
  const { speech, today } = day.reading;

  return (
    <CalendarLayer
      title={dayTitle(day.day, today, speech)}
      speech={speech}
      onClose={onClose}
      testID="calendar.day"
    >
      <View style={[styles.layer, phone && styles.layerPhone]}>
        <DayBody {...day} narrow={phone} flat={false} />
      </View>
    </CalendarLayer>
  );
}

/** A day beside the month on an iPad on its side, or at the largest text where the month was. */
export function DayPanel({ whole, onClose, ...day }: DayProps & { whole: boolean }) {
  const { speech, today } = day.reading;
  const title = useArrival(false);
  const scroll = useRef(null);

  return (
    <View
      style={[styles.panel, whole ? styles.whole : styles.beside]}
      onAccessibilityEscape={onClose}
      testID="calendar.day"
    >
      <View style={[styles.head, whole && styles.headWhole]}>
        <Wording
          ref={title}
          size={18}
          line={1.25}
          weight="bold"
          accessible
          heading
          style={[styles.title, !whole && styles.titleBeside]}
        >
          {dayTitle(day.day, today, speech)}
        </Wording>
        <CloseButton label={speech.t('calendar.close')} onPress={onClose} />
      </View>
      <ScrollView
        ref={scroll}
        style={styles.held}
        contentContainerStyle={[styles.panelBody, whole && styles.panelBodyWhole]}
        scrollsToTop={false}
        testID="calendar.day.body"
      >
        <DayBody {...day} narrow={!whole} flat />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingVertical: tokens.spaceXxs,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 20,
    backgroundColor: tokens.colorCard,
    boxShadow: '0 1px 2px rgba(13,13,18,0.05)',
  },
  emptied: { paddingBottom: tokens.spaceHair },
  emptiedCard: { paddingTop: tokens.spaceLg, paddingBottom: tokens.spaceXs },
  leftOut: {
    minHeight: 44,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spaceLg,
  },
  leftOutTight: { marginTop: -tokens.spaceXs },
  leftOutWords: { flexShrink: 1 },
  layer: { gap: tokens.spaceLg },
  layerPhone: { gap: tokens.spaceMd, paddingTop: tokens.spaceHair },
  panel: {
    borderRadius: BOARD.radiusCover,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
    overflow: 'hidden',
  },
  beside: { width: 340, flexGrow: 0, flexShrink: 1, paddingTop: tokens.spaceXl },
  whole: { flexShrink: 1, minHeight: 0, paddingTop: 18 },
  head: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXl,
  },
  headWhole: { gap: tokens.spaceXl, paddingHorizontal: tokens.space3xl },
  title: { flex: 1, minWidth: 0 },
  titleBeside: { paddingTop: tokens.spaceXs },
  held: { flexGrow: 0, flexShrink: 1 },
  panelBody: {
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
    paddingBottom: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXl,
  },
  panelBodyWhole: { paddingHorizontal: tokens.space3xl },
});
