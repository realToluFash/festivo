import {
  type ReactNode,
  type RefObject,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SETTLED_MS } from '../../components/intoView.ts';
import { useKeysUp } from '../../components/keyboardWatch.ts';
import { ScreenScroll } from '../../components/Screen.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import {
  hiddenBehind,
  useArrival,
  useLayerScroll,
  usePullToClose,
  useRise,
} from '../layerHooks.ts';
import { PillWords, useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import { landsAt } from './addingGuestsRules.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';

const ABOVE_ROW = 8;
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
  /** To the highest of `tops` that leaves all of `whole` in view, and again as the keys come and go, until the body is touched. */
  land: (tops: readonly (ViewInstance | null)[], whole: ViewInstance | null) => void;
  toStart: () => void;
  toEnd: () => void;
}

function useGutter(): { paddingHorizontal: number } {
  return { paddingHorizontal: useShellLayout() === 'phone' ? GUTTER : SHEET_GUTTER };
}

interface BarProps {
  /** Null where the title goes with the page. */
  title: string | null;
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
  const heading = title != null && (
    <PillWords
      ref={titleRef}
      size={17}
      weight="bold"
      accessible
      accessibilityRole="header"
      accessibilityLabel={title}
      style={[styles.title, stacked && styles.titleUnder]}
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

interface Span {
  top: number;
  foot: number;
}

function spanIn(content: ViewInstance, view: ViewInstance | null): Promise<Span | null> {
  return new Promise((found) => {
    if (view == null) found(null);
    else
      view.measureLayout(
        content,
        (_x, y, _width, height) => found({ top: y, foot: y + height }),
        () => found(null),
      );
  });
}

async function landingOf(
  scroll: ScrollViewInstance | null,
  tops: readonly (ViewInstance | null)[],
  whole: ViewInstance | null,
): Promise<number | null> {
  const content = scroll?.getInnerViewRef();
  const host = scroll?.getNativeScrollRef();
  if (content == null || host == null) return null;
  const room = await new Promise<number>((found) => {
    host.measureInWindow((_x, _y, _width, height) => found(height));
  });
  const end = await spanIn(content, whole);
  const spans = await Promise.all(tops.map((view) => spanIn(content, view)));

  return end == null
    ? null
    : landsAt(
        spans.flatMap((span) => (span == null ? [] : [span.top])),
        end.foot,
        room - 2 * ABOVE_ROW,
      );
}

/** A body that keeps the field being typed in above the keys, as the app's own forms do. */
export function LayerBody({
  handle,
  foot,
  fades = false,
  onTouched,
  children,
  testID,
}: {
  handle?: RefObject<BodyHandle | null>;
  foot: number;
  /** With no foot under it, it fades at its own lower edge while there is more, and ends clear of a phone's own bar. */
  fades?: boolean;
  onTouched?: () => void;
  children: ReactNode;
  testID?: string;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const gutter = useGutter();
  const phone = useShellLayout() === 'phone';
  const insets = useSafeAreaInsets();
  const clear = fades && phone ? Math.max(foot, insets.bottom + tokens.spaceMd) : foot;
  const going = useRef<{ go: () => void; settles: ReturnType<typeof setTimeout> } | null>(null);
  const stop = () => {
    if (going.current != null) clearTimeout(going.current.settles);
    going.current = null;
  };
  const [more, setMore] = useState(false);
  const sizes = useRef({ content: 0, room: 0 });
  const seeMore = () =>
    setMore(offset.current + sizes.current.room + ABOVE_ROW < sizes.current.content);
  const { offset, hold, laidOut, resized, screenScroll, handlers } = useLayerScroll(scroll, {
    onScrolled: () => seeMore(),
    onTouched: () => {
      stop();
      onTouched?.();
    },
  });
  useEffect(
    () => () => {
      if (going.current != null) clearTimeout(going.current.settles);
    },
    [],
  );

  useImperativeHandle(handle, () => {
    // Again once focus and the keys have settled, and each time the body is laid out until it is touched.
    const goAndStay = (go: () => void) => {
      stop();
      const settles = setTimeout(() => {
        hold();
        go();
      }, SETTLED_MS);
      going.current = { go, settles };
      hold();
      go();
    };

    return {
      toRow: (y, animated) => {
        stop();
        hold();
        scroll.current?.scrollTo({ y: Math.max(0, y - ABOVE_ROW), animated });
      },
      land: (tops, whole) =>
        goAndStay(() => {
          void landingOf(scroll.current, tops, whole).then((y) => {
            if (y != null)
              scroll.current?.scrollTo({ y: Math.max(0, y - ABOVE_ROW), animated: false });
          });
        }),
      toStart: () => goAndStay(() => scroll.current?.scrollTo({ y: 0, animated: false })),
      toEnd: () => goAndStay(() => scroll.current?.scrollToEnd({ animated: false })),
    };
  }, [hold]);

  return (
    <>
      <ScrollView
        ref={scroll}
        style={styles.fill}
        contentContainerStyle={[styles.body, gutter, { paddingBottom: clear }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onContentSizeChange={(_width, height) => {
          sizes.current.content = height;
          seeMore();
          laidOut();
        }}
        onLayout={(event) => {
          sizes.current.room = event.nativeEvent.layout.height;
          seeMore();
          laidOut();
          resized();
          going.current?.go();
        }}
        {...handlers}
        testID={testID}
      >
        <ScreenScroll.Provider value={screenScroll}>{children}</ScreenScroll.Provider>
      </ScrollView>
      {fades && more && <View style={[styles.fade, styles.fadeEnd]} pointerEvents="none" />}
    </>
  );
}

/** What stays under the body and rises with the keys, which leave no room for the body's end to fade over a field's own error. */
export function Foot({
  measured = false,
  children,
}: {
  /** Laid out only to be measured: as it is with the keys down. */
  measured?: boolean;
  children: ReactNode;
}) {
  const phone = useShellLayout() === 'phone';
  const insets = useSafeAreaInsets();
  const keys = useKeysUp();
  const keysUp = keys && !measured;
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

/** How tall a layer is with the keys down. */
export function useSheetRoom(size: SheetSize): number {
  const phone = useShellLayout() === 'phone';
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  return phone ? height - insets.top : Math.min(SHEET[size].tallest, height - 2 * EDGE);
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
  const { landscape, portrait } = SHEET[size];
  const room = useSheetRoom(size);
  const rise = useRise(!arrives ? 0 : phone ? height : tokens.motionRise);
  const sheet: ViewStyle = {
    width: layout === 'landscape' ? landscape : portrait,
    height: room,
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
  const pull = usePullToClose(rise, true, onClose);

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
  titleUnder: { textAlign: 'left' },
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
  fadeEnd: { top: undefined, bottom: 0, height: 32 },
});
