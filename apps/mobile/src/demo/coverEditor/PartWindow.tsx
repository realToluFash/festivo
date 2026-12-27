import { useIsFocused } from 'expo-router';
import {
  type ReactNode,
  type Ref,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  type ScrollViewInstance,
  type ScrollViewProps,
  StyleSheet,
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
import { useShellLayout } from '../../components/settingsShell.ts';
import {
  SilentWindowName,
  WINDOW_ARRIVES_MS,
  useFocusBack,
  useUnnamedWindow,
  useWindowTurn,
} from '../../components/Sheet.tsx';
import { AskLayer, type AskProps, type Layer } from '../../components/Summary.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { tabletSheetScrim } from '../../kit/sheet.ts';
import { TURNS_WITH_THE_APP } from '../../layout/orientations.ts';
import { useOpenSheet } from '../../openSheets.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { useModalOpen } from '../../updateRequired.ts';
import { LOOK } from './CoverEditorKit.tsx';

export type PartBody = ScrollViewProps & { ref: Ref<ScrollViewInstance> };

const ANDROID = Platform.OS === 'android';
const ACROSS = 540;

/** The app's FocusedScreen on the boards' page, for a bar of its own: that one draws its verb as plain words. Its window, focus, keys, Back and way to the top are the same. */
export function PartWindow({
  open,
  title,
  opener,
  waits,
  onCancel,
  heading,
  bar,
  ask,
  over,
  toTop,
  children,
  testID,
}: {
  open: boolean;
  title: string;
  opener: RefObject<ViewInstance | null>;
  /** True while a save is out: the escape and Back wait for its answer. */
  waits: boolean;
  onCancel: () => void;
  /** The bar's title, which takes screen reader focus as the page arrives. */
  heading: RefObject<TextHandle | null>;
  bar: ReactNode;
  ask: AskProps | null;
  over: Layer | null;
  toTop: number;
  children: (body: PartBody) => ReactNode;
  testID: string;
}) {
  const phone = useShellLayout() === 'phone';
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const keysUp = useKeysUp();
  const [onScreen, setOnScreen] = useState(false);
  const { shown, arrived, gone } = usePlaceInTurn(open, phone);
  if (!open && onScreen) setOnScreen(false);
  const leaves = waits ? () => undefined : onCancel;
  const close = ask != null ? ask.onKeep : over != null ? over.onClose : leaves;
  const covered = ask != null || over != null;
  const { read, hidden } = useTitleTakesFocus({ title, heading, onScreen, covered, reduced });
  const { origin, body, scroll } = useBody(toTop, reduced);
  useOpenSheet(open, close);
  useFocusBack(open, opener);

  return (
    <Modal
      visible={shown}
      transparent
      animationType={reduced ? 'none' : phone ? 'slide' : 'fade'}
      supportedOrientations={TURNS_WITH_THE_APP}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
      onShow={() => setOnScreen(true)}
      onDismiss={gone}
    >
      {ANDROID && <SilentWindowName />}
      <OwnWindowOrigin arrived={arrived} originRef={origin}>
        <KeyboardAvoidingView
          style={[styles.fill, phone ? styles.page : styles.dimmed]}
          behavior="padding"
        >
          <View
            style={[styles.fill, !phone && [styles.centred, tabletSheetScrim({ keysUp, insets })]]}
          >
            <View
              ref={read}
              style={
                phone ? [styles.fill, { paddingTop: insets.top }] : [styles.sheet, styles.page]
              }
              accessibilityViewIsModal
              onAccessibilityEscape={leaves}
              accessibilityElementsHidden={covered}
              importantForAccessibility={covered || hidden ? 'no-hide-descendants' : 'auto'}
              testID={testID}
            >
              {bar}
              <View
                style={[
                  phone ? styles.fill : styles.shrink,
                  { paddingBottom: phone && !keysUp ? insets.bottom : 0 },
                ]}
              >
                <ScreenScroll.Provider value={scroll}>{children(body)}</ScreenScroll.Provider>
              </View>
            </View>
            {covered && (
              <View style={[StyleSheet.absoluteFill, styles.over]} pointerEvents="box-none">
                {over?.layer}
                {ask != null && <AskLayer {...ask} />}
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </OwnWindowOrigin>
      <EscapeAsBack />
    </Modal>
  );
}

/** A window taken down with its page is still going for a moment, and iOS loses one put up meanwhile. */
const going = { until: 0 };
const GOING_MS = SETTLED_MS * 2;

/** Up while its page is the one showing, once no other window is going; Android slides a phone's in under its own clock. */
function usePlaceInTurn(open: boolean, phone: boolean) {
  const here = useIsFocused();
  const [clear, setClear] = useState(false);
  const { shown, gone } = useWindowTurn(useModalOpen(open && here && clear));
  const [arrived, setArrived] = useState(false);
  if (!shown && arrived) setArrived(false);
  const showing = useRef(false);

  useEffect(() => {
    const wait = setTimeout(() => setClear(true), Math.max(0, going.until - Date.now()));

    return () => clearTimeout(wait);
  }, []);
  useEffect(() => {
    if (!shown) return undefined;
    const settled = setTimeout(() => setArrived(true), ANDROID && phone ? SETTLED_MS : 0);

    return () => clearTimeout(settled);
  }, [shown, phone]);
  useLayoutEffect(() => {
    showing.current = shown;
  }, [shown]);
  useLayoutEffect(
    () => () => {
      if (showing.current) going.until = Date.now() + GOING_MS;
    },
    [],
  );

  return { shown, arrived, gone };
}

/** The title takes screen reader focus once the window is up, unless something already covers the page (sc-11032). */
function useTitleTakesFocus({
  title,
  heading,
  onScreen,
  covered,
  reduced,
}: {
  title: string;
  heading: RefObject<TextHandle | null>;
  onScreen: boolean;
  covered: boolean;
  reduced: boolean;
}) {
  const asked = useRef(covered);
  const hidden = useUnnamedWindow(ANDROID, onScreen, title, reduced ? 0 : WINDOW_ARRIVES_MS);

  useEffect(() => {
    asked.current = covered;
  });

  const target = useMemo<RefObject<ScreenReaderTarget | null>>(
    () => ({
      get current() {
        return asked.current ? null : heading.current;
      },
    }),
    [heading],
  );
  const { shown: read } = useFocusOnAnswer(
    onScreen && !hidden ? title : undefined,
    target,
    ANDROID ? 0 : SETTLED_MS,
  );

  return { read, hidden };
}

function useBody(toTop: number, reduced: boolean) {
  const ref = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const origin = useRef(0);
  const scroll = useBodyScreenScroll(ref, offset, origin);
  const field = useFocusedFieldInSight(ref, offset, origin, scroll.answeringNow);
  const { hold } = field;
  const went = useRef(toTop);
  const [body] = useState<PartBody>(() => ({
    ref,
    scrollEventThrottle: 16,
    onLayout: () => {
      field.resized();
      scroll.resized.forEach((follow) => follow());
    },
    onScroll: (event) => {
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
    if (toTop === went.current) return;
    went.current = toTop;
    hold();
    ref.current?.scrollTo({ y: 0, animated: !reduced });
  }, [toTop, reduced, hold]);

  return { origin, body, scroll };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1, minHeight: 0 },
  page: { backgroundColor: LOOK.page },
  dimmed: { backgroundColor: tokens.scrimDialog },
  centred: { alignItems: 'center', justifyContent: 'center' },
  sheet: {
    width: '100%',
    maxWidth: ACROSS,
    maxHeight: '100%',
    overflow: 'hidden',
    borderRadius: LOOK.radiusLayer,
    boxShadow: LOOK.layer,
  },
  // Android hands a tap to the highest elevation, so whatever covers the page is raised above it.
  over: { elevation: 1 },
});
