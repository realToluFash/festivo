import { useRef, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

import { staysOver } from './oneColumn.ts';

/** Whether a heading is held over what scrolls under it, asked again as either is laid out. `under` is what it takes besides its words, and `clear` what the device keeps at the foot. */
export function useHeldHeading(
  starts: boolean,
  { under, clear }: { under: number; clear: number },
): {
  held: boolean;
  onWords: (event: LayoutChangeEvent) => void;
  onScrolls: (room: number, scrolls: boolean) => void;
} {
  const [held, setHeld] = useState(starts);
  const seen = useRef({ words: 0, room: 0, scrolls: false });
  const decide = () => {
    const { words, room, scrolls } = seen.current;
    if (words > 0 && scrolls) setHeld(staysOver(room - clear, words + under, held));
  };

  return {
    held,
    onWords: ({ nativeEvent }) => {
      seen.current.words = nativeEvent.layout.height;
      decide();
    },
    onScrolls: (room, scrolls) => {
      Object.assign(seen.current, { room, scrolls });
      decide();
    },
  };
}
