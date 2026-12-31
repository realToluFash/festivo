import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, useWindowDimensions } from 'react-native';

import { useTextScale } from './overviewStages/StageMarks.tsx';

interface First {
  /** The width and text size it was laid out at. */
  page: string;
  row: string;
  height: number;
  /** The tallest that came first before it, away from the top. */
  before: number;
}

/** How tall what comes first on a page is, for its offline band to leave it that much, or null until it is laid out. Away from the top, the tallest that has come first since counts, or the tray and a search would bring the band back over what is read. */
export function useFirstTall(first: string, offsetRef: RefObject<number>) {
  const { width } = useWindowDimensions();
  const page = `${width}.${useTextScale()}`;
  const [now, setNow] = useState<First | null>(null);
  const laid = useRef(new Map<string, { page: string; height: number }>());
  const comes = useCallback(
    (row: string, height: number, turned = false) => {
      const reads = offsetRef.current > 0;
      setNow((was) => {
        if (!reads || was?.page !== page) return { page, row, height, before: 0 };
        const outdated = turned && was.row === row;

        return {
          page,
          row,
          height,
          before: outdated ? was.before : Math.max(was.before, was.height),
        };
      });
    },
    [page, offsetRef],
  );
  useEffect(() => {
    const known = laid.current.get(first);
    if (known != null) comes(first, known.height);
  }, [first, comes]);

  const scrolled = () => {
    if (offsetRef.current > 0) return;
    setNow((was) => (was?.row !== first || was.before === 0 ? was : { ...was, before: 0 }));
  };

  return {
    tall: now == null ? null : Math.max(now.height, now.before),
    scrolled,
    onRow:
      (row: string) =>
      ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
        const turned = laid.current.get(row)?.page !== page;
        laid.current.set(row, { page, height: layout.height });
        if (row === first) comes(row, layout.height, turned);
      },
  };
}
