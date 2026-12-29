import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { LayoutChangeEvent, LayoutRectangle } from 'react-native';

import { useBandPlace } from '../BandPlace.tsx';
import { FOOT_FADE } from '../guestList/footFade.ts';
import { useTextScale } from '../overviewStages/StageMarks.tsx';

type Laid = Readonly<Record<string, LayoutRectangle>>;

/** Keeps the offline band over the page while its first row is seen whole over the fade. Away from the top, the tallest that has come first since counts, or the tray and a search would bring the band back over what is read. */
export function useFirstUnderBand(first: string, offsetRef: RefObject<number>) {
  const scale = useTextScale();
  const [firsts, setFirsts] = useState<{ scale: number; laid: Laid }>({ scale, laid: {} });
  const laid = useRef(new Map<string, LayoutRectangle>());
  const comes = useCallback(
    (row: string, now: LayoutRectangle) => {
      const reads = offsetRef.current > 0;
      setFirsts((was) => {
        const others = Object.entries(reads && was.scale === scale ? was.laid : {}).filter(
          ([, { width }]) => width === now.width,
        );

        return { scale, laid: { ...Object.fromEntries(others), [row]: now } };
      });
    },
    [scale, offsetRef],
  );
  useEffect(() => {
    const now = laid.current.get(first);
    if (now != null) comes(first, now);
  }, [first, comes]);

  const scrolled = () => {
    if (offsetRef.current > 0) return;
    setFirsts((was) => {
      const now = was.laid[first];

      return now == null || Object.keys(was.laid).length === 1
        ? was
        : { ...was, laid: { [first]: now } };
    });
  };

  const talls = Object.values(firsts.laid).map(({ height }) => height);

  return {
    band: useBandPlace(talls.length === 0 ? null : Math.max(...talls) + FOOT_FADE),
    scrolled,
    onRow:
      (row: string) =>
      ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
        laid.current.set(row, layout);
        if (row === first) comes(row, layout);
      },
  };
}
