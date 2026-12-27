import { type RefObject, useEffect, useRef } from 'react';
import type { FlatListInstance, ViewInstance } from 'react-native';

import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { Placing } from './GuestListPhone.tsx';

const SETTLES_MS = 350;
const TRIES = 6;

/** The guest whose page was just left. A new object each time, so leaving the same guest twice counts twice. */
export interface Returned {
  guest: string;
}

/** Back from a guest, the list stands where it was and their row has the focus. Where the list beside their page had moved on to somebody out of sight here, their row is brought into view. */
export function useReturnsToRow(
  list: RefObject<FlatListInstance | null>,
  placing: Placing,
  returned: Returned | null,
  onReturning: () => void,
  indexOf: (guest: string) => number,
): RefObject<ViewInstance | null> {
  const row = useRef<ViewInstance | null>(null);
  const seen = useRef(returned);
  const find = useRef(indexOf);
  const returning = useRef(onReturning);
  useEffect(() => {
    find.current = indexOf;
    returning.current = onReturning;
  });

  useEffect(() => {
    if (returned == null || returned === seen.current) return undefined;
    seen.current = returned;
    const index = find.current(returned.guest);
    if (index < 0) return undefined;
    returning.current();
    let wait: ReturnType<typeof setTimeout> | null = null;
    let tries = 0;
    const step = () => {
      tries += 1;
      const at = row.current;
      if (at == null) {
        if (tries > TRIES) return;
        list.current?.scrollToIndex({
          index,
          animated: false,
          viewOffset: placing.room.current,
        });
        wait = setTimeout(step, SETTLES_MS);

        return;
      }
      at.measureInWindow((_x, top, _wide, tall) =>
        placing.frame.current?.measureInWindow((_frameX, frameTop, _frameWide, frameTall) => {
          const above = top - (frameTop + placing.room.current);
          const below = top + tall + placing.foot - (frameTop + frameTall);
          const by = above < 0 ? above : Math.max(0, Math.min(below, above));
          if (Math.abs(by) >= 1)
            list.current?.scrollToOffset({
              offset: Math.max(0, placing.offset.current + by),
              animated: false,
            });
          moveScreenReaderFocus(row.current);
        }),
      );
    };
    wait = setTimeout(step, SETTLES_MS);

    return () => {
      if (wait != null) clearTimeout(wait);
    };
  }, [list, placing, returned]);

  return row;
}
