import {
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
} from 'react';
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  View,
  type ViewStyle,
} from 'react-native';

import { heldAcross } from './heldOffset.ts';
import { type measureOfflineBand } from './measureOfflineBand.ts';

export const OfflineBandMeasure = createContext<ReturnType<typeof measureOfflineBand> | null>(null);

export function useBandHold(scroll: RefObject<ScrollViewInstance | null>, followsFrame = false) {
  const frame = useContext(OfflineBandMeasure);
  const offset = useRef(0);
  const heights = useRef(new Map([['band', 0]]));

  const hold = useCallback(
    (slot: string, height: number) => {
      const y = heldAcross(offset.current, heights.current, slot, height);
      if (y === offset.current || scroll.current == null) return;
      offset.current = y;
      scroll.current.scrollTo({ y, animated: false });
    },
    [scroll],
  );

  useLayoutEffect(() => {
    if (!followsFrame || frame == null) return;
    heights.current.set('band', frame.height());
    return frame.subscribe((height) => hold('band', height));
  }, [followsFrame, frame, hold]);

  const onBand = useCallback(
    (event: LayoutChangeEvent) => hold('band', event.nativeEvent.layout.height),
    [hold],
  );
  const onAbove = useCallback(
    (event: LayoutChangeEvent) => hold('above', event.nativeEvent.layout.height),
    [hold],
  );

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
  }, []);

  return { onScroll, onBand, onAbove };
}

const AboveRows = createContext<((event: LayoutChangeEvent) => void) | null>(null);

export const HoldsAbove = AboveRows.Provider;

export function HeldAbove({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle | undefined;
}) {
  const onAbove = useContext(AboveRows);

  return (
    <View style={style} onLayout={onAbove ?? undefined} collapsable={onAbove == null}>
      {children}
    </View>
  );
}

export function BandSlot({
  onLayout,
  children,
}: {
  onLayout: (event: LayoutChangeEvent) => void;
  children: ReactNode;
}) {
  return (
    <View onLayout={onLayout} collapsable={false}>
      {children}
    </View>
  );
}
