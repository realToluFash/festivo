import { type RefObject, useEffect, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  type ScrollViewInstance,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';

import { keyboardTopNow, settledLift, watchKeyboardTop } from '../../components/keyboardWatch.ts';
import { LIST_GAP } from '../../components/listFrame.ts';
import { watchTurn } from '../../components/turnWatch.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { editToFollow, type SearchRest, searchRest } from './searchBar.ts';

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

/** Brings `box`, the bordered field typed in, to the top of its list, so its results show between it and the keyboard, and returns the room the list needs for that. On a phone on its side, typing brings it back after the list was scrolled down to a result. A turn brings it back too, as Android can keep the keyboard up through one. When the keyboard changes height the room follows and the list stays where it is. */
export function useSearchAtTop(
  list: RefObject<ScrollViewInstance | null>,
  box: RefObject<ViewInstance | null> | null,
  typed: string,
): SearchRest | null {
  const on = box != null;
  const edit = editToFollow(typed, Dimensions.get('screen'));
  const reduced = useReducedMotion();
  const [brought, setBrought] = useState<SearchRest | null>(null);
  const [covered, setCovered] = useState(0);

  useEffect(() => {
    if (box == null) return undefined;
    const measured = (then: (rest: SearchRest) => void) => {
      const content = list.current?.getInnerViewRef();
      const host = list.current?.getNativeScrollRef();
      if (content == null || host == null) return;
      box.current?.measureLayout(content, (_x, boxY) =>
        host.measureInWindow((_sx, y, _width, height) =>
          then(searchRest(boxY, LIST_GAP, { y, height }, keyboardTopNow(0))),
        ),
      );
    };
    const bring = settledLift(() =>
      measured((rest) => {
        setCovered(rest.covered);
        setBrought(rest);
      }),
    );
    const cover = settledLift(() => measured((rest) => setCovered(rest.covered)));
    bring.lift();
    const unwatchTurn = watchTurn(bring.lift);
    const unwatch = watchKeyboardTop(
      () => 0,
      (top) => {
        if (top != null) cover.lift();
      },
    );

    return () => {
      bring.cancel();
      cover.cancel();
      unwatchTurn();
      unwatch();
    };
  }, [list, box]);

  // Scrolled once the room is laid out: with few results the list is otherwise too short to go this far.
  useEffect(() => {
    if (on && brought != null) list.current?.scrollTo({ y: brought.to, animated: !reduced });
  }, [on, brought, edit, list, reduced]);

  return on && brought != null ? { ...brought, covered } : null;
}
