import {
  Fragment,
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  type ScrollViewProps,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  DIALOG_WIDTH,
  LAYER_WIDTH,
  sheetDragCloses,
  sheetDragSpeed,
  sheetDragStarts,
  sheetTouchHolds,
  sheetKeysCover,
  sheetPadding,
  sheetUnderKeys,
  sheetWindows,
} from '../kit/sheet.ts';
import { useLayout } from '../layout/useLayout.ts';
import { tokens } from '../theme/tokens.ts';
import { useOpenSheet } from '../openSheets.ts';
import { glide } from '../motion.ts';
import { useReducedMotion } from '../reducedMotion.ts';
import { useModalOpen } from '../updateRequired.ts';
import { pickerTookBack } from './earlyBack.ts';
import { useKeyboardTop, useKeysUp } from './keyboardWatch.ts';
import { SETTLED_MS } from './Screen.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Text } from './Text.tsx';
import { EscapeAsBack } from './EscapeAsBack.tsx';

type SheetProps = {
  open: boolean;
  /** System back and VoiceOver's escape; the sheet's own buttons close it themselves. */
  onClose: () => void;
  /** Given, a tap on the scrim closes the sheet, and a screen reader names it so. */
  scrimLabel?: string;
  /** While a request that closing would not stop runs, back, the escape and the scrim do nothing (sc-25667). */
  held?: boolean;
  /** Where screen reader focus goes back to once the sheet has gone. */
  opener: RefObject<ScreenReaderTarget | null>;
  /** Its heading takes screen reader focus as it opens, so TalkBack is given nothing to name the window by. */
  headingTakesFocus?: boolean;
  /** On a tablet on its side, a panel docked at the right edge rather than a centred card (sc-3785's overlays). */
  docked?: boolean;
  /** On a tablet, a card as wide as a focused screen's dialog, as the refusals are drawn (sc-3937). */
  wide?: boolean;
  testID?: string;
  children: ReactNode;
};

type SheetPlaces = {
  put: (id: string, sheet: ReactNode) => void;
  subscribe: (heard: () => void) => () => void;
  current: () => ReadonlyMap<string, ReactNode>;
};

const Places = createContext<SheetPlaces | null>(null);

function sheetPlaces(): SheetPlaces {
  let sheets: ReadonlyMap<string, ReactNode> = new Map();
  const listeners = new Set<() => void>();

  return {
    put: (id, sheet) => {
      const next = new Map(sheets);
      if (sheet == null) next.delete(id);
      else next.set(id, sheet);
      sheets = next;
      listeners.forEach((heard) => heard());
    },
    subscribe: (heard) => {
      listeners.add(heard);
      return () => listeners.delete(heard);
    },
    current: () => sheets,
  };
}

/** Draws every Sheet opened inside it here, so a part hidden with display: none keeps its sheet open (sc-11053). */
export function SheetsAtRoot({ children }: { children: ReactNode }) {
  const [places] = useState(sheetPlaces);

  return (
    <Places.Provider value={places}>
      {children}
      <PlacedSheets places={places} />
    </Places.Provider>
  );
}

function PlacedSheets({ places }: { places: SheetPlaces }) {
  const sheets = useSyncExternalStore(places.subscribe, places.current);

  return [...sheets].map(([id, sheet]) => <Fragment key={id}>{sheet}</Fragment>);
}

/** The app's one dialog frame (sc-8606): a bottom sheet on a phone, a centred card on a tablet. */
export function Sheet(props: SheetProps) {
  const places = useContext(Places);
  const id = useId();
  const sheet = <SheetFrame {...props} />;

  useLayoutEffect(() => {
    places?.put(id, sheet);
  });
  useLayoutEffect(() => () => places?.put(id, null), [places, id]);

  return places == null ? sheet : null;
}

function SheetFrame({
  open,
  onClose,
  scrimLabel,
  held = false,
  opener,
  headingTakesFocus = false,
  docked = false,
  wide = false,
  testID,
  children,
}: SheetProps) {
  const close = held ? () => undefined : onClose;
  // A sheet holding a request that closing would not stop stays open, as for the scrim and the escape; a push or link waits for its answer.
  useOpenSheet(open, onClose, held);
  const back = ({ timeStamp }: { timeStamp: number }) => {
    if (!pickerTookBack(timeStamp)) close();
  };
  const { kind, height } = useLayout();
  const insets = useSafeAreaInsets();
  const phone = kind === 'phone';
  const docks = docked && kind === 'tabletLandscape';
  const underKeys = sheetUnderKeys(Platform.OS, phone);
  const keysUp = useKeysUp();
  const [windowHeight, setWindowHeight] = useState<number | null>(null);
  const keysTop = useKeyboardTop();
  const keysCover = sheetKeysCover({ underKeys, keysUp, windowHeight, keysTop });
  const padding = sheetPadding({ phone, keysCover, insets });
  useFocusBack(open, opener);
  const reduced = useReducedMotion();
  const [onScreen, setOnScreen] = useState(false);
  const [laidOut, setLaidOut] = useState(false);
  const { present, scrimOpacity, frame, shift, fade } = useSheetMotion(
    open,
    { laidOut, onScreen },
    phone,
    reduced,
    height,
  );
  const drags = phone && scrimLabel != null;
  const [stripHeld, setStripHeld] = useState(false);
  const drag = useSheetDrag({
    shift,
    fade,
    reduced,
    held,
    keysCover,
    onClose,
    holdStrip: setStripHeld,
  });
  const { shown, gone } = useWindowTurn(useModalOpen(present));
  const unnamed = useUnnamedWindow(
    Platform.OS === 'android' && headingTakesFocus && shown,
    onScreen,
  );
  if (!shown && (onScreen || laidOut)) {
    setOnScreen(false);
    setLaidOut(false);
  }

  return (
    <Modal
      visible={shown}
      transparent
      animationType="none"
      // An iOS modal is portrait-only by default, and a rotation under it measures the keys sideways.
      supportedOrientations={['portrait', 'landscape']}
      // Load-bearing for the keys too: without them Android fits the modal to the bars and ends it at the keys.
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={back}
      onShow={() => setOnScreen(true)}
      onDismiss={gone}
    >
      {Platform.OS === 'android' && headingTakesFocus && <SilentWindowName />}
      <EscapeAsBack />
      {/* A modal is its own window: iOS never resizes it for the keyboard, Android not with the props above. */}
      <KeyboardAvoidingView
        style={styles.fill}
        behavior="padding"
        enabled={!underKeys}
        onLayout={(event) => {
          setWindowHeight(event.nativeEvent.layout.height);
          setLaidOut(true);
        }}
      >
        <View
          style={[
            styles.scrim,
            phone ? styles.scrimPhone : docks ? styles.scrimDocked : styles.scrimTablet,
            !docks && {
              paddingTop: padding.scrimTop,
              paddingLeft: padding.scrimLeft,
              paddingRight: padding.scrimRight,
              paddingBottom: padding.scrimBottom,
            },
          ]}
        >
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: phone ? tokens.scrimSheet : tokens.scrimDialog,
                opacity: scrimOpacity,
              },
            ]}
            pointerEvents="none"
          />
          {scrimLabel != null && (
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={close}
              disabled={held}
              accessibilityRole="button"
              accessibilityLabel={scrimLabel}
              accessibilityState={{ disabled: held }}
            />
          )}
          <Animated.View
            style={[
              styles.frame,
              phone ? styles.framePhone : docks ? styles.frameDocked : styles.frameTablet,
              !phone && !docks && wide && styles.frameWide,
              docks
                ? {
                    paddingTop: insets.top,
                    paddingRight: insets.right,
                    paddingBottom: insets.bottom,
                  }
                : { paddingBottom: padding.frameBottom },
              frame,
            ]}
            accessibilityViewIsModal
            importantForAccessibility={unnamed ? 'no-hide-descendants' : 'auto'}
            onAccessibilityEscape={close}
            onLayout={drag.onLayout}
            {...(drags ? drag.handlers : {})}
            testID={testID}
          >
            <Drags.Provider value={drags}>
              <StripHeld.Provider value={drags && stripHeld}>
                <ScrolledAway.Provider value={drag.scrolledAway}>
                  <Revealed.Provider value={!unnamed}>{children}</Revealed.Provider>
                </ScrolledAway.Provider>
              </StripHeld.Provider>
            </Drags.Provider>
            {drags && <View style={styles.grabber} pointerEvents="none" />}
            {/* The avoiding view's padding can stop short of the keys as they rise, so card shows there, never the screen. */}
            {phone && !underKeys && (
              <View style={[styles.skirt, { height }]} pointerEvents="none" />
            )}
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** A dialog's buttons as [fd]'s dialog sets them: stacked on a phone, and on a tablet a row at the card's end. */
export function SheetActions({ children }: { children: ReactNode }) {
  const phone = useLayout().kind === 'phone';

  return <View style={phone ? styles.actionsStacked : styles.actionsRow}>{children}</View>;
}

/** Keeps the Modal up until its exit has played, so the sheet can leave rather than vanish. */
function useSheetMotion(
  shown: boolean,
  window: { laidOut: boolean; onScreen: boolean },
  phone: boolean,
  reduced: boolean,
  height: number,
) {
  const { laidOut, onScreen } = window;
  const [present, setPresent] = useState(shown);
  const [scrim] = useState(() => new Animated.Value(0));
  const [shift] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(0));
  const slides = phone && !reduced;
  const travel = useRef(0);
  const [entered, setEntered] = useState(false);

  if (shown && !present) setPresent(true);
  if (entered && (!shown || !laidOut)) setEntered(false);

  useEffect(() => {
    travel.current = phone ? height : tokens.motionRise;
  });

  useEffect(() => {
    if (!present) return;
    const away = travel.current;

    if (shown) {
      // An entry started before the window's views exist is lost on an iPad, so it waits for their layout, and onShow, when it comes, replays it (sc-23267).
      if (!laidOut || onScreen) {
        scrim.setValue(0);
        fade.setValue(0);
      }
      shift.setValue(reduced ? 0 : away);
      if (!laidOut) return;

      let run: Animated.CompositeAnimation | undefined;
      const next = requestAnimationFrame(() => {
        run = Animated.parallel([
          glide(scrim, 1, tokens.motionBase),
          glide(fade, 1, slides ? 0 : tokens.motionBase),
          glide(shift, 0, slides ? tokens.motionSlow : tokens.motionBase),
        ]);
        run.start(({ finished }) => {
          if (!finished) return;
          scrim.setValue(1);
          fade.setValue(1);
          shift.setValue(0);
          setEntered(true);
        });
      });

      return () => {
        cancelAnimationFrame(next);
        run?.stop();
      };
    }

    const leave = slides || reduced ? tokens.motionBase : tokens.motionFast;
    const run = Animated.parallel([
      glide(scrim, 0, leave),
      slides ? glide(shift, away, leave) : glide(fade, 0, leave),
    ]);
    run.start(({ finished }) => {
      if (finished) setPresent(false);
    });
    return () => run.stop();
  }, [shown, laidOut, onScreen, present, slides, reduced, scrim, shift, fade]);

  // The keys' layout animation ends by setting the props React last drew, and a native fade's are 0: an iPad card that entered as the keys rose stayed unseen (sc-103134). A phone's drag still moves it.
  const still = entered && !phone;

  return {
    present,
    shift,
    fade,
    scrimOpacity: still ? 1 : scrim,
    frame: still ? STILL : { opacity: fade, transform: [{ translateY: shift }] },
  };
}

const STILL = { opacity: 1 };

type SheetDragNow = {
  shift: Animated.Value;
  fade: Animated.Value;
  reduced: boolean;
  held: boolean;
  keysCover: number | null;
  onClose: () => void;
  /** True while a finger that landed in the strip is down, so the content's scroll leaves its drag alone. */
  holdStrip: (held: boolean) => void;
};

type SheetTouch = {
  from: number;
  x0: number;
  y0: number;
  samples: { y: number; t: number }[];
  dragging: boolean;
};

/** Driven by the raw touches, which reach the frame from any child, so no responder negotiation can starve it (sc-27948). */
function sheetDrag(first: SheetDragNow) {
  let now = first;
  // The scrim fills the modal's window from its top, so the frame's y there is where a touch's pageY meets it.
  let frame = { top: 0, height: 0 };
  let touch: SheetTouch | null = null;
  let away = false;
  const back = () => {
    const { shift, fade, reduced } = now;
    if (!reduced) {
      glide(shift, 0, tokens.motionBase).start();
      return;
    }
    glide(fade, 0, tokens.motionBase / 2).start(() => {
      shift.setValue(0);
      glide(fade, 1, tokens.motionBase / 2).start();
    });
  };
  // Claimed once the drag is the sheet's, so the content under the strip does not also act on it.
  const { panHandlers } = PanResponder.create({
    onMoveShouldSetPanResponderCapture: () => touch?.dragging === true,
    onPanResponderTerminationRequest: () => false,
  });

  return {
    handlers: {
      ...panHandlers,
      onTouchStart: ({ nativeEvent }: GestureResponderEvent) => {
        const { pageX, pageY, timestamp, touches } = nativeEvent;
        if (touch?.dragging) back();
        const from = pageY - frame.top;
        const holds = sheetTouchHolds({ from, touches: touches.length, scrolled: away });
        now.holdStrip(holds);
        touch = holds
          ? {
              from,
              x0: pageX,
              y0: pageY,
              samples: [{ y: pageY, t: timestamp }],
              dragging: false,
            }
          : null;
      },
      onTouchMove: ({ nativeEvent }: GestureResponderEvent) => {
        if (touch == null) return;
        const { pageX, pageY, timestamp } = nativeEvent;
        const dy = pageY - touch.y0;
        touch.dragging ||= sheetDragStarts({ from: touch.from, dx: pageX - touch.x0, dy });
        if (!touch.dragging) return;
        touch.samples = [...touch.samples, { y: pageY, t: timestamp }];
        now.shift.setValue(Math.max(0, dy));
      },
      onTouchEnd: ({ nativeEvent }: GestureResponderEvent) => {
        const ended = touch;
        touch = null;
        now.holdStrip(false);
        if (!ended?.dragging) return;
        const closes = sheetDragCloses({
          dy: nativeEvent.pageY - ended.y0,
          vy: sheetDragSpeed(ended.samples, { y: nativeEvent.pageY, t: nativeEvent.timestamp }),
          height: frame.height,
          keysCover: now.keysCover,
          held: now.held,
        });
        if (closes) now.onClose();
        else back();
      },
      onTouchCancel: () => {
        const cancelled = touch;
        touch = null;
        now.holdStrip(false);
        if (cancelled?.dragging) back();
      },
    },
    onLayout: (event: LayoutChangeEvent) => {
      const { y, height } = event.nativeEvent.layout;
      frame = { top: y, height };
    },
    follow: (next: SheetDragNow) => {
      now = next;
    },
    scrolledAway: (scrolled: boolean) => {
      away = scrolled;
    },
  };
}

/** A phone sheet that closes on a tap outside follows a drag down from its top strip, and closes past half or on a flick (sc-27948). */
function useSheetDrag(now: SheetDragNow) {
  const [drag] = useState(() => sheetDrag(now));
  useLayoutEffect(() => drag.follow(now));

  return drag;
}

/** Every modal window in the app, wherever it is drawn: iOS has one stack of them, not one per SheetsAtRoot. */
const appWindows = sheetWindows();

/** Settles once every sheet's window has gone: the system share sheet presented over a window still leaving goes with it. */
export const sheetsGone = (): Promise<void> => appWindows.cleared();

/** iOS cannot put a window up while another is going, so a modal waits its turn; `gone` is its onDismiss (sc-23267). */
export function useWindowTurn(wanted: boolean): { shown: boolean; gone: () => void } {
  const id = useId();
  const waits = useSyncExternalStore(appWindows.subscribe, () => appWindows.waits(id));
  const shown = wanted && !waits;
  const gone = useCallback(() => appWindows.lower(id), [id]);

  useLayoutEffect(() => {
    if (shown) {
      appWindows.raise(id);
      return;
    }
    if (Platform.OS !== 'ios') {
      appWindows.lower(id);
      return;
    }
    // onDismiss comes once iOS has taken the window down; the timer keeps a lost one from holding every sheet back.
    const lost = setTimeout(() => appWindows.lower(id), SETTLED_MS);

    return () => clearTimeout(lost);
  }, [id, shown]);
  useLayoutEffect(() => gone, [gone]);

  return { shown, gone };
}

/** Hidden until TalkBack has announced the window, counted from when Android has put it up and, as it opens, `arriving` ms more while it slides or fades in, so a heading that takes focus is read once, when focus reaches it; a new `step` in a window that stays up hides it again. Hiding does not stop Android naming the window by its first text: `SilentWindowName` does that (sc-11032). */
export function useUnnamedWindow(
  hides: boolean,
  onScreen: boolean,
  step: unknown = null,
  arriving = 0,
): boolean {
  const [announced, setAnnounced] = useState<{ step: unknown } | null>(null);
  if (!onScreen && announced != null) setAnnounced(null);
  const waiting = announced == null || announced.step !== step;
  const opening = announced == null;

  useEffect(() => {
    if (!hides || !onScreen || !waiting) return;
    const wait = (opening ? arriving : 0) + SETTLED_MS / 2;
    const shown = setTimeout(() => setAnnounced({ step }), wait);

    return () => clearTimeout(shown);
  }, [hides, onScreen, waiting, opening, arriving, step]);

  return hides && waiting;
}

// onShow comes as an Android window starts to slide or fade in, RN's modal animations run config_shortAnimTime, and TalkBack names the window once it has arrived.
export const WINDOW_ARRIVES_MS = 200;

// U+200B: a name TalkBack speaks as nothing.
const SILENT = '\u200b';

/** Android names a window by the first text it holds, hidden or not, and TalkBack said that name ("Cancel", "Turn") on its own before focus reached the title (sc-11032). */
export function SilentWindowName() {
  return (
    <View
      style={styles.windowName}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text accessible={false} importantForAccessibility="no">
        {SILENT}
      </Text>
    </View>
  );
}

const Revealed = createContext(true);

const Drags = createContext(false);

const StripHeld = createContext(false);

const ScrolledAway = createContext<(scrolled: boolean) => void>(() => undefined);

/** A sheet's scrolling content. A press on a control acts with the keyboard up, as on a screen, and a press on empty space still closes it (sc-104480). It holds still while a finger that landed in the sheet's top strip is down, or Android's scroll takes the drag and the sheet never moves (sc-27948). With `holdsHeading`, the sheet's heading scrolls inside it, so while it is scrolled from its top a drag in the strip scrolls it back rather than moving the sheet; on a sheet that drags, it starts under the grabber's own strip, which never scrolls and which Android's scroll never sees a finger land in, so a drag down there while scrolled takes the content back to its top (sc-95217). */
export function SheetScrollView({
  holdsHeading = false,
  ...props
}: ScrollViewProps & { holdsHeading?: boolean }) {
  const drags = useContext(Drags);
  const held = useContext(StripHeld);
  const scrolledAway = useContext(ScrolledAway);
  const [away, setAway] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const landed = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!holdsHeading) return;

    return () => scrolledAway(false);
  }, [holdsHeading, scrolledAway]);

  const scroll = (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      {...props}
      ref={scrollRef}
      scrollEnabled={!held && props.scrollEnabled !== false}
      {...(holdsHeading
        ? {
            scrollEventThrottle: 16,
            onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
              const scrolled = event.nativeEvent.contentOffset.y > 0;
              scrolledAway(scrolled);
              setAway(scrolled);
              props.onScroll?.(event);
            },
          }
        : {})}
    />
  );
  if (!holdsHeading || !drags) return scroll;

  return (
    <>
      <View
        style={[styles.strip, away && styles.stripScrolled]}
        onTouchStart={({ nativeEvent }) => {
          landed.current = { x: nativeEvent.pageX, y: nativeEvent.pageY };
        }}
        onTouchMove={({ nativeEvent }) => {
          const from = landed.current;
          if (from == null || !away) return;
          const dy = nativeEvent.pageY - from.y;
          if (dy <= 0 || !sheetDragStarts({ from: 0, dx: nativeEvent.pageX - from.x, dy })) return;
          landed.current = null;
          scrollRef.current?.scrollTo({ y: 0, animated: true });
        }}
        onTouchEnd={() => {
          landed.current = null;
        }}
        onTouchCancel={() => {
          landed.current = null;
        }}
      />
      {scroll}
    </>
  );
}

/** False while a sheet that names no window hides its content, so a heading waits to take focus until it can (sc-11032). */
export function useSheetRevealed(): boolean {
  return useContext(Revealed);
}

/** Hands screen reader focus back to `opener` once a sheet or dialog that was open has gone (WCAG 2.4.3). */
export function useFocusBack(open: boolean, opener: RefObject<ScreenReaderTarget | null>): void {
  const wasOpen = useRef(open);

  useEffect(() => {
    const closed = wasOpen.current && !open;
    wasOpen.current = open;
    if (!closed) return;

    const focus = setTimeout(() => moveScreenReaderFocus(opener.current), SETTLED_MS);

    return () => clearTimeout(focus);
  }, [open, opener]);
}

const GRABBER_HEIGHT = 5;

/** The grabber's strip, as tall as the space above it, the grabber and the same space below. */
export const SHEET_GRABBER_STRIP = tokens.spaceSm * 2 + GRABBER_HEIGHT;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // Above everything else in the window, so Android, which orders a window's texts top to bottom, takes it first.
  windowName: { position: 'absolute', top: -1, left: 0, width: 1, height: 1, opacity: 0 },
  scrim: { flex: 1 },
  scrimPhone: { justifyContent: 'flex-end' },
  scrimTablet: {
    justifyContent: 'center',
    padding: tokens.spaceXxl,
  },
  frame: {
    flexShrink: 1,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  framePhone: {
    borderBottomWidth: 0,
    borderTopLeftRadius: tokens.radiusSheet,
    borderTopRightRadius: tokens.radiusSheet,
  },
  scrimDocked: { alignItems: 'flex-end' },
  frameDocked: { flexGrow: 1, width: 420, borderWidth: 0, borderLeftWidth: 1 },
  frameTablet: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: DIALOG_WIDTH,
    borderRadius: tokens.radiusCardPhone,
  },
  frameWide: { maxWidth: LAYER_WIDTH },
  actionsStacked: { gap: tokens.spaceSm },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: tokens.spaceMd,
  },
  grabber: {
    position: 'absolute',
    top: tokens.spaceSm,
    alignSelf: 'center',
    width: 40,
    height: GRABBER_HEIGHT,
    borderRadius: 2.5,
    backgroundColor: tokens.colorControlBorder,
  },
  // Its hairline shows only while the content is scrolled from its top, so the cut reads as more above.
  strip: {
    height: SHEET_GRABBER_STRIP,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorCard,
    backgroundColor: tokens.colorCard,
  },
  stripScrolled: { borderBottomColor: tokens.colorBorder },
  skirt: {
    position: 'absolute',
    top: '100%',
    left: -1,
    right: -1,
    backgroundColor: tokens.colorCard,
  },
});
