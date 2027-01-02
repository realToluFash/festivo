import { useEffect, useRef } from 'react';
import { Dimensions, Keyboard, Platform, type TextInputInstance } from 'react-native';

import { SETTLED_MS, keysOnScreen } from '../../kit/keyboard.ts';

const SWAPPED_MS = 100;

const onScreen = (frame: { screenY: number; height: number } | null | undefined) =>
  frame != null && keysOnScreen(frame, Dimensions.get('screen').height);

/** D190502-02: after the iPad's hide key, focus given by the app brings the caret and no keys. Focusing with no keys of its own and then asking for the system's makes iOS put them up afresh. Left alone where no on-screen keys have shown, as with a hardware keyboard. Returns what to call once the field is focused, which returns its cancel. */
export function useHiddenKeysBack(): (input: TextInputInstance | null) => () => void {
  const keys = useRef({ seen: false, up: false });

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const at = (up: boolean) => {
      keys.current = { seen: keys.current.seen || up, up };
    };
    at(Keyboard.isVisible() && onScreen(Keyboard.metrics()));
    const listeners = [
      Keyboard.addListener('keyboardWillShow', (event) => at(onScreen(event.endCoordinates))),
      Keyboard.addListener('keyboardWillChangeFrame', (event) =>
        at(onScreen(event.endCoordinates)),
      ),
      Keyboard.addListener('keyboardWillHide', () => at(false)),
    ];

    return () => listeners.forEach((listener) => listener.remove());
  }, []);

  return (input) => {
    if (Platform.OS !== 'ios' || input == null) return () => {};
    let swapped: ReturnType<typeof setTimeout> | undefined;
    const looked = setTimeout(() => {
      if (!keys.current.seen || keys.current.up || !input.isFocused()) return;
      input.setNativeProps({ showSoftInputOnFocus: false });
      input.blur();
      input.focus();
      swapped = setTimeout(() => input.setNativeProps({ showSoftInputOnFocus: true }), SWAPPED_MS);
    }, SETTLED_MS);

    return () => {
      clearTimeout(looked);
      clearTimeout(swapped);
    };
  };
}
