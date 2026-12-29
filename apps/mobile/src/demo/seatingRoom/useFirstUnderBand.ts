import { useCallback, useEffect, useRef, useState } from 'react';
import type { LayoutChangeEvent, LayoutRectangle } from 'react-native';

import { useBandPlace } from '../BandPlace.tsx';
import { FOOT_FADE } from '../guestList/footFade.ts';
import { useTextScale } from '../overviewStages/StageMarks.tsx';

type Laid = Readonly<Record<string, LayoutRectangle>>;

/** Keeps the offline band over the page while its first row is seen whole over the fade. The tallest that has come first at this size counts, or the tray and a search would bring the band back over what is read. */
export function useFirstUnderBand(first: string) {
  const scale = useTextScale();
  const [firsts, setFirsts] = useState<{ scale: number; laid: Laid }>({ scale, laid: {} });
  const laid = useRef(new Map<string, LayoutRectangle>());
  const comes = useCallback(
    (row: string, now: LayoutRectangle) =>
      setFirsts((was) => {
        const others = Object.entries(was.scale === scale ? was.laid : {}).filter(
          ([, { width }]) => width === now.width,
        );

        return { scale, laid: { ...Object.fromEntries(others), [row]: now } };
      }),
    [scale],
  );
  useEffect(() => {
    const now = laid.current.get(first);
    if (now != null) comes(first, now);
  }, [first, comes]);

  const talls = Object.values(firsts.laid).map(({ height }) => height);

  return {
    band: useBandPlace(talls.length === 0 ? null : Math.max(...talls) + FOOT_FADE),
    onRow:
      (row: string) =>
      ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
        laid.current.set(row, layout);
        if (row === first) comes(row, layout);
      },
  };
}
