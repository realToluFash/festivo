import { useCallback, useRef } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance } from 'react-native';

const END_SLACK = 4;

/** Whether a list scrolled to `offset` shows its end: within a few points, as a settled bounce leaves it. */
export function showsEnd(offset: number, viewport: number, content: number): boolean {
  return viewport > 0 && content > viewport && offset + viewport >= content - END_SLACK;
}

/** A phone Messages list read to its end stays at its end when what is above the rows arrives after it, a credits banner or a notice, so the composer that follows the last row is never left under the tab bar (sc-196444). */
export function useKeptEnd(scroll: { current: ScrollViewInstance | null }) {
  const view = useRef({ offset: 0, viewport: 0, content: 0 });
  const settled = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    view.current = {
      offset: contentOffset.y,
      viewport: layoutMeasurement.height,
      content: contentSize.height,
    };
  }, []);
  const onContentSizeChange = useCallback(
    (_: number, height: number) => {
      const was = view.current;
      const atEnd = height > was.content && showsEnd(was.offset, was.viewport, was.content);
      view.current = { ...was, content: height };
      if (atEnd) scroll.current?.scrollToEnd({ animated: false });
    },
    [scroll],
  );

  return { onScrollEndDrag: settled, onMomentumScrollEnd: settled, onContentSizeChange };
}
