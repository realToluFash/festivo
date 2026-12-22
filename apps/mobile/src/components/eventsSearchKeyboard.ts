import { type RefObject, useEffect, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  type ScrollViewInstance,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';

import { editToFollow, type SearchRest, searchRest } from '../kit/eventsSearchKeyboard.ts';
import { useReducedMotion } from '../reducedMotion.ts';
import { keyboardTopNow, settledLift, watchKeyboardTop } from './keyboardWatch.ts';
import { LIST_GAP } from './listFrame.ts';
import { watchTurn } from './turnWatch.ts';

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
  typed?: string,
  listHeightBeforeKeyboard?: RefObject<{ screenHeight: number; height: number } | null>,
): SearchRest | null {
  const on = box != null;
  const edit = typed == null ? null : editToFollow(typed, Dimensions.get('screen'));
  const reduced = useReducedMotion();
  const [position, setPosition] = useState<{ brought: { to: number }; rest: SearchRest } | null>(
    null,
  );
  if (!on && position != null) setPosition(null);
  const brought = position?.brought;

  useEffect(() => {
    if (box == null) return undefined;
    let live = true;
    const measured = (then: (rest: SearchRest) => void) => {
      const content = list.current?.getInnerViewRef();
      const host = list.current?.getNativeScrollRef();
      if (content == null || host == null) return;
      box.current?.measureLayout(content, (_x, boxY) =>
        host.measureInWindow((_sx, y, _width, height) => {
          if (!live) return;
          const screen = Dimensions.get('screen');
          const before = listHeightBeforeKeyboard?.current;
          const fullHeight =
            listHeightBeforeKeyboard != null && screen.height >= screen.width
              ? before?.screenHeight === screen.height
                ? before.height
                : screen.height
              : undefined;
          then(searchRest(boxY, LIST_GAP, { y, height }, keyboardTopNow(0), fullHeight));
        }),
      );
    };
    const bring = settledLift(() =>
      measured((rest) => {
        setPosition({ brought: { to: rest.to }, rest });
      }),
    );
    const resize = settledLift(() =>
      measured((rest) => setPosition((before) => (before == null ? before : { ...before, rest }))),
    );
    bring.lift();
    const unwatchTurn = watchTurn(bring.lift);
    const unwatch = watchKeyboardTop(
      () => 0,
      (top) => {
        if (top != null) resize.lift();
      },
    );

    return () => {
      live = false;
      bring.cancel();
      resize.cancel();
      unwatchTurn();
      unwatch();
    };
  }, [list, box, listHeightBeforeKeyboard]);

  // Scrolled once the room is laid out: with few results the list is otherwise too short to go this far.
  useEffect(() => {
    if (on && brought != null) list.current?.scrollTo({ y: brought.to, animated: !reduced });
  }, [on, brought, edit, list, reduced]);

  return on ? (position?.rest ?? null) : null;
}
