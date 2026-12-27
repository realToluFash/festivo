import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import {
  codegenNativeCommands,
  Dimensions,
  type HostInstance,
  Keyboard,
  type KeyboardEvent,
  LayoutAnimation,
  Platform,
  TextInput,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';

import {
  type AskKeys,
  ANDROID_RAISE_LOOK_MS,
  ANDROID_RAISE_LOOKS,
  barOver,
  endRaiseWatch,
  holdKeysForAsk,
  keyboardInWindow,
  keyboardLift,
  keysDownThen,
  keysOnScreen,
  keysOrBarTop,
  keysOver,
  raiseAndWatch,
  SETTLED_MS,
} from '../kit/keyboard.ts';

export const LIFT = keyboardLift(Platform.OS);

// Once the avoiding view shrinks it, Android's ScrollView smooth-scrolls the focused field to its
// own bottom edge over 250ms, and that can land after our lift and leave the button under the keys.
const NATIVE_FOCUS_SCROLL_MS = 400;

/** Where the keyboard's top edge sits in the window, or null while the keys are down. */
export function keyboardTopNow(origin: number): number | null {
  const screenY = Keyboard.isVisible() ? Keyboard.metrics()?.screenY : undefined;

  return screenY == null ? null : keyboardInWindow(screenY, origin);
}

/** Calls `changed` with the keyboard's new top edge each time the keys go up, move or go down, and the event that said so. `ahead` hears them as iOS's avoiding view does, on the Will events, so what it pads clears the keys as they rise; there a screenY of 0 is Prefer Cross-Fade Transitions' report, which places no keys. Returns the unsubscribe. */
export function watchKeyboardTop(
  origin: () => number,
  changed: (top: number | null, event: KeyboardEvent) => void,
  { ahead = false }: { ahead?: boolean } = {},
): () => void {
  const ios = Platform.OS === 'ios';
  const will = ahead && ios;
  let up = Keyboard.isVisible();
  const keysAt = (event: KeyboardEvent) => {
    up = true;
    const { screenY } = event.endCoordinates;
    changed(will && screenY <= 0 ? null : keyboardInWindow(screenY, origin()), event);
  };
  const shown = Keyboard.addListener(will ? 'keyboardWillShow' : 'keyboardDidShow', keysAt);
  // The iPad's hide key shrinks the keys to their bar and says so only as a frame change (sc-67886).
  const moved = ios
    ? Keyboard.addListener(will ? 'keyboardWillChangeFrame' : 'keyboardDidChangeFrame', (event) => {
        if (up) keysAt(event);
      })
    : null;
  const hidden = Keyboard.addListener(will ? 'keyboardWillHide' : 'keyboardDidHide', (event) => {
    up = false;
    changed(null, event);
  });

  return () => {
    shown.remove();
    moved?.remove();
    hidden.remove();
  };
}

/** The keyboard's top edge in the window, or null while the keys are down. */
export function useKeyboardTop(): number | null {
  const [top, setTop] = useState(() => keyboardTopNow(0));

  useEffect(() => watchKeyboardTop(() => 0, setTop), []);

  return top;
}

/** `useKeyboardTop` heard `ahead`, as `watchKeyboardTop` has it. */
export function useKeyboardTopAhead(): number | null {
  const [top, setTop] = useState(() => keyboardTopNow(0));

  useEffect(() => watchKeyboardTop(() => 0, setTop, { ahead: true }), []);

  return top;
}

/** What the keys cover of a window `height` tall from its foot, heard as `useKeyboardTopAhead` and eased with the keys on iOS. A null `height`, a window not on screen, hears nothing: an easing configured here applies to the whole app's next layout. Counted only while `keysUp`, the window's own `useKeysUp`: Keyboard.isVisible() holds until the Did hide, so a window shown between the Will and the Did would read keys already gone, and hear nothing clear them. Not KeyboardAvoidingView: it works its padding out after an await, and a report landing late padded the iPad's whole window (sc-149666). */
export function useWindowKeysCover(height: number | null, keysUp: boolean): number {
  const [top, setTop] = useState(() => keyboardTopNow(0));
  const heightNow = useRef(height);
  const keysUpNow = useRef(keysUp);
  useEffect(() => {
    heightNow.current = height;
    keysUpNow.current = keysUp;
  });
  const on = height != null;
  const [wasOn, setWasOn] = useState(on);
  if (on !== wasOn) {
    setWasOn(on);
    if (on) setTop(keyboardTopNow(0));
  }

  useEffect(() => {
    if (!on) return undefined;
    let was = keysUpNow.current ? keyboardTopNow(0) : null;

    return watchKeyboardTop(
      () => 0,
      (next, event) => {
        const windowHeight = heightNow.current;
        const moves =
          windowHeight != null &&
          keysOver({ y: 0, height: windowHeight }, next) !==
            keysOver({ y: 0, height: windowHeight }, was);
        was = next;
        if (Platform.OS === 'ios' && moves && event.duration) {
          const duration = Math.max(event.duration, 10);
          LayoutAnimation.configureNext({
            duration,
            update: { duration, type: LayoutAnimation.Types[event.easing] ?? 'keyboard' },
          });
        }
        setTop(next);
      },
      { ahead: true },
    );
  }, [on]);

  return height == null || !keysUp ? 0 : keysOver({ y: 0, height }, top);
}

/** What the keys cover of `ref`'s view from its bottom up, and the room left above them (null while they are down). Not KeyboardAvoidingView, which reads the view's frame from its parent: wrong below a header, beside a list or in a sheet (sc-31370). `measure` is the view's onLayout. */
export function useKeysCover(
  ref: RefObject<ViewInstance | null>,
  /** The window's own top on screen; a ref is read at each keyboard event. */
  origin: number | RefObject<number>,
  {
    on = true,
    offset = 0,
    bar = 0,
  }: {
    on?: boolean;
    /** Where the view starts on screen beyond what it measures: inside a sheet it measures from the sheet's own top. */
    offset?: number;
    /** How far iOS's bar over a hardware keyboard reaches up the screen, as useBarOver hears it: covered while iOS reports the keys down or no higher than the bar, which holds through a refusal's blur only because useBarOver keeps the bar for BAR_GONE_MS while a field takes the focus again (sc-121298). */
    bar?: number;
  } = {},
): { cover: number; room: number | null; measure: () => void } {
  const top = useRef<number | null>(null);
  const [cover, setCover] = useState(0);
  const [room, setRoom] = useState<number | null>(null);
  const measure = useCallback(() => {
    const keys = keysOrBarTop(
      top.current,
      bar,
      Dimensions.get('screen').height,
      typeof origin === 'number' ? origin : origin.current,
    );
    if (keys == null) {
      setCover(0);
      setRoom(null);
      return;
    }
    ref.current?.measureInWindow((_x, y, _width, height) => {
      setCover(keysOver({ y: y + offset, height }, keys));
      setRoom(keys - y - offset);
    });
  }, [ref, offset, bar, origin]);

  useEffect(() => {
    if (!on) return undefined;
    const originNow = () => (typeof origin === 'number' ? origin : origin.current);
    top.current = keyboardTopNow(originNow());
    measure();
    // Measured mid-transition, the view can still be sliding in.
    const settled = setTimeout(measure, SETTLED_MS);
    const unwatch = watchKeyboardTop(originNow, (next) => {
      top.current = next;
      measure();
    });

    return () => {
      clearTimeout(settled);
      unwatch();
    };
  }, [on, origin, measure]);

  return { cover, room, measure };
}

/** Whether the keyboard is up, changing when the avoiding view starts to move. Android also says the keys showed when Gboard swaps them while up, and that changes nothing here: only false to true is the keys coming up (sc-18587). */
export function useKeysUp(): boolean {
  const [up, setUp] = useState(() => keyboardTopNow(0) != null);

  useEffect(() => {
    // iOS's avoiding view pads on the Will events and Android's on the Did ones.
    const ios = Platform.OS === 'ios';
    const shown = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () =>
      setUp(true),
    );
    const hidden = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () =>
      setUp(false),
    );

    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  return up;
}

function onScreen(frame: { screenY: number; height: number } | null | undefined): boolean {
  return frame != null && keysOnScreen(frame, Dimensions.get('screen').height);
}

/** `useKeysUp`, false while the keys are only a bar: iOS 26 floats one with Go over a hardware keyboard and reports it as keys showing, and the iPad's hide key shrinks its keys to one, which says so only as a frame change (sc-121298, sc-67886). */
export function useOnScreenKeysUp(): boolean {
  const [up, setUp] = useState(() => Keyboard.isVisible() && onScreen(Keyboard.metrics()));

  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const keysAt = (event: KeyboardEvent) => setUp(onScreen(event.endCoordinates));
    const shown = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', keysAt);
    const moved = ios ? Keyboard.addListener('keyboardWillChangeFrame', keysAt) : null;
    const hidden = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () =>
      setUp(false),
    );

    return () => {
      shown.remove();
      moved?.remove();
      hidden.remove();
    };
  }, []);

  return up;
}

let barNow = 0;
let barHeard = false;
let barGoing: ReturnType<typeof setTimeout> | undefined;
const barHearers = new Set<(over: number) => void>();

/** How long a bar heard going off the screen waits for a field to take focus again before it counts as gone. */
export const BAR_GONE_MS = 250;

function barIs(over: number): void {
  clearTimeout(barGoing);
  barNow = over;
  barHearers.forEach((hear) => hear(barNow));
}

// Heard for the app's life, so a step that opens with the bar already up starts above it.
function hearBar(): void {
  if (barHeard || Platform.OS !== 'ios') return;
  barHeard = true;
  const barAt = (event: KeyboardEvent) => {
    const screen = Dimensions.get('screen').height;
    const over = barOver(event.endCoordinates, screen);
    // A refused field is blurred and focused again at once, and iOS reports the blur's hide but no frame for the bar that stays.
    if (over === 0 && barNow > 0 && !keysOnScreen(event.endCoordinates, screen)) {
      clearTimeout(barGoing);
      barGoing = setTimeout(() => {
        if (TextInput.State.currentlyFocusedInput() == null) barIs(0);
      }, BAR_GONE_MS);
      return;
    }
    barIs(over);
  };
  (['keyboardWillShow', 'keyboardWillChangeFrame', 'keyboardWillHide'] as const).forEach((name) =>
    Keyboard.addListener(name, barAt),
  );
}

/** How far up from the screen's foot iOS's bar over a hardware keyboard reaches, 0 with no bar: read from every Will event's end frame, as the bar comes in a hide (sc-121298). */
export function useBarOver(): number {
  const [over, setOver] = useState(() => {
    hearBar();

    return barNow;
  });

  useEffect(() => {
    if (Platform.OS !== 'ios') return undefined;
    hearBar();
    barHearers.add(setOver);

    return () => {
      barHearers.delete(setOver);
    };
  }, []);

  return over;
}

export interface SettledLift {
  lift(): void;
  cancel(): void;
}

/** Lifts now and, where the avoiding view lifts, again once the native focus scroll has landed. */
export function settledLift(liftNow: () => void): SettledLift {
  let settled: ReturnType<typeof setTimeout> | undefined;

  return {
    lift: () => {
      liftNow();
      if (LIFT.avoid == null) return;
      clearTimeout(settled);
      settled = setTimeout(liftNow, NATIVE_FOCUS_SCROLL_MS);
    },
    cancel: () => clearTimeout(settled),
  };
}

const textInput = codegenNativeCommands<{
  blur(field: HostInstance): void;
  focus(field: HostInstance): void;
}>({
  supportedCommands: ['blur', 'focus'],
});

/** Raises the keys on a field, focused or not, and leaves them up if they are. TextInput's focus() skips a field already focused, and Android's own focus command shows the keys whatever focus held. */
export function raiseKeysOn(field: HostInstance): void {
  textInput.focus(field);
}

/** Makes the field under an ask take no focus or typing, then lets go of its focus once that has landed: out of touch mode, as with TalkBack on, Android hands a field that lets go straight back, and anything restarting input on the window then raises its keys over the ask (sc-117893). The blur waits as a command can reach the field before the prop. Returns what makes it editable again. */
export function inertUnderAsk(field: HostInstance): () => void {
  field.setNativeProps({ editable: false });
  const letGo = setTimeout(() => textInput.blur(field), INERT_LANDED_MS);

  return () => {
    clearTimeout(letGo);
    field.setNativeProps({ editable: true });
  };
}

const INERT_LANDED_MS = 100;

/** `inertUnderAsk` for a field let go of for good, as under a menu that has closed: it is blurred once `editable` has landed, and made editable again only once that blur has landed and `gone` has been called, so a call before the blur neither skips it nor leaves the field a focus to take back (sc-104924). */
export function letGoInert(field: HostInstance): () => void {
  const connected = () => (field as unknown as { isConnected: boolean }).isConnected;
  let blurred = false;
  let away = false;
  const editableAgain = () => {
    if (blurred && away && connected()) field.setNativeProps({ editable: true });
  };
  field.setNativeProps({ editable: false });
  setTimeout(() => {
    if (connected()) blurNatively(field);
    setTimeout(() => {
      blurred = true;
      editableAgain();
    }, INERT_LANDED_MS);
  }, INERT_LANDED_MS);

  return () => {
    away = true;
    editableAgain();
  };
}

/** Gives a field input focus with the keys left down, as Keep editing does for a field whose keys were put away before the ask (sc-123319). It waits for `editable` to land first, as a disabled field takes no focus, and takes the focus command's keys away only for that command. */
export function focusKeysDown(field: HostInstance): void {
  const connected = () => (field as unknown as { isConnected: boolean }).isConnected;
  field.setNativeProps({ showSoftInputOnFocus: false });
  setTimeout(() => {
    if (!connected()) return;
    textInput.focus(field);
    setTimeout(() => {
      if (connected()) field.setNativeProps({ showSoftInputOnFocus: true });
    }, INERT_LANDED_MS);
  }, INERT_LANDED_MS);
}

function layerKeys(): AskKeys<TextInputInstance> {
  return {
    focused: () => TextInput.State.currentlyFocusedInput() as TextInputInstance | null,
    up: () => Keyboard.isVisible(),
    putDown: () => putKeysAway(),
    raise: (field) => raiseKeysOn(field),
    inert: Platform.OS === 'android' ? inertUnderAsk : undefined,
    focusKeysDown: Platform.OS === 'android' ? focusKeysDown : undefined,
    retry:
      Platform.OS === 'android'
        ? {
            everyMs: ANDROID_RAISE_LOOK_MS,
            times: ANDROID_RAISE_LOOKS,
            later: (run, afterMs) => {
              const timer = setTimeout(run, afterMs);

              return () => clearTimeout(timer);
            },
            onShown: (shown) => {
              const listener = Keyboard.addListener('keyboardDidShow', shown);

              return () => listener.remove();
            },
            mounted: (field) => (field as unknown as { isConnected: boolean }).isConnected,
          }
        : undefined,
  };
}

/** An ask or a refusal opening over a form holds the keys as `holdKeysForAsk` has it, here with the app's own keyboard and Android's inert field, its focus under keys down and its raise retried until the keys show. Returns what it calls as it closes, `kept` when the person went back to the form. */
export function holdKeysUnderLayer(): (kept: boolean) => TextInputInstance | null {
  return holdKeysForAsk(layerKeys());
}

/** Moves to `field` by `first`, then on Android looks again as Keep editing does, since the field can drop its focus after a raise (sc-108268). */
export function raiseWatched(field: TextInputInstance, first: () => void): void {
  raiseAndWatch(layerKeys(), field, first);
}

/** Gives up a field's input focus natively. TextInput's blur() skips a field JS no longer counts as focused, as one left behind a menu's own search field is (sc-44356). */
export function blurNatively(field: HostInstance): void {
  endRaiseWatch();
  textInput.blur(field);
}

/** Keyboard.dismiss() for the app's own use: it also ends the raises that follow Keep editing, which would bring the keys back (sc-108268). */
export function putKeysAway(): void {
  endRaiseWatch();
  Keyboard.dismiss();
}

/** A field's blur() for the app's own use, ended for as `putKeysAway`. */
export function blurOnPurpose(field: { blur(): void } | null | undefined): void {
  endRaiseWatch();
  field?.blur();
}

/** Puts the keys down and calls `then` once they are and the scroll they move has landed after `settledMs`, as `keysDownThen`. With `field`, the one that raised them, they go down without moving input focus: once the field has given focus up, its blur only hides the keys, where Keyboard.dismiss no longer counts it as focused (sc-18587). Returns what cancels the call still to come. */
export function putKeysDownThen(
  then: () => void,
  settledMs: number,
  field?: HostInstance | null,
): () => void {
  endRaiseWatch();

  return keysDownThen(
    {
      up: () => Keyboard.isVisible(),
      hide: () => (field == null ? Keyboard.dismiss() : textInput.blur(field)),
      onHidden: onKeysHidden,
    },
    then,
    settledMs,
  );
}

/** Calls `then` once keys something else is putting down have gone and `settledMs` has passed since, as `keysDownThen`, but asks nothing of them: TalkBack's focus moves as the window grows under keys that close late, and what was timed from the tap lands before that (sc-43907). The form grows only once the avoiding view has heard the keys went down and laid out again, which can come well after, so a screen's scroll resizing meanwhile starts the settle again. Returns what cancels the call still to come. */
export function onceKeysDownThen(then: () => void, settledMs: number): () => void {
  return keysDownThen(
    { up: () => Keyboard.isVisible(), hide: () => {}, onHidden: onKeysHiddenOrGrown },
    then,
    settledMs,
  );
}

const scrollResizes = new Set<() => void>();
const scrollHeights = new WeakMap<object, number>();

/** A screen's scroll view has been laid out at `height`; only a new height counts, as a layout also comes when the view only moves, and each screen still mounted lays out its own. */
export function scrollLaidOut(scroll: object, height: number): void {
  if (scrollHeights.get(scroll) === height) return;
  scrollHeights.set(scroll, height);
  scrollResizes.forEach((resized) => resized());
}

function onKeysHiddenOrGrown(changed: () => void): () => void {
  const unwatchHidden = onKeysHidden(changed);
  scrollResizes.add(changed);

  return () => {
    unwatchHidden();
    scrollResizes.delete(changed);
  };
}

function onKeysHidden(hidden: () => void): () => void {
  const listener = Keyboard.addListener('keyboardDidHide', hidden);

  return () => listener.remove();
}
