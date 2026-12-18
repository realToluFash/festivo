import { useLocalSearchParams } from 'expo-router';
import {
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OfflineBand } from '../../components/OfflineBand.tsx';
import { Text } from '../../components/Text.tsx';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import {
  type Band,
  REACHED,
  type Reach,
  answers,
  callTakes,
  type Heights,
  heldAcross,
  type Reload,
  reachOn,
  reloaded,
  unanswered,
} from './bandHold.ts';

interface ReachValue {
  band: Band | null;
  /** Read when a call comes back, so a change made while it is out counts. */
  answersNow: () => boolean;
  lost: () => void;
  refreshing: boolean;
  refresh: () => void;
  /** Told when a Try again is answered, so the page can move focus to its title (sc-22586). */
  onAnswered: (then: (() => void) | null) => void;
  tryAgain: () => void;
}

const ReachContext = createContext<ReachValue | null>(null);

export function useReach(): ReachValue | null {
  return useContext(ReachContext);
}

/** sc-188919: with `?reach=on`, the page's calls go through a stand-in connection that the dock cuts, and the product's band comes and goes over the page. */
export function ReachProvider({ children }: { children: ReactNode }) {
  const { reach } = useLocalSearchParams<{ reach?: string }>();

  if (!reachOn(reach)) return children;

  return <Reaching>{children}</Reaching>;
}

function Reaching({ children }: { children: ReactNode }) {
  const [loadedAt] = useState(() => new Date());
  const [reach, setReach] = useState<Reach>(REACHED);
  const [band, setBand] = useState<Band | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const now = useRef(reach);
  const answered = useRef<(() => void) | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    now.current = reach;
  });

  useEffect(() => {
    const out = timers.current;

    return () => out.forEach(clearTimeout);
  }, []);

  const later = useCallback((then: () => void, ms: number) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      then();
    }, ms);
    timers.current.add(timer);
  }, []);

  const lost = useCallback(() => setBand((was) => unanswered(was, loadedAt)), [loadedAt]);

  const reload = useCallback(
    (how: Reload, done: (cameIn: boolean) => void, reach: Reach = now.current) => {
      later(() => {
        const cameIn = answers(now.current);
        setBand((was) => reloaded(was, cameIn, how, loadedAt));
        done(cameIn);
      }, callTakes(reach));
    },
    [later, loadedAt],
  );

  const value = useMemo<ReachValue>(
    () => ({
      band,
      answersNow: () => answers(now.current),
      lost,
      refreshing,
      refresh: () => {
        setRefreshing(true);
        reload('pulled', () => setRefreshing(false));
      },
      onAnswered: (then) => {
        answered.current = then;
      },
      tryAgain: () =>
        reload('pressed', (cameIn) => {
          if (cameIn) answered.current?.();
        }),
    }),
    [band, lost, refreshing, reload],
  );

  const setDevice = (device: boolean) => {
    const next = { ...reach, device };
    setReach(next);
    // Airplane mode on, the page's watch hears the connection fall silent; off, the page loads again by itself.
    if (!device) lost();
    else if (band != null) reload('itself', () => undefined, next);
  };

  return (
    <ReachContext.Provider value={value}>
      {children}
      <ReachDock
        reach={reach}
        onDevice={setDevice}
        onSoirely={(soirely) => setReach((was) => ({ ...was, soirely }))}
      />
    </ReachContext.Provider>
  );
}

export function ReachBand() {
  const reach = useReach();

  if (reach?.band == null) return null;

  return (
    <OfflineBand
      stale={{ at: reach.band.at, unanswered: reach.band.unanswered, retry: reach.tryAgain }}
      inFront
    />
  );
}

/** The band's slot stays mounted, so its height going to nothing is heard and the page under it is never mounted afresh. */
export function useBandHold(scroll: RefObject<ScrollViewInstance | null>) {
  const offset = useRef(0);
  const heights = useRef<Heights>(new Map([['band', 0]]));

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
  }, []);

  const held = useCallback(
    (slot: string, height: number) => {
      const y = heldAcross(offset.current, heights.current, slot, height);
      if (y === offset.current) return;
      offset.current = y;
      scroll.current?.scrollTo({ y, animated: false });
    },
    [scroll],
  );
  const onBand = useCallback(
    (event: LayoutChangeEvent) => held('band', event.nativeEvent.layout.height),
    [held],
  );
  const onAbove = useCallback(
    (event: LayoutChangeEvent) => held('above', event.nativeEvent.layout.height),
    [held],
  );

  return { onScroll, onBand, onAbove };
}

const AboveRows = createContext<((event: LayoutChangeEvent) => void) | null>(null);

export const HoldsAbove = AboveRows.Provider;

/** What sits in the page above its rows and changes height with the band, measured so the rows hold across it too. */
export function HeldAbove({ children }: { children: ReactNode }) {
  const onAbove = useContext(AboveRows);

  if (onAbove == null) return children;

  return (
    <View onLayout={onAbove} collapsable={false}>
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

const DOCK_WORDS = {
  title: 'Demo only',
  device: { on: 'Connection on', off: 'Airplane mode' },
  soirely: { on: 'Soirely answers', off: 'Soirely silent' },
};

/** The demo's dashed dock: the device's connection and whether Soirely answers, each a switch with its word, over the page's foot and right of its controls. */
function ReachDock({
  reach,
  onDevice,
  onSoirely,
}: {
  reach: Reach;
  onDevice: (on: boolean) => void;
  onSoirely: (on: boolean) => void;
}) {
  const { kind } = useLayout();
  const insets = useSafeAreaInsets();
  const foot = Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg);
  const bottom =
    kind === 'phone'
      ? foot + PHONE_TAB_BAR + tokens.spaceMd
      : Math.max(insets.bottom, tokens.spaceLg);

  return (
    <View style={[styles.dock, { bottom }]} pointerEvents="box-none" testID="demo.reach">
      <View style={styles.box}>
        <Text size={12} weight="semibold" style={styles.title}>
          {DOCK_WORDS.title}
        </Text>
        <DockSwitch
          on={reach.device}
          words={DOCK_WORDS.device}
          onPress={() => onDevice(!reach.device)}
          testID="demo.reach.device"
        />
        <DockSwitch
          on={reach.soirely}
          words={DOCK_WORDS.soirely}
          onPress={() => onSoirely(!reach.soirely)}
          testID="demo.reach.soirely"
        />
      </View>
    </View>
  );
}

function DockSwitch({
  on,
  words,
  onPress,
  testID,
}: {
  on: boolean;
  words: { on: string; off: string };
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={words.on}
      style={({ pressed }) => [styles.switch, !on && styles.switchOff, pressed && styles.pressed]}
      testID={testID}
    >
      <View style={[styles.dot, on ? styles.dotOn : styles.dotOff]} />
      <Text size={14} weight="semibold" style={on ? styles.ink : styles.offInk}>
        {on ? words.on : words.off}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', right: tokens.spaceLg, alignItems: 'flex-end' },
  box: {
    gap: tokens.spaceXxs,
    padding: tokens.spaceSm,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.colorInkSecondary,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorCard,
  },
  title: { color: tokens.colorInkSecondary, paddingHorizontal: tokens.spaceXs },
  switch: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorInset,
  },
  switchOff: { backgroundColor: tokens.colorAttentionTint },
  pressed: { opacity: tokens.opacityPressed },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotOn: { backgroundColor: tokens.colorAccent },
  dotOff: { borderWidth: 2, borderColor: tokens.colorAttentionText },
  ink: { color: tokens.colorInk },
  offInk: { color: tokens.colorAttentionText },
});
