import { type RefObject, useEffect, useState } from 'react';
import { Keyboard, type ScrollViewInstance, type TextInputInstance } from 'react-native';

import { keyboardTopNow, settledLift } from '../../components/keyboardWatch.ts';
import { LIST_GAP } from '../../components/listFrame.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { type SearchRest, searchRest } from './searchBar.ts';

/** Whether the on-screen keyboard is up for `field`. Android Back puts the keyboard away and leaves the field focused, so focus alone does not say. */
export function useKeysOn(field: RefObject<TextInputInstance | null>): boolean {
  const [up, setUp] = useState(false);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () =>
      setUp(field.current?.isFocused() === true),
    );
    const hidden = Keyboard.addListener('keyboardDidHide', () => setUp(false));

    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [field]);

  return up;
}

/** Brings `field`, the one typed in, to the top of its list, so its results show between it and the keyboard, and returns the room the list needs for that. */
export function useSearchAtTop(
  list: RefObject<ScrollViewInstance | null>,
  field: RefObject<TextInputInstance | null> | null,
): SearchRest | null {
  const on = field != null;
  const reduced = useReducedMotion();
  const [rest, setRest] = useState<SearchRest | null>(null);

  useEffect(() => {
    if (field == null) return undefined;
    const lift = settledLift(() => {
      const content = list.current?.getInnerViewRef();
      const host = list.current?.getNativeScrollRef();
      if (content == null || host == null) return;
      field.current?.measureLayout(content, (_x, fieldY) =>
        host.measureInWindow((_sx, y, _width, height) =>
          setRest(searchRest(fieldY, LIST_GAP, { y, height }, keyboardTopNow(0))),
        ),
      );
    });
    lift.lift();

    return lift.cancel;
  }, [list, field]);

  // Scrolled once the room is laid out: with few results the list is otherwise too short to go this far.
  useEffect(() => {
    if (on && rest != null) list.current?.scrollTo({ y: rest.to, animated: !reduced });
  }, [on, rest, list, reduced]);

  return on ? rest : null;
}
