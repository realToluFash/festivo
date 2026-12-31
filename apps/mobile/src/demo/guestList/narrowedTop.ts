import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { type FlatListInstance, Platform, type TextInputInstance } from 'react-native';

import { keyboardTopNow, watchKeyboardTop } from '../../components/keyboardWatch.ts';
import { useWindowOrigin } from '../../components/Screen.tsx';

export const FIELD_GAP = 8;

/** Sends a narrowed list to its top, or as near it as leaves the field being typed in above the keyboard. Android brings no field up as the keys come, so it is brought here. */
export function useNarrowedTop(
  list: RefObject<Pick<FlatListInstance, 'scrollToOffset'> | null>,
  /** Null where the field stands over the list or above it, so that no scroll would lift it. */
  field: RefObject<Pick<TextInputInstance, 'isFocused' | 'measureInWindow'> | null> | null,
  offset: RefObject<number>,
) {
  const windowOrigin = useWindowOrigin();
  const origin = useRef(windowOrigin);
  useEffect(() => {
    origin.current = windowOrigin;
  }, [windowOrigin]);

  const above = useCallback(
    (least: () => number, otherwise: () => void) => {
      const keys = keyboardTopNow(origin.current);
      if (keys == null || field?.current?.isFocused() !== true) {
        otherwise();

        return;
      }
      field.current.measureInWindow((_x, top, _width, height) => {
        const clears = offset.current + top + height + FIELD_GAP - keys;
        list.current?.scrollToOffset({ offset: Math.max(least(), clears), animated: false });
      });
    },
    [field, list, offset],
  );
  useEffect(() => {
    if (Platform.OS === 'ios') return undefined;

    return watchKeyboardTop(
      () => origin.current,
      (top) => {
        if (top != null)
          above(
            () => offset.current,
            () => undefined,
          );
      },
    );
  }, [above, offset]);

  return useCallback(
    () =>
      above(
        () => 0,
        () => list.current?.scrollToOffset({ offset: 0, animated: false }),
      ),
    [above, list],
  );
}
