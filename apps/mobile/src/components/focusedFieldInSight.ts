import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { Keyboard, type ScrollViewInstance } from 'react-native';

import {
  focusedField,
  watchFocusedField,
  watchFocusedFieldListed,
  watchFocusedFieldReshaped,
  watchFocusedFieldTyped,
} from './focusedField.ts';
import { bringIntoView, bringListIntoView } from './intoView.ts';
import { keyboardTopNow, type SettledLift, settledLift } from './keyboardWatch.ts';

const WINDOW_TOP = { current: 0 };

export interface FieldInSight {
  /** Keeps a scroll the screen makes on purpose. */
  hold: () => void;
  /** For the scroll view's onLayout: on Android the avoiding view shrinks it after keyboardDidShow, and the scroll asked for then is clamped short of the field at the screen's foot. It brings the field again once Android's own focus scroll has landed, which stops at the input and leaves its error under the keys (sc-111447). */
  resized: () => void;
}

/** Keeps the focused field, its box and its error, above the keys while they are up: as they rise, as the scroll view shrinks under them, as focus moves, as the field grows, moves or is given its error, and as it is typed in after the screen scrolled away from it (sc-48600); suggestions arriving under it rest it at the top of the sight with them under it, and that scroll is held (sc-123666). A screen in its own window reads the keys against `origin`, where its window's top measures, as the app's root does (sc-111447). The hold keeps a scroll the screen makes on purpose, the field moving under it, until the person types, moves focus or drops the keys: a hold for a set time ran out before Android's last reshape (sc-74540, sc-75689). */
export function useFocusedFieldInSight(
  scroll: RefObject<ScrollViewInstance | null>,
  offset: RefObject<number>,
  origin: RefObject<number> = WINDOW_TOP,
): FieldInSight {
  const held = useRef(false);
  const settled = useRef<SettledLift | null>(null);
  const bring = useCallback(() => {
    if (keyboardTopNow(origin.current) == null) return;
    bringIntoView({ ref: scroll, offset, origin }, focusedField(), true, {
      aboveKeys: true,
      foot: true,
    });
  }, [scroll, offset, origin]);

  useEffect(() => {
    const unheld = () => {
      held.current = false;
      bring();
    };
    const unlessHeld = () => {
      if (!held.current) bring();
    };
    const shown = Keyboard.addListener('keyboardDidShow', unlessHeld);
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      held.current = false;
    });
    const unwatchFocus = watchFocusedField(unheld);
    const unwatchReshaped = watchFocusedFieldReshaped(unlessHeld);
    const unwatchTyped = watchFocusedFieldTyped(unheld);
    const unwatchListed = watchFocusedFieldListed((first, fresh) => {
      const field = focusedField();
      if (field == null || keyboardTopNow(origin.current) == null) return;
      held.current = true;
      bringListIntoView({ ref: scroll, offset, origin }, field, first, fresh);
    });
    settled.current = settledLift(unlessHeld);

    return () => {
      settled.current?.cancel();
      settled.current = null;
      shown.remove();
      hidden.remove();
      unwatchFocus();
      unwatchReshaped();
      unwatchTyped();
      unwatchListed();
    };
  }, [bring, scroll, offset, origin]);

  const hold = useCallback(() => {
    held.current = true;
  }, []);
  const resized = useCallback(() => {
    settled.current?.lift();
  }, []);

  return { hold, resized };
}
