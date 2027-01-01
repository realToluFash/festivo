import { useIsFocused } from 'expo-router';
import {
  createContext,
  createRef,
  type ReactNode,
  type Ref,
  type RefObject,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  type ScrollViewInstance,
  type ScrollViewProps,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { remeasureAfter } from './anchorRemeasure.ts';
import { windowArrival, WindowArriving } from './openedFocus.ts';
import {
  BodyTop,
  OwnWindowOrigin,
  SETTLED_MS,
  ScreenScroll,
  bothRefs,
  useBodyScreenScroll,
  useFocusOnAnswer,
  useWindowOrigin,
} from './Screen.tsx';
import { useFocusedFieldInSight } from './focusedFieldInSight.ts';
import { reachableOffset } from './reachableOffset.ts';
import { moveScreenReaderFocus, type ScreenReaderTarget } from './screenReaderFocus.ts';
import {
  SilentWindowName,
  WINDOW_ARRIVES_MS,
  useFocusBack,
  useUnnamedWindow,
  useWindowTurn,
} from './Sheet.tsx';
import { Text, type TextHandle } from './Text.tsx';
import { Toast } from './Toast.tsx';
import { useKeysUp } from './keyboardWatch.ts';
import { TURNS_WITH_THE_APP } from '../layout/orientations.ts';
import { useReducedMotion } from '../reducedMotion.ts';
import {
  keptSide,
  menuButton,
  menuSide,
  menuTall,
  nextHeld,
  type HeldSide,
} from '../kit/anchoredMenu.ts';
import { DOCKED_SHEET_WIDTH, tabletSheetScrim } from '../kit/sheet.ts';
import { tokens } from '../theme/tokens.ts';
import { useOpenSheet } from '../openSheets.ts';
import { useModalOpen } from '../updateRequired.ts';
import { Glyph } from './Glyph.tsx';
import { AskLayer, type AskProps } from './AskLayer.tsx';
import { pickerTookBack } from './listPickerBack.ts';
import { TextAction } from './SummaryRows.tsx';
import { menuFigure } from './menuFigure.ts';
import { FocusNav, type FocusVerb } from './FocusNav.tsx';
import { useShellLayout } from './settingsShell.ts';
import { EscapeAsBack, type KeysBackAsk } from './EscapeAsBack.tsx';
import { useSystemBack } from './useSystemBack.ts';

export { AskLayer, type AskProps } from './AskLayer.tsx';

type Opener = RefObject<ScreenReaderTarget | null>;

const stay = () => {};

/** A window taken down with its page is still going for a moment, and iOS loses one put up meanwhile. */
const going = { until: 0 };
const GOING_MS = SETTLED_MS * 2;

function useClearOfGoing(): boolean {
  const [clear, setClear] = useState(false);

  useEffect(() => {
    const wait = setTimeout(() => setClear(true), Math.max(0, going.until - Date.now()));

    return () => clearTimeout(wait);
  }, []);

  return clear;
}

/** True from when `up` turns true until SETTLED_MS later, and false while it is false. */
function useArriving(up: boolean): boolean {
  const [arrived, setArrived] = useState(false);
  if (!up && arrived) setArrived(false);

  useEffect(() => {
    if (!up) return;
    const settled = setTimeout(() => setArrived(true), SETTLED_MS);

    return () => clearTimeout(settled);
  }, [up]);

  return up && !arrived;
}

/** Up only while its page is the one showing; an Ask or a menu closes when another page comes over it, a task's screen waits. */
function Window({
  open,
  onClose,
  onBack = onClose,
  opener,
  slides = false,
  waitsAway = false,
  onShow,
  origin,
  keysBack,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onBack?: () => void;
  opener: Opener;
  slides?: boolean;
  waitsAway?: boolean;
  onShow?: () => void;
  keysBack?: KeysBackAsk | undefined;
  /** Kept at where this window's top measures, as `useWindowOrigin` reads it inside. */
  origin?: RefObject<number> | undefined;
  children: ReactNode;
}) {
  useFocusBack(open, opener);
  useOpenSheet(open, onClose);
  const reduced = useReducedMotion();
  const here = useIsFocused();
  const clear = useClearOfGoing();
  const { shown, gone } = useWindowTurn(useModalOpen(open && here && clear));
  // A picker's closing window hands its Back to the activity, past this one: unheard here, it takes the page beneath too (qa4 #217437).
  useSystemBack(shown, onBack);
  const slidesIn = slides && Platform.OS === 'android';
  const arriving = useArriving(shown && slidesIn);
  const showing = useRef(false);

  useLayoutEffect(() => {
    showing.current = shown;
  }, [shown]);
  useLayoutEffect(
    () => () => {
      if (showing.current) going.until = Date.now() + GOING_MS;
    },
    [],
  );
  useEffect(() => {
    if (open && !here && !waitsAway) onClose();
  }, [open, here, waitsAway, onClose]);

  return (
    <Modal
      visible={shown}
      transparent
      animationType={reduced ? 'none' : slides ? 'slide' : 'fade'}
      supportedOrientations={TURNS_WITH_THE_APP}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (!pickerTookBack()) onBack();
      }}
      onShow={onShow}
      onDismiss={gone}
    >
      {Platform.OS === 'android' && <SilentWindowName />}
      <WindowArriving.Provider value={windowArrival(slidesIn, arriving)}>
        <OwnWindowOrigin arrived={shown && !arriving} originRef={origin}>
          {keysBack == null ? (
            children
          ) : (
            <EscapeAsBack keysBack={keysBack}>{children}</EscapeAsBack>
          )}
        </OwnWindowOrigin>
      </WindowArriving.Provider>
      {keysBack == null && <EscapeAsBack />}
    </Modal>
  );
}

export const ASK_WIDTH = 340;

/** An Ask from a page: a dialog in a window of its own, and `over` it a menu it opens, in the same window. */
export function Ask({
  open,
  opener,
  over,
  origin,
  ...ask
}: AskProps & {
  open: boolean;
  opener: Opener;
  over?: Layer | null;
  /** Kept at where the Ask's window's top measures. */
  origin?: RefObject<number> | undefined;
}) {
  return (
    <Window open={open} onClose={over?.onClose ?? ask.onKeep} opener={opener} origin={origin}>
      {open && <AskLayer covered={over != null} {...ask} />}
      {open && over?.layer}
    </Window>
  );
}

export type { FocusVerb } from './FocusNav.tsx';

export interface Layer {
  layer: ReactNode;
  onClose: () => void;
}

interface BodyScroll {
  ref: RefObject<ScrollViewInstance | null>;
  scrollEventThrottle: number;
  onLayout: (event: LayoutChangeEvent) => void;
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onTouchStart: () => void;
  onTouchEnd: () => void;
  onTouchCancel: () => void;
  onScrollBeginDrag: () => void;
  onScrollEndDrag: () => void;
  onMomentumScrollBegin: () => void;
  onMomentumScrollEnd: () => void;
}

const BodyScrollContext = createContext<BodyScroll | null>(null);

/** A `fills` body's own scroller: the focused screen keeps a tapped field, its label and the line under it, above the keys and any bar pinned under the scroller (sc-116514). */
export function FocusedBodyScroll(props: Omit<ScrollViewProps, keyof BodyScroll>) {
  const body = useContext(BodyScrollContext);

  return <ScrollView {...props} {...body} />;
}

/** A task's own screen: Cancel, the title and the verb across the top; the whole screen on a phone, a sheet on an iPad. */
export function FocusedScreen({
  open,
  title,
  verb,
  back,
  cancels = true,
  cancelLabel,
  waits = false,
  onCancel,
  cancelTestID,
  opener,
  ask,
  over,
  quiet = false,
  toast,
  scrollRef,
  toTop = 0,
  fills = false,
  docked = false,
  gap = tokens.spaceLg,
  keysBack,
  children,
  testID,
}: {
  open: boolean;
  title: string;
  verb: FocusVerb | null;
  back?: string | undefined;
  /** False for a sheet that applies what is tapped: nothing at the left, and the verb closes it. */
  cancels?: boolean;
  cancelLabel?: string | undefined;
  /** True while a save is out: Cancel, the escape and the scrub wait in Ink 3 until it answers. */
  waits?: boolean;
  onCancel: () => void;
  cancelTestID?: string;
  opener: Opener;
  ask?: AskProps | null;
  /** Drawn over the screen in its own window, as the Ask is, since iOS shows one window at a time. */
  over?: Layer | null;
  /** The header is out of TalkBack's reach while the screen says so (sc-104673). */
  quiet?: boolean;
  toast?: { words: string; onClose: () => void } | null;
  scrollRef?: Ref<ScrollViewInstance>;
  /** Each time it changes, the body goes back to its top, where a notice answering the verb shows (sc-74540). */
  toTop?: number;
  /** The body brings its own scroller, sized `flexGrow: 1, flexShrink: 1`: a tablet sheet takes its height from it, so `flex: 1` draws it at none. A FocusedBodyScroll keeps its focused field above the keys. */
  fills?: boolean;
  docked?: boolean;
  gap?: number;
  keysBack?: KeysBackAsk | undefined;
  children: ReactNode;
  testID?: string;
}) {
  const layout = useShellLayout();
  const [onScreen, setOnScreen] = useState(false);
  if (!open && onScreen) setOnScreen(false);
  const insets = useSafeAreaInsets();
  const phone = layout === 'phone';
  const docks = docked && layout === 'landscape';
  const fullHeight = phone || docks;
  const asking = ask != null;
  const covered = asking || over != null;
  const { heading, shown, hidden, focus } = useTitleTakesFocus(title, onScreen, covered);
  const keysUp = useKeysUp();
  const bottom = phone || (docks && !keysUp) ? insets.bottom : 0;
  // The avoiding view's padding already holds the keys' whole height, the system bar's strip included (sc-7579).
  const pinnedBottom = keysUp ? 0 : bottom;
  const cancel = waits ? stay : onCancel;
  const close = asking ? ask.onKeep : over != null ? over.onClose : cancel;
  const pickerWindowBack = !asking && keysBack?.asks ? keysBack.onWindowBack : undefined;
  const backFromWindow = pickerWindowBack == null ? close : () => pickerWindowBack(close);
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const origin = useRef(0);
  const screenScroll = useBodyScreenScroll(scroll, offset, origin);
  const {
    hold: holdField,
    resized,
    scrolled,
    touched,
    dragged,
    glided,
  } = useFocusedFieldInSight(scroll, offset, origin, screenScroll.answeringNow);
  const [bodyScroll] = useState<BodyScroll>(() => ({
    ref: scroll,
    scrollEventThrottle: 16,
    onLayout: () => {
      resized();
      screenScroll.resized.forEach((follow) => follow());
    },
    onScroll: (event) => {
      offset.current = event.nativeEvent.contentOffset.y;
      scrolled();
      screenScroll.scrolled.forEach((landed) => landed(offset.current));
    },
    onTouchStart: () => touched(true),
    onTouchEnd: () => touched(false),
    onTouchCancel: () => touched(false),
    onScrollBeginDrag: () => dragged(true),
    onScrollEndDrag: () => dragged(false),
    onMomentumScrollBegin: () => glided(true),
    onMomentumScrollEnd: () => glided(false),
  }));
  const reduced = useReducedMotion();
  const wentToTop = useRef(toTop);

  useEffect(() => {
    if (toTop === wentToTop.current) return;

    wentToTop.current = toTop;
    holdField();
    scroll.current?.scrollTo({ y: 0, animated: !reduced });
  }, [toTop, reduced, holdField]);

  return (
    <Window
      open={open}
      onClose={close}
      onBack={backFromWindow}
      opener={opener}
      slides={phone}
      waitsAway
      onShow={() => setOnScreen(true)}
      origin={origin}
      keysBack={keysBack}
    >
      {/* Whatever the keys take from the bottom stays the screen's white, or the dimmed page on an iPad. */}
      <KeyboardAvoidingView
        style={[styles.fill, phone ? styles.screen : styles.dimmed]}
        behavior="padding"
      >
        <View
          style={[
            styles.fill,
            docks && styles.dockedScrim,
            !fullHeight && [styles.sheetScrim, tabletSheetScrim({ keysUp, insets })],
          ]}
        >
          <View
            style={[
              phone ? styles.screen : [styles.sheet, styles.sheetUp],
              fullHeight && { paddingTop: insets.top },
              docks && [styles.dockedSheet, { paddingRight: insets.right }],
            ]}
            accessibilityViewIsModal
            onAccessibilityEscape={cancel}
            accessibilityElementsHidden={covered}
            importantForAccessibility={covered || hidden ? 'no-hide-descendants' : 'auto'}
            ref={shown}
            testID={testID}
          >
            <FocusNav
              key={`${back ?? ''}:${title}`}
              title={title}
              titleRef={heading}
              verb={verb}
              back={back}
              cancels={cancels}
              cancelLabel={cancelLabel}
              waits={waits}
              onCancel={cancel}
              cancelTestID={cancelTestID}
              quiet={quiet}
            />
            {fills ? (
              <View
                style={[
                  fullHeight ? styles.fill : styles.sheetFill,
                  { paddingBottom: pinnedBottom },
                ]}
              >
                <BodyScrollContext.Provider value={bodyScroll}>
                  <ScreenScroll.Provider value={screenScroll}>
                    <TitleFocus.Provider value={focus}>{children}</TitleFocus.Provider>
                  </ScreenScroll.Provider>
                </BodyScrollContext.Provider>
              </View>
            ) : (
              <ScrollView
                {...bodyScroll}
                ref={bothRefs(scroll, scrollRef)}
                style={fullHeight ? styles.fill : styles.sheetBody}
                contentContainerStyle={[
                  styles.body,
                  { gap, paddingBottom: bottom + tokens.space5xl },
                ]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <ScreenScroll.Provider value={screenScroll}>
                  <TitleFocus.Provider value={focus}>{children}</TitleFocus.Provider>
                </ScreenScroll.Provider>
              </ScrollView>
            )}
          </View>
          {toast != null && (
            <View style={[styles.toast, { bottom: Math.max(insets.bottom, tokens.spaceLg) }]}>
              <Toast key={toast.words} words={toast.words} onClose={toast.onClose} />
            </View>
          )}
          {covered && (
            <View style={[StyleSheet.absoluteFill, styles.overSheet]} pointerEvents="box-none">
              {over?.layer}
              {asking && <AskLayer {...ask} />}
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Window>
  );
}

/** Where a focused screen's title focus goes: `first` takes it in the title's place while `coming` (sc-11032). */
export interface TitleFocusing {
  first: RefObject<ViewInstance | null>;
  /** Focus has not yet moved for this step, so whatever holds `first` now is read as focus lands on it. */
  coming: () => boolean;
}

export const TitleFocus = createContext<TitleFocusing | null>(null);

function titleFocusing(): TitleFocusing & { moved: () => void; restart: () => void } {
  let moved = false;

  return {
    first: createRef<ViewInstance>(),
    coming: () => !moved,
    moved: () => {
      moved = true;
    },
    restart: () => {
      moved = false;
    },
  };
}

/** Once its window is up, and again with each new title in a window that stays up, the title takes screen reader focus, or `first` when it is there as focus moves; nothing moves while an ask covers the screen (sc-11032). */
function useTitleTakesFocus(
  title: string,
  onScreen: boolean,
  covered: boolean,
): {
  heading: RefObject<TextHandle | null>;
  shown: RefObject<ViewInstance | null>;
  hidden: boolean;
  focus: TitleFocusing;
} {
  const heading = useRef<TextHandle>(null);
  const reduced = useReducedMotion();
  const hidden = useUnnamedWindow(
    Platform.OS === 'android',
    onScreen,
    title,
    reduced ? 0 : WINDOW_ARRIVES_MS,
  );
  const step = onScreen && !hidden ? title : undefined;
  const asked = useRef(covered);
  const [focus] = useState(titleFocusing);
  useEffect(() => {
    asked.current = covered;
  });
  useEffect(() => focus.restart(), [focus, step]);

  // Read only as focus moves, since `shown` is the screen: the move is what ends `coming`.
  const target = useMemo<RefObject<ScreenReaderTarget | null>>(
    () => ({
      get current() {
        focus.moved();
        return asked.current ? null : (focus.first.current ?? heading.current);
      },
    }),
    [focus],
  );
  // In the gap between the reveal and the move, TalkBack names the window or puts its own focus back, and the title is heard twice.
  const { shown } = useFocusOnAnswer(step, target, Platform.OS === 'android' ? 0 : SETTLED_MS);

  return { heading, shown, hidden, focus };
}

export interface MenuChoice<T extends string> {
  value: T;
  word: string;
  count: number;
}

const MENU_WIDTH = 220;
const MENU_EDGE = 1;

export interface Anchor {
  x: number;
  /** Its opener's foot. */
  y: number;
  width: number;
  /** Its opener's top, for a menu with no room under it to sit above. */
  top: number;
}

export function anchorUnder(trigger: RefObject<ViewInstance | null>, then: (at: Anchor) => void) {
  trigger.current?.measureInWindow((x, y, width, height) =>
    then({ x, y: y + height, width, top: y }),
  );
}

/** An open menu's anchor, measured again once a turned window settles or the offline band moves the frame's body; a button the turn took away closes it. */
export function useAnchorFollowsTurn(
  trigger: RefObject<ViewInstance | null>,
  open: boolean,
  then: (at: Anchor | null) => void,
) {
  const { width, height } = useWindowDimensions();
  const bodyTop = useContext(BodyTop);
  const was = useRef({ width, height, bodyTop });

  useEffect(() => {
    const now = { width, height, bodyTop };
    const after = remeasureAfter(was.current, now, open, SETTLED_MS);
    was.current = now;
    if (after == null) return;
    const wait = setTimeout(() => {
      if (trigger.current == null) then(null);
      else anchorUnder(trigger, then);
    }, after);

    return () => clearTimeout(wait);
  }, [width, height, bodyTop, open, trigger, then]);
}

interface MenuProps {
  at: Anchor | null;
  onClose: () => void;
  width?: number;
  align?: 'start' | 'end';
  /** How far from what opened it, under it or above it. */
  below?: number;
  /** Where it must end above, in measureInWindow's frame as `at` is: the keys' top less a gap; the window's foot otherwise. */
  floor?: number | null;
  /** Above the scrolling items: a search field. */
  head?: ReactNode;
  /** Where its items are to be scrolled, held as they lay out until it is reached or a drag takes over; a new object asks again. */
  bringTo?: { y: number } | null;
  /** Where its items are scrolled to, as they scroll. */
  onOffset?: (offset: number) => void;
  /** Out of TalkBack's reach while its window arrives, so its own first focus finds nothing. */
  hidden?: boolean;
  /** Close the menu alone out of TalkBack's reach, so its own first focus can only find the menu. */
  outsideHidden?: boolean;
  children: ReactNode;
  testID?: string;
}

/** A menu under what opened it, its right edge in line, or above it when it does not fit under it and above has more room; capped at its room, it scrolls inside with a fade at its foot. */
export function AnchoredMenu({
  opener,
  over,
  first,
  ...menu
}: MenuProps & {
  opener: Opener;
  /** Drawn over the menu in its window, as FocusedScreen's `over` is. */
  over?: ReactNode;
  /** The first row, where TalkBack's focus lands as the menu opens rather than on Close the menu (sc-52641). */
  first?: RefObject<ScreenReaderTarget | null>;
}) {
  const open = menu.at != null;
  const [onScreen, setOnScreen] = useState(false);
  if (!open && onScreen) setOnScreen(false);
  const reduced = useReducedMotion();
  const arriving = useUnnamedWindow(
    Platform.OS === 'android' && first != null,
    onScreen,
    null,
    reduced ? 0 : WINDOW_ARRIVES_MS,
  );
  const landed = onScreen && first != null && !arriving;
  const [focused, setFocused] = useState(false);
  if (!landed && focused) setFocused(false);

  // TalkBack's own first focus can still come after the window has arrived, and Close the menu comes first in the tree, so it stays out of reach until focus is on the first row (sc-52641, #53461).
  useEffect(() => {
    if (!landed || Platform.OS !== 'android') return;
    const wait = setTimeout(() => moveScreenReaderFocus(first.current));
    const reached = setTimeout(() => setFocused(true), SETTLED_MS);

    return () => {
      clearTimeout(wait);
      clearTimeout(reached);
    };
  }, [landed, first]);

  return (
    <Window open={open} onClose={menu.onClose} opener={opener} onShow={() => setOnScreen(true)}>
      <MenuLayer
        {...menu}
        hidden={arriving}
        outsideHidden={Platform.OS === 'android' && first != null && !focused}
      />
      {over}
    </Window>
  );
}

/** AnchoredMenu's menu without a window of its own, for a window that is already up: an Ask's. */
export function MenuLayer({
  at,
  onClose,
  width = MENU_WIDTH,
  align = 'end',
  below = tokens.spaceXxs,
  floor = null,
  head,
  bringTo = null,
  onOffset,
  hidden = false,
  outsideHidden = false,
  children,
  testID,
}: MenuProps) {
  const { t } = useTranslation();
  const frame = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const origin = useWindowOrigin();
  const [seen, setSeen] = useState({ head: 0, panel: 0, content: 0, offset: 0 });
  const [held, setHeld] = useState<HeldSide | null>(null);
  const [layer, setLayer] = useState<number | null>(null);
  const button = menuButton(at);
  const side = menuSide({
    under: at?.y ?? 0,
    over: at?.top ?? 0,
    gap: below,
    floor,
    origin,
    ceiling: insets.top,
    layer: layer ?? 0,
    bar: Math.max(insets.bottom, tokens.spaceLg),
    tall: menuTall(seen, MENU_EDGE),
    above: keptSide(held, button),
  });
  const more = seen.content - seen.offset - seen.panel > 1;

  const hold = nextHeld(held, button, side, seen.content > 0);
  if (hold !== held) setHeld(hold);
  const reach = hidden ? 'no-hide-descendants' : 'auto';
  const scroll = useRef<ScrollViewInstance>(null);
  const asked = useRef(bringTo);
  const wanted = useRef(bringTo?.y ?? null);
  const measured = useRef(false);
  const bring = (content: number, panel: number) => {
    if (wanted.current == null) return;
    const y = reachableOffset(wanted.current, content, panel);
    scroll.current?.scrollTo({ y, animated: false });
    if (measured.current && y === wanted.current) wanted.current = null;
  };

  // The sizes seen before the ask are the items it replaced, and they can reach the offset the new items will not yet, so it is only reached once the new items are measured (sc-75211, #77053).
  useLayoutEffect(() => {
    if (asked.current !== bringTo) {
      asked.current = bringTo;
      wanted.current = bringTo?.y ?? null;
      measured.current = false;
    }
    bring(seen.content, seen.panel);
  }, [bringTo, seen.content, seen.panel]);

  return (
    <>
      <Pressable
        style={StyleSheet.absoluteFill}
        onLayout={(event) => setLayer(event.nativeEvent.layout.height)}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t('frame.closeMenu')}
        importantForAccessibility={outsideHidden ? 'no-hide-descendants' : reach}
      />
      {at != null && layer != null && (
        <View
          style={[
            styles.menu,
            {
              top: side.top,
              left: menuLeft(at, width, align, frame.width),
              width,
              maxHeight: side.most,
            },
          ]}
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          importantForAccessibility={reach}
          testID={testID}
        >
          <View style={styles.menuClip}>
            <View
              onLayout={(event) => {
                const headHeight = event.nativeEvent.layout.height;
                setSeen((now) => (now.head === headHeight ? now : { ...now, head: headHeight }));
              }}
            >
              {head}
            </View>
            <ScrollView
              ref={scroll}
              bounces={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.menuBody}
              scrollEventThrottle={16}
              onLayout={(event) => {
                const panel = event.nativeEvent.layout.height;
                setSeen((now) => (now.panel === panel ? now : { ...now, panel }));
              }}
              onContentSizeChange={(_width, content) => {
                measured.current = true;
                bring(content, seen.panel);
                setSeen((now) => (now.content === content ? now : { ...now, content }));
              }}
              onScroll={(event) => {
                const offset = event.nativeEvent.contentOffset.y;
                setSeen((now) => ({ ...now, offset }));
                onOffset?.(offset);
              }}
              onScrollBeginDrag={() => {
                wanted.current = null;
              }}
            >
              {children}
            </ScrollView>
            {more && <MenuFade />}
          </View>
        </View>
      )}
    </>
  );
}

function MenuFade() {
  return (
    <View style={styles.menuFade} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="menuFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={tokens.colorCard} stopOpacity={0} />
            <Stop offset="1" stopColor={tokens.colorCard} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#menuFade)" />
      </Svg>
    </View>
  );
}

/** The filter beside a header: the word and its count, and a menu anchored under it with a tick on the current. */
export function FilterMenu<T extends string>({
  choices,
  value,
  onChoose,
  name,
  testID,
}: {
  choices: readonly MenuChoice<T>[];
  value: T;
  onChoose: (value: T) => void;
  name: string;
  testID: string;
}) {
  const { i18n } = useTranslation();
  const trigger = useRef<ViewInstance>(null);
  const first = useRef<ViewInstance>(null);
  const [at, setAt] = useState<Anchor | null>(null);
  useAnchorFollowsTurn(trigger, at != null, setAt);
  const current = choices.find((choice) => choice.value === value) ?? choices[0];
  const figure = menuFigure(i18n, current?.count ?? 0);
  const close = () => setAt(null);

  return (
    <>
      <TextAction
        ref={trigger}
        label={`${current?.word ?? ''} · ${figure}`}
        after="down"
        onPress={() => anchorUnder(trigger, setAt)}
        accessibilityLabel={`${name}: ${current?.word ?? ''}, ${figure}`}
        testID={testID}
      />
      <AnchoredMenu at={at} onClose={close} opener={trigger} first={first}>
        {choices.map((choice, index) => (
          <MenuRow
            key={choice.value}
            ref={index === 0 ? first : undefined}
            choice={choice}
            figure={menuFigure(i18n, choice.count)}
            on={choice.value === value}
            onPress={() => {
              close();
              onChoose(choice.value);
            }}
            testID={`${testID}.${choice.value}`}
          />
        ))}
      </AnchoredMenu>
    </>
  );
}

function menuLeft(at: Anchor, width: number, align: 'start' | 'end', across: number): number {
  if (align === 'start' && at.x + width <= across - tokens.spaceXxl) return at.x;
  return Math.max(tokens.spaceLg, at.x + at.width - width);
}

function MenuRow<T extends string>({
  ref,
  choice,
  figure,
  on,
  onPress,
  testID,
}: {
  ref?: Ref<ViewInstance> | undefined;
  choice: MenuChoice<T>;
  figure: string;
  on: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.menuRow, pressed && styles.menuPressed]}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${choice.word}, ${figure}`}
      testID={testID}
    >
      <View style={styles.menuTick}>
        {on && <Glyph name="tick" size={16} ink={tokens.colorAccentText} weight={2.6} />}
      </View>
      <Text
        size={16}
        weight={on ? 'semibold' : 'medium'}
        accessible={false}
        style={[styles.grow, on && styles.accent]}
      >
        {choice.word}
      </Text>
      <Text size={15} weight="medium" accessible={false} style={[styles.secondary, styles.count]}>
        {figure}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  pressed: { opacity: tokens.opacityPressed },
  screen: { flex: 1, backgroundColor: tokens.colorCard },
  sheetScrim: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockedScrim: { alignItems: 'flex-end' },
  dimmed: { backgroundColor: tokens.scrimDialog },
  sheet: {
    width: '100%',
    maxWidth: 540,
    maxHeight: '100%',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
  },
  dockedSheet: {
    flex: 1,
    width: DOCKED_SHEET_WIDTH,
    borderWidth: 0,
    borderLeftWidth: 1,
    borderRadius: 0,
  },
  sheetUp: {
    ...tokens.elevationNative.popover.ios,
    elevation: tokens.elevationNative.popover.android.elevation,
  },
  // Android hands a field's tap to the highest elevation, so whatever covers the raised sheet is raised above it.
  overSheet: { elevation: tokens.elevationNative.popover.android.elevation + 1 },
  sheetBody: { flexGrow: 0 },
  sheetFill: { flexShrink: 1, minHeight: 0 },
  body: { paddingTop: tokens.spaceXl, paddingHorizontal: tokens.spaceXxl },
  menu: {
    position: 'absolute',
    borderWidth: MENU_EDGE,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.spaceXl,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.popover.ios,
    elevation: tokens.elevationNative.popover.android.elevation,
  },
  menuClip: { flexShrink: 1, borderRadius: tokens.spaceXl - 1, overflow: 'hidden' },
  menuBody: { paddingVertical: tokens.spaceXs },
  menuFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: tokens.space6xl },
  menuRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceLg,
  },
  menuPressed: { backgroundColor: tokens.colorInset },
  menuTick: { width: 18, alignItems: 'center' },
  count: { fontVariant: ['tabular-nums'] },
  toast: { position: 'absolute', left: tokens.spaceXl, right: tokens.spaceXl },
});
