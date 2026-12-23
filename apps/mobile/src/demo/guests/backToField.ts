import type { RefObject } from 'react';
import type { TextInputInstance } from 'react-native';

import { focusChecked } from '../../components/Field.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { SETTLED_MS } from '../../components/intoView.ts';

/** The question has gone and given the keys back before the matched field takes focus. */
export const BACK_TO_FIELD_MS = 300;

/** From a closed question to a field that may not be the one it opened over. The question sends the screen reader to its own field `SETTLED_MS` after it closes, so the move here starts later and lands last (sc-202200). */
export function backToField(field: RefObject<TextInputInstance | null>): void {
  setTimeout(() => {
    focusChecked(field);
    setTimeout(() => moveScreenReaderFocus(field.current), SETTLED_MS);
  }, BACK_TO_FIELD_MS);
}
