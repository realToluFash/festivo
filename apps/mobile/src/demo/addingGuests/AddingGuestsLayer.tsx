import {
  type ReactNode,
  type RefObject,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  PanResponder,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFocusedFieldInSight } from '../../components/focusedFieldInSight.ts';
import { useKeysUp } from '../../components/keyboardWatch.ts';
import {
  SETTLED_MS,
  ScreenScroll,
  useBodyScreenScroll,
  useWindowOrigin,
} from '../../components/Screen.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { glide } from '../../motion.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import { PillWords } from './AddingGuestsParts.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

const ABOVE_ROW = 8;
const DISMISS_PULL = 90;
const GUTTER = 20;
const SHEET_GUTTER = 24;

const SHEET = {
  review: { landscape: 600, portrait: 600, tallest: 1000 },
  form: { landscape: 920, portrait: 600, tallest: 1070 },
  picker: { landscape: 540, portrait: 540, tallest: 743 },
} as const;
export type SheetSize = keyof typeof SHEET;

export interface BodyHandle {
  toRow: (y: number, animated: boolean) => void;
}

function useGutter(): { paddingHorizontal: number } {
  return { paddingHorizontal: useShellLayout() === 'phone' ? GUTTER : SHEET_GUTTER };
}

/** To the title as a layer arrives, and back to it as what covered it goes. */
export function useArrival(covered: boolean): RefObject<TextHandle | null> {
  const title = useRef<TextHandle>(null);

  useEffect(() => {
    if (covered) return undefined;
    const move = setTimeout(() => moveScreenReaderFocus(title.current), SETTLED_MS);

    return () => clearTimeout(move);
  }, [covered]);

  return title;
}

function useRise(from: number): Animated.Value {
  const reduced = useReducedMotion();
  const [rise] = useState(() => new Animated.Value(reduced ? 0 : from));

  useEffect(() => {
    const run = glide(rise, 0, tokens.motionBase);
    run.start();

    return () => run.stop();
  }, [rise]);

  return rise;
}

export function hiddenBehind(covered: boolean) {
  return {
    accessibilityElementsHidden: covered,
    importantForAccessibility: covered ? 'no-hide-descendants' : 'auto',
  } as const;
}

interface BarProps {
  title: string;
  titleRef: RefObject<TextHandle | null>;
  onCancel: () => void;
  end?: ReactNode;
  ruled?: boolean;
  /** Inside a small sheet, whose sides are a phone's in every layout. */
  small?: boolean;
  testID: string;
}

/** Both ends take the wider one's width, measured again when the text size changes, except where the title has a line of its own. */
export function Bar(props: BarProps) {
  return <BarAtSize key={useTextScale()} {...props} />;
}

function BarAtSize({
  title,
  titleRef,
  onCancel,
  end,
  ruled = false,
  small = false,
  testID,
}: BarProps) {
  const gutter = useGutter();
  const inSheet = useShellLayout() !== 'phone' && !small;
  const { t } = useSpeech();
  const stacked = useStacked();
  const [side, setSide] = useState(0);
  const even = side > 0 && !stacked && [styles.sideEven, { minWidth: side }];
  const wider = (width: number) => setSide((was) => Math.max(was, Math.ceil(width)));
  const heading = (
    <PillWords
      ref={titleRef}
      size={17}
      weight="bold"
      accessible
      accessibilityRole="header"
      accessibilityLabel={title}
      style={styles.title}
    >
      {title}
    </PillWords>
  );

  return (
    <View
      style={[
        small ? styles.barSmall : gutter,
        stacked && inSheet && styles.barStacked,
        ruled && styles.barRuled,
      ]}
    >
      <View style={styles.barRow}>
        <View style={[styles.side, even]}>
          <Pressable
            onPress={onCancel}
            onLayout={(event) => wider(event.nativeEvent.layout.width)}
            style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('guestList.cancel')}
            testID={`${testID}.cancel`}
          >
            <PillWords size={17} ink={tokens.colorAccent}>
              {t('guestList.cancel')}
            </PillWords>
          </Pressable>
        </View>
        {!stacked && heading}
        <View style={[styles.side, styles.sideEnd, even]}>
          <View onLayout={(event) => wider(event.nativeEvent.layout.width)}>{end}</View>
        </View>
      </View>
      {stacked && heading}
    </View>
  );
}

const TURNED_MS = 600;

/** Each way up goes back to where it was left, unless the body was touched since: two columns are shorter than one, and the turn cuts the place to fit. */
function usePlaceByLayout(
  scroll: RefObject<ScrollViewInstance | null>,
  offset: RefObject<number>,
): { laidOut: () => void; touched: () => void } {
  const layout = useShellLayout();
  const left = useRef(new Map<string, number>());
  const back = useRef<number | null>(null);

  useLayoutEffect(() => {
    const places = left.current;
    const now = () => offset.current;
    back.current = places.get(layout) ?? null;
    const landed = setTimeout(() => {
      back.current = null;
    }, TURNED_MS);

    return () => {
      clearTimeout(landed);
      places.set(layout, now());
    };
  }, [layout, offset]);

  return {
    laidOut: () => {
      if (back.current == null || Keyboard.isVisible()) return;
      scroll.current?.scrollTo({ y: back.current, animated: false });
    },
    touched: () => {
      back.current = null;
      left.current.clear();
    },
  };
}

/** A body that keeps the field being typed in above the keys, as the app's own forms do. */
export function LayerBody({
  handle,
  foot,
  onTouched,
  children,
  testID,
}: {
  handle?: RefObject<BodyHandle | null>;
  foot: number;
  onTouched?: () => void;
  children: ReactNode;
  testID?: string;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const windowOrigin = useWindowOrigin();
  const gutter = useGutter();
  const origin = useRef(windowOrigin);
  const screenScroll = useBodyScreenScroll(scroll, offset, origin);
  const sight = useFocusedFieldInSight(scroll, offset, origin, screenScroll.answeringNow);
  const { hold } = sight;
  const place = usePlaceByLayout(scroll, offset);

  useEffect(() => {
    origin.current = windowOrigin;
  }, [windowOrigin]);

  useImperativeHandle(
    handle,
    () => ({
      toRow: (y, animated) => {
        hold();
        scroll.current?.scrollTo({ y: Math.max(0, y - ABOVE_ROW), animated });
      },
    }),
    [hold],
  );

  return (
    <ScrollView
      ref={scroll}
      style={styles.fill}
      contentContainerStyle={[styles.body, gutter, { paddingBottom: foot }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      onContentSizeChange={place.laidOut}
      onLayout={() => {
        place.laidOut();
        sight.resized();
        screenScroll.resized.forEach((follow) => follow());
      }}
      onScroll={(event) => {
        offset.current = event.nativeEvent.contentOffset.y;
        sight.scrolled();
        screenScroll.scrolled.forEach((landed) => landed(offset.current));
      }}
      onTouchStart={() => {
        onTouched?.();
        place.touched();
        sight.touched(true);
      }}
      onTouchEnd={() => sight.touched(false)}
      onTouchCancel={() => sight.touched(false)}
      onScrollBeginDrag={() => sight.dragged(true)}
      onScrollEndDrag={() => sight.dragged(false)}
      onMomentumScrollBegin={() => sight.glided(true)}
      onMomentumScrollEnd={() => sight.glided(false)}
      testID={testID}
    >
      <ScreenScroll.Provider value={screenScroll}>{children}</ScreenScroll.Provider>
    </ScrollView>
  );
}

/** What stays under the body and rises with the keys, which leave no room for the body's end to fade over a field's own error. */
export function Foot({ children }: { children: ReactNode }) {
  const phone = useShellLayout() === 'phone';
  const insets = useSafeAreaInsets();
  const keysUp = useKeysUp();
  const gutter = useGutter();
  const under = keysUp
    ? tokens.spaceLg
    : phone
      ? Math.max(insets.bottom - tokens.spaceXs, tokens.spaceXl)
      : tokens.spaceXxl;

  return (
    <View style={[styles.foot, gutter, { paddingBottom: under }]}>
      {!keysUp && <View style={styles.fade} pointerEvents="none" />}
      {children}
    </View>
  );
}

export function Layer({
  size,
  covered,
  away = false,
  arrives,
  onEscape,
  children,
  testID,
}: {
  size: SheetSize;
  covered: boolean;
  /** Out of sight behind another, still laid out: what is typed and the place in the page stay. */
  away?: boolean;
  /** Opened by a press, and not what the link opened. */
  arrives: boolean;
  onEscape: () => void;
  children: ReactNode;
  testID: string;
}) {
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const keysUp = useKeysUp();
  const { landscape, portrait, tallest } = SHEET[size];
  const room = height - 2 * EDGE;
  const rise = useRise(!arrives ? 0 : phone ? height : tokens.motionRise);
  const sheet: ViewStyle = {
    width: layout === 'landscape' ? landscape : portrait,
    height: Math.min(tallest, room),
  };

  return (
    <View
      style={[StyleSheet.absoluteFill, !phone && styles.scrim, away && styles.away]}
      pointerEvents={away ? 'none' : 'auto'}
      {...hiddenBehind(covered || away)}
    >
      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        <View
          style={[
            styles.fill,
            !phone && [styles.centred, { paddingTop: keysUp ? insets.top + tokens.spaceSm : 0 }],
          ]}
        >
          <Animated.View
            style={[
              styles.page,
              phone ? [styles.fill, { paddingTop: insets.top }] : [styles.sheet, sheet],
              { transform: [{ translateY: rise }] },
            ]}
            accessibilityViewIsModal={!away}
            onAccessibilityEscape={onEscape}
            testID={testID}
          >
            {children}
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const EDGE = 37;

export function SmallSheet({
  title,
  onClose,
  children,
  testID,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  testID: string;
}) {
  const phone = useShellLayout() === 'phone';
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const titleRef = useArrival(false);
  const rise = useRise(phone ? height / 2 : tokens.motionRise);
  const pull = usePullToClose(rise, onClose);

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.scrim, phone ? styles.docked : styles.centred]}
      testID={testID}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessible={false}
        testID={`${testID}.outside`}
      />
      <Animated.View
        style={[
          styles.page,
          phone
            ? [styles.small, { maxHeight: height - insets.top - EDGE }]
            : [styles.sheet, styles.smallWide],
          { transform: [{ translateY: rise }] },
        ]}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
      >
        <View {...pull}>
          <View style={styles.handle} />
          <Bar title={title} titleRef={titleRef} onCancel={onClose} small testID={testID} />
        </View>
        <ScrollView
          style={styles.shrink}
          bounces={false}
          contentContainerStyle={{
            paddingBottom: phone ? insets.bottom + tokens.spaceMd : 44,
          }}
        >
          {children}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function usePullToClose(rise: Animated.Value, onClose: () => void) {
  const pull = useMemo(() => {
    const settle = () => glide(rise, 0, tokens.motionBase).start();

    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) => dy > ABOVE_ROW && dy > Math.abs(dx),
      onPanResponderMove: (_, { dy }) => rise.setValue(Math.max(0, dy)),
      onPanResponderRelease: (_, { dy, vy }) => {
        if (dy > DISMISS_PULL || vy > 1) onClose();
        else settle();
      },
      onPanResponderTerminate: settle,
    });
  }, [rise, onClose]);

  return pull.panHandlers;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexGrow: 0, flexShrink: 1 },
  page: { backgroundColor: LOOK.page },
  scrim: { backgroundColor: tokens.scrimDialog },
  away: { opacity: 0 },
  centred: { alignItems: 'center', justifyContent: 'center' },
  docked: { justifyContent: 'flex-end' },
  sheet: {
    maxWidth: '92%',
    maxHeight: '100%',
    overflow: 'hidden',
    borderRadius: LOOK.radiusLayer,
    boxShadow: LOOK.layer,
  },
  small: { overflow: 'hidden', borderTopLeftRadius: 30, borderTopRightRadius: 30 },
  smallWide: { width: 440, maxHeight: '86%' },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    marginTop: 8,
    borderRadius: 3,
    backgroundColor: '#D7D7DF',
  },
  barSmall: { paddingHorizontal: GUTTER },
  barStacked: { paddingTop: 12 },
  barRuled: { borderBottomWidth: 1, borderBottomColor: tokens.colorNeutralFill },
  barRow: { minHeight: 55, flexDirection: 'row', alignItems: 'center', gap: 8 },
  side: { flexGrow: 1, flexShrink: 0, alignItems: 'flex-start' },
  sideEven: { flexBasis: 0 },
  sideEnd: { alignItems: 'flex-end' },
  title: { flexShrink: 1, textAlign: 'center' },
  cancel: { minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: tokens.opacityPressed },
  body: { paddingTop: 8 },
  foot: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E3E3EA',
    backgroundColor: LOOK.page,
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: -25,
    height: 24,
    backgroundImage: 'linear-gradient(180deg, rgba(244,244,247,0) 0%, #F4F4F7 100%)',
  },
});
