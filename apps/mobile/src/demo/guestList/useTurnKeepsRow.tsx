import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import {
  type Animated,
  type FlatListInstance,
  type LayoutChangeEvent,
  View,
  type ViewProps,
  useWindowDimensions,
} from 'react-native';

import type { Placing } from './GuestListPhone.tsx';
import { type Laid, rowAtLine } from './guestListRules.ts';
import { standsOf } from './holds.ts';

const TURNS_MS = 400;
const SETTLES_MS = 160;
const TRIES = 25;

interface CellProps extends ViewProps {
  index: number;
  children?: ReactNode;
}

/** An iPad turned, or its text size changed, keeps the guest under what stays at the top there while the rows above are measured anew, and never once the list is touched or the row stands. Another hold still running lets go, and its guest is the one kept. */
export function useTurnKeepsRow(
  list: RefObject<FlatListInstance | null>,
  placing: Placing,
  y: Animated.Value,
  upright: boolean,
  scale: number,
  startLetsGo: () => number | null,
) {
  const { width } = useWindowDimensions();
  const turned = useRef({ width, upright, scale });
  const held = useRef<number | null>(null);
  const letGo = useRef(startLetsGo);
  useEffect(() => {
    letGo.current = startLetsGo;
  });
  const [drawn] = useState(() => {
    const laid = new Map<number, Laid>();
    let line = 0;
    let wide: number | null = null;
    let turning = false;
    let under: number | null = null;
    let scrolledUnder: number | null = null;
    const look = () => {
      if (!turning) under = rowAtLine(laid, line);
    };

    function Cell({ index, onLayout, onFocusCapture, children, style }: CellProps) {
      useEffect(
        () => () => {
          laid.delete(index);
        },
        [index],
      );

      return (
        <View
          style={style}
          onFocusCapture={onFocusCapture}
          onLayout={(event: LayoutChangeEvent) => {
            const { y: top, height, width: across } = event.nativeEvent.layout;
            laid.set(index, { top, tall: height });
            // A turn measures the rows anew before it is known here, so their first new width stops the looking.
            wide ??= across;
            turning = across !== wide;
            look();
            onLayout?.(event);
          }}
        >
          {children}
        </View>
      );
    }

    return {
      laid,
      Cell,
      scrolledTo: (at: number) => {
        line = at;
        look();
        scrolledUnder = under;
      },
      /** Whoever was under the names before the turn; the rows are looked at afresh from here. */
      turned: () => {
        const was = under;
        wide = null;
        turning = false;

        return was;
      },
      /** A new text size lays the rows out before it is known here, at a width that says nothing: only a scroll told the truth. */
      grown: () => scrolledUnder,
    };
  });

  useEffect(() => {
    const heard = y.addListener(({ value }) => {
      drawn.scrolledTo(value + placing.room.current);
    });

    return () => y.removeListener(heard);
  }, [drawn, placing, y]);
  useEffect(() => {
    const { width: wasWide, upright: wasUpright, scale: wasScale } = turned.current;
    const turns = wasWide !== width || wasUpright !== upright;
    if (!turns && wasScale === scale) return undefined;
    // The width can change a moment before the layout does. The wait starts again with the layout: a scroll sent while an iPad lays the page out anew can leave the old page on the screen.
    turned.current = { width, upright, scale };
    const was = turns ? drawn.turned() : drawn.grown();
    const starting = letGo.current();
    held.current = placing.returning.letsGo() ?? starting ?? held.current ?? was;
    placing.scrolls.rests();
    const stands = standsOf();
    let wait: ReturnType<typeof setTimeout> | null = null;
    let tries = 0;
    const step = () => {
      const index = held.current;
      if (index == null) return;
      tries += 1;
      if (tries > TRIES) {
        held.current = null;

        return;
      }
      if (placing.scrolls.watches()) {
        wait = setTimeout(step, SETTLES_MS);

        return;
      }
      const at = drawn.laid.get(index);
      if (at == null) {
        placing.scrolls.asked();
        list.current?.scrollToIndex({ index, animated: false, viewOffset: placing.room.current });
      } else {
        const offset = Math.max(0, at.top - placing.room.current);
        const placed = Math.abs(offset - placing.offset.current) < 1;
        if (stands(placing.offset.current, placing.tall.current, placed)) {
          held.current = null;

          return;
        }
        if (!placed) {
          placing.scrolls.asked();
          list.current?.scrollToOffset({ offset, animated: false });
        }
      }
      wait = setTimeout(step, SETTLES_MS);
    };
    wait = setTimeout(step, TURNS_MS);

    return () => {
      if (wait != null) clearTimeout(wait);
    };
  }, [drawn, list, placing, scale, upright, width]);

  const onTouched = useCallback(() => {
    held.current = null;
  }, []);

  return { Cell: drawn.Cell, onTouched, under: drawn.grown };
}
