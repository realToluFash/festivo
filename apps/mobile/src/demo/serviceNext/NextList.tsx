import {
  type ReactNode,
  type Ref,
  createContext,
  useCallback,
  useContext,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  type ScrollViewInstance,
  type StyleProp,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

import { bringIntoView } from '../../components/intoView.ts';
import { useWindowOrigin } from '../../components/Screen.tsx';
import { useScreenReaderOn } from '../../components/screenReaderFocus.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { type Sight, linesStay, sightOf } from './nextEdges.ts';

export const KEPT_GAP = 8;
const CARD_ROUND = 20;

export interface ListHandle {
  toTop: () => void;
  offset: () => number;
  to: (y: number) => void;
}

function watched(from: number) {
  const looks = new Set<() => void>();
  const at = { offset: from, tall: 0 };
  const told = (change: Partial<typeof at>) => {
    Object.assign(at, change);
    looks.forEach((look) => look());
  };

  return {
    at: () => at,
    told,
    watch: (look: () => void) => {
      looks.add(look);

      return () => {
        looks.delete(look);
      };
    },
  };
}

interface Moving extends Pick<ReturnType<typeof watched>, 'at' | 'watch'> {
  y: Animated.Value;
  by: (down: number) => void;
  /** How far down the whole list something in it is, or null before it is there. */
  topOf: (node: ViewInstance | null) => number | null;
  into: (node: ViewInstance | null, sight: { covered: number; aboveKeys: boolean }) => void;
}

const Shows = createContext<(node: ViewInstance | null) => void>(() => undefined);

/** Brings a form in a card into view over the keys, under the lines that stay at the edge. */
export const useShowsOverKeys = () => useContext(Shows);

const List = createContext<Moving | null>(null);

/** How much of the list's top a notice that stays there has, and how it says so. */
const Above = createContext<{ above: number; setAbove: (above: number) => void }>({
  above: 0,
  setAbove: () => undefined,
});

export function NextList({
  foot,
  style,
  content,
  from = 0,
  ref,
  children,
  testID,
}: {
  foot: number;
  style?: StyleProp<ViewStyle>;
  content?: StyleProp<ViewStyle>;
  from?: number;
  ref?: Ref<ListHandle>;
  children: ReactNode;
  testID: string;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const [y] = useState(() => new Animated.Value(from));
  const [moving] = useState(() => watched(from));
  const [above, setAbove] = useState(0);
  const top = useMemo(() => ({ above, setAbove }), [above]);
  const origin = useWindowOrigin();
  const list = useMemo<Moving>(
    () => ({
      y,
      at: moving.at,
      watch: moving.watch,
      by: (down) => {
        const to = Math.max(0, moving.at().offset + down);
        scroll.current?.scrollTo({ y: to, animated: false });
      },
      topOf: (node) => {
        const all = scroll.current?.getInnerViewRef();

        return node == null || all == null
          ? null
          : node.getBoundingClientRect().top - all.getBoundingClientRect().top;
      },
      into: (node, { covered, aboveKeys }) =>
        bringIntoView(
          {
            ref: scroll,
            offset: { current: moving.at().offset },
            origin: { current: origin },
            topInset: covered,
          },
          node,
          false,
          { aboveKeys },
        ),
    }),
    [y, moving, origin],
  );
  useImperativeHandle(
    ref,
    () => ({
      toTop: () => scroll.current?.scrollTo({ y: 0, animated: false }),
      offset: () => moving.at().offset,
      to: (at) => scroll.current?.scrollTo({ y: at, animated: false }),
    }),
    [moving],
  );
  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
        useNativeDriver: Platform.OS !== 'web',
        listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
          moving.told({ offset: event.nativeEvent.contentOffset.y });
        },
      }),
    [y, moving],
  );

  return (
    <List.Provider value={list}>
      <Animated.ScrollView
        ref={scroll as never}
        style={style}
        contentContainerStyle={[content, { paddingBottom: foot }]}
        contentOffset={{ x: 0, y: from }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        onLayout={({ nativeEvent }) => moving.told({ tall: nativeEvent.layout.height })}
        testID={testID}
      >
        <Above.Provider value={top}>{children}</Above.Provider>
      </Animated.ScrollView>
    </List.Provider>
  );
}

/** Lines over rows that are being used: when what they say makes them taller or shorter the page goes with it, and the rows stay under the finger. */
export function GrowsUp({
  as,
  of,
  style,
  children,
}: {
  /** What they say now; only a change of this is taken up by the page. */
  as: string;
  /** Which lines they are: others in their place are no growth. */
  of: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const list = useContext(List);
  const own = useRef<ViewInstance>(null);
  const was = useRef<{ as: string; of: string; tall: number } | null>(null);
  useLayoutEffect(() => {
    const tall = own.current?.getBoundingClientRect().height ?? 0;
    const before = was.current;
    was.current = { as, of, tall };
    if (before == null || before.of !== of || before.as === as || tall === 0) return;
    list?.by(tall - before.tall);
  });

  return (
    <View ref={own} collapsable={false} style={style}>
      {children}
    </View>
  );
}

/** A notice that stays at the list's top edge however far down the list is, with what follows it going under. */
export function StaysAtTop({ children, testID }: { children: ReactNode; testID: string }) {
  const list = useContext(List);
  const { setAbove } = useContext(Above);
  const own = useRef<ViewInstance>(null);
  const [top, setTop] = useState<number | null>(null);
  const measure = useCallback(() => {
    const tall = own.current?.getBoundingClientRect().height ?? 0;
    setTop(list?.topOf(own.current) ?? null);
    setAbove(tall === 0 ? 0 : tall + KEPT_GAP);
  }, [list, setAbove]);
  useLayoutEffect(() => {
    measure();

    return () => setAbove(0);
  }, [measure, setAbove]);
  const edge = (top ?? 0) - KEPT_GAP;
  const over = (outputRange: [number, number], extrapolateRight: 'extend' | 'clamp') =>
    list == null || top == null
      ? 0
      : list.y.interpolate({
          inputRange: [edge, edge + 1],
          outputRange,
          extrapolateLeft: 'clamp',
          extrapolateRight,
        });

  return (
    <View ref={own} collapsable={false} style={styles.stays} onLayout={measure} testID={testID}>
      <Animated.View style={{ transform: [{ translateY: over([0, 1], 'extend') }] }}>
        <Animated.View style={[styles.under, { opacity: over([0, 1], 'clamp') }]} />
        {children}
      </Animated.View>
    </View>
  );
}

/** A card whose first lines stay at the list's edge until the whole of it has gone, where its buttons have room under them, and whose buttons are there whole or not at all. */
export function KeptCard({
  head,
  decisions,
  children,
  testID,
}: {
  head: ReactNode;
  decisions: ReactNode | null;
  children: ReactNode;
  testID: string;
}) {
  const list = useContext(List);
  const { above } = useContext(Above);
  const reader = useScreenReaderOn();
  const own = useRef<ViewInstance>(null);
  const buttons = useRef<ViewInstance>(null);
  const [card, setCard] = useState({ top: 0, tall: 0 });
  const [lines, setLines] = useState(0);
  const [row, setRow] = useState({ top: 0, tall: 0 });
  const [sight, setSight] = useState<Sight>('whole');
  const [stay, setStay] = useState(true);
  const laid = useRef({ card, lines, row });
  useLayoutEffect(() => {
    laid.current = { card, lines, row };
    const look = () => {
      if (list == null) return;
      const at = { ...laid.current, ...list.at(), gap: KEPT_GAP, above };
      setSight(sightOf(at));
      setStay(linesStay({ ...at, gap: above + KEPT_GAP }));
    };
    look();

    return list?.watch(look);
  }, [list, above, card, lines, row]);
  const keeps = !reader && stay && lines > 0 && card.tall > lines;
  const edge = card.top - above - KEPT_GAP;
  const most = Math.max(1, card.tall - lines);
  const shift =
    list != null && keeps
      ? list.y.interpolate({
          inputRange: [edge, edge + most],
          outputRange: [0, most],
          extrapolate: 'clamp',
        })
      : 0;
  const lifted =
    list != null && keeps
      ? list.y.interpolate({
          inputRange: [edge, edge + 1],
          outputRange: [0, 1],
          extrapolate: 'clamp',
        })
      : 0;
  const shows = reader || sight === 'whole';
  const covered = above + (keeps ? lines + KEPT_GAP : 0);
  // A key goes on to buttons that are not in view: the list brings them there whole.
  const reached = () => {
    if (!shows) list?.into(buttons.current, { covered, aboveKeys: false });
  };
  const showsForm = useCallback(
    (node: ViewInstance | null) => list?.into(node, { covered, aboveKeys: true }),
    [list, covered],
  );

  return (
    <View
      style={styles.card}
      collapsable={false}
      ref={own}
      onLayout={({ nativeEvent }) =>
        setCard({
          top: list?.topOf(own.current) ?? nativeEvent.layout.y,
          tall: nativeEvent.layout.height,
        })
      }
      testID={testID}
    >
      <Animated.View
        style={[styles.head, { transform: [{ translateY: shift }] }]}
        onLayout={({ nativeEvent }) => setLines(nativeEvent.layout.height)}
        testID={`${testID}.lines`}
      >
        <Animated.View style={[styles.behind, { opacity: lifted }]} pointerEvents="none" />
        <Animated.View style={[styles.raised, { opacity: lifted }]} pointerEvents="none" />
        <View style={styles.lines}>{head}</View>
      </Animated.View>
      <View style={styles.rest}>
        <Shows.Provider value={showsForm}>{children}</Shows.Provider>
        {decisions != null && (
          <View
            ref={buttons}
            style={!shows && styles.gone}
            collapsable={false}
            pointerEvents={shows ? 'auto' : 'none'}
            accessibilityElementsHidden={!shows}
            importantForAccessibility={shows ? 'auto' : 'no-hide-descendants'}
            aria-hidden={!shows}
            onFocus={reached}
            onLayout={({ nativeEvent }) =>
              setRow({ top: nativeEvent.layout.y, tall: nativeEvent.layout.height })
            }
            testID={`${testID}.decisions`}
          >
            {decisions}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: CARD_ROUND, backgroundColor: '#FFFFFF', boxShadow: BOARD.shadowCard },
  stays: { zIndex: 2 },
  under: {
    position: 'absolute',
    top: -KEPT_GAP,
    left: 0,
    right: 0,
    bottom: -KEPT_GAP,
    backgroundColor: BOARD.colorPage,
  },
  head: { zIndex: 1 },
  behind: {
    position: 'absolute',
    top: -KEPT_GAP,
    left: 0,
    right: 0,
    height: KEPT_GAP + CARD_ROUND,
    backgroundColor: BOARD.colorPage,
  },
  raised: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: CARD_ROUND,
    borderTopRightRadius: CARD_ROUND,
    backgroundColor: '#FFFFFF',
    boxShadow: '0 6px 10px -6px rgba(20,22,28,0.16)',
  },
  lines: { gap: 8, paddingTop: 16, paddingHorizontal: 16, paddingBottom: 8 },
  rest: { paddingHorizontal: 16, paddingBottom: 16, gap: 8 },
  gone: { opacity: 0 },
});
