import {
  type RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { topIndex } from '../../kit/calendar.ts';
import { tokens } from '../../theme/tokens.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Fixed, unheard } from './CalendarMarks.tsx';
import { type Speech, weekdays } from './calendarSpeech.ts';
import { WaitingWeek, Week, type WeekSkin } from './CalendarWeek.tsx';
import { type WeekPlan, offsetsOf } from './weekRules.ts';

/** Weeks drawn past what is in sight, so a flick meets no gap. */
const AHEAD = 8;

function WeekdayHeads({
  skin,
  firstDay,
  speech,
}: {
  skin: WeekSkin;
  firstDay: number;
  speech: Speech;
}) {
  const { wide, big, look } = skin;
  const letters = !wide || big;
  const inset = wide && !big ? 6 : 4;

  return (
    <View {...unheard} style={[styles.heads, { height: big ? 36 : 28 }]}>
      {weekdays(firstDay, speech.language).map(({ long, short, letter }) => (
        <View key={long} style={[styles.head, { paddingLeft: inset }]}>
          <Fixed
            size={big ? 24 : 12}
            weight="semibold"
            ink={tokens.colorInkSecondary}
            style={letters ? [styles.letter, { width: look.number }] : styles.short}
          >
            {letters ? letter : short}
          </Fixed>
        </View>
      ))}
    </View>
  );
}

export interface MonthHandle {
  /** Brings a week to the top. */
  toWeek: (index: number, animated: boolean) => void;
  /** The day's cell, once it is drawn. */
  dayAt: (day: string) => ViewInstance | null;
}

export interface MonthProps {
  plans: readonly WeekPlan[];
  /** The week at the top as it opens. */
  from: number;
  skin: WeekSkin;
  firstDay: number;
  now: Date;
  today: string;
  open: string | null;
  speech: Speech;
  onDay: (day: string) => void;
  /** Told the week at the top and the one at the foot as they change. */
  onSeen: (top: number, foot: number) => void;
  ref: RefObject<MonthHandle | null>;
}

/** The weeks one after another in a card of their own, which scrolls. Only those near what is in sight are drawn. */
export function MonthGrid({
  plans,
  from,
  skin,
  firstDay,
  now,
  today,
  open,
  speech,
  onDay,
  onSeen,
  ref,
}: MonthProps) {
  const scroll = useRef<ScrollViewInstance>(null);
  const cells = useRef(new Map<string, ViewInstance>());
  const offsets = useMemo(() => offsetsOf(plans), [plans]);
  const kept = useRef({ week: from, into: 0 });
  const room = useRef(0);
  const [seen, setSeen] = useState({ top: from, foot: from + AHEAD });

  const look = useCallback(
    (y: number) => {
      const top = topIndex(offsets, y);
      const foot = topIndex(offsets, Math.max(y, y + room.current - 2));
      setSeen((was) => (was.top === top && was.foot === foot ? was : { top, foot }));
      onSeen(top, foot);
    },
    [offsets, onSeen],
  );
  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    // A browser tells of a scroll once more after the month has gone, at 0.
    if (scroll.current == null) return;
    const y = nativeEvent.contentOffset.y;
    const week = topIndex(offsets, y);
    kept.current = { week, into: y - (offsets[week] ?? 0) };
    look(y);
  };

  const drawnAt = useRef(offsets);
  useLayoutEffect(() => {
    if (drawnAt.current === offsets) return;
    drawnAt.current = offsets;
    const { week, into } = kept.current;
    const tall = plans[week]?.height ?? 0;
    const y = (offsets[week] ?? 0) + Math.min(into, tall);
    scroll.current?.scrollTo({ y, animated: false });
    look(y);
  }, [offsets, plans, look]);

  useImperativeHandle(ref, () => ({
    toWeek: (index, animated) => {
      kept.current = { week: index, into: 0 };
      scroll.current?.scrollTo({ y: offsets[index] ?? 0, animated });
      if (!animated) look(offsets[index] ?? 0);
    },
    dayAt: (day) => cells.current.get(day) ?? null,
  }));

  const onNode = useCallback((day: string, node: ViewInstance | null) => {
    if (node == null) cells.current.delete(day);
    else cells.current.set(day, node);
  }, []);

  const first = Math.max(0, seen.top - AHEAD);
  const last = Math.min(plans.length - 1, seen.foot + AHEAD);
  const [start] = useState(() => ({ x: 0, y: offsets[from] ?? 0 }));
  useEffect(() => {
    scroll.current?.scrollTo({ y: start.y, animated: false });
  }, [start]);

  return (
    <View style={styles.card}>
      <WeekdayHeads skin={skin} firstDay={firstDay} speech={speech} />
      <ScrollView
        ref={scroll}
        style={styles.grow}
        contentOffset={start}
        contentContainerStyle={{ height: offsets.at(-1) ?? 0 }}
        onLayout={({ nativeEvent }) => {
          room.current = nativeEvent.layout.height;
          look((offsets[kept.current.week] ?? 0) + kept.current.into);
        }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        scrollsToTop={false}
        testID="calendar.month"
      >
        <View style={{ height: offsets[first] ?? 0 }} />
        {plans.slice(first, last + 1).map((plan, index) => (
          <Week
            key={plan.start}
            {...{ plan, skin, now, today, speech, onDay, onNode }}
            open={open != null && plan.cells.some(({ day }) => day === open) ? open : null}
            topmost={first + index === 0}
          />
        ))}
      </ScrollView>
    </View>
  );
}

/** A month's own weeks in the page's scroll, where the page is too short for the grid to have one of its own. */
export function MonthWhole({
  plans,
  skin,
  firstDay,
  now,
  today,
  open,
  speech,
  onDay,
  onNode,
}: Omit<MonthProps, 'from' | 'onSeen' | 'ref'> & {
  onNode: (day: string, node: ViewInstance | null) => void;
}) {
  return (
    <View style={[styles.card, styles.whole]} testID="calendar.month">
      <WeekdayHeads skin={skin} firstDay={firstDay} speech={speech} />
      {plans.map((plan, index) => (
        <Week
          key={plan.start}
          {...{ plan, skin, now, today, speech, onDay, onNode }}
          open={open != null && plan.cells.some(({ day }) => day === open) ? open : null}
          topmost={index === 0}
        />
      ))}
    </View>
  );
}

const BONES = [
  [
    [4, 0, 3],
    [4, 1, 1],
  ],
  [
    [4, 0, 2],
    [5, 1, 2],
    [6, 0, 1],
  ],
  [],
  [[4, 0, 1]],
  [[6, 0, 1]],
  [],
] as const;

/** The month until it has loaded: six weeks of real dates from this one on. */
export function WaitingMonth({
  plans,
  skin,
  firstDay,
  today,
  speech,
}: Pick<MonthProps, 'plans' | 'skin' | 'firstDay' | 'today' | 'speech'>) {
  return (
    <View {...unheard} style={[styles.card, styles.waits]} testID="calendar.waiting">
      <WeekdayHeads skin={skin} firstDay={firstDay} speech={speech} />
      {BONES.map((bones, index) => {
        const plan = plans[index];

        return (
          plan != null && (
            <WaitingWeek
              key={plan.start}
              {...{ plan, skin, today, bones, speech }}
              topmost={index === 0}
            />
          )
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minHeight: 0 },
  card: {
    flex: 1,
    minHeight: 0,
    borderRadius: BOARD.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: '0 1px 2px rgba(13,13,18,0.05)',
    overflow: 'hidden',
  },
  waits: { flexGrow: 0, flexBasis: 'auto' },
  whole: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  heads: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: BOARD.colorHairline,
  },
  head: { flex: 1, minWidth: 0, justifyContent: 'center' },
  letter: { textAlign: 'center' },
  short: { paddingLeft: 7 },
});
