import { useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

import { wordsIn } from '../../layout/textSize.ts';
import { stationFit } from './overviewStagesFit.ts';
import type { StationRow } from './overviewStagesWhosHere.ts';

const BESIDE = { countUnder: false, coverUnder: false };

/** Where a station's count and Cover go, from the widths its parts are drawn at; beside the name until all of them are known. */
export function useStationFit(station: StationRow, opens: boolean) {
  const [row, setRow] = useState(0);
  const [cover, setCover] = useState(0);
  const [drawn, setDrawn] = useState<Readonly<Record<string, number>>>({});
  const words = wordsIn([station.station]);
  const count = station.count == null ? 0 : drawn[station.count];
  const widths = words.map((word) => drawn[word]);
  const known =
    row > 0 &&
    count != null &&
    widths.every((width) => width != null) &&
    (!station.cover || cover > 0);

  return {
    ...(known
      ? stationFit({
          row,
          word: Math.max(...widths),
          opens,
          count,
          cover: station.cover ? cover : 0,
        })
      : BESIDE),
    words,
    onRow: ({ nativeEvent }: LayoutChangeEvent) => setRow(nativeEvent.layout.width),
    onCoverPill: ({ nativeEvent }: LayoutChangeEvent) => setCover(nativeEvent.layout.width),
    onWidth: (word: string, width: number) =>
      setDrawn((last) => (last[word] === width ? last : { ...last, [word]: width })),
  };
}
