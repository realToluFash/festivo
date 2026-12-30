import { useState } from 'react';
import { type LayoutChangeEvent, useWindowDimensions } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { assistantKeepsWord } from './overviewStagesFit.ts';

/** Whether an event's top bar has room for the word Assistant beside its way back, from the widths its parts are drawn at. */
export function useAssistantWord() {
  const { fontScale } = useWindowDimensions();
  const [room, setRoom] = useState({ bar: 0, back: 0, word: 0, scale: fontScale });
  const measured = room.scale === fontScale && room.bar > 0 && room.word > 0;
  const worded =
    !measured || assistantKeepsWord({ ...room, round: tokens.sizeHit, gap: tokens.spaceSm });
  const widthOf =
    (part: 'bar' | 'back' | 'word') =>
    ({ nativeEvent }: LayoutChangeEvent) => {
      const { width } = nativeEvent.layout;
      setRoom((last) =>
        last.scale === fontScale && last[part] === width
          ? last
          : {
              ...(last.scale === fontScale ? last : { bar: 0, back: 0, word: 0 }),
              scale: fontScale,
              [part]: width,
            },
      );
    };

  return { worded, widthOf };
}
