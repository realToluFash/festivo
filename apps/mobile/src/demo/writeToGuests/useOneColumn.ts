import { useState } from 'react';
import { useWindowDimensions } from 'react-native';

import { goesInColumn } from './oneColumn.ts';

/** Decided anew when the device turns or its text changes size, and never while `opens` is null: a name being typed keeps its field. */
export function useOneColumn(opens: number | null): {
  column: boolean;
  onSized: (room: number, content: number) => void;
} {
  const { width, height, fontScale } = useWindowDimensions();
  const at = [width, height, fontScale].join();
  const [made, setMade] = useState({ at, column: false });
  if (opens != null && made.at !== at) setMade({ at, column: false });

  return {
    column: made.column,
    onSized: (room, content) => {
      if (made.column || opens == null || room === 0) return;
      if (goesInColumn(room, content, opens)) setMade({ at, column: true });
    },
  };
}
