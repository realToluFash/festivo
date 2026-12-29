import { useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

import { filterColumns } from './overviewStagesFit.ts';

const widthOf = ({ nativeEvent }: LayoutChangeEvent) => nativeEvent.layout.width;

/** How many filters share a row, from their own words and numbers as drawn and the track they stand in. */
export function useFilterFit() {
  const [track, setTrack] = useState(0);
  const [drawn, setDrawn] = useState<Readonly<Record<string, number>>>({});

  return {
    columns:
      track === 0 ? 2 : filterColumns({ track, widest: Math.max(0, ...Object.values(drawn)) }),
    onTrack: (event: LayoutChangeEvent) => setTrack(widthOf(event)),
    onFilter: (key: string) => (event: LayoutChangeEvent) => {
      const width = widthOf(event);
      setDrawn((last) => (last[key] === width ? last : { ...last, [key]: width }));
    },
  };
}
