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

import { OfflineRowsRecoveryView } from '../../modules/offline-band-guard/index.ts';
import {
  endKept,
  heldAcross,
  viewportFloor,
  type BandTopHold,
  type ViewportClamp,
} from './heldOffset.ts';
import { measureOfflineBand } from './measureOfflineBand.ts';

export const OfflineBandMeasure = createContext<{
  measure?: ReturnType<typeof measureOfflineBand>;
  expected: boolean;
  drawn: boolean;
  inset?: number;
} | null>(null);

export function useOfflineBandMeasure(anchored: boolean) {
  const [measure] = useState(measureOfflineBand);

  useLayoutEffect(() => {
    // Anchored, the in-layout band slot is unmounted and reports no height of its own.
    if (anchored) measure.resize(0);
  }, [anchored, measure]);

  return measure;
}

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
  marker: { position: 'absolute', top: 0, left: 0, width: 0, height: 0 },
});

const OFFLINE_ROWS_ANCHOR = { minIndexForVisible: 1 };

type ScrollLayout = { offset: number; viewport: number };

export function useOfflineRowsAnchor(
  inset: number,
  controlsEnd?: number | null,
  holdAtTop = false,
) {
  const [scrolled, setScrolled] = useState(false);
  const [height, setHeight] = useState(0);
  const [heightAtEnd, setHeightAtEnd] = useState<number>();
  const [rowsTop, setRowsTop] = useState<number>();
  const [previousInset, setPreviousInset] = useState(inset);
  const [recovery, setRecovery] = useState<{
    height: number;
    rowsTop: number | undefined;
    clampAtEnd: boolean;
  }>();
  const rowsLayout = useRef<{ top: number; height: number }>(undefined);
  const scrollLayout = useRef<ScrollLayout>(undefined);
  const scrollBeforeRecovery = useRef<ScrollLayout>(undefined);
  const android = Platform.OS === 'android';
  const nativeRecovery = OfflineRowsRecoveryView != null;
  const measureRecovery = android && !nativeRecovery;
  const halfPixel = 0.5 / PixelRatio.get();
  const holdsRows = scrolled || (holdAtTop && controlsEnd == null);

  if (previousInset !== inset) {
    setPreviousInset(inset);
    const clampAtEnd =
      measureRecovery &&
      inset === 0 &&
      heightAtEnd != null &&
      Math.abs(heightAtEnd - height) <= halfPixel;
    setRecovery(
      !nativeRecovery && holdsRows && previousInset > inset
        ? { height, rowsTop, clampAtEnd }
        : undefined,
    );
  }

  useLayoutEffect(() => {
    if (recovery == null) return;
    if (android) {
      scrollBeforeRecovery.current = scrollLayout.current;
      return;
    }
    const frame = requestAnimationFrame(() => setRecovery(undefined));
    return () => cancelAnimationFrame(frame);
  }, [android, recovery]);

  const releaseIfWithinRange = () => {
    const rows = rowsLayout.current;
    const scroll = scrollLayout.current;
    if (recovery?.rowsTop == null || rows == null || scroll == null) return;
    // Fabric can report the new row layout before the scroll view applies the anchor.
    if (scroll === scrollBeforeRecovery.current) return;
    const removed = recovery.rowsTop - rows.top;
    const maxOffset = Math.max(0, recovery.height - scroll.viewport - removed);
    const { offset } = scroll;
    if (removed > 0 && offset <= maxOffset + halfPixel) {
      setRecovery(undefined);
    }
  };

  return {
    // At the end Android's layout clamp already moves by the full height removed above the rows.
    maintainVisibleContentPosition:
      holdsRows && !recovery?.clampAtEnd ? OFFLINE_ROWS_ANCHOR : undefined,
    minHeight: recovery?.clampAtEnd ? undefined : recovery?.height,
    onScrollBeginDrag: () => setRecovery(undefined),
    onContentSizeChange: (_width: number, nextHeight: number) => {
      if (!nativeRecovery) setHeight(nextHeight);
    },
    onRowsLayout: measureRecovery
      ? ({ nativeEvent }: Pick<LayoutChangeEvent, 'nativeEvent'>) => {
          const { y, height: nextHeight } = nativeEvent.layout;
          const previous = rowsLayout.current;
          rowsLayout.current = { top: y, height: nextHeight };
          setRowsTop(y);
          const rowsResized = previous != null && previous.height !== nextHeight;
          if (rowsResized) setRecovery(undefined);
          else releaseIfWithinRange();
        }
      : undefined,
    onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
      setScrolled(
        contentOffset.y > 0 &&
          (controlsEnd == null || contentOffset.y >= controlsEnd + inset - halfPixel),
      );
      if (measureRecovery) {
        const { y } = contentOffset;
        const viewport = layoutMeasurement.height;
        const remaining = contentSize.height - viewport - y;
        setHeightAtEnd(Math.abs(remaining) <= halfPixel ? contentSize.height : undefined);
        scrollLayout.current = { offset: y, viewport };
        if (inset > 0) setHeight((measured) => Math.max(measured, contentSize.height));
        releaseIfWithinRange();
      }
    },
  };
}

export function OfflineAnchoredRows({
  inset,
  onLayout,
  children,
}: Pick<ViewProps, 'onLayout' | 'children'> & { inset?: number | undefined }) {
  return (
    <View collapsable={false} onLayout={onLayout}>
      {inset != null && OfflineRowsRecoveryView != null && (
        <OfflineRowsRecoveryView
          collapsable={false}
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          style={overlayStyles.marker}
          offline={inset > 0}
        />
      )}
      {children}
    </View>
  );
}

export function useOfflinePageAnchor(
  inset: number | undefined,
  scroll: RefObject<ScrollViewInstance | null>,
  holdAtTop = false,
) {
  const [controlsEnd, setControlsEnd] = useState<number | null>(null);
  const [viewport, setViewport] = useState<number>();
  const anchor = useOfflineRowsAnchor(inset ?? 0, controlsEnd, holdAtTop);
  const topControls = useMemo(() => ({ scroll, setControlsEnd, inset }), [inset, scroll]);
  const floor = holdAtTop && inset != null ? viewportFloor(viewport, inset) : undefined;
  const minHeight = floor == null ? anchor.minHeight : Math.max(floor, anchor.minHeight ?? 0);

  return {
    ...anchor,
    minHeight,
    topControls,
    onViewport: ({ nativeEvent }: LayoutChangeEvent) => setViewport(nativeEvent.layout.height),
  };
}

export function OfflineAnchoredPage({
  inset,
  onLayout,
  children,
}: {
  /** Undefined while the band sits above the scroller. The same tree either way, so a turn keeps what the page holds (sc-201723). */
  inset: number | undefined;
  onLayout: ReturnType<typeof useOfflineRowsAnchor>['onRowsLayout'];
  children: ReactNode;
}) {
  return (
    <>
      <View collapsable={false} style={{ height: inset ?? 0 }} />
      <OfflineAnchoredRows inset={inset} onLayout={onLayout}>
        {children}
      </OfflineAnchoredRows>
    </>
  );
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
  const content = useRef(0);
  const listFrame = useRef<number | undefined>(undefined);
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

  const anchored = frame?.inset != null;
  useLayoutEffect(() => {
    if (measure == null) {
      // The native anchor adds the band's height again, so this hold gives its own back.
      if (anchored) onBandHeight(0);
      return;
    }
    heights.current.set('band', measure.height());
    updateFloor();
    return measure.subscribe(onBandHeight);
  }, [anchored, measure, onBandHeight, updateFloor]);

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

  const spacer = frame?.inset ?? 0;
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      // A tablet turned upright loses the spacer, and this hold then adds the band's height itself.
      const y = spacer > 0 ? Math.max(0, contentOffset.y - spacer) : contentOffset.y;
      const height = layoutMeasurement.height;
      const growth = height - (lastScrollViewport.current ?? height);
      // The viewport can grow and clamp the scroll offset before the band reports its removal.
      if (
        viewport.current != null &&
        growth > 0 &&
        y < offset.current &&
        Math.abs(y - Math.max(0, contentSize.height - spacer - height)) < 1
      ) {
        clamp.current = { offset: offset.current, growth };
      } else if (y !== offset.current || growth !== 0) {
        clamp.current = null;
      }
      lastScrollViewport.current = height;
      offset.current = y;
    },
    [spacer],
  );

  const onContentSize = useCallback((_width: number, height: number) => {
    content.current = height;
  }, []);

  // A reader at the end stays there when something outside the list takes height from it.
  const onFrame = useCallback(
    (event: LayoutChangeEvent) => {
      const now = event.nativeEvent.layout.height;
      const was = listFrame.current;
      listFrame.current = now;
      if (was == null || scroll.current == null) return;
      const y = endKept(offset.current, content.current, was, now);
      if (y == null || y === offset.current) return;
      offset.current = y;
      scroll.current.scrollTo({ y, animated: false });
    },
    [scroll],
  );

  const setControlsEnd = useCallback((end: number | null) => {
    bandTop.current.controlsEnd = end;
  }, []);

  const topControls = useMemo(() => ({ scroll, setControlsEnd }), [scroll, setControlsEnd]);

  return {
    onScroll,
    onBand,
    onAbove,
    onViewport,
    onContentSize,
    onFrame,
    viewportFloor: floor,
    topControls,
  };
}

const TopControls = createContext<{
  scroll: RefObject<ScrollViewInstance | null>;
  setControlsEnd: (end: number | null) => void;
  inset?: number | undefined;
} | null>(null);

export const HoldsTopControls = TopControls.Provider;

export function BandTopControls({
  topInset = 0,
  ...props
}: Pick<ViewProps, 'children' | 'style'> & { topInset?: number }) {
  const hold = useContext(TopControls);
  const setControlsEnd = hold?.setControlsEnd;
  const row = useRef<ViewInstance | null>(null);
  const attach = useCallback(
    (view: ViewInstance | null) => {
      row.current = view;
      if (view == null) setControlsEnd?.(null);
    },
    [setControlsEnd],
  );
  const onLayout = () => {
    const view = row.current;
    const content = hold?.scroll.current?.getInnerViewRef();
    if (hold == null || view == null || content == null) return;

    view.measureLayout(content, (_x, y, _width, height) => {
      if (row.current === view) hold.setControlsEnd(y + height - topInset - (hold.inset ?? 0));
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
