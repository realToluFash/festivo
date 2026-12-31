import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Easing,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  type TextInstance,
  useWindowDimensions,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LOOK } from '../look/look.ts';
import { useReducedMotion } from './motion.ts';

/** What a screen reader goes back to once the sheet has closed. */
export type Opener = RefObject<ViewInstance | TextInstance | null>;

interface Shown {
  open: boolean;
  opener: Opener | undefined;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}

type Put = (id: string, shown: Shown | null) => void;

const Host = createContext<Put>(() => undefined);

/** One layer over the whole app for every sheet. A Modal each would drop the second when one sheet opens as another closes, on iOS. */
export function SheetHost({ children }: { children: ReactNode }) {
  const [sheets, setSheets] = useState<Readonly<Record<string, Shown>>>({});
  const put = useCallback<Put>(
    (id, shown) =>
      setSheets((held) => {
        if (shown != null) return shown.open || held[id] != null ? { ...held, [id]: shown } : held;
        if (held[id] == null) return held;
        const { [id]: _gone, ...rest } = held;

        return rest;
      }),
    [],
  );
  const over = Object.values(sheets).some(({ open }) => open);

  return (
    <Host.Provider value={put}>
      <View
        style={styles.fill}
        importantForAccessibility={over ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={over}
        aria-hidden={over}
      >
        {children}
      </View>
      {Object.entries(sheets).map(([id, shown]) => (
        <Panel key={id} {...shown} onGone={() => put(id, null)} />
      ))}
    </Host.Provider>
  );
}

export function Sheet({
  open,
  opener,
  onClose,
  scrimLabel,
  children,
}: {
  open: boolean;
  opener?: Opener;
  onClose: () => void;
  scrimLabel: string;
  children: ReactNode;
}) {
  const put = useContext(Host);
  const id = useId();

  useEffect(() => {
    put(id, { open, opener, closeLabel: scrimLabel, onClose, children });
  }, [put, id, open, opener, scrimLabel, onClose, children]);
  useEffect(() => () => put(id, null), [put, id]);

  return null;
}

const FAR = 90;
const FAST = 0.8;

function Panel({
  open,
  opener,
  closeLabel,
  onClose,
  onGone,
  children,
}: Shown & { onGone: () => void }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [up] = useState(() => new Animated.Value(0));
  const [drag] = useState(() => new Animated.Value(0));
  const panel = useRef<ViewInstance>(null);
  const latest = useRef({ onClose, onGone });

  useEffect(() => {
    latest.current = { onClose, onGone };
  });
  useEffect(() => {
    const run = Animated.timing(up, {
      toValue: open ? 1 : 0,
      duration: reduced ? 0 : open ? 280 : 200,
      easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.quad),
      useNativeDriver: Platform.OS !== 'web',
    });
    run.start(({ finished }) => {
      if (!finished) return;
      const to = open ? panel.current : opener?.current;
      if (to != null && Platform.OS !== 'web')
        AccessibilityInfo.sendAccessibilityEvent(to, 'focus');
      if (!open) latest.current.onGone();
    });

    return () => run.stop();
  }, [open, opener, reduced, up]);
  useEffect(() => {
    if (!open || Platform.OS === 'web') return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current.onClose();

      return true;
    });

    return () => back.remove();
  }, [open]);
  useEffect(() => {
    if (!open || Platform.OS !== 'web') return undefined;
    const pressed = (event: KeyboardEvent) => {
      if (event.key === 'Escape') latest.current.onClose();
    };
    document.addEventListener('keydown', pressed);

    return () => document.removeEventListener('keydown', pressed);
  }, [open]);
  const pull = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, { dx, dy }) => dy > 6 && dy > Math.abs(dx),
        onPanResponderMove: (_event, { dy }) => drag.setValue(Math.max(0, dy)),
        onPanResponderRelease: (_event, { dy, vy }) => {
          if (dy > FAR || vy > FAST) onClose();
          else Animated.spring(drag, { toValue: 0, useNativeDriver: false }).start();
        },
        onPanResponderTerminate: () => drag.setValue(0),
      }),
    [drag, onClose],
  );

  return (
    <View
      style={styles.layer}
      pointerEvents={open ? 'auto' : 'none'}
      accessibilityViewIsModal={open}
      onAccessibilityEscape={onClose}
    >
      <Animated.View style={[styles.scrim, { opacity: up }]}>
        <Pressable
          style={styles.fill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          testID="guest.scrim"
        />
      </Animated.View>
      <Animated.View
        style={[
          styles.hold,
          {
            transform: [
              { translateY: up.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) },
            ],
          },
        ]}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[
            styles.panel,
            { maxHeight: height - insets.top - 20, transform: [{ translateY: drag }] },
          ]}
        >
          <View ref={panel} role="dialog" aria-modal accessible={false} style={styles.shrinks}>
            <View style={styles.grip} {...pull.panHandlers}>
              <View style={styles.gripBar} />
            </View>
            <ScrollView
              bounces={false}
              contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 12) }}
              keyboardShouldPersistTaps="handled"
            >
              {children}
            </ScrollView>
          </View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const edges = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrinks: { flexShrink: 1 },
  layer: edges,
  scrim: { ...edges, backgroundColor: 'rgba(13,13,18,0.42)' },
  hold: { ...edges, justifyContent: 'flex-end', alignItems: 'center' },
  panel: {
    width: '100%',
    maxWidth: 560,
    overflow: 'hidden',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    backgroundColor: LOOK.card,
  },
  grip: { ...edges, bottom: undefined, zIndex: 1, height: 28, alignItems: 'center', paddingTop: 9 },
  gripBar: { width: 38, height: 5, borderRadius: 3, backgroundColor: LOOK.control },
});
