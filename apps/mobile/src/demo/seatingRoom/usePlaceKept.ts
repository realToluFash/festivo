import { useCallback, useEffect, useRef } from 'react';
import type { FlatList, ListViewToken } from 'react-native';

import { type Block, holds } from './seatingPadColumns.ts';
import type { Item } from './seatingRoomItems.ts';

type Row = Item | Block;

const LAID_OUT_MS = 120;
const TIMES = 3;
const HALF_SEEN = { itemVisiblePercentThreshold: 50 } as const;

function namesIn(item: Row): readonly string[] {
  return item.kind === 'block'
    ? item.columns.flatMap((column) => column.map(({ key }) => key))
    : [item.key];
}

/** One column on its side and two upright: a turn keeps the guest picked in sight, or whoever was at the top. */
export function usePlaceKept(
  rows: readonly Row[],
  picked: string | null,
  upright: boolean,
  opensAtEnd: boolean,
  /** While somebody types, the field they type in, wherever the turn has laid it out. */
  field: (() => number) | null,
) {
  const list = useRef<FlatList<Row>>(null);
  const seen = useRef<readonly string[]>([]);
  const now = useRef({ rows, picked, field });
  const stood = useRef(upright);
  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ListViewToken[] }) => {
      seen.current = viewableItems.flatMap(({ item }) => namesIn(item as Row));
    },
    [],
  );
  const onScrollToIndexFailed = useCallback(
    ({ index, averageItemLength }: { index: number; averageItemLength: number }) =>
      list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false }),
    [],
  );

  useEffect(() => {
    now.current = { rows, picked, field };
  }, [rows, picked, field]);

  useEffect(() => {
    if (stood.current === upright) return undefined;
    stood.current = upright;
    const { picked: one } = now.current;
    const kept = one != null && seen.current.includes(one) ? one : seen.current[0];
    const go = () => {
      const typed = now.current.field;
      if (typed != null) {
        list.current?.scrollToOffset({ offset: typed(), animated: false });
        return;
      }
      if (kept == null) return;
      const index = now.current.rows.findIndex((row) => holds(row, kept));
      if (index >= 0)
        list.current?.scrollToIndex({
          index,
          animated: false,
          viewPosition: kept === one && !upright ? 0.5 : 0,
        });
    };
    // Again as the rows on the way are laid out: until then the list only guesses how far down it is.
    const waits = Array.from({ length: TIMES }, (_, n) => setTimeout(go, LAID_OUT_MS * (n + 1)));

    return () => waits.forEach(clearTimeout);
  }, [upright]);

  useEffect(() => {
    if (!opensAtEnd) return undefined;
    const wait = setTimeout(() => list.current?.scrollToEnd({ animated: false }), LAID_OUT_MS);

    return () => clearTimeout(wait);
  }, [opensAtEnd]);

  return { list, onViewableItemsChanged, viewabilityConfig: HALF_SEEN, onScrollToIndexFailed };
}
