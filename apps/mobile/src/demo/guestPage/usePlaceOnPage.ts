import { type RefObject, useCallback, useEffect, useRef } from 'react';
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewInstance,
  ViewInstance,
} from 'react-native';

import type { Section } from './guestPageRules.ts';

const OPENS_MS = 60;
const TURNS_MS = 60;
const TRIES = 12;
const ROOM_AROUND = 16;

export interface Place {
  section: Section;
  into: number;
}

export function placeAt(tops: ReadonlyMap<Section, number>, offset: number): Place | null {
  if (offset <= 0) return null;
  let place: Place | null = null;
  let begun = Number.NEGATIVE_INFINITY;
  for (const [section, top] of tops)
    if (top <= offset && top > begun) {
      place = { section, into: offset - top };
      begun = top;
    }

  return place;
}

export function offsetOf(tops: ReadonlyMap<Section, number>, place: Place | null): number {
  const top = place == null ? undefined : tops.get(place.section);

  return place == null || top == null ? 0 : top + place.into;
}

/** The place held stands while the page moves itself: iOS reports the end of that scroll as it does a finger's, and it would write over the card being read. */
export function placeRead(
  held: Place | null,
  moving: boolean,
  tops: ReadonlyMap<Section, number>,
  offset: number,
): Place | null {
  return moving ? held : placeAt(tops, offset);
}

export interface Span {
  top: number;
  height: number;
}

/** How far the page moves for the whole row to be in view, less than nothing where that is back up. */
export function bringsBy(row: Span, view: Span): number {
  const above = row.top - ROOM_AROUND - view.top;
  const below = row.top + row.height + ROOM_AROUND - (view.top + view.height);

  return above < 0 ? above : Math.max(0, Math.min(above, below));
}

export function usePlaceOnPage(
  scroll: RefObject<ScrollViewInstance | null>,
  marked: RefObject<ViewInstance | null>,
  {
    further,
    brings,
    upright,
    foot,
  }: {
    further: boolean;
    /** The press that opened a companion, new each time, so that the next one is brought into view too. */
    brings: object | null;
    upright: boolean;
    foot: number;
  },
) {
  const cards = useRef(0);
  const columns = useRef([0, 0]);
  const within = useRef(new Map<Section, { column: number; y: number }>());
  const place = useRef<Place | null>(null);
  const offset = useRef(0);
  const room = useRef(0);
  const tall = useRef(0);
  const touched = useRef(false);
  const waiting = useRef<ReturnType<typeof setTimeout> | null>(null);

  const tops = useCallback(() => {
    const found = new Map<Section, number>();
    for (const [section, { column, y }] of within.current)
      found.set(section, cards.current + (columns.current[column] ?? 0) + y);

    return found;
  }, []);
  const stops = useCallback(() => {
    if (waiting.current != null) clearTimeout(waiting.current);
    waiting.current = null;
  }, []);
  const steps = useCallback(
    (step: () => void, every: number) => {
      stops();
      let left = TRIES;
      const run = () => {
        step();
        left -= 1;
        waiting.current = left > 0 && !touched.current ? setTimeout(run, every) : null;
      };
      waiting.current = setTimeout(run, every);
    },
    [stops],
  );
  const to = useCallback(
    (wanted: number) => {
      const y = Math.max(0, Math.min(wanted, tall.current - room.current));
      if (Math.abs(y - offset.current) > 1) scroll.current?.scrollTo({ y, animated: false });
    },
    [scroll],
  );

  useEffect(() => {
    if (!further) return undefined;
    steps(() => {
      to(Number.MAX_SAFE_INTEGER);
      place.current = placeAt(tops(), offset.current);
    }, OPENS_MS);

    return stops;
  }, [further, steps, stops, to, tops]);

  useEffect(() => {
    if (brings == null) return undefined;
    touched.current = false;
    steps(() => {
      marked.current?.measureInWindow((_x, top, _width, height) => {
        scroll.current?.measureInWindow((_left, start) => {
          to(
            offset.current + bringsBy({ top, height }, { top: start, height: room.current - foot }),
          );
        });
      });
      place.current = placeAt(tops(), offset.current);
    }, OPENS_MS);

    return stops;
  }, [brings, foot, marked, scroll, steps, stops, to, tops]);

  const was = useRef(upright);
  useEffect(() => {
    if (was.current === upright) return undefined;
    was.current = upright;
    touched.current = false;
    steps(() => to(offsetOf(tops(), place.current)), TURNS_MS);

    return stops;
  }, [upright, steps, stops, to, tops]);

  const read = () => {
    place.current = placeRead(place.current, waiting.current != null, tops(), offset.current);
  };

  return {
    offset,
    toTop: useCallback(() => {
      stops();
      place.current = null;
      scroll.current?.scrollTo({ y: 0, animated: true });
    }, [scroll, stops]),
    onCards: (event: LayoutChangeEvent) => {
      cards.current = event.nativeEvent.layout.y;
    },
    onColumn: (column: number) => (event: LayoutChangeEvent) => {
      columns.current[column] = event.nativeEvent.layout.y;
    },
    onSection: (section: Section, column: number) => (event: LayoutChangeEvent) => {
      within.current.set(section, { column, y: event.nativeEvent.layout.y });
    },
    forgets: useCallback((sections: readonly Section[]) => {
      for (const section of within.current.keys())
        if (!sections.includes(section)) within.current.delete(section);
    }, []),
    scrolling: {
      scrollEventThrottle: 16,
      onLayout: (event: LayoutChangeEvent) => {
        room.current = event.nativeEvent.layout.height;
      },
      onContentSizeChange: (_width: number, height: number) => {
        tall.current = height;
      },
      onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        offset.current = event.nativeEvent.contentOffset.y;
      },
      onScrollBeginDrag: () => {
        touched.current = true;
        stops();
      },
      onScrollEndDrag: read,
      onMomentumScrollEnd: read,
    },
  };
}
