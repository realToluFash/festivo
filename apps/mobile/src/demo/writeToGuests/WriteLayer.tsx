import {
  type ReactNode,
  type RefObject,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Keyboard,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFocusedFieldInSight } from '../../components/focusedFieldInSight.ts';
import { useKeysUp, useWindowKeysCover } from '../../components/keyboardWatch.ts';
import {
  SETTLED_MS,
  ScreenScroll,
  useBodyScreenScroll,
  useWindowOrigin,
} from '../../components/Screen.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { glide } from '../../motion.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';

const DISMISS_PULL = 90;
const PULLS_FROM = 8;
const TURNED_MS = 600;
export const SHEET_TOP = 6;

export interface Spot {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function hiddenBehind(covered: boolean) {
  return {
    accessibilityElementsHidden: covered,
    importantForAccessibility: covered ? 'no-hide-descendants' : 'auto',
  } as const;
}

export function useArrival(covered: boolean): RefObject<TextHandle | null> {
  const title = useRef<TextHandle>(null);

  useEffect(() => {
    if (covered) return undefined;
    const move = setTimeout(() => moveScreenReaderFocus(title.current), SETTLED_MS);

    return () => clearTimeout(move);
  }, [covered]);

  return title;
}

function sameSpot(one: Spot | null, other: Spot): boolean {
  return (
    one?.x === other.x &&
    one.y === other.y &&
    one.width === other.width &&
    one.height === other.height
  );
}

/** Where a view stands in the page, asked again as the page is laid out anew and once a turn has settled. */
export function useSpot(
  root: RefObject<ViewInstance | null>,
  view: RefObject<ViewInstance | null>,
  /** The part of the page it opens under, when that reaches lower than what was pressed. */
  under?: RefObject<ViewInstance | null>,
): Spot | null {
  const [spot, setSpot] = useState<Spot | null>(null);
  const { width, height } = useWindowDimensions();

  useLayoutEffect(() => {
    const ask = () =>
      root.current?.measureInWindow((left, top) => {
        view.current?.measureInWindow((x, y, wide, tall) => {
          if (wide === 0) return;
          const at = (down: number, high: number) => {
            const next = { x: x - left, y: down - top, width: wide, height: high };
            setSpot((was) => (sameSpot(was, next) ? was : next));
          };
          if (under?.current == null) at(y, tall);
          else under.current.measureInWindow((_x, down, _wide, high) => at(down, high));
        });
      });
    ask();
    const settled = setTimeout(ask, TURNED_MS);

    return () => clearTimeout(settled);
  }, [root, view, under, width, height]);

  return spot;
}

export function useRise(from: number): Animated.Value {
  const reduced = useReducedMotion();
  const [rise] = useState(() => new Animated.Value(reduced ? 0 : from));

  useEffect(() => {
    const run = glide(rise, 0, tokens.motionBase);
    run.start();

    return () => run.stop();
  }, [rise]);

  return rise;
}

export function usePullToClose(rise: Animated.Value, on: boolean, onClose: () => void) {
  const pull = useMemo(() => {
    const settle = () => glide(rise, 0, tokens.motionBase).start();

    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) => on && dy > PULLS_FROM && dy > Math.abs(dx),
      onPanResponderMove: (_, { dy }) => rise.setValue(Math.max(0, dy)),
      onPanResponderRelease: (_, { dy, vy }) => {
        if (dy > DISMISS_PULL || vy > 1) onClose();
        settle();
      },
      onPanResponderTerminate: settle,
    });
  }, [rise, on, onClose]);

  return pull.panHandlers;
}

export function Handle() {
  return <View style={[styles.handle, useShellLayout() !== 'phone' && styles.gone]} />;
}

/** Each way up goes back to where it was left, unless the body was touched since. */
function usePlaceByLayout(
  scroll: RefObject<ScrollViewInstance | null>,
  offset: RefObject<number>,
): { laidOut: () => void; touched: () => void } {
  const layout = useShellLayout();
  const left = useRef(new Map<string, number>());
  const back = useRef<number | null>(null);

  useLayoutEffect(() => {
    const places = left.current;
    const now = () => offset.current;
    back.current = places.get(layout) ?? null;
    const landed = setTimeout(() => {
      back.current = null;
    }, TURNED_MS);

    return () => {
      clearTimeout(landed);
      places.set(layout, now());
    };
  }, [layout, offset]);

  return {
    laidOut: () => {
      if (back.current == null || Keyboard.isVisible()) return;
      scroll.current?.scrollTo({ y: back.current, animated: false });
    },
    touched: () => {
      back.current = null;
      left.current.clear();
    },
  };
}

/** What the keys cover of a view that ends `short` of the window's foot. */
export function useKeysAtFoot(short = 0): number {
  return Math.max(0, useWindowKeysCover(useWindowDimensions().height, useKeysUp()) - short);
}

const CLEAR = 48;
const BAR_ENDS = 6;
/** Of the blank a body ends on, nobody misses what is over this. */
const FOOT_KEPT = 25;

export interface BodyHandle {
  toEnd: () => void;
  /** Scrolls no further than it takes to have all of `view` in sight, clear of the fade. */
  show: (view: ViewInstance | null) => void;
}

/** iOS's own scroll bar goes a second after it shows, and here the way on may be out of sight with nothing cut off above it. */
function StayingBar({
  at: { top, room, content },
  blank,
  down,
}: {
  at: { top: number; room: number; content: number };
  blank: number;
  down: Animated.Value;
}) {
  const hidden = content - room;
  if (room <= 0 || hidden <= blank) return null;
  const track = room - 2 * BAR_ENDS;
  const long = Math.max(36, (track * room) / content);
  const translateY = down.interpolate({
    inputRange: [0, hidden],
    outputRange: [0, track - long],
    extrapolate: 'clamp',
  });

  return (
    <Animated.View
      style={[styles.bar, { top: top + BAR_ENDS, height: long, transform: [{ translateY }] }]}
      pointerEvents="none"
      accessibilityElementsHidden
    />
  );
}

/** A body that keeps the field being typed in above the keys, as the app's own forms do. */
export function LayerBody({
  handle,
  foot,
  hugs = false,
  startsAtEnd = false,
  shows = false,
  onMore,
  children,
  testID,
}: {
  handle?: RefObject<BodyHandle | null>;
  foot: number;
  /** As tall as what it holds, up to its sheet's most. */
  hugs?: boolean;
  startsAtEnd?: boolean;
  /** Its scroll bar stays for as long as something is out of sight. */
  shows?: boolean;
  onMore?: (more: boolean) => void;
  children: ReactNode;
  testID?: string;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const windowOrigin = useWindowOrigin();
  const origin = useRef(windowOrigin);
  const screenScroll = useBodyScreenScroll(scroll, offset, origin);
  const sight = useFocusedFieldInSight(scroll, offset, origin, screenScroll.answeringNow);
  const place = usePlaceByLayout(scroll, offset);
  const toEnd = useRef(startsAtEnd);
  const blank = Math.max(1, foot - FOOT_KEPT);
  const seen = useRef({ content: 0, room: 0, more: false });
  const [bar, setBar] = useState({ top: 0, room: 0, content: 0 });
  const [down] = useState(() => new Animated.Value(0));
  const look = () => {
    const { content, room, more } = seen.current;
    const now = room > 0 && content - offset.current - room > blank;
    if (now === more) return;
    seen.current.more = now;
    onMore?.(now);
  };

  useEffect(() => {
    origin.current = windowOrigin;
  }, [windowOrigin]);

  useImperativeHandle(handle, () => ({
    toEnd: () => scroll.current?.scrollToEnd({ animated: true }),
    show: (view) => {
      const body = scroll.current as unknown as ViewInstance | null;
      body?.measureInWindow((_x, top, _wide, room) => {
        view?.measureInWindow((_left, y, _width, high) => {
          const under = y + high + CLEAR - (top + room);
          const over = top + CLEAR - y;
          const by = under > 0 ? under : over > 0 ? -over : 0;
          if (by === 0) return;
          scroll.current?.scrollTo({ y: Math.max(0, offset.current + by), animated: true });
        });
      });
    },
  }));

  return (
    <>
      <ScrollView
        ref={scroll}
        style={hugs ? styles.shrink : styles.fill}
        contentContainerStyle={{ paddingBottom: foot }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={shows && Platform.OS === 'android'}
        persistentScrollbar={shows}
        scrollEventThrottle={16}
        bounces={!hugs}
        onContentSizeChange={(_, content) => {
          seen.current.content = content;
          if (shows) setBar((was) => ({ ...was, content }));
          place.laidOut();
          if (toEnd.current) scroll.current?.scrollToEnd({ animated: false });
          look();
        }}
        onLayout={(event) => {
          const { y, height: room } = event.nativeEvent.layout;
          seen.current.room = room;
          if (shows) setBar((was) => ({ ...was, top: y, room }));
          place.laidOut();
          if (toEnd.current) scroll.current?.scrollToEnd({ animated: false });
          sight.resized();
          screenScroll.resized.forEach((follow) => follow());
          look();
        }}
        onScroll={(event) => {
          offset.current = event.nativeEvent.contentOffset.y;
          down.setValue(offset.current);
          sight.scrolled();
          screenScroll.scrolled.forEach((landed) => landed(offset.current));
          look();
        }}
        onTouchStart={() => {
          toEnd.current = false;
          place.touched();
          sight.touched(true);
        }}
        onTouchEnd={() => sight.touched(false)}
        onTouchCancel={() => sight.touched(false)}
        onScrollBeginDrag={() => sight.dragged(true)}
        onScrollEndDrag={() => sight.dragged(false)}
        onMomentumScrollBegin={() => sight.glided(true)}
        onMomentumScrollEnd={() => sight.glided(false)}
        testID={testID}
      >
        <ScreenScroll.Provider value={screenScroll}>{children}</ScreenScroll.Provider>
      </ScrollView>
      {shows && Platform.OS !== 'android' && <StayingBar at={bar} blank={blank} down={down} />}
    </>
  );
}

const POPOVER = 380;
const MENU = 360;
const DOCK = 420;
const DIALOG = 520;
const EDGE = 16;
/** The box's own foot stays in sight under a popover: Insert, Preview and the page's edge. */
const OVER_TOOLS = 72;
/** Room a popover keeps over its chip if it must, above the keys or at larger text: its bar, its field and a few rows. */
const TYPED_IN = 340;
const READ_LARGE = 640;

export type Form = 'page' | 'popover' | 'menu' | 'panel';

/** Where a layer stands: a bottom sheet on a phone, and on an iPad under its chip, over its button, or beside the page. */
function useStand(
  form: Form,
  at: Spot | null,
  drop: number,
  keys: number,
  most: number,
  tall: boolean,
): (ViewStyle | false)[] {
  const layout = useShellLayout();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const large = useStacked();
  const top = insets.top + SHEET_TOP + drop;
  if (form === 'page') return [styles.sheet, styles.fill, { marginTop: top }];
  if (layout === 'phone') {
    const room = height - top - keys;

    return [styles.sheet, { maxHeight: room }, tall && { height: room }];
  }
  if (form === 'panel')
    return layout === 'landscape'
      ? [styles.dock, { width: DOCK, paddingTop: insets.top }]
      : [
          styles.dialog,
          {
            width: DIALOG,
            marginHorizontal: (width - DIALOG) / 2,
            maxHeight: height - keys - insets.top - insets.bottom - 2 * EDGE,
          },
        ];
  if (at == null) return [styles.gone];
  if (form === 'menu') {
    const foot = height - at.y;

    return [
      styles.floating,
      { width: MENU, left: at.x - 8, bottom: foot, maxHeight: at.y - insets.top - EDGE },
    ];
  }
  const foot = height - Math.max(keys + EDGE, OVER_TOOLS);
  const below = at.y + at.height + 1;
  const needs = large ? READ_LARGE : keys > 0 ? TYPED_IN : 0;
  const under = Math.max(insets.top + EDGE, Math.min(below, foot - needs));
  const room = large ? foot - under : Math.min(most, foot - under);
  const across = large ? Math.max(POPOVER, width - at.x - EDGE) : POPOVER;

  return [styles.floating, { width: across, left: at.x, top: under, maxHeight: room }];
}

/** What slides holds its size while the keys move: iOS eases every size the keys change, and would put a sheet still rising back where it began. */
function Riser({ rise, children }: { rise: Animated.Value; children: ReactNode }) {
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { transform: [{ translateY: rise }] }]}
      pointerEvents="box-none"
    >
      {children}
    </Animated.View>
  );
}

/** Over the page, and closed by a press outside it, a pull on its head, the back gesture or Escape. */
export function Over({
  form,
  at = null,
  drop = 0,
  most = Infinity,
  tall = false,
  white = false,
  covered = false,
  onClose,
  head,
  children,
  testID,
}: {
  form: Form;
  at?: Spot | null;
  /** How far under the page's own sheet this one starts, on a phone. */
  drop?: number;
  most?: number;
  tall?: boolean;
  white?: boolean;
  covered?: boolean;
  onClose: () => void;
  head?: ReactNode;
  children: ReactNode;
  testID: string;
}) {
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const { height } = useWindowDimensions();
  const keys = useKeysAtFoot();
  const box = useStand(form, at, drop, keys, most, tall);
  const rise = useRise(phone ? height / 2 : tokens.motionRise);
  const pull = usePullToClose(rise, phone, onClose);
  const lifted = form !== 'page' && (phone || (form === 'panel' && layout === 'portrait'));

  return (
    <View
      style={[StyleSheet.absoluteFill, (phone || form === 'panel') && styles.scrim]}
      {...hiddenBehind(covered)}
      testID={testID}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessible={false}
        testID={`${testID}.outside`}
      />
      <Riser rise={rise}>
        <View
          style={[
            styles.fill,
            phone && styles.docked,
            form === 'panel' && layout === 'portrait' && styles.centred,
            lifted && { paddingBottom: keys },
          ]}
          pointerEvents="box-none"
        >
          <View
            style={[styles.page, white && styles.white, ...box]}
            accessibilityViewIsModal={!covered}
            onAccessibilityEscape={onClose}
          >
            <View {...pull}>
              <Handle />
              {head}
            </View>
            {children}
          </View>
        </View>
      </Riser>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexGrow: 0, flexShrink: 1 },
  gone: { display: 'none' },
  page: { backgroundColor: LOOK.page },
  white: { backgroundColor: tokens.colorCard },
  scrim: { backgroundColor: tokens.scrimDialog },
  docked: { justifyContent: 'flex-end' },
  centred: { justifyContent: 'center' },
  sheet: {
    overflow: 'hidden',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
  },
  dock: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    boxShadow: LOOK.layer,
  },
  dialog: { overflow: 'hidden', borderRadius: LOOK.radiusLayer, boxShadow: LOOK.layer },
  floating: {
    position: 'absolute',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: 16,
    boxShadow: LOOK.layer,
  },
  bar: {
    position: 'absolute',
    right: 4,
    width: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(60, 60, 67, 0.45)',
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    marginTop: 9,
    borderRadius: 3,
    backgroundColor: '#D7D7DF',
  },
});
