import { useReducer } from 'react';

import type { RowHeights, Shaped } from './rowHeights.ts';

/** How tall one row of a long list is, and what the list calls as it measures any row, for its height to be read again. */
export function useRowTall(
  heights: RowHeights,
  row: Shaped | undefined,
  scale: number,
): { tall: number; onMeasured: () => void } {
  const [, readAgain] = useReducer((times: number) => times + 1, 0);
  const tallNow = () => (row == null ? 0 : heights.tall(row, scale));
  const tall = tallNow();

  return {
    tall,
    onMeasured: () => {
      if (tallNow() !== tall) readAgain();
    },
  };
}
