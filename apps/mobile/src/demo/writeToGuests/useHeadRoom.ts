import { useCallback, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

import { useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import { headStays } from './headRoom.ts';

/** Whether the event and the title stay over a list, or go up with it. */
export function useHeadRoom(named: boolean, foot: number) {
  const scale = useTextScale();
  const stacked = useStacked();
  const [frame, setFrame] = useState<number | null>(null);
  const [head, setHead] = useState<number | null>(null);
  const onFrame = useCallback(
    ({ nativeEvent }: LayoutChangeEvent) => setFrame(nativeEvent.layout.height),
    [],
  );
  const onHead = useCallback(
    ({ nativeEvent }: LayoutChangeEvent) => setHead(nativeEvent.layout.height),
    [],
  );

  return {
    stays: !named || !stacked || headStays({ frame, head, foot, scale }),
    onFrame,
    onHead,
  };
}
