import { useCallback, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

import { staysUnderBar } from '../overviewStages/eventNamed.ts';
import { useTextScale } from '../overviewStages/StageMarks.tsx';

const ONE_LINE = 18;

/** Whether the event stands under the bar while the list is on a table or a guest to choose. */
export function useEventHeld(chooses: boolean) {
  const scale = useTextScale();
  const [room, setRoom] = useState<number | null>(null);
  const [tall, setTall] = useState(ONE_LINE);
  const held = chooses && (room == null || staysUnderBar(tall, room, scale));
  const onRoom = useCallback(
    ({ nativeEvent }: LayoutChangeEvent) => setRoom(nativeEvent.layout.height + (held ? tall : 0)),
    [held, tall],
  );
  const onTall = useCallback(
    ({ nativeEvent }: LayoutChangeEvent) => setTall(nativeEvent.layout.height),
    [],
  );

  return { held, onRoom, onTall };
}
