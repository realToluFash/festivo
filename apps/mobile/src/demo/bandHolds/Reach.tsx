import { useLocalSearchParams } from 'expo-router';
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OfflineBand } from '../../components/OfflineBand.tsx';
import { Text } from '../../components/Text.tsx';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import {
  type Band,
  type Bounds,
  CLEARED_GUARD_MS,
  type ClearedGuard,
  type Reach,
  answers,
  callTakes,
  guardOnClear,
  guardWords,
  lastBounds,
  placedIn,
  type Reload,
  type ReachMode,
  type ReachSession,
  reachModeOf,
  recoversByItself,
  reloaded,
  sessionOf,
  unanswered,
} from './bandHold.ts';

/** The demo's signed-in session: one at a time, kept while Today replaces Events. */
let held: ReachSession | null = null;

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
  /** Where the band was laid out in the window, kept so its area can be guarded once it goes (sc-197443). */
  onBandBounds: (x: number, y: number, width: number, height: number) => void;
}

const ReachContext = createContext<ReachValue | null>(null);

export function useReach(): ReachValue | null {
  return useContext(ReachContext);
}

/** sc-188919: with `?reach=on`, the page's calls go through a stand-in connection that the dock cuts, and the product's band comes and goes over the page. */
export function ReachProvider({ children }: { children: ReactNode }) {
  const mode = reachModeOf(useLocalSearchParams<{ reach?: string }>().reach);

  if (mode == null) return children;

  return <Reaching mode={mode}>{children}</Reaching>;
}

/** Where Today goes back to the page with the session carried on, or nowhere new when there is none. */
export function reachBack(given: string | undefined): string {
  return reachModeOf(given) == null ? '' : '?reach=back';
}

function Reaching({ mode, children }: { mode: ReachMode; children: ReactNode }) {
  const [session] = useState(() => {
    const carried = mode === 'back' && held != null;
    held = sessionOf(held, mode, new Date());

    return { carried, start: held };
  });
  const loadedAt = useRef(session.start.loadedAt);
  const [reach, setReachNow] = useState<Reach>(session.start.reach);
  const [band, setBand] = useState<Band | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const now = useRef(reach);
  const answered = useRef<(() => void) | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const layer = useRef<ViewInstance>(null);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [guard, setGuard] = useState<ClearedGuard | null>(null);
  const showing = band != null;
  const [wasShowing, setWasShowing] = useState(showing);
  // The guard comes in the same commit as the band goes, so no frame takes a tap there unguarded (sc-197443).
  if (wasShowing !== showing) {
    setWasShowing(showing);
    setGuard(guardOnClear(wasShowing, showing, bounds));
    if (!showing) setBounds(null);
  }
  const guarding = guard != null && !guard.open;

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

  const setReach = useCallback(
    (next: Reach) => {
      held = { board: session.start.board, reach: next, loadedAt: loadedAt.current };
      setReachNow(next);
    },
    [session],
  );

  useEffect(() => {
    if (!guarding) return undefined;
    const timer = setTimeout(
      () => setGuard((was) => (was == null ? null : { ...was, open: true })),
      CLEARED_GUARD_MS,
    );

    return () => clearTimeout(timer);
  }, [guarding]);

  const onBandBounds = useCallback((x: number, y: number, width: number, height: number) => {
    layer.current?.measureInWindow((layerX, layerY) =>
      setBounds((was) =>
        lastBounds(was, placedIn({ x, y, width, height }, { x: layerX, y: layerY })),
      ),
    );
  }, []);

  const lost = useCallback(() => setBand((was) => unanswered(was, loadedAt.current)), []);

  const reload = useCallback(
    (how: Reload, done: (cameIn: boolean) => void, reach: Reach = now.current) => {
      later(() => {
        const cameIn = answers(now.current);
        // The band's time is always the last load Soirely answered (sc-188919, 20 Dec).
        if (cameIn) {
          loadedAt.current = new Date();
          held = { board: session.start.board, reach: now.current, loadedAt: loadedAt.current };
        }
        const since = loadedAt.current;
        setBand((was) => reloaded(was, cameIn, how, since));
        done(cameIn);
      }, callTakes(reach));
    },
    [later, session],
  );

  // Back from Today, the page loads again with the last list kept on screen: unanswered, the band comes as of that list.
  useEffect(() => {
    if (session.carried) reload('reopened', () => undefined, session.start.reach);
  }, [session, reload]);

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
      onBandBounds,
    }),
    [band, lost, refreshing, reload, onBandBounds],
  );

  const setDevice = (device: boolean) => {
    const next = { ...reach, device };
    setReach(next);
    // Airplane mode on, the page's watch hears the connection fall silent; off, the page loads again by itself.
    if (!device) lost();
    else if (band != null) reload('itself', () => undefined, next);
  };

  const setSoirely = (soirely: boolean) => {
    const next = { ...reach, soirely };
    setReach(next);
    // On the journey through Today, Soirely and its live connection come back together, and the page loads again by itself.
    if (soirely && band != null && recoversByItself(session.start.board))
      reload('itself', () => undefined, next);
  };

  return (
    <ReachContext.Provider value={value}>
      <View ref={layer} style={styles.layer} collapsable={false} pointerEvents="none" />
      {children}
      {guard != null && !guard.open && (
        <GuardedArea
          at={guard.at}
          onHeld={() => setGuard((was) => (was == null ? null : { ...was, held: was.held + 1 }))}
        />
      )}
      <ReachDock
        reach={reach}
        guard={guard == null ? null : guardWords(guard)}
        onDevice={setDevice}
        onSoirely={setSoirely}
      />
    </ReachContext.Provider>
  );
}

/** Today's dock on the journey through it: the same switches, kept for the page Today goes back to. */
export function CarriedReachDock() {
  const { reach: given } = useLocalSearchParams<{ reach?: string }>();
  const [reach, setReachNow] = useState<Reach | null>(() =>
    reachModeOf(given) === 'back' ? (held?.reach ?? null) : null,
  );

  if (reach == null) return null;

  const setReach = (next: Reach) => {
    if (held != null) held = { ...held, reach: next };
    setReachNow(next);
  };

  return (
    <ReachDock
      reach={reach}
      guard={null}
      onDevice={(device) => setReach({ ...reach, device })}
      onSoirely={(soirely) => setReach({ ...reach, soirely })}
    />
  );
}

export function ReachBand() {
  const reach = useReach();

  if (reach?.band == null) return null;

  return (
    <BandBounds>
      <OfflineBand
        stale={{ at: reach.band.at, unanswered: reach.band.unanswered, retry: reach.tryAgain }}
        inFront
      />
    </BandBounds>
  );
}

/** Tells the demo's connection where the band is laid out, wrapped lines included, so the area it leaves can be guarded. */
export function BandBounds({ children }: { children: ReactNode }) {
  const reach = useReach();
  const box = useRef<ViewInstance>(null);
  const onBandBounds = reach?.onBandBounds;

  if (onBandBounds == null) return children;

  return (
    <View ref={box} collapsable={false} onLayout={() => box.current?.measureInWindow(onBandBounds)}>
      {children}
    </View>
  );
}

/** sc-197443: over the band's last area for CLEARED_GUARD_MS after it goes, unseen, a touch that starts here is held to its end and does nothing; it is never passed on. */
function GuardedArea({ at, onHeld }: { at: Bounds; onHeld: () => void }) {
  return (
    <View
      style={[styles.guard, { left: at.x, top: at.y, width: at.width, height: at.height }]}
      onStartShouldSetResponder={() => true}
      onResponderGrant={onHeld}
      onResponderTerminationRequest={() => false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="demo.reach.guard"
    />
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
  guard,
  onDevice,
  onSoirely,
}: {
  reach: Reach;
  guard: string | null;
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
        {guard != null && (
          <Text size={12} weight="semibold" style={styles.title} testID="demo.reach.guarded">
            {guard}
          </Text>
        )}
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
  layer: { position: 'absolute', top: 0, left: 0, width: 0, height: 0 },
  guard: { position: 'absolute', zIndex: 2 },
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
