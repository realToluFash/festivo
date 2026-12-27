import type { RefObject } from 'react';
import type { TextInputInstance } from 'react-native';

import { focusChecked } from './Field.tsx';
import { raiseWatched } from './keyboardWatch.ts';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { SETTLED_MS } from './intoView.ts';

/** The field a closed question held can take focus again before this one is given it. */
export const BACK_TO_FIELD_MS = 300;

/** Puts the cursor, the keys and the screen reader on `field`. A question's `onKeep` names its field in `goesTo` instead: called there, this starts before the question lets go of its own field, and that field can win (sc-202200). */
export function backToField(field: RefObject<TextInputInstance | null>): void {
  setTimeout(() => {
    const input = field.current;
    if (input == null) return;
    raiseWatched(input, () => focusChecked(field));
    setTimeout(() => moveScreenReaderFocus(field.current), SETTLED_MS);
  }, BACK_TO_FIELD_MS);
}

/** The field a question's `onKeep` goes back to, null until it is used. */
export type GoesTo = RefObject<RefObject<TextInputInstance | null> | null>;

/** What a question does with the keys as it closes: the field `goesTo` names takes them whether or not they were up, and with none named they go back as `giveKeysBack` has it. Android's Back closes a question through `onKeep` alone, so `kept` does not say whether to go. Returns the field given them back. */
export function leaveQuestion(
  giveKeysBack: (kept: boolean) => TextInputInstance | null,
  kept: boolean,
  goesTo: GoesTo | undefined,
): TextInputInstance | null {
  const field = goesTo?.current;
  if (goesTo == null || field == null) return giveKeysBack(kept);
  goesTo.current = null;
  giveKeysBack(false);
  backToField(field);

  return null;
}
