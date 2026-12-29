import { useState } from 'react';
import { useWindowDimensions } from 'react-native';

import { goesInColumn } from './oneColumn.ts';

/** Decided anew when the device turns or its text changes size, and never while a name is typed, which keeps its field. `most` is how much taller the foot can get. */
export function useOneColumn(
  most: number,
  typing: boolean,
): {
  column: boolean;
  onSized: (room: number, content: number, opened: number) => void;
} {
  const { width, height, fontScale } = useWindowDimensions();
  const at = [width, height, fontScale].join();
  const [made, setMade] = useState({ at, column: false });
  if (!typing && made.at !== at) setMade({ at, column: false });

  return {
    column: made.column,
    onSized: (room, content, opened) => {
      if (made.column || typing || room === 0) return;
      if (goesInColumn(room, content, most, opened)) setMade({ at, column: true });
    },
  };
}
