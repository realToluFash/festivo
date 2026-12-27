import { useIsFocused } from 'expo-router';
import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  type GestureResponderEvent,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EscapeAsBack } from '../../components/EscapeAsBack.tsx';
import { useFocusedFieldInSight } from '../../components/focusedFieldInSight.ts';
import { useKeysUp } from '../../components/keyboardWatch.ts';
import {
  OwnWindowOrigin,
  SETTLED_MS,
  ScreenScroll,
  useBodyScreenScroll,
  useFocusOnAnswer,
} from '../../components/Screen.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import {
  SilentWindowName,
  useFocusBack,
  useUnnamedWindow,
  useWindowTurn,
} from '../../components/Sheet.tsx';
import type { Layer } from '../../components/Summary.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import {
  DOCKED_SHEET_WIDTH,
  LAYER_WIDTH,
  layerSheetFoot,
  sheetDragCloses,
  sheetDragSpeed,
  sheetDragStarts,
  tabletSheetScrim,
} from '../../kit/sheet.ts';
import { TURNS_WITH_THE_APP } from '../../layout/orientations.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { glide } from '../../motion.ts';
import { useOpenSheet } from '../../openSheets.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { useModalOpen } from '../../updateRequired.ts';
import { RecoveryAsk, type RecoveryAskProps } from './RecoveryAsk.tsx';
import { type BarVerb, RecoveryBar } from './RecoveryBar.tsx';
import { LOOK } from './recoveryLook.ts';

/** FocusedScreen's window, focus and scroll in the boards' frame: a bottom sheet on a phone, a centred modal on an upright iPad, a panel at the right on its side. */
export function RecoverySheet({
  open,
  title,
  cancel,
  waits,
  onCancel,
  verb,
  opener,
  ask,
  over,
  toTop,
  children,
}: {
  open: boolean;
  title: string;
  cancel: { label: string; testID: string } | null;
  /** True while a save is out: Cancel, the escape, Back and the drag wait for its answer. */
  waits: boolean;
  onCancel: () => void;
  verb: BarVerb;
  opener: RefObject<ViewInstance | null>;
  ask: RecoveryAskProps | null;
  /** Drawn over the sheet in its own window, since iOS shows one at a time. */
  over: Layer | null;
  toTop: number;
  children: ReactNode;
}) {
  const { kind } = useLayout();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const keysUp = useKeysUp();
  const here = useIsFocused();
  const phone = kind === 'phone';
  const docks = kind === 'tabletLandscape';
  const slides = phone && !reduced;
  const leaves = waits ? () => undefined : onCancel;
  const close = ask != null ? ask.onKeep : over != null ? over.onClose : leaves;
  const covered = ask != null || over != null;

  const [onScreen, setOnScreen] = useState(false);
  const { present, seen, shift } = useMotion(open, onScreen, slides, windowHeight);
  const { shown, gone } = useWindowTurn(useModalOpen(present && here));
  if (!shown && onScreen) setOnScreen(false);
  useOpenSheet(open, onCancel, waits);
  useFocusBack(open, opener);
  const { heading, read, hidden } = useTitleTakesFocus(title, onScreen, covered, reduced);

  const [height, setHeight] = useState(0);
  const drag = useHeaderDrag({ shift, height, held: waits, onClose: onCancel });
  const { origin, body } = useBody(toTop, reduced);
  const foot = layerSheetFoot({ os: Platform.OS, phone, bottomInset: insets.bottom });

  return (
    <Modal
      visible={shown}
      transparent
      animationType="none"
      supportedOrientations={TURNS_WITH_THE_APP}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
      onShow={() => setOnScreen(true)}
      onDismiss={gone}
    >
      {Platform.OS === 'android' && <SilentWindowName />}
      <OwnWindowOrigin arrived={onScreen} originRef={origin}>
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.scrim, { opacity: seen }]}
          pointerEvents="none"
        />
        <KeyboardAvoidingView style={styles.fill} behavior="padding">
          <View
            style={[
              styles.fill,
              phone
                ? [
                    styles.atFoot,
                    {
                      paddingTop: insets.top + tokens.spaceSm,
                      paddingLeft: insets.left,
                      paddingRight: insets.right,
                    },
                  ]
                : docks
                  ? styles.atRight
                  : [styles.centred, tabletSheetScrim({ keysUp, insets })],
            ]}
          >
            <Animated.View
              ref={read}
              style={[
                styles.frame,
                phone
                  ? styles.framePhone
                  : docks
                    ? [
                        styles.frameDocked,
                        {
                          paddingTop: insets.top,
                          paddingRight: insets.right,
                          width: DOCKED_SHEET_WIDTH + insets.right,
                        },
                      ]
                    : styles.frameWide,
                { opacity: slides ? 1 : seen, transform: [{ translateY: shift }] },
              ]}
              onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
              accessibilityViewIsModal
              onAccessibilityEscape={leaves}
              accessibilityElementsHidden={covered}
              importantForAccessibility={covered || hidden ? 'no-hide-descendants' : 'auto'}
              testID="recovery.sheet"
            >
              <View {...(phone ? drag : {})}>
                {phone && (
                  <View style={styles.strip} pointerEvents="none">
                    <View style={styles.grabber} />
                  </View>
                )}
                <RecoveryBar
                  title={title}
                  titleRef={heading}
                  cancel={cancel == null ? null : { ...cancel, waits, onPress: onCancel }}
                  verb={verb}
                />
              </View>
              <ScrollView
                {...body.handlers}
                style={docks ? styles.fill : styles.body}
                contentContainerStyle={[
                  styles.inside,
                  { paddingBottom: phone ? Math.max(foot, tokens.space6xl) : tokens.space3xl },
                ]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <ScreenScroll.Provider value={body.scroll}>{children}</ScreenScroll.Provider>
              </ScrollView>
            </Animated.View>
          </View>
        </KeyboardAvoidingView>
        {over?.layer}
        {ask != null && <RecoveryAsk {...ask} />}
      </OwnWindowOrigin>
      <EscapeAsBack />
    </Modal>
  );
}

/** Keeps the window up until the sheet has left it; the entry waits for the window, as one started before it is lost on an iPad (sc-23267). */
function useMotion(open: boolean, onScreen: boolean, slides: boolean, away: number) {
  const [present, setPresent] = useState(open);
  const [seen] = useState(() => new Animated.Value(0));
  const [shift] = useState(() => new Animated.Value(0));
  const travel = useRef(away);
  if (open && !present) setPresent(true);

  useEffect(() => {
    travel.current = away;
  }, [away]);

  useEffect(() => {
    if (!present) return;
    if (open && !onScreen) {
      seen.setValue(0);
      shift.setValue(slides ? travel.current : 0);
      return;
    }

    const run = Animated.parallel(
      open
        ? [glide(seen, 1, tokens.motionBase), glide(shift, 0, slides ? tokens.motionSlow : 0)]
        : [
            glide(seen, 0, tokens.motionBase),
            glide(shift, slides ? travel.current : 0, tokens.motionBase),
          ],
    );
    run.start();
    if (open) return () => run.stop();
    // Android can lose a native fade's end, so the window goes by the clock (qa3, #39178).
    const left = setTimeout(() => setPresent(false), tokens.motionBase);

    return () => {
      clearTimeout(left);
      run.stop();
    };
  }, [open, onScreen, present, slides, seen, shift]);

  return { present, seen, shift };
}

interface DragNow {
  shift: Animated.Value;
  height: number;
  held: boolean;
  onClose: () => void;
}

/** Driven by the raw touches, as the app's Sheet is: another view can hold the responder and starve it (sc-27948). */
function headerDrag(first: DragNow) {
  let now = first;
  let touch: { x: number; y: number; samples: { y: number; t: number }[] } | null = null;
  let dragging = false;
  const back = () => glide(now.shift, 0, tokens.motionBase).start();
  const end = () => {
    touch = null;
    dragging = false;
  };

  return {
    follow: (next: DragNow) => {
      now = next;
    },
    handlers: {
      onTouchStart: ({ nativeEvent }: GestureResponderEvent) => {
        if (dragging) back();
        end();
        const { pageX, pageY, timestamp, touches } = nativeEvent;
        if (touches.length === 1)
          touch = { x: pageX, y: pageY, samples: [{ y: pageY, t: timestamp }] };
      },
      onTouchMove: ({ nativeEvent }: GestureResponderEvent) => {
        if (touch == null) return;
        const { pageX, pageY, timestamp } = nativeEvent;
        const dy = pageY - touch.y;
        dragging ||= sheetDragStarts({ from: 0, dx: pageX - touch.x, dy });
        if (!dragging) return;
        touch.samples.push({ y: pageY, t: timestamp });
        now.shift.setValue(Math.max(0, dy));
      },
      onTouchEnd: ({ nativeEvent }: GestureResponderEvent) => {
        const from = touch;
        const dragged = dragging;
        end();
        if (from == null || !dragged) return;
        const { pageY, timestamp } = nativeEvent;
        const vy = sheetDragSpeed(from.samples, { y: pageY, t: timestamp });
        const { height, held, onClose } = now;
        back();
        if (sheetDragCloses({ dy: pageY - from.y, vy, height, keysCover: null, held })) onClose();
      },
      onTouchCancel: () => {
        if (dragging) back();
        end();
      },
    },
  };
}

/** The grabber and the bar drag the sheet down, which does what Cancel does: it asks where Cancel asks. */
function useHeaderDrag(now: DragNow) {
  const [drag] = useState(() => headerDrag(now));
  useEffect(() => drag.follow(now));

  return drag.handlers;
}

/** The title takes screen reader focus once the window is up, unless a question already covers the sheet (sc-11032). */
function useTitleTakesFocus(title: string, onScreen: boolean, covered: boolean, reduced: boolean) {
  const heading = useRef<TextHandle>(null);
  const asked = useRef(covered);
  const android = Platform.OS === 'android';
  const hidden = useUnnamedWindow(android, onScreen, title, reduced ? 0 : tokens.motionSlow);

  useEffect(() => {
    asked.current = covered;
  });

  const target = useMemo<RefObject<ScreenReaderTarget | null>>(
    () => ({
      get current() {
        return asked.current ? null : heading.current;
      },
    }),
    [],
  );
  const { shown } = useFocusOnAnswer(
    onScreen && !hidden ? title : undefined,
    target,
    android ? 0 : SETTLED_MS,
  );

  return { heading, read: shown, hidden };
}

function useBody(toTop: number, reduced: boolean) {
  const ref = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const origin = useRef(0);
  const scroll = useBodyScreenScroll(ref, offset, origin);
  const field = useFocusedFieldInSight(ref, offset, origin, scroll.answeringNow);
  const { hold } = field;
  const wentTo = useRef(toTop);
  const [handlers] = useState(() => ({
    ref,
    scrollEventThrottle: 16,
    onLayout: () => {
      field.resized();
      scroll.resized.forEach((follow) => follow());
    },
    onScroll: (event: { nativeEvent: { contentOffset: { y: number } } }) => {
      offset.current = event.nativeEvent.contentOffset.y;
      field.scrolled();
      scroll.scrolled.forEach((landed) => landed(offset.current));
    },
    onTouchStart: () => field.touched(true),
    onTouchEnd: () => field.touched(false),
    onTouchCancel: () => field.touched(false),
    onScrollBeginDrag: () => field.dragged(true),
    onScrollEndDrag: () => field.dragged(false),
    onMomentumScrollBegin: () => field.glided(true),
    onMomentumScrollEnd: () => field.glided(false),
  }));

  useEffect(() => {
    if (toTop === wentTo.current) return;
    wentTo.current = toTop;
    hold();
    ref.current?.scrollTo({ y: 0, animated: !reduced });
  }, [toTop, reduced, hold]);

  return { origin, body: { handlers, scroll } };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { backgroundColor: tokens.scrimSheet },
  atFoot: { justifyContent: 'flex-end' },
  atRight: { alignItems: 'flex-end' },
  centred: { alignItems: 'center', justifyContent: 'center' },
  frame: { flexShrink: 1, overflow: 'hidden', backgroundColor: tokens.colorInset },
  framePhone: {
    borderTopLeftRadius: LOOK.radiusPhone,
    borderTopRightRadius: LOOK.radiusPhone,
  },
  frameWide: { width: '100%', maxWidth: LAYER_WIDTH, borderRadius: LOOK.radiusWide },
  frameDocked: { flex: 1 },
  strip: { height: 14, alignItems: 'center', justifyContent: 'flex-end' },
  grabber: {
    width: 36,
    height: 5,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorControlBorder,
  },
  body: { flexGrow: 0, flexShrink: 1 },
  inside: {
    gap: tokens.spaceXl,
    paddingTop: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXxl,
  },
});
