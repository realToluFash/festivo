import { type RefObject, useEffect, useRef, useState } from 'react';
import type { FlatList, NativeScrollEvent, NativeSyntheticEvent, ViewInstance } from 'react-native';

import { useKeyboardTopAhead } from '../../components/keyboardWatch.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { bandOf } from '../phoneFoot.tsx';
import { type Rest, restOver } from './answerOverKeys.ts';

const LAID_OUT_MS = 60;
const TOP: Rest = { offset: 0, holds: false, foot: 0 };

/** Brings a search's answer over the keyboard as the keys come or change, and as the answer does: `kind` names it, and is null while there is none to bring. `tall` is the list's height as laid out: the panel is still sliding up as the keys come. A list its reader has moved since then stays where they left it. */
export function useAnswerOverKeys(
  list: RefObject<FlatList | null>,
  kind: string | null,
  tall: number,
  blank: number,
  found: boolean,
) {
  const keysTop = useKeyboardTopAhead();
  const reduced = useReducedMotion();
  const frame = useRef<ViewInstance>(null);
  const head = useRef<ViewInstance>(null);
  const more = useRef<ViewInstance>(null);
  const heading = useRef<ViewInstance>(null);
  const answer = useRef<ViewInstance>(null);
  const offset = useRef(0);
  const moved = useRef(false);
  const [rest, setRest] = useState<Rest | null>(null);
  if (kind == null && rest != null && rest !== TOP) setRest(TOP);

  useEffect(() => {
    if (kind != null) moved.current = false;
  }, [kind]);
  useEffect(() => {
    if (kind == null) return undefined;
    const wait = setTimeout(() => {
      const [page, over, line, counts, row] = [frame, head, more, heading, answer].map(
        ({ current }) => bandOf(current),
      );
      if (moved.current || page == null || over == null || row == null) return;
      const down = offset.current - page.top;
      const headEnds = over.bottom - over.top;
      const covered = keysTop == null ? 0 : Math.max(0, page.bottom - keysTop);

      setRest(
        restOver(tall, covered, {
          head: headEnds,
          top: row.top + down,
          ends: row.bottom + down,
          blank,
          starts: found
            ? [
                ...(line == null ? [] : [line.top - over.top]),
                headEnds,
                ...(counts == null ? [] : [counts.top + down]),
              ]
            : null,
        }),
      );
    }, LAID_OUT_MS);

    return () => clearTimeout(wait);
  }, [kind, tall, keysTop, blank, found]);
  useEffect(() => {
    if (rest == null || moved.current) return;
    list.current?.scrollToOffset({ offset: rest.offset, animated: !reduced });
  }, [rest, list, reduced]);

  return {
    frame,
    head,
    more,
    heading,
    answer,
    rest: rest ?? TOP,
    scrolls: {
      onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
        offset.current = nativeEvent.contentOffset.y;
      },
      onScrollBeginDrag: () => {
        moved.current = true;
      },
    },
  };
}
