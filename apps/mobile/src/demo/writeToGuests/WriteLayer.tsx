import {
  type ReactNode,
  type RefObject,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Dimensions,
  Keyboard,
  Platform,
  Pressable,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeysUp, useWindowKeysCover } from '../../components/keyboardWatch.ts';
import { fullWindow } from '../../components/messages/conversationScrollRules.ts';
import { ScreenScroll } from '../../components/Screen.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { StayingBar } from '../../components/StayingBar.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Behind } from '../Behind.tsx';
import { wholeBarAt } from '../messages/heldAt.ts';
import { TURNED_MS, useLayerScroll, usePullToClose, useRise } from '../layerHooks.ts';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import { FootScroll } from '../phoneFoot.tsx';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { keptPlace } from './keptPlace.ts';
import { popoverLeft } from './popoverLeft.ts';
import { START_CLEAR, stepInto } from './stepInto.ts';
import { type Rests, useRest } from './useRest.ts';
import { NUDGE } from './wholeRows.ts';

export { StayingBar };

export const SHEET_TOP = 6;

export interface Spot {
  x: number;
  y: number;
  width: number;
  height: number;
}

function sameSpot(one: Spot | null, other: Spot): boolean {
  return (
    one?.x === other.x &&
    one.y === other.y &&
    one.width === other.width &&
    one.height === other.height
  );
}

/** Where a view stands in the page, asked again as the page is laid out anew and once a turn or another text size has settled. */
export function useSpot(
  root: RefObject<ViewInstance | null>,
  view: RefObject<ViewInstance | null>,
  under?: RefObject<ViewInstance | null>,
): Spot | null {
  const [spot, setSpot] = useState<Spot | null>(null);
  const { width, height, fontScale } = useWindowDimensions();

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
  }, [root, view, under, width, height, fontScale]);

  return spot;
}

export function Handle() {
  return <View style={[styles.handle, useShellLayout() !== 'phone' && styles.gone]} />;
}

/** Android's window stops short of the system bars this page is drawn under. */
export function useWholeWindow(): { width: number; height: number } {
  const { width, height } = useWindowDimensions();

  return fullWindow(Platform.OS, { width, height }, Dimensions.get('screen'));
}

export function useKeysAtFoot(short = 0): number {
  return Math.max(0, useWindowKeysCover(useWholeWindow().height, useKeysUp()) - short);
}

/** Of the blank a body ends on, nobody misses what is over this. */
const FOOT_KEPT = 25;

export interface BodyHandle {
  toEnd: () => void;
  /** To its end, and there again for as long as it is not touched. */
  stayAtEnd: () => void;
  glideTo: (y: number) => void;
  /** To its top as a drag does it: what is typed in stays out of sight until more is typed. */
  toTop: () => void;
  /** Keeps what is read where it is as something over it comes or goes, where the page is further down than `past`. */
  shift: (by: number, past?: number) => void;
  /** Scrolls as stepInto has it. */
  show: (view: ViewInstance | null, glides?: boolean) => void;
  /** Scrolls until `view` ends just over the body's end, whatever is in sight already. */
  endAt: (view: ViewInstance | null, glides: boolean) => void;
  /** Where `form` is too tall to show from `field` down, rests the field at the body's top until something is typed: left alone, the form's foot is shown and the field is not. */
  showRefused: (field: ViewInstance | null, form: ViewInstance | null) => void;
  keepPlace: () => void;
  backToPlace: () => void;
}

export function LayerBody({
  handle,
  foot,
  hugs = false,
  startsAtEnd = false,
  under = null,
  atFoot = false,
  shows = false,
  onMore,
  onSized,
  onScrolled,
  still = false,
  rests,
  children,
  testID,
}: {
  handle?: RefObject<BodyHandle | null>;
  foot: number;
  hugs?: boolean;
  startsAtEnd?: boolean;
  /** How tall a heading that scrolls with it is: where its end would cut through that, it starts at its top. */
  under?: number | null;
  /** What is too short to fill it stands at its foot. */
  atFoot?: boolean;
  shows?: boolean;
  onMore?: (more: boolean) => void;
  onSized?: (room: number, content: number) => void;
  onScrolled?: (y: number) => void;
  /** Something in it is being dragged. */
  still?: boolean;
  /** Where it may come to rest, if not just anywhere. */
  rests?: Rests | undefined;
  children: ReactNode;
  testID?: string;
}) {
  const phone = useShellLayout() === 'phone';
  const scroll = useRef<ScrollViewInstance>(null);
  const toEnd = useRef(startsAtEnd);
  const blank = Math.max(1, foot - FOOT_KEPT);
  const seen = useRef({ content: 0, room: 0, laid: false, more: false });
  const [bar, setBar] = useState({ top: 0, room: 0, content: 0 });
  const [down] = useState(() => new Animated.Value(0));
  const [place] = useState(keptPlace);
  const settle = () => {
    const { content, room } = seen.current;
    if (under == null) scroll.current?.scrollToEnd({ animated: false });
    else if (under > 0 && room > 0 && content > 0)
      scroll.current?.scrollTo({
        y: wholeBarAt({ end: Math.max(0, content - room), bar: under }),
        animated: false,
      });
  };
  useLayoutEffect(() => {
    if (!startsAtEnd) return;
    toEnd.current = true;
    settle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startsAtEnd]);
  useLayoutEffect(() => {
    if (toEnd.current && under != null) settle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [under]);
  const look = () => {
    const { content, room, more } = seen.current;
    const now = room > 0 && content - body.offset.current - room > blank;
    if (now === more) return;
    seen.current.more = now;
    onMore?.(now);
  };
  const body = useLayerScroll(scroll, {
    onTouched: () => {
      toEnd.current = false;
      place.touched();
    },
    onScrolled: (y) => {
      down.setValue(y);
      look();
      onScrolled?.(y);
      rest.moved();
    },
    onFinger: (on, down) => rest.finger(on, down),
    lands:
      rests == null
        ? undefined
        : (asked) => {
            const y = rests.at(asked, 'typing');
            const { current } = body.offset;

            return Math.abs(y - current) <= NUDGE ? current : y;
          },
  });
  const rest = useRest(scroll, body.offset, rests);

  useImperativeHandle(handle, () => ({
    toEnd: () => scroll.current?.scrollToEnd({ animated: true }),
    stayAtEnd: () => {
      toEnd.current = true;
      scroll.current?.scrollToEnd({ animated: false });
    },
    glideTo: (y) => scroll.current?.scrollTo({ y, animated: true }),
    toTop: () => {
      toEnd.current = false;
      body.hold();
      scroll.current?.scrollTo({ y: 0, animated: true });
    },
    shift: (by, past = 0) => {
      const { current } = body.offset;
      if (by !== 0 && current > past)
        scroll.current?.scrollTo({ y: Math.max(0, current + by), animated: false });
    },
    showRefused: (field, form) => {
      const all = scroll.current as unknown as ViewInstance | null;
      all?.measureInWindow((_x, top, _wide, room) => {
        form?.measureInWindow((_left, formTop, _width, high) => {
          field?.measureInWindow((_at, y) => {
            if (formTop + high - y + START_CLEAR <= room) return;
            toEnd.current = false;
            body.hold();
            scroll.current?.scrollTo({
              y: Math.max(0, body.offset.current + y - top - START_CLEAR),
              animated: true,
            });
          });
        });
      });
    },
    keepPlace: () => place.keep(body.offset.current),
    backToPlace: () => place.goBack((y) => scroll.current?.scrollTo({ y, animated: false })),
    endAt: (view, glides) => {
      toEnd.current = false;
      const all = scroll.current as unknown as ViewInstance | null;
      all?.measureInWindow((_x, top, _wide, room) => {
        view?.measureInWindow((_left, y, _width, high) => {
          const by = y + high + FOOT_KEPT - (top + room);
          scroll.current?.scrollTo({
            y: Math.max(0, body.offset.current + by),
            animated: glides,
          });
        });
      });
    },
    show: (view, glides = true) => {
      const all = scroll.current as unknown as ViewInstance | null;
      all?.measureInWindow((_x, top, _wide, room) => {
        view?.measureInWindow((_left, y, _width, high) => {
          const by = stepInto({ y, high }, { y: top, high: room });
          if (by === 0) return;
          scroll.current?.scrollTo({ y: Math.max(0, body.offset.current + by), animated: glides });
        });
      });
    },
  }));

  return (
    <>
      <FootScroll
        ref={scroll}
        foot={foot}
        style={hugs ? styles.shrink : styles.fill}
        atFoot={atFoot}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!still}
        showsVerticalScrollIndicator={shows && Platform.OS === 'android'}
        persistentScrollbar={shows}
        scrollEventThrottle={16}
        // On an iPad, iOS takes a press in a sheet's bar for its own way to the top.
        scrollsToTop={phone}
        bounces={!hugs}
        onContentSizeChange={(_, content) => {
          seen.current.content = content;
          if (shows) setBar((was) => ({ ...was, content }));
          body.laidOut();
          if (toEnd.current) settle();
          place.laidOut();
          look();
          if (seen.current.laid) onSized?.(seen.current.room, content);
          rest.moved('typing');
        }}
        onLayout={(event) => {
          const { y, height: room } = event.nativeEvent.layout;
          Object.assign(seen.current, { room, laid: true });
          if (shows) setBar((was) => ({ ...was, top: y, room }));
          body.laidOut();
          if (toEnd.current) settle();
          place.laidOut();
          onSized?.(room, seen.current.content);
          body.resized();
          look();
          rest.moved('typing');
        }}
        {...body.handlers}
        {...(rests != null &&
          rests.stops.length > 0 && { snapToOffsets: [...rests.stops], snapToEnd: false })}
        // Dragged by hand it stays where it was left until something is typed: a line that comes or goes over it would bring the cursor back. Not with the keys down: nothing would let the hold go as they rise, and they would cover the field.
        onScrollBeginDrag={() => {
          body.handlers.onScrollBeginDrag();
          if (Keyboard.isVisible()) body.hold();
        }}
        testID={testID}
      >
        <ScreenScroll.Provider value={body.screenScroll}>{children}</ScreenScroll.Provider>
      </FootScroll>
      {shows && Platform.OS !== 'android' && <StayingBar at={bar} blank={blank} down={down} />}
    </>
  );
}

const POPOVER = 380;
const MENU = 360;
const DOCK = 420;
const DIALOG = 520;
const EDGE = 16;
const OVER_TOOLS = 72;
/** Room a popover keeps over its chip if it must, above the keys or at larger text: its bar, its field and a few rows. */
const TYPED_IN = 340;
const READ_LARGE = 640;

/** A panel docks at the side of an iPad on its side; one in the `middle` stays over the dialog that opened it. */
export type Form = 'page' | 'popover' | 'menu' | 'panel' | 'middle';

function useStand(
  form: Form,
  at: Spot | null,
  drop: number,
  keys: number,
  most: number,
  tall: boolean,
  dialog: number,
  docks: number | null,
): (ViewStyle | false)[] {
  const layout = useShellLayout();
  const insets = useSafeAreaInsets();
  const { width, height } = useWholeWindow();
  const large = useStacked();
  const top = insets.top + SHEET_TOP + drop;
  if (form === 'page') return [styles.sheet, styles.fill, { marginTop: top }];
  if (layout === 'phone') {
    const room = height - top - keys;
    const high = form === 'middle' ? Math.min(most, room) : room;

    return [styles.sheet, { maxHeight: room }, tall && { height: high }];
  }
  if (form === 'panel' || form === 'middle')
    return form === 'panel' && (layout === 'landscape' || docks != null)
      ? [styles.dock, { width: docks ?? DOCK, paddingTop: insets.top }]
      : [
          styles.dialog,
          {
            width: dialog,
            marginHorizontal: (width - dialog) / 2,
            maxHeight: Math.min(most, height - keys - insets.top - insets.bottom - 2 * EDGE),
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

  return [
    styles.floating,
    { width: across, left: popoverLeft(at.x, across, width - EDGE), top: under, maxHeight: room },
  ];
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

export function Over({
  form,
  at = null,
  drop = 0,
  most = Infinity,
  tall = false,
  dialog = DIALOG,
  docks = null,
  white = false,
  grabbed = true,
  covered = false,
  beside = 'dimmed',
  onClose,
  head,
  children,
  testID,
}: {
  form: Form;
  at?: Spot | null;
  drop?: number;
  most?: number;
  tall?: boolean;
  /** How wide a panel is on an upright iPad. */
  dialog?: number;
  /** How wide a panel is that docks at the side of an upright iPad too. */
  docks?: number | null;
  white?: boolean;
  /** False where a phone's sheet is drawn with no handle over its title. */
  grabbed?: boolean;
  covered?: boolean;
  /** How the page looks beside a panel docked on an iPad on its side. */
  beside?: 'dimmed' | 'clear';
  onClose: () => void;
  head?: ReactNode;
  children: ReactNode;
  testID: string;
}) {
  const layout = useShellLayout();
  const clear = beside === 'clear' && form === 'panel' && layout === 'landscape';
  const phone = layout === 'phone';
  const { height } = useWholeWindow();
  const keys = useKeysAtFoot();
  const box = useStand(form, at, drop, keys, most, tall, dialog, docks);
  const rise = useRise(phone ? height / 2 : tokens.motionRise);
  const pull = usePullToClose(rise, phone, onClose);
  const inMiddle =
    !phone && (form === 'middle' || (form === 'panel' && layout === 'portrait' && docks == null));
  const lifted = form !== 'page' && (phone || inMiddle);

  return (
    <Behind
      covered={covered}
      style={[
        StyleSheet.absoluteFill,
        (phone || form === 'panel' || form === 'middle') && !clear && styles.scrim,
      ]}
      testID={testID}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessible={false}
        focusable={false}
        testID={`${testID}.outside`}
      />
      <Riser rise={rise}>
        <View
          style={[
            styles.fill,
            phone && styles.docked,
            inMiddle && styles.centred,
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
              {grabbed && <Handle />}
              {head}
            </View>
            {children}
          </View>
        </View>
      </Riser>
    </Behind>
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
    // As the centred panel is: iOS moves the contents of a panel that starts to clip, and a turn would take the keys off its field.
    overflow: 'hidden',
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
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    marginTop: 9,
    borderRadius: 3,
    backgroundColor: '#D7D7DF',
  },
});
