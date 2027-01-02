import { useEffect, useRef } from 'react';
import { Dimensions, Keyboard, Platform, type TextInputInstance } from 'react-native';

import { useOnScreenKeysUp } from '../../components/keyboardWatch.ts';
import { SETTLED_MS, keysOnScreen } from '../../kit/keyboard.ts';

const SWAPPED_MS = 100;

let keysSeen = false;

// Heard from import, not from a mount: the hide key can be pressed before Needs opens, and the keys then say nothing more.
if (Platform.OS === 'ios') {
  (['keyboardWillShow', 'keyboardWillChangeFrame'] as const).forEach((name) =>
    Keyboard.addListener(name, (event) => {
      keysSeen ||= keysOnScreen(event.endCoordinates, Dimensions.get('screen').height);
    }),
  );
}

/** D190502-02: after the iPad's hide key, focus given by the app brings the caret and no keys. Focusing with no keys of its own and then asking for the system's makes iOS put them up afresh. Left alone where no on-screen keys have shown, as with a hardware keyboard. Returns what to call once the field is focused, which returns its cancel. */
export function useHiddenKeysBack(): (input: TextInputInstance | null) => () => void {
  const up = useOnScreenKeysUp();
  const upNow = useRef(up);

  useEffect(() => {
    upNow.current = up;
  }, [up]);

  return (input) => {
    if (Platform.OS !== 'ios' || input == null) return () => {};
    let swapped: ReturnType<typeof setTimeout> | undefined;
    const looked = setTimeout(() => {
      if (!keysSeen || upNow.current || !input.isFocused()) return;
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
