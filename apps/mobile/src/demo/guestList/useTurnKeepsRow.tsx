import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import {
  type Animated,
  type FlatListInstance,
  type LayoutChangeEvent,
  View,
  type ViewProps,
} from 'react-native';

import type { Placing } from './GuestListPhone.tsx';
import { type Laid, rowAtLine } from './guestListRules.ts';

const TURNS_MS = 400;
const SETTLES_MS = 160;
const TRIES = 25;

interface CellProps extends ViewProps {
  index: number;
  children?: ReactNode;
}

/** An iPad turned keeps the guest under the pinned column names there, as the last scroll left them since the rows are measured anew before the turn is known here, while the rows above are measured at the new width, and never once the list is touched. */
export function useTurnKeepsRow(
  list: RefObject<FlatListInstance | null>,
  placing: Placing,
  y: Animated.Value,
  upright: boolean,
) {
  const turned = useRef(upright);
  const held = useRef<number | null>(null);
  const under = useRef<number | null>(null);
  const [drawn] = useState(() => {
    const laid = new Map<number, Laid>();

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
            const { y, height } = event.nativeEvent.layout;
            laid.set(index, { top: y, tall: height });
            onLayout?.(event);
          }}
        >
          {children}
        </View>
      );
    }

    return { laid, Cell };
  });

  useEffect(() => {
    const heard = y.addListener(({ value }) => {
      under.current = rowAtLine(drawn.laid, value + placing.room.current);
    });

    return () => y.removeListener(heard);
  }, [drawn, placing, y]);
  useEffect(() => {
    if (turned.current === upright) return undefined;
    turned.current = upright;
    held.current ??= under.current;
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
      const at = drawn.laid.get(index);
      if (at == null)
        list.current?.scrollToIndex({ index, animated: false, viewOffset: placing.room.current });
      else {
        const offset = Math.max(0, at.top - placing.room.current);
        if (Math.abs(offset - placing.offset.current) >= 1) {
          list.current?.scrollToOffset({ offset, animated: false });
        }
      }
      wait = setTimeout(step, SETTLES_MS);
    };
    wait = setTimeout(step, TURNS_MS);

    return () => {
      if (wait != null) clearTimeout(wait);
    };
  }, [drawn, list, placing, upright]);

  const onTouched = useCallback(() => {
    held.current = null;
  }, []);

  return { Cell: drawn.Cell, onTouched };
}
