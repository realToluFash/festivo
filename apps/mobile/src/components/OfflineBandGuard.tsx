import { type ReactNode, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { OfflineBandGuardView } from '../../modules/offline-band-guard/index.ts';
import {
  type Bounds,
  CLEARED_GUARD_MS,
  type ClearedGuard,
  guardOnClear,
  lastBounds,
  placedIn,
} from './offlineBandBounds.ts';

type MeasureBounds = (x: number, y: number, width: number, height: number) => void;

export function useOfflineBandGuard(
  showing: boolean,
  { enabled = true, countTaps = false }: { enabled?: boolean; countTaps?: boolean } = {},
) {
  const origin = useRef<ViewInstance>(null);
  const measuring = useRef(0);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [guard, setGuard] = useState<ClearedGuard | null>(null);
  const visible = showing && enabled;
  const [previous, setPrevious] = useState({ visible, enabled });

  // Mount the touch target in the commit that removes the band.
  if (previous.visible !== visible || previous.enabled !== enabled) {
    setPrevious({ visible, enabled });
    setGuard(enabled ? guardOnClear(previous.visible, visible, bounds) : null);
    setBounds(null);
  }

  const current = enabled ? guard : null;
  const trackExpiry =
    (OfflineBandGuardView == null || countTaps) && current != null && !current.open;
  useLayoutEffect(() => {
    if (!trackExpiry) return;
    const timer = setTimeout(
      () => setGuard((previous) => (previous == null ? null : { ...previous, open: true })),
      CLEARED_GUARD_MS,
    );
    return () => clearTimeout(timer);
  }, [trackExpiry]);

  useLayoutEffect(
    () => () => {
      measuring.current += 1;
    },
    [visible],
  );

  const onBounds = useCallback<MeasureBounds>((x, y, width, height) => {
    const layer = origin.current;
    const reading = ++measuring.current;
    layer?.measureInWindow((layerX, layerY) => {
      if (measuring.current !== reading) return;
      setBounds((previous) =>
        lastBounds(previous, placedIn({ x, y, width, height }, { x: layerX, y: layerY })),
      );
    });
  }, []);

  const layer = (
    <>
      <View ref={origin} style={styles.origin} collapsable={false} pointerEvents="none" />
      {current != null && (
        <GuardedArea
          bounds={current.at}
          open={current.open}
          onHeld={
            countTaps
              ? () =>
                  setGuard((previous) =>
                    previous?.at === current.at
                      ? { ...previous, held: previous.held + 1 }
                      : previous,
                  )
              : undefined
          }
        />
      )}
    </>
  );

  return { layer, status: current, onBounds: visible ? onBounds : undefined };
}

export function OfflineBandBounds({
  children,
  onBounds,
}: {
  children: ReactNode;
  onBounds?: MeasureBounds | undefined;
}) {
  const box = useRef<ViewInstance>(null);
  const { width, height } = useWindowDimensions();
  const measure = useCallback(() => {
    const band = box.current;
    if (band == null || onBounds == null) return;
    band.measureInWindow((x, y, drawnWidth, drawnHeight) => {
      if (box.current === band) onBounds(x, y, drawnWidth, drawnHeight);
    });
  }, [onBounds]);

  useLayoutEffect(() => {
    measure();
  }, [measure, width, height]);

  return (
    <View ref={box} collapsable={false} onLayout={onBounds == null ? undefined : measure}>
      {children}
    </View>
  );
}

function GuardedArea({
  bounds,
  open,
  onHeld,
}: {
  bounds: Bounds;
  open: boolean;
  onHeld?: (() => void) | undefined;
}) {
  const style = [
    styles.area,
    { left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height },
  ];

  if (OfflineBandGuardView != null) {
    return (
      <OfflineBandGuardView
        style={style}
        durationMillis={CLEARED_GUARD_MS}
        countTaps={onHeld != null}
        onTouchHeld={onHeld}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID="offline.guard"
      />
    );
  }

  return <FallbackGuardedArea style={style} open={open} onHeld={onHeld} />;
}

function FallbackGuardedArea({
  style,
  open,
  onHeld,
}: {
  style: React.ComponentProps<typeof View>['style'];
  open: boolean;
  onHeld: (() => void) | undefined;
}) {
  const [holding, setHolding] = useState(false);
  if (open && !holding) return null;

  return (
    <View
      style={style}
      pointerEvents={open ? 'none' : 'auto'}
      onStartShouldSetResponder={() => !open}
      onResponderGrant={() => {
        setHolding(true);
        onHeld?.();
      }}
      onResponderTerminationRequest={() => false}
      onResponderRelease={() => setHolding(false)}
      onResponderTerminate={() => setHolding(false)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="offline.guard"
    />
  );
}

const styles = StyleSheet.create({
  origin: { position: 'absolute', top: 0, left: 0, width: 0, height: 0 },
  area: { position: 'absolute', zIndex: 2 },
});
