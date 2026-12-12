import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { Keyboard, type ScrollViewInstance, type ViewInstance } from 'react-native';

import {
  focusedField,
  holdPicks,
  watchFocusedField,
  watchFocusedFieldListed,
  watchFocusedFieldReshaped,
  watchFocusedFieldTyped,
  watchFocusedFieldUnlisted,
} from './focusedField.ts';
import { bringIntoView, bringListIntoView, SETTLED_MS } from './intoView.ts';
import { keyboardTopNow, type SettledLift, settledLift } from './keyboardWatch.ts';

const WINDOW_TOP = { current: 0 };

export interface FieldInSight {
  /** Keeps a scroll the screen makes on purpose. */
  hold: () => void;
  /** For the scroll view's onLayout: on Android the avoiding view shrinks it after keyboardDidShow, and the scroll asked for then is clamped short of the field at the screen's foot. It brings the field again once Android's own focus scroll has landed, which stops at the input and leaves its error under the keys (sc-111447). */
  resized: () => void;
  /** For the scroll view's onScroll: a scroll the screen made to a list holds the picks until it rests (sc-123666). */
  scrolled: () => void;
  /** For the scroll view's touch, drag and momentum events: whether a finger is on the form, or the form glides on from the person's own swipe, where suggestions arriving move nothing (sc-123666). */
  touched: (down: boolean) => void;
  dragged: (down: boolean) => void;
  glided: (moving: boolean) => void;
}

interface Listed {
  box: ViewInstance;
  first: ViewInstance;
}

/** Keeps the focused field, its box and its error, above the keys while they are up: as they rise, as the scroll view shrinks under them, as focus moves, as the field grows, moves or is given its error, and as it is typed in after the screen scrolled away from it (sc-48600); suggestions arriving under it rest it at the top of the sight with them under it, once more as Android lays them out late, and that rest is held through typing until focus moves or the keys drop, the field brought back as the suggestions go, and never made under a finger on the form nor in the glide after its swipe, the next set then resting as a new list (sc-123666). A screen in its own window reads the keys against `origin`, where its window's top measures, as the app's root does (sc-111447). While an answer comes into view (`answering`), the keys rising and the scroll view shrinking leave the scroll to it (sc-149434). The hold keeps a scroll the screen makes on purpose, the field moving under it, until the person types, moves focus or drops the keys: a hold for a set time ran out before Android's last reshape (sc-74540, sc-75689). */
export function useFocusedFieldInSight(
  scroll: RefObject<ScrollViewInstance | null>,
  offset: RefObject<number>,
  origin: RefObject<number> = WINDOW_TOP,
  answering: () => boolean = () => false,
): FieldInSight {
  const held = useRef(false);
  const listing = useRef(false);
  const resting = useRef<Listed | null>(null);
  const missed = useRef(false);
  const ownScroll = useRef(false);
  const touching = useRef(false);
  const dragging = useRef(false);
  const swiped = useRef(false);
  const gliding = useRef(false);
  const settled = useRef<SettledLift | null>(null);
  const bring = useCallback(() => {
    if (keyboardTopNow(origin.current) == null) return;
    bringIntoView({ ref: scroll, offset, origin }, focusedField(), true, {
      aboveKeys: true,
      foot: true,
    });
  }, [scroll, offset, origin]);

  useEffect(() => {
    const byHand = () => touching.current || dragging.current || gliding.current;
    let settling: ReturnType<typeof setTimeout> | undefined;
    const letGo = () => {
      listing.current = false;
      resting.current = null;
      missed.current = false;
      clearTimeout(settling);
    };
    const unheld = () => {
      held.current = false;
      bring();
    };
    const unlessHeld = () => {
      if (!held.current) bring();
    };
    const unlessAnswering = () => {
      if (!answering()) unlessHeld();
    };
    const rest = (list: Listed, fresh: boolean) => {
      const field = focusedField();
      if (field == null || keyboardTopNow(origin.current) == null) return;
      ownScroll.current = true;
      swiped.current = false;
      bringListIntoView({ ref: scroll, offset, origin }, field, list.box, list.first, fresh);
    };
    const shown = Keyboard.addListener('keyboardDidShow', unlessAnswering);
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      held.current = false;
      letGo();
    });
    const unwatchFocus = watchFocusedField(() => {
      letGo();
      unheld();
    });
    const unwatchReshaped = watchFocusedFieldReshaped(unlessHeld);
    const unwatchTyped = watchFocusedFieldTyped(() => {
      if (!listing.current) unheld();
    });
    const unwatchListed = watchFocusedFieldListed((box, first, fresh) => {
      if (focusedField() == null || keyboardTopNow(origin.current) == null) return;
      held.current = true;
      listing.current = true;
      clearTimeout(settling);
      if (byHand()) {
        resting.current = null;
        missed.current = true;
        return;
      }
      const afresh = fresh || missed.current;
      missed.current = false;
      const list = { box, first };
      resting.current = list;
      rest(list, afresh);
      settling = setTimeout(() => {
        if (resting.current === list) rest(list, afresh);
      }, SETTLED_MS);
    });
    const unwatchUnlisted = watchFocusedFieldUnlisted(() => {
      letGo();
      held.current = false;
      if (!byHand()) bring();
    });
    settled.current = settledLift(unlessAnswering);

    return () => {
      clearTimeout(settling);
      settled.current?.cancel();
      settled.current = null;
      shown.remove();
      hidden.remove();
      unwatchFocus();
      unwatchReshaped();
      unwatchTyped();
      unwatchListed();
      unwatchUnlisted();
    };
  }, [bring, scroll, offset, origin, answering]);

  const hold = useCallback(() => {
    held.current = true;
  }, []);
  const resized = useCallback(() => {
    settled.current?.lift();
  }, []);

  const scrolled = useCallback(() => {
    if (ownScroll.current) holdPicks();
  }, []);
  const fingerOn = useCallback((down: boolean) => {
    if (!down) return;
    ownScroll.current = false;
    gliding.current = false;
    resting.current = null;
  }, []);
  const touched = useCallback(
    (down: boolean) => {
      touching.current = down;
      fingerOn(down);
    },
    [fingerOn],
  );
  const dragged = useCallback(
    (down: boolean) => {
      dragging.current = down;
      if (!down) swiped.current = true;
      fingerOn(down);
    },
    [fingerOn],
  );
  const glided = useCallback((moving: boolean) => {
    gliding.current = moving && swiped.current;
    swiped.current = false;
  }, []);

  return { hold, resized, scrolled, touched, dragged, glided };
}
