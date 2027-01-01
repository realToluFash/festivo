import {
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  type LayoutChangeEvent,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { useScreenReaderOn } from '../../components/screenReaderFocus.ts';
import { tokens } from '../../theme/tokens.ts';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { KEPT_GAP, useList } from '../serviceNext/NextList.tsx';
import { useTop } from './HeldList.tsx';
import { type Laid, buttonsOf, nameRow } from './holding.ts';

const ROUND = 20;
/** The name row rests this far under its card's top, so that it is the same row at the list's edge. */
const REST = 2;
const TOP = 14;
const FOOT = 10;
/** A name row taller than this part of the list would leave its card no room. */
const MOST = 0.4;

interface Rows {
  covered: string;
  /** How much of the list's top the name row takes. */
  under: () => number;
  laid: (key: string, spot: Laid | null) => void;
}

const InCard = createContext<Rows>({ covered: '', under: () => 0, laid: () => undefined });
const InRow = createContext<{ name: string; node: RefObject<ViewInstance | null> } | null>(null);

/** A dish's card, whose name stays at the list's edge while any of the card's buttons are under it. */
export function NamedCard({
  name,
  title,
  count,
  end,
  children,
  testID,
}: {
  name: string;
  title: ReactNode;
  /** Gives up its line where the name row would lie on a button. */
  count: ReactNode | null;
  end: ReactNode;
  children: ReactNode;
  testID: string;
}) {
  const list = useList();
  const reader = useScreenReaderOn();
  const top = useTop(name);
  const [tall, setTall] = useState({ title: 0, count: 0, end: 0 });
  const stacked = useStacked();
  const [rows, setRows] = useState<Readonly<Record<string, Laid>>>({});
  const [now, setNow] = useState({ counts: true, covered: '', past: false });
  const counted = tall.count > 0 ? GAP + tall.count : 0;
  const has =
    TOP + FOOT + (stacked ? tall.title + GAP_STACKED + tall.end : Math.max(tall.title, tall.end));
  const full = stacked ? has + counted : Math.max(has, TOP + FOOT + tall.title + counted);
  const room = list?.at().tall ?? 0;
  const keeps = !reader && top != null && tall.title > 0 && full <= room * MOST;
  const edge = (top ?? 0) + REST - KEPT_GAP;
  const laidOut = useMemo(
    () => ({
      full,
      small: has,
      rows: buttonsOf(rows).map((row) => ({ ...row, top: full + row.top })),
    }),
    [full, has, rows],
  );
  const { most } = nameRow(laidOut, 0);

  useLayoutEffect(() => {
    if (list == null) return;
    const look = () => {
      const past = keeps ? list.at().offset - edge : 0;
      const { counts, covered } = nameRow(laidOut, past);
      const next = { counts, covered: covered.join(), past: past > 0 };
      setNow((was) =>
        was.counts === next.counts && was.covered === next.covered && was.past === next.past
          ? was
          : next,
      );
    };
    look();

    return list.watch(look);
  }, [list, keeps, edge, laidOut]);

  const laid = useCallback(
    (key: string, spot: Laid | null) =>
      setRows((was) => {
        const { [key]: had, ...others } = was;
        if (spot == null) return had == null ? was : others;

        return had?.top === spot.top && had.tall === spot.tall ? was : { ...was, [key]: spot };
      }),
    [],
  );
  const inCard = useMemo<Rows>(
    () => ({ covered: now.covered, under: () => (keeps ? full + KEPT_GAP : 0), laid }),
    [now.covered, keeps, full, laid],
  );
  const shift =
    list != null && keeps && most > 0
      ? list.y.interpolate({
          inputRange: [edge, edge + most],
          outputRange: [0, most],
          extrapolate: 'clamp',
        })
      : 0;
  const measure =
    (part: keyof typeof tall) =>
    ({ nativeEvent }: LayoutChangeEvent) => {
      const { height } = nativeEvent.layout;
      setTall((was) => (was[part] === height ? was : { ...was, [part]: height }));
    };

  const state = (
    <View onLayout={measure('end')} style={stacked ? styles.endStacked : styles.end}>
      {end}
    </View>
  );

  return (
    <View style={styles.card} collapsable={false} testID={testID}>
      <Animated.View
        style={[styles.head, { transform: [{ translateY: shift }] }]}
        testID={`${testID}.name`}
      >
        {now.past && <View style={styles.behind} pointerEvents="none" />}
        {now.past && (
          <View style={[styles.raised, { height: now.counts ? full : has }]} pointerEvents="none" />
        )}
        <View style={[styles.row, stacked && styles.rowStacked]}>
          <View style={stacked ? styles.wordsStacked : styles.words}>
            <View onLayout={measure('title')}>{title}</View>
            {stacked && state}
            {count != null && (
              <View onLayout={measure('count')} style={!now.counts && styles.gone}>
                {count}
              </View>
            )}
          </View>
          {!stacked && state}
        </View>
      </Animated.View>
      <View style={styles.rest}>
        <InCard.Provider value={inCard}>{children}</InCard.Provider>
      </View>
    </View>
  );
}

/** A row of the card's buttons: seen and pressed whole, or not at all. In another it is one of that row's buttons, which then go one by one. */
export function ButtonRow({ name: called, children }: { name: string; children: ReactNode }) {
  const { covered, under, laid } = useContext(InCard);
  const row = useContext(InRow);
  const list = useList();
  const own = useRef<ViewInstance>(null);
  const name = row == null ? called : `${row.name}.${called}`;
  const inRow = useMemo(() => ({ name, node: own }), [name]);
  const hidden = covered.split(',').includes(name);
  useLayoutEffect(() => () => laid(name, null), [laid, name]);
  const topIn = (node: ViewInstance | null, y: number) =>
    node == null || own.current == null
      ? y
      : own.current.getBoundingClientRect().top - node.getBoundingClientRect().top;

  return (
    <View
      ref={own}
      collapsable={false}
      style={hidden && styles.gone}
      pointerEvents={hidden ? 'none' : 'auto'}
      onLayout={({ nativeEvent: { layout } }) =>
        laid(name, {
          top: row == null ? layout.y : topIn(row.node.current, layout.y),
          tall: layout.height,
          within: row?.name ?? null,
        })
      }
      onFocus={() => {
        if (hidden) list?.into(own.current, { covered: under(), aboveKeys: false });
      }}
    >
      <InRow.Provider value={inRow}>{children}</InRow.Provider>
    </View>
  );
}

const GAP = 2;
const GAP_STACKED = 6;

const styles = StyleSheet.create({
  card: {
    paddingTop: REST,
    borderRadius: ROUND,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  head: { zIndex: 1 },
  behind: {
    position: 'absolute',
    top: -KEPT_GAP,
    left: 0,
    right: 0,
    height: KEPT_GAP + ROUND,
    backgroundColor: BOARD.colorPage,
  },
  raised: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    borderTopLeftRadius: ROUND,
    borderTopRightRadius: ROUND,
    borderBottomWidth: 1,
    borderBottomColor: BOARD.colorHairline,
    backgroundColor: tokens.colorCard,
    boxShadow: '0 10px 14px -10px rgba(13,13,18,0.28)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingTop: TOP,
    paddingHorizontal: 16,
    paddingBottom: FOOT,
  },
  words: { flex: 1, minWidth: 0, gap: GAP },
  end: { flexShrink: 0, maxWidth: '60%' },
  rowStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 0 },
  wordsStacked: { gap: GAP },
  endStacked: { alignSelf: 'flex-start', marginTop: GAP_STACKED - GAP },
  rest: { gap: 10, paddingHorizontal: 16, paddingBottom: 16 },
  gone: { opacity: 0 },
});
