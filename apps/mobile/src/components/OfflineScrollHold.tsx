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
  PixelRatio,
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

type ScrollLimit = { rowsTop: number; maxOffset: number };

export function useOfflineRowsAnchor(inset: number, bandExpected: boolean) {
  const [scrolled, setScrolled] = useState(false);
  const [height, setHeight] = useState(0);
  const [previousInset, setPreviousInset] = useState(inset);
  const [recovery, setRecovery] = useState<{ height: number; limit: ScrollLimit | undefined }>();
  const [clampRisk, setClampRisk] = useState<ScrollLimit>();
  const rowsHeight = useRef<number | undefined>(undefined);
  const position = useRef({ onlineRowsTop: 0, rowsTop: 0, remaining: Infinity, offset: 0 });
  const android = Platform.OS === 'android';

  const updateClamp = () => {
    const { onlineRowsTop, rowsTop, remaining, offset } = position.current;
    const maxOffset = offset + remaining;
    setClampRisk((previous) => {
      if (remaining >= Math.max(inset, rowsTop - onlineRowsTop)) return undefined;
      if (previous?.rowsTop === rowsTop && previous.maxOffset === maxOffset) return previous;
      return { rowsTop, maxOffset };
    });
  };

  if (previousInset !== inset) {
    setPreviousInset(inset);
    // Android clamps a shrinking scroll range before applying the native anchor delta.
    if (scrolled && previousInset > inset && (!android || clampRisk != null)) {
      setRecovery({ height, limit: clampRisk });
    } else setRecovery(undefined);
  }

  useLayoutEffect(() => {
    if (android || recovery == null) return;
    const frame = requestAnimationFrame(() => setRecovery(undefined));
    return () => cancelAnimationFrame(frame);
  }, [android, recovery]);

  const releaseIfWithinRange = () => {
    const limit = recovery?.limit;
    if (limit == null) return;
    const { rowsTop, offset } = position.current;
    const removed = limit.rowsTop - rowsTop;
    // A JS frame can elapse before Fabric applies the native offset for this layout.
    const maxOffset = Math.max(0, limit.maxOffset - removed);
    if (removed > 0 && offset <= maxOffset + 0.5 / PixelRatio.get()) {
      setRecovery(undefined);
    }
  };

  return {
    maintainVisibleContentPosition: scrolled ? OFFLINE_ROWS_ANCHOR : undefined,
    minHeight: recovery?.height,
    onScrollBeginDrag: () => setRecovery(undefined),
    onContentSizeChange: (_width: number, nextHeight: number) => setHeight(nextHeight),
    onRowsLayout: android
      ? ({ nativeEvent }: Pick<LayoutChangeEvent, 'nativeEvent'>) => {
          const { y, height: nextHeight } = nativeEvent.layout;
          const rowsResized = rowsHeight.current != null && rowsHeight.current !== nextHeight;
          rowsHeight.current = nextHeight;
          position.current.rowsTop = y;
          if (!bandExpected) position.current.onlineRowsTop = y;
          updateClamp();
          if (rowsResized) setRecovery(undefined);
          else releaseIfWithinRange();
        }
      : undefined,
    onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
      setScrolled(contentOffset.y > 0);
      if (android) {
        position.current.offset = contentOffset.y;
        position.current.remaining =
          contentSize.height - layoutMeasurement.height - contentOffset.y;
        updateClamp();
        releaseIfWithinRange();
      }
    },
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

  useLayoutEffect(() => {
    // The iOS viewport can draw at its new origin before the empty slot emits onLayout.
    if (Platform.OS === 'ios' && bandVisible === false) onBandHeight(0);
  }, [bandVisible, onBandHeight]);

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
