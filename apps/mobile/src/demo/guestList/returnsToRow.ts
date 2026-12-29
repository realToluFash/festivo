import { type RefObject, useCallback, useEffect, useRef } from 'react';
import type { FlatListInstance, TextInputInstance, ViewInstance } from 'react-native';

import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { InHand, Placing } from './GuestListPhone.tsx';
import { standsOf } from './holds.ts';

const DRAWS_MS = 350;
const SETTLES_MS = 160;
const TRIES = 30;

/** The guest whose page was just left, or who was asked for. A new object each time, so the same guest twice counts twice. */
export interface Returned {
  guest: string;
  /** Asked for: their row goes to the top, with room for who is under it. */
  leads?: true;
}

/** Back from a guest, the list stands where it was and their row has the focus. Where the list beside their page had moved on to somebody out of sight here, their row is brought into view, and kept there while the rows above it are measured. */
export function useReturnsToRow(
  list: RefObject<FlatListInstance | null>,
  placing: Placing,
  {
    returned,
    resets,
    inHand,
  }: { returned: Returned | null; resets: number; inHand: InHand | null },
  onReturning: () => void,
  indexOf: (guest: string) => number,
  /** Find a guest, which takes the focus where the list no longer has the guest. */
  field: RefObject<TextInputInstance | null>,
): { row: RefObject<ViewInstance | null>; onTouched: () => void } {
  const row = useRef<ViewInstance | null>(null);
  const seen = useRef(returned);
  const find = useRef(indexOf);
  const returning = useRef(onReturning);
  useEffect(() => {
    find.current = indexOf;
    returning.current = onReturning;
  });
  const onTouched = useCallback(() => {
    placing.returning.letsGo();
  }, [placing]);

  // Before the return below, which begins in the same commit as the guest is let go.
  useEffect(onTouched, [onTouched, resets, inHand]);
  useEffect(() => {
    if (returned == null || returned === seen.current) return undefined;
    seen.current = returned;
    const index = find.current(returned.guest);
    if (index < 0) {
      const wait = setTimeout(() => moveScreenReaderFocus(field.current), DRAWS_MS);

      return () => clearTimeout(wait);
    }
    returning.current();
    placing.returning.holds(index);
    placing.scrolls.rests();
    const stands = standsOf();
    let wait: ReturnType<typeof setTimeout> | null = null;
    let tries = 0;
    let focused = false;
    const step = () => {
      tries += 1;
      if (tries > TRIES) placing.returning.letsGo();
      if (placing.returning.row() == null) return;
      if (placing.scrolls.watches()) {
        wait = setTimeout(step, SETTLES_MS);

        return;
      }
      const at = row.current;
      if (at == null) {
        focused = false;
        placing.scrolls.asked();
        list.current?.scrollToIndex({
          index,
          animated: false,
          viewOffset: placing.room.current,
        });
        wait = setTimeout(step, DRAWS_MS);

        return;
      }
      at.measureInWindow((_x, top, _wide, tall) =>
        placing.frame.current?.measureInWindow((_frameX, frameTop, _frameWide, frameTall) => {
          if (placing.returning.row() == null) return;
          const above = top - (frameTop + placing.room.current);
          const below = top + tall + placing.foot - (frameTop + frameTall);
          const left = Math.max(0, placing.tall.current - frameTall - placing.offset.current);
          const short = returned.leads ? left : Math.max(0, below);
          const by = Math.min(above, short);
          const placed = Math.abs(by) < 1;
          if (placed && !focused) moveScreenReaderFocus(row.current);
          focused = placed;
          if (stands(placing.offset.current, placing.tall.current, placed)) {
            placing.returning.letsGo();

            return;
          }
          if (!placed) {
            placing.scrolls.asked();
            list.current?.scrollToOffset({
              offset: Math.max(0, placing.offset.current + by),
              animated: false,
            });
          }
          wait = setTimeout(step, SETTLES_MS);
        }),
      );
    };
    wait = setTimeout(step, DRAWS_MS);

    return () => {
      if (wait != null) clearTimeout(wait);
    };
  }, [field, list, placing, returned]);

  return { row, onTouched };
}
