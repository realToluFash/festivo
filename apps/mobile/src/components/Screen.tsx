import {
  type ReactElement,
  type ReactNode,
  type Ref,
  type RefCallback,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  FlatList,
  type HostInstance,
  Keyboard,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  type RefreshControlProps,
  ScrollView,
  type ScrollViewInstance,
  type ScrollViewProps,
  type StyleProp,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  View,
  type ViewInstance,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  barFits,
  heightFromFocus,
  groupInWindow,
  liftNeeded,
  liftUnderFocus,
  type LiftFromTop,
  offsetAboveKeyboard,
  scrollInsets,
  settleLifts,
  shownEnd,
} from '../kit/keyboard.ts';
import {
  type FocusBackFrom,
  fieldToBlur,
  focusBackMs,
  holdEnds,
  scrollAsked,
  type StepCloseStep,
  stepCloseSteps,
  type StepOpenStep,
  stepOpenSteps,
} from '../kit/focusBack.ts';
import { stepOpeners } from '../kit/stepOpeners.ts';
import { useReducedMotion } from '../reducedMotion.ts';
import { tokens } from '../theme/tokens.ts';
import { afterMount } from './afterMount.ts';
import { focusAboveTabs } from './focusAboveTabs.ts';
import { focusedField, watchCheckedField, watchFocusedField } from './focusedField.ts';
import { fieldUnderToast, landingToastTop, watchLandingToastTop } from './landingToastTop.ts';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
  useScreenReader,
} from './screenReaderFocus.ts';
import { useUnderTabs } from './underTabs.ts';
import {
  HoldsAbove,
  HoldsTopControls,
  OfflineAnchoredPage,
  OfflineAnchoredRows,
  OfflineBandMeasure,
  useBandHold,
  useOfflinePageAnchor,
  useOfflineRowsAnchor,
} from './OfflineScrollHold.tsx';
import {
  LIFT,
  keyboardTopNow,
  settledLift,
  putKeysDownThen,
  scrollLaidOut,
  useKeysUp,
  useKeysCover,
  watchKeyboardTop,
} from './keyboardWatch.ts';
import {
  type Sight,
  SETTLED_MS,
  answerIntoView,
  bringIntoView,
  checkedIntoView,
} from './intoView.ts';

export { SETTLED_MS } from './intoView.ts';

export interface ScreenScrollView {
  ref: RefObject<ScrollViewInstance | null>;
  /** Called when the scroll view itself resizes, which a child's onLayout does not see. */
  resized: Set<() => void>;
  /** Each lift group's offset needed above the keys, measured as if the scroll sat at its top. */
  lifts: Set<(done: (lift: LiftFromTop) => void) => void>;
  /** Lowers the scroll to the most offset its lift groups need, once the room above the keys has grown under a lift made for less: a bar leaving the keys for the scroll (sc-35488). */
  settle(): void;
  /** Called with the height a lift group needs from the focused field's top to its own end, as the group lifts with focus inside it. */
  focusedGroup: Set<(height: number) => void>;
  /** Lift groups that bring a field a client check focuses into view themselves while the keys are up, as their rule may keep less than its whole box: while one is set and the keys are up or arrive, the check makes no scroll of its own to the box, which would land after the group's and undo it (sc-97734). */
  checkedLifts: Set<() => void>;
  /** Where a view at the screen's top measures in the window. */
  origin: { current: number };
  /** The offset the native scroll view last reported. */
  offset: RefObject<number>;
  /** Called with each offset the native scroll view reports. */
  scrolled: Set<(y: number) => void>;
  /** Keeps the content at least its height now and `more`, until a scroll, a drag or TalkBack's own, brings the view's end back inside the content's real end, or, once no step is closing, the keys come up again or a field takes focus. */
  hold(more: number): void;
  /** Scrolls to `y` without letting the hold go, as a scroll a close makes for itself (sc-22357). */
  scrollHolding(y: number): void;
  /** Whether a step is closing: a view taking input focus does not scroll itself into sight, which Android does by default, and only a scroll lets the hold go. A field the keys' Done key saved from can take focus back as the close puts the keys down, and letting the hold go then pulls the scroll back under TalkBack's focus (sc-18587). */
  closing(on: boolean): void;
  /** Whether an answer is coming into view: a field's group does not lift above the keys meanwhile, as the answer comes before it (sc-24496). */
  answering(on: boolean): void;
  /** Whether any answer is coming into view now. */
  answeringNow(): boolean;
  /** Whether an answer jumps into view rather than glides: under Reduce Motion, and with a screen reader on, whose focus steps onto what a gliding scroll passes (sc-43907). */
  jumps: RefObject<boolean>;
}
export const ScreenScroll = createContext<ScreenScrollView | null>(null);

interface ScreenDock {
  /** The height between the scroll view's top and the keys, or null while the keys are down. */
  room: number | null;
  /** Whether the keys cover the screen's end, the only time a bar needs resting on them. */
  covered: boolean;
  /** Whether a bar rests on the keys now. */
  docked: boolean;
  show(docked: Docked | null): void;
}

export interface DockInset {
  horizontal: number;
  vertical: number;
}

interface Docked {
  children: ReactNode;
  inset: DockInset;
  measured: (height: number) => void;
}

const Dock = createContext<ScreenDock | null>(null);

const Origin = createContext(0);

function useOriginProbe() {
  const probe = useRef<ViewInstance>(null);
  const [origin, setOrigin] = useState<number | null>(null);
  const measure = useCallback(() => probe.current?.measureInWindow((_x, y) => setOrigin(y)), []);

  return { probe, origin, measure };
}

// At the app's root, not a Screen's: under the frame's header a Screen's root starts lower.
export function WindowOrigin({ children }: { children: ReactNode }) {
  const { probe, origin, measure } = useOriginProbe();

  return (
    <View ref={probe} onLayout={measure} style={styles.fill}>
      {origin != null && <Origin.Provider value={origin}>{children}</Origin.Provider>}
    </View>
  );
}

/** An overlay's window, as WindowOrigin is the app's: its content shows from the first frame, reading the origin around it until its own window's is measured, and is measured again once the window has `arrived`; `originRef` is kept at the same origin for its owner (sc-116662). */
export function OwnWindowOrigin({
  arrived,
  originRef,
  children,
}: {
  arrived: boolean;
  originRef?: RefObject<number> | undefined;
  children: ReactNode;
}) {
  const around = useContext(Origin);
  const { probe, origin, measure } = useOriginProbe();
  const value = origin ?? around;

  useLayoutEffect(() => {
    if (originRef != null) originRef.current = value;
  }, [originRef, value]);
  useEffect(() => {
    if (arrived) measure();
  }, [arrived, measure]);

  return (
    <View ref={probe} onLayout={measure} style={styles.fill}>
      <Origin.Provider value={value}>{children}</Origin.Provider>
    </View>
  );
}

/** Where the frame's body starts under its header, lower while the offline band shows (sc-83081). */
export const BodyTop = createContext(0);

/** Where the window it is in starts in measureInWindow's frame, the app's root's or an overlay's own, for reading the keys' top against it. */
export function useWindowOrigin(): number {
  return useContext(Origin);
}

/** useWindowOrigin for what its owner draws inside another window: a layer handed to an Ask. */
export function WithWindowOrigin({ children }: { children: (origin: number) => ReactNode }) {
  return children(useWindowOrigin());
}

export interface AboveKeyboard {
  ref: RefObject<ViewInstance | null>;
  onLayout: () => void;
}

// Not scrollResponderScrollNativeHandleToKeyboard: it measures as if the scroll view began at
// the top of the window, so under a header it stops short and leaves the button behind the keys.
// Not measureInWindow on the group either: under Fabric it reads a scroll offset that can lag the
// native one, so after the keys' own scroll to the field it can find the button uncovered.
/** Measures where the scroll must sit to keep the group above the keys, `done` with that offset, `'stays'` when it need not move, or null when it cannot tell now; with `from`, as if the scroll sat there. */
function measureLift(
  scroll: ScreenScrollView | null,
  group: ViewInstance | null,
  keyboardTop: number | null,
  done: (lift: LiftFromTop) => void,
  from?: number,
): void {
  const view = scroll?.ref.current;
  const content = view?.getInnerViewRef();
  const scrollHost = view?.getNativeScrollRef();
  if (scroll == null || view == null || content == null || scrollHost == null) return done(null);
  if (group == null || keyboardTop == null || scroll.answeringNow()) return done(null);

  group.measureLayout(
    content,
    (_x, contentY, _w, height) => {
      scrollHost.measureInWindow((_sx, scrollTop, _sw, scrollHeight) => {
        const lift = (focusY?: number) => {
          const offset = from ?? scroll.offset.current;
          const groupY = groupInWindow({ scrollTop, contentY, offset });
          // The landing toast over a step covers what is under it as the keys do (sc-37983).
          const shown = Math.min(
            shownEnd(keyboardTop, { y: scrollTop, height: scrollHeight }),
            landingToastTop() ?? Infinity,
          );
          const focusTop =
            focusY == null ? undefined : groupInWindow({ scrollTop, contentY: focusY, offset });
          const group = { y: groupY, height };
          const needed = focusY == null ? null : heightFromFocus({ contentY, height }, focusY);
          if (needed != null) scroll.focusedGroup.forEach((needs) => needs(needed));
          if (!liftNeeded({ shown, group, focusTop, scrollTop, margin: tokens.spaceLg }))
            return done('stays');

          done(
            liftUnderFocus(
              offsetAboveKeyboard({
                contentY,
                height,
                scrollTop,
                keyboardTop: shown,
                margin: tokens.spaceLg,
                focusY,
              }),
              { contentY, offset, focusY },
            ),
          );
        };
        // The field typed in comes first: a group under it never lifts it out of sight (sc-11978), nor the title above it (sc-35488).
        const field = focusedField();
        if (field == null) {
          fieldUnderToast(null);
          lift();
        } else
          field.measureLayout(
            content,
            (_fx, focusY, _fw, fieldHeight) => {
              fieldUnderToast({ top: scrollTop, height: fieldHeight });
              lift(focusY);
            },
            () => lift(),
          );
      });
    },
    () => done(null),
  );
}

function liftAboveKeyboard(
  scroll: ScreenScrollView | null,
  group: ViewInstance | null,
  keyboardTop: number | null,
): void {
  measureLift(scroll, group, keyboardTop, (y) => {
    if (typeof y === 'number') scroll?.ref.current?.scrollTo({ y, animated: true });
  });
}

/** For a field and the button under it, spread on their View. It lifts again when an error grows the group or the keys move, unless `still`: a step closing under its opener moves down, and a lift then would scroll under TalkBack's focus (sc-18588), as would one when Gboard swaps its keys as the holder takes input focus (sc-18587). */
export function useAboveKeyboard(still = false): AboveKeyboard {
  const scroll = useContext(ScreenScroll);
  const ref = useRef<ViewInstance>(null);
  const keyboardTop = useRef<number | null>(keyboardTopNow(scroll?.origin.current ?? 0));
  const stillNow = useRef(still);

  useEffect(() => {
    stillNow.current = still;
  });

  useEffect(() => {
    const { lift, cancel } = settledLift(() => {
      if (!stillNow.current) liftAboveKeyboard(scroll, ref.current, keyboardTop.current);
    });
    const unwatch = watchKeyboardTop(
      () => scroll?.origin.current ?? 0,
      (top) => {
        keyboardTop.current = top;
        lift();
      },
    );
    // On Android the avoiding view shrinks the scroll view after keyboardDidShow, and a scroll
    // asked for before that is clamped short.
    scroll?.resized.add(lift);
    // Next on the keys moves focus without the keys going up again.
    const unwatchFocus = watchFocusedField(lift);
    const unwatchToast = watchLandingToastTop(lift);
    const fromTop = (done: (lift: LiftFromTop) => void) => {
      if (stillNow.current) done(null);
      else measureLift(scroll, ref.current, keyboardTop.current, done, 0);
    };
    scroll?.lifts.add(fromTop);

    return () => {
      cancel();
      unwatch();
      unwatchFocus();
      unwatchToast();
      scroll?.resized.delete(lift);
      scroll?.lifts.delete(fromTop);
    };
  }, [scroll]);

  return {
    ref,
    onLayout: () => {
      if (!still) liftAboveKeyboard(scroll, ref.current, keyboardTop.current);
    },
  };
}

/** A View that spreads useAboveKeyboard, for a screen that renders its own StepScreen: the hook finds its scroll from where it is called, and above the StepScreen there is none (sc-29069). */
export function AboveKeyboardView({ still = false, ...props }: ViewProps & { still?: boolean }) {
  return <View {...props} {...useAboveKeyboard(still)} />;
}

/** Keeps the focused field above the landing toast as the toast shows or moves, on a screen with no lift group to do it: the keys' own scroll stops at the keys, under the toast (sc-37983). */
export function useFocusedFieldAboveToast(scroll: ScreenScrollView): void {
  useEffect(() => {
    const { lift, cancel } = settledLift(() => {
      if (scroll.lifts.size > 0) return;
      liftAboveKeyboard(scroll, focusedField(), keyboardTopNow(scroll.origin.current));
    });
    const unwatch = watchLandingToastTop(lift);

    return () => {
      cancel();
      unwatch();
    };
  }, [scroll]);
}

/** Keeps the focused field above the keys each time the scroll view resizes under them, where no lift group will: in a sheet the page pads for the keys only after the keys' own scroll to the field has run, and a group held still leaves the field under the docked foot (sc-67886). */
export function useFocusedFieldAboveKeys(scroll: ScreenScrollView, on: boolean): void {
  useEffect(() => {
    if (!on) return undefined;
    const lift = () => {
      const keyboardTop = keyboardTopNow(scroll.origin.current);
      if (keyboardTop == null) return;
      const groups = [...scroll.lifts].map(
        (measure) => new Promise<LiftFromTop>((resolve) => measure(resolve)),
      );
      void Promise.all(groups).then((ys) => {
        if (ys.every((y) => y == null)) liftAboveKeyboard(scroll, focusedField(), keyboardTop);
      });
    };
    scroll.resized.add(lift);

    return () => {
      scroll.resized.delete(lift);
    };
  }, [scroll, on]);
}

/** The height a group may take between the scroll view's top and the keyboard, or null while the keys are down. */
export function useRoomAboveKeyboard(): number | null {
  const room = useContext(Dock)?.room;

  return room == null ? null : room - 2 * tokens.spaceLg;
}

export interface AboveKeysProps {
  children: ReactNode;
  inset: DockInset;
  /** The height of the field the children save, kept in sight above them. */
  field: number;
}

/** Rests its children directly on the keys, outside the scroll, while they and the field fit above them; in place otherwise. */
export function AboveKeys({ children, inset, field }: AboveKeysProps) {
  const dock = useContext(Dock);
  const [height, setHeight] = useState<number | null>(null);
  const docked =
    dock?.room != null &&
    dock.covered &&
    height != null &&
    barFits({ room: dock.room, field, bar: height + 2 * inset.vertical, margin: tokens.spaceLg });

  useEffect(() => {
    if (docked) dock.show({ children, inset, measured: setHeight });
  }, [dock, docked, children, inset]);
  useEffect(() => (docked ? () => dock.show(null) : undefined), [dock, docked]);

  return docked ? null : (
    <View onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>{children}</View>
  );
}

/** Brings the view to the top of the screen once it mounts, whatever the scroll it mounted into, or, given an opener still showing above it as it mounts, the opener, so the scroll keeps TalkBack's focus on it in sight (sc-22392). */
export function useScrolledToTop(
  opener?: RefObject<ViewInstance | null> | null,
): RefObject<ViewInstance | null> {
  const scroll = useContext(ScreenScroll);
  const top = useRef<ViewInstance>(null);
  const [showingOpener] = useState(() => opener);

  useEffect(() => {
    const scrollUp = () => {
      const content = scroll?.ref.current?.getInnerViewRef();
      const view = showingOpener?.current ?? top.current;
      if (view == null || content == null) return;
      view.measureLayout(content, (_x, y) => {
        scroll?.ref.current?.scrollTo({ y: Math.max(0, y - tokens.spaceLg), animated: true });
      });
    };
    // Keys that go down after the mount move the content under a scroll already asked for.
    const hidden = Keyboard.isVisible()
      ? Keyboard.addListener('keyboardDidHide', () => {
          hidden?.remove();
          scrollUp();
        })
      : null;
    scrollUp();

    return () => hidden?.remove();
  }, [scroll, showingOpener]);

  return top;
}

/** The Field a client check focuses comes wholly into view above the keys, again once they are up and its error has grown it (sc-20721). */
function useCheckedFieldInView(scroll: ScreenScrollView): void {
  useEffect(() => {
    let cancel = () => {};
    const unwatch = watchCheckedField((field, inView, jump) => {
      cancel();
      cancel = checkedIntoView(scroll, field, inView, jump);
    });

    return () => {
      cancel();
      unwatch();
    };
  }, [scroll]);
}

/** Brings `shown` into sight as far as `when`, and again once it has settled, and moves screen reader focus to `read` after `readMs`; returns what cancels the steps still to come. */
function settleOnto(
  scroll: ScreenScrollView | null,
  shown: () => ScreenReaderTarget | null,
  read: () => ScreenReaderTarget | null,
  animated: boolean,
  readMs = SETTLED_MS,
  { when = 'wholly', aboveKeys = false }: Sight = {},
): () => void {
  bringIntoView(scroll, shown(), animated, { when, aboveKeys });

  // Content that shrinks around the line as it mounts can stop the first scroll short (sc-9382).
  const settled = setTimeout(
    () => bringIntoView(scroll, shown(), animated, { when, aboveKeys }),
    SETTLED_MS,
  );
  const focus = setTimeout(() => moveScreenReaderFocus(read()), readMs);

  return () => {
    clearTimeout(settled);
    clearTimeout(focus);
  };
}

/** Keeps the control under TalkBack's focus in sight each time `asked` is a new answer that grows the page above it: pushed wholly out of sight, TalkBack moves its focus to the nearest view still in sight and reads it before anything said (sc-43907, sc-22357). Null or false asks nothing. */
export function useKeptInSight(
  asked: object | boolean | null,
  { aboveKeys = false, holding = false }: Pick<Sight, 'aboveKeys' | 'holding'> = {},
): RefObject<ViewInstance | null> {
  const scroll = useContext(ScreenScroll);
  const kept = useRef<ViewInstance>(null);

  useLayoutEffect(() => {
    if (asked == null || asked === false) return;

    const keep = () =>
      bringIntoView(scroll, kept.current, false, { when: 'outOfSight', aboveKeys, holding });
    keep();
    // Fabric on Android runs a scroll before the mount it was asked in, so at the page's end the one above stops at the content's old end, with the control under the keys (sc-18587).
    return afterMount(keep);
  }, [asked, scroll, aboveKeys, holding]);

  return kept;
}

/** Each time `asked` counts up, brings `shown` wholly into sight and moves screen reader focus to `read`, as a tap on Today does in the Calendar's Agenda (sc-3625). */
export function useBroughtIntoViewOn<Read extends ScreenReaderTarget = ViewInstance>(
  asked: number,
): FocusedOnAnswer<Read> {
  const scroll = useContext(ScreenScroll);
  const shown = useRef<ViewInstance>(null);
  const read = useRef<Read>(null);

  useEffect(() => {
    if (asked === 0) return;

    return settleOnto(
      scroll,
      () => shown.current ?? read.current,
      () => read.current,
      true,
    );
  }, [asked, scroll]);

  return { shown, read };
}

/** `ScreenScrollView.jumps`, known before any answer shows. */
function useJumps(): RefObject<boolean> {
  const reduced = useReducedMotion();
  const reader = useScreenReader() === true;
  const jumps = useRef(false);

  useEffect(() => {
    jumps.current = reduced || reader;
  }, [reduced, reader]);

  return jumps;
}

/** Brings `shown`, a notice answering a send, wholly into sight between the header and the keys once it mounts and with each new `answer`, the same words included, and again with the keys moving or the scroll view resizing in the settle; null answers nothing. Screen reader focus stays where it is (sc-24496, sc-149434). */
export function useAnswerInView(answer?: unknown): RefObject<ViewInstance | null> {
  const scroll = useContext(ScreenScroll);
  const shown = useRef<ViewInstance>(null);

  useEffect(() => {
    if (scroll == null || answer === null) return;

    return answerIntoView(scroll, () => shown.current, answer);
  }, [scroll, answer]);

  return shown;
}

/** A notice answering a send, brought into sight as useAnswerInView. */
export function AnswerInView({
  answer,
  style,
  children,
}: {
  answer?: unknown;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const shown = useAnswerInView(answer);

  return (
    <View ref={shown} style={style}>
      {children}
    </View>
  );
}

export interface FocusedOnAnswer<Read extends ScreenReaderTarget> {
  shown: RefObject<ViewInstance | null>;
  read: RefObject<Read | null>;
}

/** With a screen reader on, once a tap's `answer` shows, brings `shown` (or `read`, with nothing on `shown`) wholly into sight and moves focus to `read` (`readRef` when given), and again with each new answer; with `answer` undefined, or no screen reader, nothing moves (sc-11032). */
export function useFocusOnAnswer<Read extends ScreenReaderTarget = ViewInstance>(
  answer: unknown,
  readRef?: RefObject<Read | null>,
  readMs = SETTLED_MS,
): FocusedOnAnswer<Read> {
  const scroll = useContext(ScreenScroll);
  const shown = useRef<ViewInstance>(null);
  const ownRead = useRef<Read>(null);
  const read = readRef ?? ownRead;

  useEffect(() => {
    if (answer === undefined) return;

    let gone = false;
    let cancel = () => {};
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (!on || gone) return;

      // TalkBack moves its focus onto the rows a running scroll passes, over the words it is saying (sc-11563).
      cancel = settleOnto(
        scroll,
        () => shown.current ?? read.current,
        () => read.current,
        false,
        readMs,
      );
    });

    return () => {
      gone = true;
      cancel();
    };
  }, [answer, read, scroll, readMs]);

  return { shown, read };
}

/** A step closed without a change, back to the opener `to` names; a new one for each close (sc-11173). */
export interface StepClosed {
  to: string;
}

export function stepClosed(to: string): StepClosed {
  return { to };
}

/** With a screen reader on, once `closed` is set, moves focus to the opener it names, or to `fallback` when that opener is not there (sc-11173); `opener(key)` is the ref each opener takes. `from` is where focus comes back from, which `focusBackMs` times. */
export function useFocusBackToOpener(
  closed: StepClosed | undefined,
  fallback?: RefObject<ScreenReaderTarget | null>,
  from: FocusBackFrom = 'step',
): (key: string) => RefCallback<ViewInstance> {
  const [openers] = useState(() => stepOpeners<ViewInstance>());
  const target = useMemo<RefObject<ScreenReaderTarget | null>>(
    () => ({
      get current() {
        return openers.target(closed?.to ?? null, fallback?.current ?? null);
      },
    }),
    [closed, fallback, openers],
  );
  useFocusOnAnswer(closed, target, focusBackMs(Platform.OS, SETTLED_MS, from));

  return openers.ref;
}

export interface StepClose {
  /** The opener's ref, in place of `opener(key)`. */
  opener: RefCallback<ViewInstance>;
  /** The step is closing in order, and its opener shows above it until focus has reached it, so nothing above the opener moves when the step goes (sc-18588). */
  closing: boolean;
  /** The ref of the control that closes the step, kept in sight while the opener comes back into it (sc-18588). */
  closer: RefObject<ViewInstance | null>;
  /** One of the step's fields, blurred to put the keys down when JS knows of none holding input focus (sc-18588). */
  field: RefCallback<HostInstance>;
  /** Spread on a View around the step's content above the closer, which hides it from screen readers while the step closes: TalkBack, its focus on the closer as a scroll carries it away, moves that focus back to the nearest view before it, and with the step hidden that is the opener (sc-22357). */
  hidden: StepHidden;
  /** Holds input focus in the place of the opener, where TalkBack does not read it: a line of words cannot take input focus, and a control that takes it is said by TalkBack beside the move that reads it, so twice (sc-22995). Rendered while the opener shows, first in a View of its own with it. The close turns scroll-to-focus off while it takes focus, so Save stays put (sc-18587). */
  holder: ReactElement;
  /** Spread on a View around the step's field, which hides it from screen readers while a close started by Save runs: a scroll that carries Save off under TalkBack's focus would put that focus on the field before the line. Closed from the keys, TalkBack's focus is on the field, and hiding it sends TalkBack to the next card, so it stays (sc-18587). */
  fieldHidden: StepHidden;
  /** `fromKeys` when the keyboard's Done key started the close rather than a control. */
  close(fromKeys?: boolean): void;
}

export type StepHidden = Pick<
  ViewProps,
  'collapsable' | 'accessibilityElementsHidden' | 'importantForAccessibility'
>;

/** Hides a View's contents from screen readers while `closing`. Never flattened, so hiding it does not remount the field holding input focus. */
export function stepHidden(closing: boolean): StepHidden {
  return {
    collapsable: false,
    accessibilityElementsHidden: closing,
    importantForAccessibility: closing ? 'no-hide-descendants' : 'auto',
  };
}

/** Closes a step back to the opener `to` names in the steps `stepCloseSteps` gives, with input focus going to the `holder` it returns, beside the opener; `finish` takes the step away, with what `useFocusBackToOpener` moves focus back from, or nothing when focus is already there (sc-18588). Without the holder rendered nothing takes input focus, and blurring the field hands focus to the header's back row (sc-18587). */
export function useStepClose(
  opener: (key: string) => RefCallback<ViewInstance>,
  to: string,
  finish: (closed: StepClosed | undefined) => void,
): StepClose {
  const scroll = useContext(ScreenScroll);
  const [closing, setClosing] = useState(false);
  const [fromKeys, setFromKeys] = useState(false);
  const started = useRef(false);
  const view = useRef<ViewInstance | null>(null);
  const holder = useRef<ViewInstance | null>(null);
  // The opener showing above the step pushes it down, and a Cancel pushed out of sight under TalkBack's focus has TalkBack read the step's nearest view still in sight before the opener takes focus.
  const closer = useKeptInSight(closing, { aboveKeys: true, holding: true });
  const toBlur = useRef<HostInstance | null>(null);
  const stepField = useRef<HostInstance | null>(null);
  const stepFieldRef = useCallback((shown: HostInstance | null) => {
    stepField.current = shown;
  }, []);
  const finishNow = useRef(finish);
  const afterShown = useRef<readonly StepCloseStep[]>([]);
  const cancel = useRef(() => {});
  const named = opener(to);
  const ref = useCallback(
    (shown: ViewInstance | null) => {
      named(shown);
      view.current = shown;
    },
    [named],
  );

  useEffect(() => {
    finishNow.current = finish;
  });

  // A field that has since given input focus up leaves the keys up, which only its own blur puts down (sc-18588).
  const raisedBy = useRef<HostInstance | null>(null);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      raisedBy.current = TextInput.State.currentlyFocusedInput() ?? raisedBy.current;
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      raisedBy.current = null;
    });

    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  const run = useCallback(
    (all: readonly StepCloseStep[]): (() => void) => {
      const cancels: (() => void)[] = [];

      function runFrom(steps: readonly StepCloseStep[]): void {
        for (const [at, step] of steps.entries()) {
          if (step.do === 'holdScroll') {
            scroll?.closing(true);
            scroll?.hold(Keyboard.metrics()?.height ?? 0);
            cancels.push(() => scroll?.closing(false));
            continue;
          }
          if (step.do === 'awaitMount') {
            cancels.push(afterMount(() => runFrom(steps.slice(at + 1))));
            break;
          }
          if (step.do === 'showOpener') {
            afterShown.current = steps.slice(at + 1);
            setClosing(true);
            break;
          }
          if (step.do === 'takeInputFocus') {
            holder.current?.setNativeProps({ hasTVPreferredFocus: true });
            const taken = setTimeout(() => runFrom(steps.slice(at + 1)), step.atMs);
            cancels.push(() => clearTimeout(taken));
            break;
          }
          if (step.do === 'bringOpener') {
            let stopped = false;
            cancels.push(() => {
              stopped = true;
            });
            bringIntoView(
              scroll,
              view.current,
              false,
              { when: 'outOfSight', aboveKeys: true, keep: closer.current, holding: true },
              () => {
                if (!stopped) runFrom(steps.slice(at + 1));
              },
            );
            break;
          }
          if (step.do === 'readOpener') {
            moveScreenReaderFocus(view.current);
            continue;
          }
          if (step.do === 'putKeysDown') {
            cancels.push(
              putKeysDownThen(
                () => {
                  // Fabric merges the flag into every later clone of the view, so it would take focus again on each update.
                  holder.current?.setNativeProps({ hasTVPreferredFocus: false });
                  runFrom(steps.slice(at + 1));
                },
                SETTLED_MS,
                toBlur.current,
              ),
            );
            break;
          }
          if (step.do === 'settleOpener') {
            const sight = { when: step.into, keep: closer.current };
            let stopped = false;
            cancels.push(() => {
              stopped = true;
            });
            bringIntoView(scroll, view.current, false, sight, () => {
              if (!stopped) runFrom(steps.slice(at + 1));
            });
            break;
          }

          const done = setTimeout(() => {
            started.current = false;
            scroll?.closing(false);
            setClosing(false);
            finishNow.current(step.focusBack ? stepClosed(to) : undefined);
          }, step.atMs);
          cancels.push(() => clearTimeout(done));
        }
      }

      runFrom(all);

      return () => cancels.forEach((stop) => stop());
    },
    [closer, scroll, to],
  );

  useEffect(() => () => cancel.current(), []);

  // Known before Cancel is tapped, so a close starts in the tap itself: a close left waiting on the question kept every later close out when the answer never came (sc-27213).
  const readerOn = useRef(false);
  useEffect(() => {
    let gone = false;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (!gone) readerOn.current = on;
    });
    const changed = AccessibilityInfo.addEventListener('screenReaderChanged', (on: boolean) => {
      readerOn.current = on;
    });

    return () => {
      gone = true;
      changed.remove();
    };
  }, []);

  useEffect(() => {
    if (!closing) return;

    // Not cancelled when `finish` ends the closing, which it does from inside this run.
    const before = cancel.current;
    const stop = run(afterShown.current);
    cancel.current = () => {
      before();
      stop();
    };
  }, [closing, run]);

  const close = useCallback(
    (keys = false) => {
      if (started.current) return;
      started.current = true;
      setFromKeys(keys);
      toBlur.current = fieldToBlur(
        TextInput.State.currentlyFocusedInput(),
        stepField.current,
        raisedBy.current,
      );

      const stop = run(stepCloseSteps(Platform.OS, readerOn.current));
      cancel.current = () => {
        started.current = false;
        stop();
      };
    },
    [run],
  );

  const held = useMemo(() => <FocusHolder holder={holder} />, []);
  const hidden = stepHidden(closing);
  const fieldHidden = stepHidden(closing && !fromKeys);

  return {
    opener: ref,
    holder: held,
    closing,
    closer,
    field: stepFieldRef,
    hidden,
    fieldHidden,
    close,
  };
}

export interface StepOpen {
  /** The step is opening in order, and its opener shows above it until the step's field has taken TalkBack's focus and then input focus (sc-22392). */
  opening: boolean;
  open(): void;
  /** The step's field has mounted. Opening in order, it is given TalkBack's focus once in TalkBack's tree, and input focus only then; it opens focused otherwise. */
  fieldShown(field: TextInputInstance | null): void;
  /** The step's field has taken input focus. */
  fieldFocused(): void;
  /** The step starts closing: what is left of the open is dropped, so nothing focuses a field going or gone. */
  stop(): void;
}

/** Opens a step with `start`, by the steps `stepOpenSteps` gives, and `opened` runs as the opener goes (sc-22392). */
export function useStepOpen(start: () => void, opened: () => void): StepOpen {
  const [opening, setOpening] = useState(false);
  const openingNow = useRef(false);
  const startNow = useRef(start);
  const openedNow = useRef(opened);
  const fieldSteps = useRef<StepOpenStep[]>([]);
  const done = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const gone = useRef(false);

  useEffect(() => {
    startNow.current = start;
    openedNow.current = opened;
  });

  useEffect(
    () => () => {
      gone.current = true;
      clearTimeout(done.current);
    },
    [],
  );

  const end = useCallback(() => {
    clearTimeout(done.current);
    fieldSteps.current = [];
    if (!openingNow.current) return;

    openingNow.current = false;
    setOpening(false);
    openedNow.current();
  }, []);

  const open = useCallback(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (gone.current) return;

      const [first, ...rest] = stepOpenSteps(Platform.OS, on, SETTLED_MS);
      const keep = first?.do === 'keepOpener' ? first : null;
      openingNow.current = keep != null;
      fieldSteps.current = rest;
      setOpening(keep != null);
      startNow.current();
      if (keep == null) return openedNow.current();

      clearTimeout(done.current);
      done.current = setTimeout(end, keep.atMs);
    });
  }, [end]);

  // TalkBack says a field taking input focus and leaves its own focus on the opener, where the keys' scrolls carry it out of sight, and TalkBack then puts it on a neighbour: the card's description, Cancel or the next card (sc-22392).
  const fieldShown = useCallback(
    (field: TextInputInstance | null) => {
      if (!openingNow.current) return;

      const runFrom = (steps: StepOpenStep[]) => {
        const [step, ...rest] = steps;
        if (step == null) return;

        done.current = setTimeout(() => {
          if (step.do === 'readField') moveScreenReaderFocus(field);
          if (step.do === 'focusField') field?.focus();
          if (step.do === 'finish') return end();
          runFrom(rest);
        }, step.atMs);
      };

      clearTimeout(done.current);
      runFrom(fieldSteps.current);
    },
    [end],
  );

  const fieldFocused = useCallback(() => {
    if (openingNow.current) end();
  }, [end]);

  return { opening, open, fieldShown, fieldFocused, stop: end };
}

/** Holds input focus where TalkBack does not read it. */
function FocusHolder({ holder }: { holder: RefObject<ViewInstance | null> }) {
  return (
    <View ref={holder} style={styles.holder} collapsable={false} importantForAccessibility="no" />
  );
}

/** Focus back to the row a page was opened from, as `useFocusBackToOpener` on a `page` return; rendered inside a list's ScrollColumn so the row comes into view. */
export function FocusBack({
  closed,
  fallback,
  children,
}: {
  closed: StepClosed | undefined;
  fallback?: RefObject<ScreenReaderTarget | null>;
  children: (opener: (key: string) => RefCallback<ViewInstance>) => ReactNode;
}) {
  return children(useFocusBackToOpener(closed, fallback, 'page'));
}

/** The scroll context of a focused screen's body, where useFocusedFieldInSight keeps the field above the keys: it has no lift groups and no steps closing in it, so nothing is held or settled. */
export function useBodyScreenScroll(
  ref: RefObject<ScrollViewInstance | null>,
  offset: RefObject<number>,
  origin: RefObject<number>,
): ScreenScrollView {
  const answers = useRef(0);
  const jumps = useJumps();
  const [body] = useState<ScreenScrollView>(() => ({
    ref,
    offset,
    origin,
    jumps,
    resized: new Set(),
    scrolled: new Set(),
    lifts: new Set(),
    focusedGroup: new Set(),
    checkedLifts: new Set(),
    answering: (on) => {
      answers.current += on ? 1 : -1;
    },
    answeringNow: () => answers.current > 0,
    settle: () => {},
    hold: () => {},
    closing: () => {},
    scrollHolding: (y) => ref.current?.scrollTo({ y, animated: false }),
  }));

  return body;
}

/** The scroll context a ScrollView provides, and the props that keep it in step with that view; `top` is how far below the window's top the frame measureInWindow reads starts, as an iPad's sheet does. */
export function useScreenScrollView(
  top = 0,
  holdOfflineScroll = false,
  keepBandRoom = holdOfflineScroll,
  scrollRef?: RefObject<ScrollViewInstance | null>,
) {
  const windowOrigin = useContext(Origin) - top;
  const origin = useRef(windowOrigin);
  const ownScrollRef = useRef<ScrollViewInstance>(null);
  const scrollView = scrollRef ?? ownScrollRef;
  const offset = useRef(0);
  const band = useBandHold(scrollView, holdOfflineScroll);
  const contentHeight = useRef(0);
  const askedTo = useRef<number | null>(null);
  const [held, setHeld] = useState<number | null>(null);
  const [stepClosing, setStepClosing] = useState(false);
  const closingNow = useRef(false);
  const answers = useRef(0);
  const [lifts] = useState<ScreenScrollView['lifts']>(() => new Set());
  const jumps = useJumps();
  const [screenScroll] = useState<ScreenScrollView>(() => ({
    ref: scrollView,
    resized: new Set(),
    lifts,
    settle: () => {
      const measured = [...lifts].map(
        (measure) => new Promise<LiftFromTop>((resolve) => measure(resolve)),
      );
      void Promise.all(measured).then((ys) => {
        const y = settleLifts(ys, offset.current);
        if (y != null) scrollView.current?.scrollTo({ y, animated: true });
      });
    },
    focusedGroup: new Set(),
    checkedLifts: new Set(),
    origin,
    offset,
    scrolled: new Set(),
    answering: (on) => {
      answers.current += on ? 1 : -1;
    },
    answeringNow: () => answers.current > 0,
    jumps,
    hold: (more) => setHeld(contentHeight.current + more),
    scrollHolding: (y) => {
      askedTo.current = y;
      scrollView.current?.scrollTo({ y, animated: false });
    },
    closing: (on) => {
      closingNow.current = on;
      if (!on) askedTo.current = null;
      setStepClosing(on);
    },
  }));
  useEffect(() => {
    origin.current = windowOrigin;
  }, [windowOrigin]);
  useCheckedFieldInView(screenScroll);
  const keysUp = useKeysUp();
  const keysWereUp = useRef(keysUp);
  useEffect(() => {
    const cameUp = keysUp && !keysWereUp.current;
    keysWereUp.current = keysUp;
    // Gboard swapping a password's keys as a close moves input focus off the field says they went down and came up, which lets go of the close's hold mid-close (sc-18588).
    if (cameUp && !closingNow.current && TextInput.State.currentlyFocusedInput() != null)
      setHeld(null);
  }, [keysUp]);
  // Keys a close left up never come up again, and a hold kept into the next step pages TalkBack's scroll past its Cancel (sc-18588).
  useEffect(
    () =>
      watchFocusedField(() => {
        if (focusedField() != null && !closingNow.current) setHeld(null);
      }),
    [],
  );

  const follow = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement } = event.nativeEvent;
    offset.current = contentOffset.y;
    if (holdOfflineScroll) band.onScroll(event);
    screenScroll.scrolled.forEach((scrolled) => scrolled(contentOffset.y));
    const asked = scrollAsked(askedTo.current, contentOffset.y);
    if (asked) askedTo.current = null;
    if (
      held != null &&
      !asked &&
      holdEnds(contentOffset.y, layoutMeasurement.height, contentHeight.current)
    ) {
      setHeld(null);
    }
  };

  const bandFloor = keepBandRoom ? band.viewportFloor : undefined;
  const minHeight = bandFloor == null ? held : Math.max(bandFloor, held ?? 0);

  return {
    screenScroll,
    onAboveBand: band.onAbove,
    topControls: holdOfflineScroll ? band.topControls : null,
    scrollProps: {
      ref: scrollView,
      onLayout: (event: LayoutChangeEvent) => {
        screenScroll.resized.forEach((resized) => resized());
        scrollLaidOut(screenScroll, event.nativeEvent.layout.height);
        if (keepBandRoom) band.onViewport(event);
      },
      onScroll: follow,
      scrollEventThrottle: holdOfflineScroll ? 16 : undefined,
      onScrollEndDrag: follow,
      onMomentumScrollEnd: follow,
      scrollsChildToFocus: !stepClosing,
    },
    heldStyle: minHeight == null ? undefined : { minHeight },
    onContentLayout: (event: LayoutChangeEvent) => {
      contentHeight.current = event.nativeEvent.layout.height;
    },
    contentSized: (height: number) => {
      contentHeight.current = height;
    },
  };
}

export interface ColumnRows<Item> {
  data: readonly Item[];
  keyOf: (item: Item) => string;
  render: (item: Item, index: number) => ReactElement;
  foot?: ReactNode;
  /** The rows' end has come within a screen of the bottom. */
  onEndNear?: () => void;
}

// Hold five screens of rows mounted, not the default 21 (sc-49170).
const ROWS_FIRST = 12;
const ROWS_WINDOW = 5;

/** A scrolling column inside a Screen that does not scroll, so what it holds can bring itself into view. */
export function ScrollColumn<Item>({
  children,
  style,
  contentContainerStyle,
  hideScrollIndicator = false,
  scrollRef,
  refreshControl,
  away = false,
  holdOfflineScroll = false,
  holdOfflineAtTop = false,
  rows,
  offlineAnchoredRows,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  hideScrollIndicator?: boolean;
  scrollRef?: RefObject<ScrollViewInstance | null> | undefined;
  refreshControl?: ReactElement<RefreshControlProps> | undefined;
  /** Out of the layout behind another column; back in, it shows where it was left. */
  away?: boolean;
  holdOfflineScroll?: boolean;
  holdOfflineAtTop?: boolean;
} & (
  | { rows?: ColumnRows<Item> | undefined; offlineAnchoredRows?: undefined }
  | { rows?: undefined; offlineAnchoredRows: ReactNode }
)) {
  const holdsBand = holdOfflineScroll && !away;
  const band = useContext(OfflineBandMeasure);
  const holdsPage = holdsBand && rows == null && offlineAnchoredRows === undefined;
  const pageInset = holdsPage ? band?.inset : undefined;
  const {
    screenScroll,
    scrollProps,
    heldStyle,
    onContentLayout,
    contentSized,
    onAboveBand,
    topControls,
  } = useScreenScrollView(
    0,
    holdsBand && pageInset == null,
    holdsBand && rows == null && pageInset == null,
    scrollRef,
  );
  const docked = useContext(Dock)?.docked ?? false;
  const bandInset = band?.inset ?? 0;
  const anchorsRows = offlineAnchoredRows !== undefined;
  const rowAnchor = useOfflineRowsAnchor(anchorsRows ? bandInset : 0);
  const pageAnchor = useOfflinePageAnchor(pageInset, screenScroll.ref, holdOfflineAtTop);
  const underTabs = useUnderTabs();
  const left = useRef<number | null>(null);
  const restore = () => {
    if (away || left.current == null) return;
    screenScroll.ref.current?.scrollTo({ y: left.current, animated: false });
  };

  useEffect(() => {
    if (away) left.current = screenScroll.offset.current > 0 ? screenScroll.offset.current : null;
    else restore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [away]);

  const { ref: held, ...scrolls } = scrollProps;
  const shared = {
    ...scrolls,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (away) return;
      scrollProps.onScroll(event);
      if (anchorsRows) rowAnchor.onScroll(event);
      if (pageInset != null) pageAnchor.onScroll(event);
      if (left.current != null && Math.abs(event.nativeEvent.contentOffset.y - left.current) < 1) {
        left.current = null;
      }
    },
    onScrollBeginDrag: () => {
      left.current = null;
      if (anchorsRows) rowAnchor.onScrollBeginDrag();
      if (pageInset != null) pageAnchor.onScrollBeginDrag();
    },
    onFocus: focusAboveTabs({ ...screenScroll, topInset: bandInset, bottomInset: underTabs }),
    style,
    refreshControl,
    keyboardShouldPersistTaps: 'handled' as const,
    showsVerticalScrollIndicator: !hideScrollIndicator && underTabs === 0,
    ...scrollInsets(LIFT, docked),
  };
  const tabsGap = underTabs > 0 && <View style={{ height: underTabs }} />;
  const columnTop = (
    <HoldsTopControls value={pageInset == null ? topControls : pageAnchor.topControls}>
      <HoldsAbove value={holdOfflineScroll ? onAboveBand : null}>{children}</HoldsAbove>
    </HoldsTopControls>
  );

  if (rows != null) {
    // The column's gap would fall between every row, so it stays on what stands above them.
    const { gap, rowGap, ...column } = StyleSheet.flatten(contentContainerStyle) ?? {};

    return (
      <ScreenScroll.Provider value={screenScroll}>
        <FlatList
          {...shared}
          renderScrollComponent={(props) => <HeldScroll {...props} held={held} />}
          data={rows.data}
          keyExtractor={rows.keyOf}
          renderItem={({ item, index }) => rows.render(item, index)}
          onEndReached={rows.onEndNear}
          onEndReachedThreshold={1}
          initialNumToRender={ROWS_FIRST}
          maxToRenderPerBatch={ROWS_FIRST}
          windowSize={ROWS_WINDOW}
          onContentSizeChange={(_, height) => {
            contentSized(height);
            restore();
          }}
          contentContainerStyle={[styles.grow, heldStyle, column]}
          ListHeaderComponent={<View style={{ gap, rowGap }}>{columnTop}</View>}
          ListFooterComponent={
            <>
              {rows.foot}
              {tabsGap}
            </>
          }
        />
      </ScreenScroll.Provider>
    );
  }

  if (anchorsRows) {
    const { paddingTop, minHeight, gap, rowGap, ...column } =
      StyleSheet.flatten(contentContainerStyle) ?? {};
    const top = typeof paddingTop === 'number' ? paddingTop : 0;
    const heldHeight = rowAnchor.minHeight;
    const minimum =
      heldHeight != null && typeof minHeight === 'number'
        ? Math.max(heldHeight, minHeight)
        : (heldHeight ?? minHeight);

    return (
      <ScreenScroll.Provider value={screenScroll}>
        <ScrollView
          {...shared}
          ref={held}
          scrollEventThrottle={16}
          maintainVisibleContentPosition={rowAnchor.maintainVisibleContentPosition}
          onContentSizeChange={(width, height) => {
            contentSized(height);
            rowAnchor.onContentSizeChange(width, height);
          }}
          contentContainerStyle={[
            styles.grow,
            column,
            { paddingTop: top + bandInset, minHeight: minimum },
          ]}
        >
          <View collapsable={false} style={{ gap, rowGap }}>
            {children}
          </View>
          <OfflineAnchoredRows
            inset={away ? undefined : bandInset}
            onLayout={rowAnchor.onRowsLayout}
          >
            {offlineAnchoredRows}
          </OfflineAnchoredRows>
          {tabsGap}
        </ScrollView>
      </ScreenScroll.Provider>
    );
  }

  const page = (
    <>
      <View onLayout={onContentLayout} style={contentContainerStyle}>
        {columnTop}
      </View>
      {tabsGap}
    </>
  );
  return (
    <ScreenScroll.Provider value={screenScroll}>
      <ScrollView
        {...shared}
        ref={held}
        onContentSizeChange={(width, height) => {
          if (pageInset != null) pageAnchor.onContentSizeChange(width, height);
          restore();
        }}
        contentContainerStyle={[
          styles.grow,
          heldStyle,
          pageAnchor.minHeight != null && {
            minHeight: Math.max(heldStyle?.minHeight ?? 0, pageAnchor.minHeight),
          },
        ]}
        {...(pageInset != null && {
          onLayout: (event: LayoutChangeEvent) => {
            scrollProps.onLayout(event);
            if (holdOfflineAtTop) pageAnchor.onViewport(event);
          },
          maintainVisibleContentPosition: pageAnchor.maintainVisibleContentPosition,
          scrollEventThrottle: 16,
        })}
      >
        {holdsPage ? (
          <OfflineAnchoredPage inset={pageInset} onLayout={pageAnchor.onRowsLayout}>
            {page}
          </OfflineAnchoredPage>
        ) : (
          page
        )}
      </ScrollView>
    </ScreenScroll.Provider>
  );
}

/** FlatList puts its own ref on the scroll it renders, and the screen's scroll needs that same view. */
function HeldScroll({
  held,
  ref,
  ...props
}: ScrollViewProps & {
  held: RefObject<ScrollViewInstance | null>;
  ref?: Ref<ScrollViewInstance>;
}) {
  return <ScrollView {...props} ref={bothRefs(held, ref)} />;
}

export function bothRefs<T>(held: RefObject<T | null>, ref: Ref<T> | undefined): RefCallback<T> {
  return (view) => {
    held.current = view;
    if (typeof ref === 'function') ref(view);
    else if (ref != null) ref.current = view;
  };
}

/**
 * The documented way to build a screen. Use this, not a bare View.
 *
 * Android runs edge to edge, so the layout owns the area behind the status and
 * navigation bars and something has to keep content out of them. A screen built
 * on a bare View looks correct on the simulator it was written on and puts a
 * button under the home indicator on the next device.
 *
 * Insets are applied as PADDING on an outer view rather than as a margin,
 * because a margin leaves the background colour short of the bar and shows the
 * window behind it.
 *
 * `useSafeAreaInsets` rather than SafeAreaView: the hook gives the numbers, so
 * a screen that wants the inset at the bottom but not the top — a docked footer
 * over a full-bleed header — can say so. SafeAreaView is all or nothing.
 */
export interface ScreenProps {
  avoidKeyboard?: boolean;
  children: ReactNode;
  /** Scrolls by default. Off for a screen that owns its own scrolling. */
  scroll?: boolean;
  /** Which edges to inset. Default is all four. */
  edges?: readonly ('top' | 'bottom' | 'left' | 'right')[];
  style?: ViewStyle;
  contentStyle?: ViewStyle;
  /** Pull to refresh on a scrolling screen. */
  refreshControl?: ReactElement<RefreshControlProps> | undefined;
  holdOfflineScroll?: boolean;
  holdOfflineAtTop?: boolean;
  /** The content's top padding while the frame draws the Offline band over it, in place of `contentStyle`'s. */
  topUnderBand?: number | undefined;
}

const ALL_EDGES = ['top', 'bottom', 'left', 'right'] as const;

export function Screen({
  children,
  avoidKeyboard = true,
  scroll = true,
  edges = ALL_EDGES,
  style,
  contentStyle,
  refreshControl,
  holdOfflineScroll = false,
  holdOfflineAtTop = false,
  topUnderBand,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const band = useContext(OfflineBandMeasure);
  const bandInset = holdOfflineScroll ? band?.inset : undefined;
  const { screenScroll, scrollProps, heldStyle, onContentLayout, topControls } =
    useScreenScrollView(0, scroll && holdOfflineScroll && bandInset == null);
  const anchor = useOfflinePageAnchor(bandInset, screenScroll.ref, holdOfflineAtTop);
  const tabs = useUnderTabs();
  // A screen that insets the bottom itself, as a sheet does, ends above the tab bar already.
  const underTabs = edges.includes('bottom') ? 0 : tabs;
  const avoider = useRef<ViewInstance>(null);
  // iOS needs the cover too, but only to rest a docked bar on the keys: its scroll view lifts itself.
  const { cover: keysCover, room, measure: avoid } = useKeysCover(avoider, screenScroll.origin);
  const [docked, setDocked] = useState<Docked | null>(null);
  const barDocked = docked != null;
  const dock = useMemo<ScreenDock>(
    () => ({ room, covered: keysCover > 0, docked: barDocked, show: setDocked }),
    [room, keysCover, barDocked],
  );
  const padding: ViewStyle = {
    paddingTop: edges.includes('top') ? insets.top : 0,
    paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
    paddingLeft: edges.includes('left') ? insets.left : 0,
    paddingRight: edges.includes('right') ? insets.right : 0,
  };

  const content = (
    <View
      onLayout={onContentLayout}
      style={[
        styles.content,
        contentStyle,
        band?.drawn === true && topUnderBand != null && { paddingTop: topUnderBand },
      ]}
    >
      <HoldsTopControls value={bandInset == null ? topControls : anchor.topControls}>
        {children}
      </HoldsTopControls>
    </View>
  );
  const tabsGap = underTabs > 0 && <View style={{ height: underTabs }} />;
  const body = scroll ? (
    <ScrollView
      {...scrollProps}
      {...(bandInset != null && {
        onLayout: (event: LayoutChangeEvent) => {
          scrollProps.onLayout(event);
          if (holdOfflineAtTop) anchor.onViewport(event);
        },
        maintainVisibleContentPosition: anchor.maintainVisibleContentPosition,
        onContentSizeChange: anchor.onContentSizeChange,
        onScrollBeginDrag: anchor.onScrollBeginDrag,
        onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
          scrollProps.onScroll(event);
          anchor.onScroll(event);
        },
        scrollEventThrottle: 16,
      })}
      style={styles.fill}
      contentContainerStyle={[
        styles.grow,
        heldStyle,
        bandInset != null && { minHeight: anchor.minHeight },
      ]}
      // So the first tap after typing hits the control rather than only
      // dismissing the keyboard, which otherwise makes every button in a
      // form need pressing twice.
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={underTabs === 0}
      refreshControl={refreshControl}
      {...scrollInsets(LIFT, docked != null)}
    >
      {holdOfflineScroll ? (
        <OfflineAnchoredPage inset={bandInset} onLayout={anchor.onRowsLayout}>
          {content}
          {tabsGap}
        </OfflineAnchoredPage>
      ) : (
        <>
          {content}
          {tabsGap}
        </>
      )}
    </ScrollView>
  ) : (
    <View style={[styles.fill, styles.content, contentStyle]}>{children}</View>
  );

  return (
    <ScreenScroll.Provider value={scroll ? screenScroll : null}>
      <Dock.Provider value={dock}>
        <View style={[styles.root, padding, style]}>
          <View
            ref={avoider}
            onLayout={avoid}
            style={[
              styles.fill,
              {
                paddingBottom:
                  (avoidKeyboard && LIFT.avoid != null) || docked != null ? keysCover : 0,
              },
            ]}
          >
            {body}
            {docked != null && (
              <View
                style={{
                  paddingHorizontal: docked.inset.horizontal,
                  paddingVertical: docked.inset.vertical,
                }}
              >
                <View onLayout={(event) => docked.measured(event.nativeEvent.layout.height)}>
                  {docked.children}
                </View>
              </View>
            )}
          </View>
        </View>
      </Dock.Provider>
    </ScreenScroll.Provider>
  );
}

const styles = StyleSheet.create({
  // Android gives no input focus to a view without a size.
  holder: { position: 'absolute', width: 1, height: 1 },
  root: { flex: 1, backgroundColor: tokens.colorPage },
  fill: { flex: 1 },
  // The content's own view, without the hold's minHeight, measures where the page really ends.
  grow: { flexGrow: 1 },
  content: { padding: tokens.spaceXxl, gap: tokens.spaceXl },
});
