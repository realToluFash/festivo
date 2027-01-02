import { type RefObject, useContext, useEffect, useRef } from 'react';
import type { TextInputInstance } from 'react-native';

import { focusNewField } from '../../components/Field.tsx';
import { watchFocusedField } from '../../components/focusedField.ts';
import { ScreenScroll } from '../../components/Screen.tsx';
import { SETTLED_MS } from '../../kit/keyboard.ts';
import { otherTickTakesCursor } from './GuestNeeds.ts';
import { useHiddenKeysBack } from './useHiddenKeysBack.ts';

/** The box opening moves the field still focused, and the form would scroll after that one, away from the box. Holds the scroll until focus lands, or has had time to. */
function holdUntilFocusLands(answering: (on: boolean) => void): () => void {
  let held = true;
  const letGo = () => {
    if (!held) return;
    held = false;
    clearTimeout(late);
    unwatch();
    answering(false);
  };
  const unwatch = watchFocusedField(letGo);
  const late = setTimeout(letGo, SETTLED_MS);
  answering(true);

  return letGo;
}

/** sc-190502: the host's own tick of Other puts the cursor in its box once the box is there; a form opening on an Other already ticked leaves the keys down. Wraps the group's `onTick`. */
export function useOtherCursor<T extends string>(
  otherOn: boolean,
  field: RefObject<TextInputInstance | null>,
  onTick: (code: T) => void,
): (code: T) => void {
  const scroll = useContext(ScreenScroll);
  const owed = useRef(false);
  const letGo = useRef(() => {});
  const keysBack = useRef(useHiddenKeysBack());

  useEffect(() => {
    if (!otherOn || !owed.current) return;
    owed.current = false;

    const unfocus = focusNewField(field.current);
    const leaveKeys = keysBack.current(field.current);

    return () => {
      unfocus();
      leaveKeys();
    };
  }, [otherOn, field]);

  useEffect(() => () => letGo.current(), []);

  return (code) => {
    owed.current = otherTickTakesCursor(code, otherOn);
    letGo.current();
    if (owed.current && scroll != null) letGo.current = holdUntilFocusLands(scroll.answering);
    onTick(code);
  };
}
