import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Keyboard,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EscapeAsBack } from '../../components/EscapeAsBack.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { useModalOpen } from '../../updateRequired.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { type Areas, AssistantBody, FOCUS_AFTER_MS } from './AssistantParts.tsx';
import { type Assistant, useAssistantOpener } from './AssistantState.tsx';
import { useDraftMessage } from './DraftState.tsx';
import { AA, PANEL_WIDTH } from './assistantModel.ts';

const DRAG_CLOSES = 120;
const FLICK_CLOSES = 1;
/** How much of the window the sheet takes while the keys are down: nearly all of a phone, most of an upright tablet. */
const SHEET_SHARE = { phone: 0.9, portrait: 0.72 } as const;
/** Over New message (sc-3994), the sheet stops at half height, so New message's head and its To stay in sight above the draft. */
const OVER_COMPOSER = 0.5;

/** The keys' height while they are up, so the input and Ask sit directly above them in the sheet and in the panel. */
function useKeysHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const up = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const down = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const shown = Keyboard.addListener(up, (event) => setHeight(event.endCoordinates.height));
    const gone = Keyboard.addListener(down, () => setHeight(0));

    return () => {
      shown.remove();
      gone.remove();
    };
  }, []);

  return height;
}

function useFocusOnOpen(open: boolean) {
  const title = useRef<TextHandle>(null);
  const lineWaiting = useDraftMessage()?.lineWaiting === true;
  const lineHolds = useEffectEvent(() => lineWaiting);

  useEffect(() => {
    if (!open || lineHolds()) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(title.current), FOCUS_AFTER_MS);
    return () => clearTimeout(later);
  }, [open]);

  return title;
}

function useFocusOpener(): () => void {
  const opener = useAssistantOpener();
  return () => setTimeout(() => moveScreenReaderFocus(opener?.current ?? null), FOCUS_AFTER_MS);
}

export function AssistantSheet({
  assistant,
  layout,
  eventName,
  area,
  areas,
}: {
  assistant: Assistant;
  layout: 'phone' | 'portrait';
  eventName: string;
  area: AreaKey;
  areas: Areas;
}) {
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const keys = useKeysHeight();
  const [shift] = useState(() => new Animated.Value(windowHeight));
  const [fade] = useState(() => new Animated.Value(0));
  const title = useFocusOnOpen(assistant.open);
  const focusOpener = useFocusOpener();
  const { open, setOpen } = assistant;
  const shown = useModalOpen(open);
  const overComposer = useDraftMessage()?.overComposer === true;

  useEffect(() => {
    if (!open) return;
    shift.setValue(reduced ? 0 : windowHeight);
    fade.setValue(0);
    Animated.parallel([
      Animated.timing(shift, {
        toValue: 0,
        duration: tokens.motionSlow,
        useNativeDriver: true,
      }),
      Animated.timing(fade, { toValue: 1, duration: tokens.motionBase, useNativeDriver: true }),
    ]).start();
  }, [open, reduced, shift, fade, windowHeight]);

  const close = (then?: () => void) => {
    Keyboard.dismiss();
    const leave = reduced
      ? Animated.timing(fade, { toValue: 0, duration: tokens.motionBase, useNativeDriver: true })
      : Animated.parallel([
          Animated.timing(shift, {
            toValue: windowHeight,
            duration: tokens.motionBase,
            useNativeDriver: true,
          }),
          Animated.timing(fade, { toValue: 0, duration: tokens.motionBase, useNativeDriver: true }),
        ]);
    leave.start(() => {
      setOpen(false);
      if (then == null) focusOpener();
      else then();
    });
  };

  const drag = PanResponder.create({
    onMoveShouldSetPanResponder: (_, move) => move.dy > 6 && Math.abs(move.dy) > Math.abs(move.dx),
    onPanResponderMove: (_, move) => shift.setValue(Math.max(0, move.dy)),
    onPanResponderRelease: (_, move) => {
      if (move.dy > DRAG_CLOSES || move.vy > FLICK_CLOSES) close();
      else Animated.spring(shift, { toValue: 0, useNativeDriver: true }).start();
    },
  });

  const room = windowHeight - keys - insets.top - tokens.spaceSm;
  const height = Math.min(
    windowHeight * (overComposer ? OVER_COMPOSER : SHEET_SHARE[layout]),
    room,
  );

  return (
    <Modal
      visible={shown}
      transparent
      animationType="none"
      supportedOrientations={['portrait', 'landscape']}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => close()}
    >
      <EscapeAsBack />
      <View style={styles.fill}>
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.scrim, { opacity: fade }]}
          pointerEvents="none"
        />
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => close()}
          accessibilityRole="button"
          accessibilityLabel={AA.scrim}
          testID="assistant.scrim"
        />
        <Animated.View
          style={[
            styles.sheet,
            {
              height,
              marginBottom: keys,
              paddingBottom: keys > 0 ? 0 : insets.bottom,
              opacity: reduced ? fade : 1,
              transform: [{ translateY: shift }],
            },
          ]}
          accessibilityViewIsModal
          onAccessibilityEscape={() => close()}
          testID="assistant.sheet"
        >
          <AssistantBody
            assistant={assistant}
            eventName={eventName}
            area={area}
            areas={{
              shown: areas.shown,
              onArea: (chosen) => close(() => areas.onArea(chosen)),
              onDates: () => close(() => areas.onDates()),
            }}
            onClose={() => close()}
            title={title}
            halfSheet={overComposer}
            grabber={
              <View style={styles.grip} {...drag.panHandlers}>
                <View style={styles.grabber} />
              </View>
            }
          />
        </Animated.View>
      </View>
    </Modal>
  );
}

export function AssistantPanel({
  assistant,
  eventName,
  area,
  areas,
}: {
  assistant: Assistant;
  eventName: string;
  area: AreaKey;
  areas: Areas;
}) {
  const insets = useSafeAreaInsets();
  const keys = useKeysHeight();
  const title = useFocusOnOpen(assistant.open);
  const focusOpener = useFocusOpener();
  const { open, setOpen } = assistant;

  useEffect(() => {
    if (!open) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen(false);
      focusOpener();
      return true;
    });
    return () => back.remove();
  }, [open, setOpen, focusOpener]);

  if (!open) return null;

  return (
    <View
      style={[
        styles.panel,
        { paddingTop: tokens.spaceXl, paddingBottom: Math.max(keys, insets.bottom) },
      ]}
      testID="assistant.panel"
    >
      <AssistantBody
        assistant={assistant}
        eventName={eventName}
        area={area}
        areas={{
          ...areas,
          onDates: () => {
            Keyboard.dismiss();
            setOpen(false);
            areas.onDates();
          },
        }}
        onClose={() => {
          Keyboard.dismiss();
          setOpen(false);
          focusOpener();
        }}
        title={title}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  scrim: { backgroundColor: tokens.scrimSheet },
  sheet: {
    borderTopLeftRadius: tokens.radiusSheet,
    borderTopRightRadius: tokens.radiusSheet,
    backgroundColor: tokens.colorCard,
    overflow: 'hidden',
    ...tokens.elevationNative.raised.ios,
    elevation: tokens.elevationNative.raised.android.elevation,
  },
  grip: { alignItems: 'center', paddingTop: tokens.spaceSm, paddingBottom: tokens.spaceMd },
  grabber: {
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: tokens.colorControlBorder,
  },
  panel: {
    width: PANEL_WIDTH,
    borderLeftWidth: 1,
    borderLeftColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
});
