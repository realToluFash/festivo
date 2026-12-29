import { useRef, useState } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

/** Whether more than its empty end is still under a scrolling body's lower edge. */
export function useUnder(on: boolean, ends: number) {
  const at = useRef({ offset: 0, room: 0, content: 0 });
  const [under, setUnder] = useState(false);
  const see = (next: Partial<typeof at.current>) => {
    Object.assign(at.current, next);
    const { offset, room, content } = at.current;
    setUnder(on && offset + room + ends < content);
  };

  return {
    under,
    seen: {
      scrollEventThrottle: 16,
      onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) =>
        see({ offset: nativeEvent.contentOffset.y }),
      onLayout: ({ nativeEvent }: LayoutChangeEvent) => see({ room: nativeEvent.layout.height }),
      onContentSizeChange: (_width: number, content: number) => see({ content }),
    },
  };
}
