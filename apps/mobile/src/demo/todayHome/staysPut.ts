import { type RefObject, useCallback, useLayoutEffect, useRef } from 'react';
import type { ViewInstance } from 'react-native';

import { placeKept } from '../overviewStages/placeKept.ts';

export interface Seen {
  key: string;
  top: number;
}

const LEAST = 1;

/** How far the page has to scroll for the first thing that was in sight, and is still on the page, to be back where it stood. */
export function movedBy(was: readonly Seen[], topOf: (key: string) => number | null): number {
  for (const { key, top } of was) {
    const now = topOf(key);
    if (now != null) return Math.abs(now - top) < LEAST ? 0 : now - top;
  }

  return 0;
}

export function topInWindow(node: ViewInstance | null | undefined): number | null {
  let top: number | null = null;
  node?.measureInWindow((_x, y, _wide, tall) => {
    if (tall > 0) top = y;
  });

  return top;
}

/** What is read stays where it was as the page changes over it by itself: at midnight, as an event starts or ends, or as the connection comes back. At its top the page stays at its top. */
export function useStaysPut({
  nodes,
  frame,
  at,
  covered,
  scrolls,
  scrollTo,
}: {
  nodes: ReadonlyMap<string, ViewInstance>;
  frame: RefObject<ViewInstance | null>;
  at: RefObject<number>;
  covered: () => number;
  /** Whether a thing is in what the page scrolls. */
  scrolls: (key: string) => boolean;
  scrollTo: (y: number) => void;
}): () => void {
  const seen = useRef<readonly Seen[] | null>(null);
  const underTop = useCallback(
    (key: string) => {
      const [page, top] = [topInWindow(frame.current), topInWindow(nodes.get(key))];

      return page == null || top == null ? null : top - page;
    },
    [frame, nodes],
  );

  useLayoutEffect(() => {
    const was = seen.current;
    seen.current = null;
    if (was == null) return;
    const by = movedBy(was, underTop);
    if (by !== 0) scrollTo(Math.max(0, at.current + by));
  });

  return () => {
    seen.current =
      at.current <= 0
        ? null
        : [...nodes.keys()]
            .filter(scrolls)
            .map((key) => ({ key, top: underTop(key) }))
            .filter((one): one is Seen => one.top != null && one.top >= covered())
            .sort((a, b) => a.top - b.top);
  };
}

/** Where the page is read, kept as an iPad is turned: from the foot of its cover once that has gone up, as the cover is another height each way. */
export function homeSpot() {
  let foot = Infinity;
  let past = 0;
  const kept = placeKept({
    read: (y) => {
      past = y - foot;
    },
    put: (y) => (past > 0 ? foot + past : y),
  });

  return {
    ...kept,
    coverEnds: (at: number) => {
      foot = at;
    },
    coverEnd: () => foot,
  };
}
