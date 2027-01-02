import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { FlatListInstance, ViewInstance } from 'react-native';

import { useKeyboardTopAhead } from '../../components/keyboardWatch.ts';
import { type Band, bandOf } from '../phoneFoot.tsx';
import { type Rest, restOver } from '../seatingRoom/answerOverKeys.ts';
import type { Scrolls } from './holds.ts';

export interface Over {
  tall: number;
  /** How much of the list the keyboard covers while it is searched; nought at any other time. */
  keys: number;
}

const AT_TOP: Rest = { offset: 0, holds: false, foot: 0 };
const CLEAR = 8;

export function useKeysOver(frame: RefObject<ViewInstance | null>, searching: boolean) {
  const keysTop = useKeyboardTopAhead();
  const [page, setPage] = useState<Band>({ top: 0, bottom: 0 });
  const onPage = useCallback(() => {
    const now = bandOf(frame.current);
    if (now != null)
      setPage((was) => (was.top === now.top && was.bottom === now.bottom ? was : now));
  }, [frame]);
  const over: Over = {
    tall: page.bottom - page.top,
    keys: searching && keysTop != null ? Math.max(0, page.bottom - keysTop) : 0,
  };

  return { over, onPage };
}

/** Where a searched list rests over the keyboard: at its top if every match shows there, or from the first of `starts` that leaves them room. From the last of those the search is as high as it goes and the most rows show. */
export function restsOver(
  { tall, keys }: Over,
  { starts, ends }: { starts: readonly [number, ...number[]]; ends: number },
): Rest {
  if (keys === 0) return AT_TOP;

  return restOver(tall, keys, { head: 0, top: starts.at(-1) ?? 0, ends, blank: 0, starts });
}

/** Where a list rests as its search is begun: at its top, or down as far as shows the whole search over the keyboard. */
export function searchOver({ tall, keys }: Over, { foot, ends }: { foot: number; ends: number }) {
  if (keys === 0) return AT_TOP;
  const offset = Math.max(0, foot + CLEAR - (tall - keys));

  return { offset, holds: false, foot: Math.max(0, offset + tall - ends) };
}

/** Keeps the list at `offset` as the keyboard and the matches change, until its reader moves it. */
export function useRestsThere(
  list: RefObject<FlatListInstance | null>,
  scrolls: Scrolls,
  offset: number,
  resets: number,
) {
  const moved = useRef(false);
  const was = useRef(0);
  useEffect(() => {
    moved.current = false;
  }, [resets]);
  useEffect(() => {
    if (moved.current || (offset === 0 && was.current === 0)) return;
    was.current = offset;
    scrolls.asked();
    list.current?.scrollToOffset({ offset, animated: false });
  }, [list, scrolls, offset, resets]);

  return useCallback(() => {
    moved.current = true;
  }, []);
}
