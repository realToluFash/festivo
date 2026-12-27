import { type RefObject, useCallback, useEffect, useRef } from 'react';
import type { ScrollViewInstance, ViewInstance } from 'react-native';

import { SETTLED_MS } from '../../components/Screen.tsx';
import { useReducedMotion } from '../../reducedMotion.ts';
import { type Band, scrollForPick } from './seatingRoomRules.ts';
import type { OpensAt } from './seatingRoomStates.ts';

const TRAY_ABOVE = 4;
/** The page's own space over what a state opens at: the tabs have theirs already. */
const ABOVE: Partial<Record<OpensAt | 'search', number>> = { tray: TRAY_ABOVE, search: 8 };
const TRIES = 25;
const AGAIN_MS = 120;
/** The list goes on under this much of its lower edge while the prompt stays. */
export const EDGE_FADE = 28;

type Views = Map<string, ViewInstance>;

function bandOf(view: ViewInstance | null | undefined, then: (band: Band | null) => void): void {
  if (view == null) then(null);
  else view.measureInWindow((_x, top, _width, height) => then({ top, bottom: top + height }));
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
            if (y != null) scroll.current?.scrollTo({ y, animated: !reduced });
          }),
        ),
      );
    },
    [scroll, offset, reduced],
  );

  const bring = useCallback(
    (key: 'tray' | 'tabs' | 'search', when: 'always' | 'below' = 'always') =>
      bandOf(frame.current, (seen) =>
        bandOf(views.current.get(key), (target) => {
          if (seen == null || target == null) return;
          if (when === 'below' && target.bottom <= seen.bottom) return;
          const y = Math.max(0, offset.current + target.top - seen.top - (ABOVE[key] ?? 0));
          scroll.current?.scrollTo({ y, animated: !reduced });
        }),
      ),
    [scroll, offset, reduced],
  );

  return { frame, hold, viewOf, onPick, bring };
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
        bandOf(viewOf(at), (target) => {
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
