import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { PANEL_WIDTH } from '../../kit/assistantTalk.ts';
import type { EventPlace } from '../../kit/eventNav.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { useOpenSheet } from '../../openSheets.ts';
import { useModalOpen } from '../../updateRequired.ts';
import { EscapeAsBack } from '../EscapeAsBack.tsx';
import { putKeysAway } from '../keyboardWatch.ts';
import type { TextHandle } from '../Text.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { AssistantBody } from './AssistantParts.tsx';
import {
  type EventAssistantShared,
  FOCUS_AFTER_MS,
  backToOpener,
  useAssistantOpener,
  useEventAssistant,
} from './EventAssistant.tsx';

const DRAG_CLOSES = 120;
const FLICK_CLOSES = 1;
/** How much of the window the sheet takes: nearly all of a phone, most of an upright tablet. */
const SHEET_SHARE = { phone: 0.9, tabletPortrait: 0.72 } as const;
/** Over New message (sc-3994), the sheet stops at half height, so the person's words and the draft both show. */
const OVER_COMPOSER = 0.5;

/** The keys' height while they are up, so the input and Ask sit directly above them. */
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

/** Opening moves the screen reader to the header's Assistant; the keys do not rise, so the AI line is read. */
function useFocusOnOpen(open: boolean) {
  const title = useRef<TextHandle>(null);

  useEffect(() => {
    if (!open) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(title.current), FOCUS_AFTER_MS);

    return () => clearTimeout(later);
  }, [open]);

  return title;
}

/** Closing gives the screen reader back to the Assistant button. */
function useBackToButton(): () => void {
  const opener = useAssistantOpener();

  return () => backToOpener(opener);
}

/** On a phone and a tablet upright: a bottom sheet with a grabber over the dimmed area. */
export function AssistantSheet() {
  const assistant = useEventAssistant();
  const shows = assistant != null && assistant.form === 'sheet';

  return shows ? <Sheet assistant={assistant} /> : null;
}

function Sheet({ assistant }: { assistant: EventAssistantShared }) {
  const { t } = useTranslation();
  const { height: windowHeight } = useWindowDimensions();
  const { kind } = useLayout();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const keys = useKeysHeight();
  const [shift] = useState(() => new Animated.Value(windowHeight));
  const [fade] = useState(() => new Animated.Value(0));
  const { open, setOpen } = assistant;
  const title = useFocusOnOpen(open);
  const backToButton = useBackToButton();
  const shown = useModalOpen(open);
  useOpenSheet(open, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    shift.setValue(reduced ? 0 : windowHeight);
    fade.setValue(0);
    Animated.parallel([
      Animated.timing(shift, { toValue: 0, duration: tokens.motionSlow, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: tokens.motionBase, useNativeDriver: true }),
    ]).start();
  }, [open, reduced, shift, fade, windowHeight]);

  const close = (then?: () => void) => {
    putKeysAway();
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
      if (then == null) backToButton();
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
    windowHeight *
      (assistant.drafts?.composing === true
        ? OVER_COMPOSER
        : SHEET_SHARE[kind === 'phone' ? 'phone' : 'tabletPortrait']),
    room,
  );
  const onArea = (area: EventPlace) => close(() => assistant.onArea(area));
  const onDates = () => close(assistant.onDates);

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
          accessibilityLabel={t('assistant.close')}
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
            assistant={{ ...assistant, onArea, onDates }}
            onClose={() => close()}
            title={title}
            keysUp={keys > 0}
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

/** On a tablet on its side: 372 pt beside the area, which keeps the width left and stays reachable. */
export function AssistantBeside() {
  const assistant = useEventAssistant();
  const shows = assistant != null && assistant.form === 'panel' && assistant.open;

  return shows ? <Panel assistant={assistant} /> : null;
}

function Panel({ assistant }: { assistant: EventAssistantShared }) {
  const insets = useSafeAreaInsets();
  const keys = useKeysHeight();
  const title = useFocusOnOpen(true);
  const backToButton = useBackToButton();
  const { setOpen } = assistant;

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen(false);
      backToButton();
      return true;
    });

    return () => back.remove();
  }, [setOpen, backToButton]);

  return (
    <View
      style={[
        styles.panel,
        { paddingTop: tokens.spaceXl, paddingBottom: Math.max(keys, insets.bottom) },
      ]}
      testID="assistant.panel"
    >
      <AssistantBody
        assistant={{
          ...assistant,
          onDates: () => {
            putKeysAway();
            assistant.onDates();
          },
        }}
        onClose={() => {
          putKeysAway();
          setOpen(false);
          backToButton();
        }}
        title={title}
        keysUp={keys > 0}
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
