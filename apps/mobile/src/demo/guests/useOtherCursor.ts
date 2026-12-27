import { type RefObject, useEffect, useRef } from 'react';
import type { TextInputInstance } from 'react-native';

import { focusChecked } from '../../components/Field.tsx';
import { otherTickTakesCursor } from './GuestNeeds.ts';

/** sc-190502: the host's own tick of Other puts the cursor in its box once the box is there; a form opening on an Other already ticked leaves the keys down. Wraps the group's `onTick`. */
export function useOtherCursor<T extends string>(
  otherOn: boolean,
  field: RefObject<TextInputInstance | null>,
  onTick: (code: T) => void,
): (code: T) => void {
  const owed = useRef(false);

  useEffect(() => {
    if (!otherOn || !owed.current) return;
    owed.current = false;
    focusChecked(field);
  }, [otherOn, field]);

  return (code) => {
    owed.current = otherTickTakesCursor(code, otherOn);
    onTick(code);
  };
}
