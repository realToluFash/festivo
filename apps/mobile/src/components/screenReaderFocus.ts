import { useEffect, useState } from 'react';
import {
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
  AccessibilityInfo,
  findNodeHandle,
  Platform,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';

import { keyOrderModule } from '../../modules/keyboard-focus/index.ts';
import { screenReaderFocusModule } from '../../modules/screen-reader-focus/index.ts';
import { screenReaderNow } from './screenReaderNow.ts';
import { type TextHandle } from './Text.tsx';
import { onceVoiceOverSaid } from './voiceOverSaying.ts';

export type ScreenReaderTarget = ViewInstance | TextInputInstance | TextHandle;

const ACTIVATE: AccessibilityActionInfo[] = [{ name: 'activate' }];

/** TalkBack's double tap calls `onPress` itself rather than through the view's click, which a view without one would refuse. */
export function pressOnDoubleTap(onPress: (() => void) | undefined) {
  if (onPress == null) return {};

  return {
    accessibilityActions: ACTIVATE,
    onAccessibilityAction: (event: AccessibilityActionEvent) => {
      if (event.nativeEvent.actionName === 'activate') onPress();
    },
  };
}

/** TalkBack ignores the focus event VoiceOver follows, and takes a hover instead (sc-9950). */
export function moveScreenReaderFocus(view: ScreenReaderTarget | null): void {
  // A view unmounted before a deferred move fires has no node left, and Android's event logs a warning over the screen (sc-87242).
  if (view == null || !view.isConnected) return;

  if (Platform.OS === 'android') {
    AccessibilityInfo.sendAccessibilityEvent(view, 'viewHoverEnter');
    return;
  }

  onceVoiceOverSaid(() => {
    if (!view.isConnected) return;
    const node = findNodeHandle(view);
    if (node != null) AccessibilityInfo.setAccessibilityFocus(node);
  });
}

/** Whether the screen reader's focus is on `view`; false on a build without the native check. */
export function screenReaderHolds(view: ScreenReaderTarget | null): Promise<boolean> {
  const tag = view == null || !view.isConnected ? null : findNodeHandle(view);
  if (tag == null || screenReaderFocusModule == null) return Promise.resolve(false);

  return screenReaderFocusModule.holds(tag).catch(() => false);
}

export async function takeScreenReaderFocus(
  view: ScreenReaderTarget | null,
): Promise<boolean | null> {
  const tag = view == null || !view.isConnected ? null : findNodeHandle(view);
  if (tag == null) return false;
  if (screenReaderFocusModule?.focus == null) return null;

  try {
    return await screenReaderFocusModule.focus(tag);
  } catch {
    return false;
  }
}

export async function focusScreenReaderWithFallback(
  target: ScreenReaderTarget | null,
  currentTarget: () => ScreenReaderTarget | null,
  strayId?: string,
): Promise<void> {
  if (target == null || currentTarget() !== target) return;
  const focused = await takeScreenReaderFocus(target);
  if (currentTarget() !== target) return;
  if (!focused) moveScreenReaderFocus(target);
  else if (strayId != null) keepScreenReaderFocusFrom(target, strayId);
}

function keepScreenReaderFocusFrom(view: ScreenReaderTarget, strayId: string): void {
  const tag = view.isConnected ? findNodeHandle(view) : null;
  if (tag != null)
    void screenReaderFocusModule?.keepFocusFrom?.(tag, strayId).catch(() => undefined);
}

/** Keeps TalkBack on the field being typed in as the keyboard opens, if it would go to the control with `strayId` instead. */
export function keepFieldFocusFrom(field: TextInputInstance | null, strayId: string): void {
  const tag = field == null || !field.isConnected ? null : findNodeHandle(field);
  if (tag != null)
    void screenReaderFocusModule?.keepFieldFocusFrom?.(tag, strayId).catch(() => undefined);
}

export function watchFocusHandoff(
  view: ScreenReaderTarget | null,
  key: string,
  stops: readonly [string, string],
  waitForArrival = false,
): boolean {
  const module = screenReaderFocusModule;
  if (module?.watchFocusHandoff == null) return false;
  const tag = view == null || !view.isConnected ? null : findNodeHandle(view);
  if (tag == null) return false;

  const watch =
    waitForArrival && module.arriveFocusHandoff != null
      ? module.watchFocusHandoff(tag, key, stops, true)
      : module.watchFocusHandoff(tag, key, stops);
  void watch.catch(() => undefined);
  return true;
}

export function arriveFocusHandoff(key: string): void {
  void screenReaderFocusModule?.arriveFocusHandoff?.(key).catch(() => undefined);
}

export function stopFocusHandoff(key: string): void {
  void screenReaderFocusModule?.stopFocusHandoff?.(key).catch(() => undefined);
}

export function watchListFocus(
  view: ViewInstance | null,
  sectionIds: readonly string[],
  rowPrefix: string,
  titleId: string,
): (() => void) | undefined {
  const module = screenReaderFocusModule;
  if (Platform.OS !== 'android' || view == null || module?.watchListFocus == null) return;

  const tag = findNodeHandle(view);
  if (tag == null) return;

  void module.watchListFocus(tag, sectionIds, rowPrefix, titleId).catch(() => undefined);
  return () => {
    void module.unwatchListFocus?.(tag).catch(() => undefined);
  };
}

/** Hands focus back to `view` once what covered it has gone. On Android a keyboard's focus goes to the window's first view when the focused one unmounts, so it is moved as well as TalkBack's. */
export function moveFocusBack(view: ScreenReaderTarget | null): void {
  moveScreenReaderFocus(view);
  if (Platform.OS === 'android' && view != null && view.isConnected) view.focus();
}

/** As `moveFocusBack`, for a tablet's keyboard: the view is left focusable in touch mode for good, so a phone's sheet never calls this (sc-146603). */
export function moveKeysBack(view: ScreenReaderTarget | null): void {
  moveScreenReaderFocus(view);
  moveTabletKeys(view);
}

/** Moves keyboard focus on Android. TalkBack can follow it, so hand off accessibility focus after the keyboard move (sc-164578). */
export function moveKeys(view: ScreenReaderTarget | null): void {
  if (Platform.OS === 'android' && view != null && view.isConnected) takeKeys(view);
}

/** As `moveKeys`, and on an iPad it moves the keys too while a keyboard is in use; only a tablet's room calls it, so an iPhone's keys stay iOS's (sc-164484). */
export function moveTabletKeys(view: ScreenReaderTarget | null): void {
  moveKeys(view);
  const tag =
    keyOrderModule == null || view == null || !view.isConnected ? null : findNodeHandle(view);
  if (tag != null) void keyOrderModule?.focus(tag).catch(() => false);
}

/** Long enough for the flag to reach the view before it is lifted again. */
const PREFERRED_MS = 200;

/** A plain view's `focus()` does nothing on Android while React Native's `enableImperativeFocus` is off, its default, so the view is given preferred focus, which asks for it (sc-146603). */
function takeKeys(view: ScreenReaderTarget): void {
  view.focus();
  if (!('setNativeProps' in view)) return;
  view.setNativeProps({ hasTVPreferredFocus: true });
  // Fabric merges the flag into every later clone of the view, so it would take focus again on each update.
  setTimeout(() => {
    if (view.isConnected) view.setNativeProps({ hasTVPreferredFocus: false });
  }, PREFERRED_MS);
}

/** Puts the keys and the screen reader in a field whose words came back, on every platform: a field is typed in, so unlike `moveFocusBack` it takes the keyboard's focus on iOS too. */
export function focusField(view: TextInputInstance | null): void {
  if (view == null || !view.isConnected) return;

  moveScreenReaderFocus(view);
  view.focus();
}

/** Whether a screen reader is on, false until the answer comes. */
export function useScreenReaderOn(): boolean {
  return useScreenReader() === true;
}

/** Whether a screen reader is on, or null until the device has said. */
export function useScreenReader(): boolean | null {
  const [on, setOn] = useState(screenReaderNow);

  useEffect(() => {
    let gone = false;
    // Read again here: an answer that came between the render and this effect has no event left to bring it.
    void Promise.resolve(screenReaderNow() ?? AccessibilityInfo.isScreenReaderEnabled()).then(
      (now) => {
        if (!gone) setOn(now);
      },
    );
    const changed = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);

    return () => {
      gone = true;
      changed.remove();
    };
  }, []);

  return on;
}
