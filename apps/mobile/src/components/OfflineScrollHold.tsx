import {
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewProps,
  type ViewStyle,
} from 'react-native';

import { heldAcross, viewportFloor, type BandTopHold, type ViewportClamp } from './heldOffset.ts';
import { type measureOfflineBand } from './measureOfflineBand.ts';

export const OfflineBandMeasure = createContext<{
  measure?: ReturnType<typeof measureOfflineBand>;
  expected: boolean;
  drawn: boolean;
  inset?: number;
} | null>(null);

export function useOfflineScrollInset(drawn: boolean) {
  const [measured, setMeasured] = useState(0);
  if (!drawn && measured !== 0) setMeasured(0);

  return {
    inset: drawn ? measured : 0,
    onLayout: ({ nativeEvent }: Pick<LayoutChangeEvent, 'nativeEvent'>) =>
      setMeasured(nativeEvent.layout.height),
  };
}

export function OfflineBandOverlay({
  children,
  inset,
  onLayout,
}: ReturnType<typeof useOfflineScrollInset> & { children: ReactNode }) {
  return (
    <View
      onLayout={onLayout}
      style={[overlayStyles.band, inset === 0 && overlayStyles.measuring]}
      pointerEvents={inset === 0 ? 'none' : 'box-none'}
      accessibilityElementsHidden={inset === 0}
      importantForAccessibility={inset === 0 ? 'no-hide-descendants' : 'auto'}
    >
      {children}
    </View>
  );
}

const overlayStyles = StyleSheet.create({
  band: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1 },
  measuring: { opacity: 0 },
});

const OFFLINE_ROWS_ANCHOR = { minIndexForVisible: 1 };
export const OfflineSearchMessageLayout = createContext<
  ((event: LayoutChangeEvent) => void) | null
>(null);

export function useOfflineRowsAnchor(inset: number) {
  const android = Platform.OS === 'android';
  const offset = useRef(0);
  const onlineOffset = useRef(0);
  const [searchMessageHeight, setSearchMessageHeight] = useState<number>();
  const [offlineOffset, setOfflineOffset] = useState<number>();
  const [scrolled, setScrolled] = useState(false);
  const [height, setHeight] = useState(0);
  const [previousInset, setPreviousInset] = useState(inset);
  const [heldHeight, setHeldHeight] = useState<number>();
  const [contentOffset, setContentOffset] = useState<{ x: number; y: number }>();
  const [restoring, setRestoring] = useState(false);
  const releaseHold = useCallback(() => {
    setHeldHeight(undefined);
    setRestoring(false);
  }, []);
  if (previousInset !== inset) {
    setPreviousInset(inset);
    if (previousInset === 0) {
      setSearchMessageHeight(undefined);
      setOfflineOffset(undefined);
    }
    if (scrolled && previousInset > inset) {
      // Android can clamp at the bottom before native anchoring applies the layout delta.
      setHeldHeight(height);
      if (android && inset === 0 && searchMessageHeight != null && offlineOffset != null) {
        const y = Math.max(0, offlineOffset - previousInset - searchMessageHeight);
        if (contentOffset?.y !== y) {
          setContentOffset({ x: 0, y });
          setRestoring(true);
        }
      }
    }
  }

  useLayoutEffect(() => {
    if (!restoring || contentOffset == null) return;
    offset.current = contentOffset.y;
    onlineOffset.current = contentOffset.y;
    // Rearm native anchoring even when Android skips the rows' layout event.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(releaseHold);
    });
    return () => cancelAnimationFrame(frame);
  }, [contentOffset, releaseHold, restoring]);

  return {
    maintainVisibleContentPosition: scrolled && !restoring ? OFFLINE_ROWS_ANCHOR : undefined,
    contentOffset,
    minHeight: heldHeight,
    onContentSizeChange: (_width: number, nextHeight: number) => {
      setHeight(nextHeight);
    },
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (restoring) return;
      const y = event.nativeEvent.contentOffset.y;
      offset.current = y;
      if (inset === 0) onlineOffset.current = y;
      if (android && inset > 0 && searchMessageHeight != null) setOfflineOffset(y);
      setScrolled(y > 0);
    },
    onMessageLayout: (event: Pick<LayoutChangeEvent, 'nativeEvent'>) => {
      if (!android) return;
      const message = event.nativeEvent.layout.height;
      if (searchMessageHeight == null && onlineOffset.current > 0) {
        const y = offset.current;
        const settled = y === onlineOffset.current ? y + inset + message : y;
        // Seed the native prop after entry layout so repeated recovery to the same offset is sent.
        setContentOffset({ x: 0, y: settled });
        setOfflineOffset(settled);
      }
      setSearchMessageHeight(message);
    },
    onRowsLayout: heldHeight == null ? undefined : releaseHold,
  };
}

export function useBandHold(
  scroll: RefObject<ScrollViewInstance | null>,
  followsFrame = false,
  localBandVisible?: boolean,
) {
  const frame = useContext(OfflineBandMeasure);
  const measure = followsFrame ? frame?.measure : undefined;
  const bandVisible = followsFrame ? frame?.expected : localBandVisible;
  const visible = useRef(bandVisible);
  const offset = useRef(0);
  const heights = useRef(new Map([['band', 0]]));
  const viewport = useRef<number | undefined>(undefined);
  const lastScrollViewport = useRef<number | undefined>(undefined);
  const clamp = useRef<ViewportClamp | null>(null);
  const bandTop = useRef<BandTopHold>({ controlsEnd: null, skippedHeight: 0 });
  const floorFrame = useRef<number | undefined>(undefined);
  const [floor, setFloor] = useState<number>();

  const updateFloor = useCallback(() => {
    if (viewport.current == null || floorFrame.current != null) return;
    floorFrame.current = requestAnimationFrame(() => {
      floorFrame.current = undefined;
      const next = viewportFloor(
        viewport.current,
        heights.current.get('band') ?? 0,
        visible.current,
      );
      if (next != null) setFloor(next);
    });
  }, []);

  useLayoutEffect(() => {
    visible.current = bandVisible;
    updateFloor();
  }, [bandVisible, updateFloor]);

  useLayoutEffect(
    () => () => {
      if (floorFrame.current != null) cancelAnimationFrame(floorFrame.current);
      floorFrame.current = undefined;
    },
    [],
  );

  const onViewport = useCallback(
    (event: LayoutChangeEvent) => {
      viewport.current = event.nativeEvent.layout.height;
      updateFloor();
    },
    [updateFloor],
  );

  const hold = useCallback(
    (slot: string, height: number) => {
      const { y, skippedHeight } = heldAcross(
        offset.current,
        heights.current,
        slot,
        height,
        clamp.current,
        bandTop.current,
      );
      if (slot === 'band') {
        bandTop.current.skippedHeight = skippedHeight;
        clamp.current = null;
      }
      if (y === offset.current || scroll.current == null) return;
      offset.current = y;
      scroll.current.scrollTo({ y, animated: false });
    },
    [scroll],
  );

  const onBandHeight = useCallback(
    (height: number) => {
      hold('band', height);
      updateFloor();
    },
    [hold, updateFloor],
  );

  useLayoutEffect(() => {
    if (measure == null) return;
    heights.current.set('band', measure.height());
    updateFloor();
    return measure.subscribe(onBandHeight);
  }, [measure, onBandHeight, updateFloor]);

  const onBand = useCallback(
    (event: LayoutChangeEvent) => onBandHeight(event.nativeEvent.layout.height),
    [onBandHeight],
  );
  const onAbove = useCallback(
    (event: LayoutChangeEvent) => hold('above', event.nativeEvent.layout.height),
    [hold],
  );

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const y = contentOffset.y;
    const height = layoutMeasurement.height;
    const growth = height - (lastScrollViewport.current ?? height);
    // The viewport can grow and clamp the scroll offset before the band reports its removal.
    if (
      viewport.current != null &&
      growth > 0 &&
      y < offset.current &&
      Math.abs(y - Math.max(0, contentSize.height - height)) < 1
    ) {
      clamp.current = { offset: offset.current, growth };
    } else if (y !== offset.current || growth !== 0) {
      clamp.current = null;
    }
    lastScrollViewport.current = height;
    offset.current = y;
  }, []);

  const setControlsEnd = useCallback((end: number | null) => {
    bandTop.current.controlsEnd = end;
  }, []);

  const topControls = useMemo(() => ({ scroll, setControlsEnd }), [scroll, setControlsEnd]);

  return { onScroll, onBand, onAbove, onViewport, viewportFloor: floor, topControls };
}

const TopControls = createContext<{
  scroll: RefObject<ScrollViewInstance | null>;
  setControlsEnd: (end: number | null) => void;
} | null>(null);

export const HoldsTopControls = TopControls.Provider;

export function BandTopControls({
  topInset = 0,
  ...props
}: Pick<ViewProps, 'children' | 'style'> & { topInset?: number }) {
  const hold = useContext(TopControls);
  const row = useRef<ViewInstance | null>(null);
  const attach = useCallback(
    (view: ViewInstance | null) => {
      row.current = view;
      if (view == null) hold?.setControlsEnd(null);
    },
    [hold],
  );
  const onLayout = () => {
    const view = row.current;
    const content = hold?.scroll.current?.getInnerViewRef();
    if (hold == null || view == null || content == null) return;

    view.measureLayout(content, (_x, y, _width, height) => {
      if (row.current === view) hold.setControlsEnd(y + height - topInset);
    });
  };

  return (
    <View
      {...props}
      ref={hold == null ? undefined : attach}
      onLayout={hold == null ? undefined : onLayout}
      collapsable={hold == null}
    />
  );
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
