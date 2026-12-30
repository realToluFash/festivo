import { type RefObject, useCallback, useEffect, useRef } from 'react';
import type { ScrollViewInstance, ViewInstance } from 'react-native';

import { SETTLED_MS } from '../../components/Screen.tsx';
import { useReducedMotion } from '../../reducedMotion.ts';
import { type Band, restsClear, scrollForPick } from './seatingRoomRules.ts';
import type { OpensAt } from './seatingRoomStates.ts';

const TRAY_ABOVE = 4;
/** The page's own space over what a state opens at: the tabs have theirs already. */
const ABOVE: Partial<Record<OpensAt | 'search', number>> = { tray: TRAY_ABOVE, search: 8 };
const TRIES = 25;
const AGAIN_MS = 120;
/** The list goes on under this much of its lower edge while the prompt stays. */
export const EDGE_FADE = 28;
/** The room over and under the List's filters. */
export const TABS_SPACE = 12;

type Views = Map<string, ViewInstance>;

function bandOf(view: ViewInstance | null | undefined, then: (band: Band | null) => void): void {
  if (view == null) then(null);
  else view.measureInWindow((_x, top, _width, height) => then({ top, bottom: top + height }));
}

/** What a table's row offers, which no soft edge may lie over where the List comes to rest. */
const ACTIONS = /^(?:act|seats)\.(?<row>.+)$/u;

/** The band of each row's actions together, by row. */
function actionBands(
  views: readonly (readonly [key: string, view: ViewInstance])[],
  then: (bands: readonly Band[]) => void,
  known: Map<string, Band> = new Map(),
): void {
  const [next, ...rest] = views;
  if (next == null) {
    then([...known.values()]);

    return;
  }
  const row = ACTIONS.exec(next[0])?.groups?.row;
  if (row == null) actionBands(rest, then, known);
  else
    bandOf(next[1], (band) => {
      const { top, bottom } = known.get(row) ?? { top: Infinity, bottom: -Infinity };
      if (band != null)
        known.set(row, {
          top: Math.min(top, band.top),
          bottom: Math.max(bottom, band.bottom),
        });
      actionBands(rest, then, known);
    });
}

/** Where the list's rows stand, so a state can open part-way down and a pick can bring its first table into sight. */
export function useListPlaces(
  scroll: RefObject<ScrollViewInstance | null>,
  offset: RefObject<number>,
) {
  const frame = useRef<ViewInstance>(null);
  const views = useRef<Views>(new Map());
  const holders = useRef(new Map<string, (view: ViewInstance | null) => void>());
  const reduced = useReducedMotion();
  const hold = useCallback((key: string) => {
    const known = holders.current.get(key);
    if (known != null) return known;
    const holder = (view: ViewInstance | null) => {
      if (view == null) views.current.delete(key);
      else views.current.set(key, view);
    };
    holders.current.set(key, holder);

    return holder;
  }, []);
  const viewOf = useCallback((key: string) => views.current.get(key) ?? null, []);
  const rests = useCallback(
    (seen: Band, y: number, most: number) =>
      actionBands([...views.current], (bands) => {
        const foot = seen.bottom - seen.top;
        const to = restsClear({
          y,
          most,
          clear: foot - EDGE_FADE,
          foot,
          actions: bands.map(({ top, bottom }) => ({
            top: top - seen.top + offset.current,
            bottom: bottom - seen.top + offset.current,
          })),
        });
        if (Math.abs(to - offset.current) >= 1)
          scroll.current?.scrollTo({ y: to, animated: !reduced });
      }),
    [scroll, offset, reduced],
  );
  const onPick = useCallback(
    (pickedKey: string, targetKey: string | null) => {
      if (targetKey == null) return;
      bandOf(frame.current, (seen) =>
        bandOf(views.current.get(pickedKey), (picked) =>
          bandOf(views.current.get(targetKey), (target) => {
            if (seen == null || picked == null || target == null) return;
            const inList = ({ top, bottom }: Band) => ({
              top: top - seen.top + offset.current,
              bottom: bottom - seen.top + offset.current,
            });
            const y = scrollForPick({
              offset: offset.current,
              seen: { top: 0, bottom: seen.bottom - seen.top - EDGE_FADE },
              picked: inList(picked),
              target: inList(target),
            });
            rests(seen, y ?? offset.current, inList(picked).top);
          }),
        ),
      );
    },
    [offset, rests],
  );

  const bring = useCallback(
    (key: 'tray' | 'search') =>
      bandOf(frame.current, (seen) =>
        bandOf(views.current.get(key), (target) => {
          if (seen == null || target == null) return;
          const y = Math.max(0, offset.current + target.top - seen.top - (ABOVE[key] ?? 0));
          scroll.current?.scrollTo({ y, animated: !reduced });
        }),
      ),
    [scroll, offset, reduced],
  );

  /** To the tables, under their filters while those have room to stay whole, or on past them. */
  const toTables = useCallback(
    (how: 'whole' | 'ifBelow' | 'past') =>
      bandOf(frame.current, (seen) =>
        bandOf(views.current.get('tabs'), (tabs) => {
          if (seen == null || tabs == null) return;
          if (how === 'ifBelow' && tabs.bottom <= seen.bottom) return;
          const y = Math.max(0, offset.current + tabs.top - seen.top + TABS_SPACE);
          rests(seen, y, how === 'past' ? Infinity : y);
        }),
      ),
    [offset, rests],
  );
  /** Whether something is out of sight, all of it or a part: past an edge, or not drawn that far from what is. */
  const isAway = useCallback(
    (key: string, then: (away: boolean) => void) =>
      bandOf(frame.current, (seen) =>
        bandOf(views.current.get(key), (band) => {
          if (seen == null) return;
          then(
            band == null || band.top < seen.top - 1 || band.bottom > seen.bottom - EDGE_FADE + 1,
          );
        }),
      ),
    [],
  );

  /** Whether the bar covers the middle of something, so what still shows of it is only an edge. Views are measured at once, so a press can be answered by it. */
  const isCut = useCallback((key: string) => {
    let cut = false;
    bandOf(frame.current, (seen) =>
      bandOf(views.current.get(key), (band) => {
        cut = seen != null && band != null && (band.top + band.bottom) / 2 < seen.top;
      }),
    );

    return cut;
  }, []);

  return { frame, hold, viewOf, onPick, bring, toTables, isAway, isCut };
}

/** Rows above are still being measured as a page opens part-way down, so it is asked again until it stands, and never once the list is touched. */
export function useOpensAt(
  { frame, viewOf }: Pick<ReturnType<typeof useListPlaces>, 'frame' | 'viewOf'>,
  scroll: RefObject<ScrollViewInstance | null>,
  offset: RefObject<number>,
  at: OpensAt,
  opened: () => void,
): () => void {
  const touched = useRef(at === 'top');
  const then = useRef(opened);

  useEffect(() => {
    then.current = opened;
  }, [opened]);
  useEffect(() => {
    if (touched.current) {
      return undefined;
    }
    let tries = 0;
    let stood = 0;
    let wait: ReturnType<typeof setTimeout>;
    const again = () => {
      wait = setTimeout(step, AGAIN_MS);
    };
    const step = () => {
      tries += 1;
      if (touched.current || tries > TRIES) return;
      if (at === 'end') {
        scroll.current?.scrollToEnd({ animated: false });
        again();

        return;
      }
      bandOf(frame.current, (seen) =>
        bandOf(viewOf(at === 'past' ? 'tabs' : at), (target) => {
          if (touched.current) return;
          const by =
            seen == null || target == null ? null : target.top - seen.top - (ABOVE[at] ?? 0);
          if (by == null || Math.abs(by) >= 1) {
            stood = 0;
            if (by != null)
              scroll.current?.scrollTo({ y: Math.max(0, offset.current + by), animated: false });
            again();
          } else {
            stood += 1;
            if (stood < 3) again();
            else wait = setTimeout(() => then.current(), SETTLED_MS);
          }
        }),
      );
    };
    wait = setTimeout(step, AGAIN_MS);

    return () => clearTimeout(wait);
  }, [at, frame, viewOf, scroll, offset]);

  return useCallback(() => {
    touched.current = true;
  }, []);
}
