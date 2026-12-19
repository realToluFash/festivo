import { type RefObject, useContext, useEffect, useRef, useState } from 'react';
import { Platform, type TextInputInstance } from 'react-native';

import { focusedField, watchPickerOpened } from './focusedField.ts';
import { raiseKeysOn } from './keyboardWatch.ts';
import {
  arrivedFocusStep,
  holdsMountFocus,
  mountedKeys,
  NEW_FIELD_BOUND_MS,
  openedFocus,
  WindowArriving,
} from './openedFocus.ts';
import { useScreenReader } from './screenReaderFocus.ts';

/** A field that opens focused in a sliding Android window takes its focus once the window has arrived, not at mount, and held there for a few seconds, sent again whenever Android says the field does not have it (sc-91027). One that opens focused in an Android window that does not slide in, as on a tablet, is focused with its keys once, shortly after mount (sc-92467). Spread `autoFocus` and `onPressIn` after the field's own props; `focused` is the field's own focus, from its focus and blur events. */
export function useOpenedFocus(
  autoFocus: boolean | undefined,
  focused: boolean,
): {
  input: RefObject<TextInputInstance | null>;
  autoFocus: boolean | undefined;
  onPressIn: () => void;
} {
  const input = useRef<TextInputInstance>(null);
  const arrival = useContext(WindowArriving);
  const [opened] = useState(() => openedFocus(autoFocus, arrival));
  const [ticks, setTicks] = useState(0);
  const readerOn = useScreenReader();
  const pickerTapped = useRef(false);

  useEffect(
    () =>
      watchPickerOpened(() => {
        pickerTapped.current = true;
      }),
    [],
  );

  useEffect(() => {
    const field = input.current;
    const step = arrivedFocusStep({
      opened,
      arrival,
      focused,
      heldElsewhere: pickerTapped.current || (!focused && focusedField() != null),
      readerOn,
      ticks,
    });
    if (step === 'wait' || step === 'done' || field == null) return undefined;
    // TextInput's focus() skips a field JS already counts as focused, which a lost focus leaves it doing.
    if (step === 'focus') raiseKeysOn(field);
    const next = setTimeout(() => setTicks((count) => count + 1), NEW_FIELD_BOUND_MS);

    return () => clearTimeout(next);
  }, [opened, arrival, focused, readerOn, ticks]);

  const [held] = useState(() => holdsMountFocus(Platform.OS, opened, autoFocus, readerOn));
  const [keysStep] = useState(() => mountedKeys(held));
  const [keyTicks, setKeyTicks] = useState(0);
  const touched = useRef(false);

  useEffect(() => {
    const field = input.current;
    if (field == null) return undefined;
    const step = keysStep({
      heldElsewhere: pickerTapped.current || (!focused && focusedField() != null),
      readerOn,
      touched: touched.current,
      ticks: keyTicks,
    });
    if (step === 'raise') raiseKeysOn(field);
    if (step === 'wait' || step === 'done') return undefined;
    const next = setTimeout(() => setKeyTicks((count) => count + 1), NEW_FIELD_BOUND_MS);

    return () => clearTimeout(next);
  }, [keysStep, focused, readerOn, keyTicks]);

  return {
    input,
    autoFocus: opened === 'arrived' || held ? false : autoFocus,
    onPressIn: () => {
      touched.current = true;
    },
  };
}
