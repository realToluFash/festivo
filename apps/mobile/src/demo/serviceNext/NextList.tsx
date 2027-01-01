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
  type FocusEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  type ScrollViewInstance,
  type StyleProp,
  StyleSheet,
  TextInput,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

import { bringIntoView } from '../../components/intoView.ts';
import { useWindowOrigin } from '../../components/Screen.tsx';
import { useScreenReaderOn } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useKeptAt } from './keptAt.ts';
import { type Sight, linesStay, sightOf } from './nextEdges.ts';

export const KEPT_GAP = 8;
const CARD_ROUND = 20;
const HOWEVER_FAR = 100_000;

export interface ListHandle {
  toTop: () => void;
  offset: () => number;
  to: (y: number) => void;
}

function watched(from: number) {
  const looks = new Set<() => void>();
  const at = { offset: from, tall: 0, content: 0 };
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
  /** Does this as soon as the list can be measured and moved, which while it is being drawn again is once it is drawn. */
  settled: (move: () => void) => void;
  y: Animated.Value;
  by: (down: number) => void;
  to: (y: number) => void;
  /** How tall everything in it is together. */
  content: () => number;
  /** Where the list itself is in the window. */
  frame: () => { top: number; height: number } | null;
  topOf: (node: ViewInstance | null) => number | null;
  into: (
    node: ViewInstance | null,
    sight: { covered: number; aboveKeys: boolean; foot?: number },
  ) => void;
  /** What a control says of itself as a key reaches it, before the list hears of the key and moves once for both edges. */
  reaches: (reach: Reach) => void;
}

interface Reach {
  /** How much of the list's top is taken where the control is. */
  covered: number;
  /** The buttons it is one of, where they are put away: they come whole. */
  hidden: ViewInstance | null;
}

const Shows = createContext<(node: ViewInstance | null) => void>(() => undefined);

/** Brings a form in a card into view over the keys, under the lines that stay at the edge. */
export const useShowsOverKeys = () => useContext(Shows);

const List = createContext<Moving | null>(null);
export const useList = () => useContext(List);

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
  const waiting = useRef<(() => void)[]>([]);
  const reach = useRef<Reach | null>(null);
  // Animated lets go of the device's list with each drawing, and has it again only after what is in the list has settled.
  useLayoutEffect(() => {
    waiting.current.splice(0).forEach((move) => move());
  });
  const [y] = useState(() => new Animated.Value(from));
  const [moving] = useState(() => watched(from));
  const [above, setAbove] = useState(0);
  const top = useMemo(() => ({ above, setAbove }), [above]);
  const origin = useWindowOrigin();
  const phone = useShellLayout() === 'phone';
  const list = useMemo<Moving>(
    () => ({
      y,
      at: moving.at,
      watch: moving.watch,
      settled: (move) => {
        if (scroll.current?.getNativeScrollRef() == null) waiting.current.push(move);
        else move();
      },
      by: (down) => {
        const to = Math.max(0, moving.at().offset + down);
        scroll.current?.scrollTo({ y: to, animated: false });
      },
      to: (down) => {
        // The device tells of it only later, and a change meanwhile goes by where the list is sent.
        moving.at().offset = down;
        scroll.current?.scrollTo({ y: down, animated: false });
      },
      content: () => scroll.current?.getInnerViewRef()?.getBoundingClientRect().height ?? 0,
      frame: () => scroll.current?.getNativeScrollRef()?.getBoundingClientRect() ?? null,
      topOf: (node) => {
        const all = scroll.current?.getInnerViewRef();

        return node == null || all == null
          ? null
          : node.getBoundingClientRect().top - all.getBoundingClientRect().top;
      },
      into: (node, { covered, aboveKeys, foot: bottomInset = 0 }) =>
        bringIntoView(
          {
            ref: scroll,
            offset: { current: moving.at().offset },
            origin: { current: origin },
            topInset: covered,
            bottomInset,
          },
          node,
          false,
          { aboveKeys },
        ),
      reaches: (one) => {
        reach.current = { ...one, hidden: one.hidden ?? reach.current?.hidden ?? null };
      },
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

  // Android brings what a keyboard reaches only just inside the list, which goes on under the system's own bar. A field has the keys to stay over instead.
  const reached = ({ target }: FocusEvent) => {
    const { covered, hidden } = reach.current ?? { covered: above, hidden: null };
    reach.current = null;
    const left = Platform.OS !== 'android' || target === TextInput.State.currentlyFocusedInput();
    const node = hidden ?? (left ? null : (target as ViewInstance));
    if (node != null) list.into(node, { covered, aboveKeys: false, foot });
  };

  return (
    <List.Provider value={list}>
      <Animated.ScrollView
        ref={scroll}
        style={style}
        contentContainerStyle={[content, { paddingBottom: foot }]}
        contentOffset={{ x: 0, y: from }}
        // On an iPad iOS takes a press in the page's top bar for its own way to the top.
        scrollsToTop={phone}
        onFocus={reached}
        onScroll={onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        onLayout={({ nativeEvent }) => moving.told({ tall: nativeEvent.layout.height })}
        onContentSizeChange={(_, all) => moving.told({ content: all })}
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
    list?.settled(() => list.by(tall - before.tall));
  });

  return (
    <View ref={own} collapsable={false} style={style}>
      {children}
    </View>
  );
}

/** A notice that stays at the list's top edge however far down the list is, with what follows it going under. One that would take over half the list scrolls away with it. Where it comes without being whole in sight, the list goes to it. */
export function StaysAtTop({ children, testID }: { children: ReactNode; testID: string }) {
  const list = useContext(List);
  const { setAbove } = useContext(Above);
  const own = useRef<ViewInstance>(null);
  const [edge, setEdge] = useState<number | null>(null);
  const isNew = useRef(true);
  const measure = useCallback(() => {
    const top = list?.topOf(own.current) ?? null;
    const tall = own.current?.getBoundingClientRect().height ?? 0;
    const room = list?.at().tall ?? 0;
    const stays = top != null && tall > 0 && (room === 0 || tall <= room / 2);
    setEdge(stays ? top - KEPT_GAP : null);
    setAbove(stays ? tall + KEPT_GAP : 0);
    if (list == null || top == null || tall === 0 || room === 0) return;
    const to = Math.max(0, top - KEPT_GAP);
    const { offset } = list.at();
    const inSight = (stays || offset <= to) && top + tall <= offset + room;
    if (isNew.current && !inSight) list.settled(() => list.to(to));
    isNew.current = false;
  }, [list, setAbove]);
  useLayoutEffect(() => {
    let was = '';
    const look = () => {
      const now = `${list?.at().tall}|${list?.at().content}`;
      if (was === now) return;
      was = now;
      measure();
    };
    measure();
    const stop = list?.watch(look);

    return () => {
      stop?.();
      setAbove(0);
    };
  }, [list, measure, setAbove]);
  const { shift, lifted } = useKeptAt(list?.y, edge == null ? null : { edge, most: HOWEVER_FAR });

  return (
    <View ref={own} collapsable={false} style={styles.stays} onLayout={measure} testID={testID}>
      <Animated.View style={{ transform: [{ translateY: shift }] }}>
        <Animated.View style={[styles.under, { opacity: lifted }]} pointerEvents="none" />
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
  // A browser cannot tell, and React Native Web says that one is on.
  const reader = useScreenReaderOn() && Platform.OS !== 'web';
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
      // What is over the card can grow without the card being told.
      const top = list.topOf(own.current) ?? card.top;
      setCard((was) => (Math.abs(top - was.top) < 0.5 ? was : { ...was, top }));
      const at = { ...laid.current, ...list.at(), card: { ...card, top }, gap: KEPT_GAP, above };
      setSight(sightOf(at));
      setStay(linesStay({ ...at, gap: above + KEPT_GAP }));
    };
    look();

    return list?.watch(look);
  }, [list, above, card, lines, row]);
  const keeps = !reader && stay && lines > 0 && card.tall > lines;
  const { shift, lifted } = useKeptAt(
    list?.y,
    keeps ? { edge: card.top - above - KEPT_GAP, most: card.tall - lines } : null,
  );
  const shows = reader || sight === 'whole';
  const covered = above + (keeps ? lines + KEPT_GAP : 0);
  // A key goes on to buttons that are not in view: the list brings them there whole.
  const reached = () => list?.reaches({ covered, hidden: shows ? null : buttons.current });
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
      <View style={styles.rest} onFocus={() => list?.reaches({ covered, hidden: null })}>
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
