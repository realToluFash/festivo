import {
  type ReactNode,
  type Ref,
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
import { Behind } from '../Behind.tsx';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import type { SampleEvent } from '../events/EventsSample.ts';
import { useArrival, useLayerScroll, usePullToClose, useRise } from '../layerHooks.ts';
import { EventNamed } from '../overviewStages/EventNamed.tsx';
import { PillWords, Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { WholeLine } from '../WholeLine.tsx';
import { landsAt } from './addingGuestsRules.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';
import { useUnder } from './useUnder.ts';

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
  land: (
    tops: readonly (ViewInstance | null)[],
    whole: ViewInstance | null,
    toFoot?: boolean,
  ) => void;
  toStart: () => void;
  toEnd: () => void;
}

export function useFormFoot(): number {
  return useShellLayout() === 'phone' ? tokens.space6xl : tokens.space5xl;
}

export function useGutter(): { paddingHorizontal: number } {
  return { paddingHorizontal: useShellLayout() === 'phone' ? GUTTER : SHEET_GUTTER };
}

interface BarProps {
  /** Null where the title goes with the page. */
  title: string | null;
  titleRef: RefObject<TextHandle | null>;
  /** Which event it is about, over the title and read after it. It goes with the title. */
  event?: SampleEvent | undefined;
  onCancel: () => void;
  cancelRef?: RefObject<ViewInstance | null>;
  end?: ReactNode;
  ruled?: boolean;
  /** Inside a small sheet, whose sides are a phone's in every layout. */
  small?: boolean;
  waits?: boolean;
  testID: string;
}

export function Bar({
  title,
  titleRef,
  event,
  onCancel,
  cancelRef,
  end,
  ruled = false,
  small = false,
  waits = false,
  testID,
}: BarProps) {
  const gutter = useGutter();
  const inSheet = useShellLayout() !== 'phone' && !small;
  const { t, language } = useSpeech();
  const stacked = useStacked();
  const [cancelled, setCancelled] = useState(0);
  const [ended, setEnded] = useState(0);
  const ids = {
    cancel: `${testID}.cancels`,
    title: `${testID}.titled`,
    event: `${testID}.named`,
    end: `${testID}.ends`,
  };
  const named = title != null && event != null && (
    <View nativeID={ids.event} style={!stacked && styles.barNamed}>
      <EventNamed
        event={event}
        language={language}
        style={!stacked && styles.barCentred}
        testID={`${testID}.event`}
      />
    </View>
  );

  return (
    <View
      experimental_accessibilityOrder={
        named === false ? undefined : [ids.cancel, ids.title, ids.event, ids.end]
      }
      style={[
        small ? styles.barSmall : gutter,
        stacked && inSheet && styles.barStacked,
        ruled && styles.barRuled,
      ]}
    >
      {!stacked && named}
      <View style={[styles.barRow, stacked && styles.barWraps]}>
        <Pressable
          {...(cancelRef && { ref: cancelRef })}
          nativeID={ids.cancel}
          onPress={onCancel}
          disabled={waits}
          onLayout={(event) => setCancelled(event.nativeEvent.layout.width)}
          style={({ pressed }) => [
            styles.cancel,
            waits && styles.cancelWaits,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={t('guestList.cancel')}
          accessibilityState={{ disabled: waits }}
          testID={`${testID}.cancel`}
        >
          <PillWords size={17} ink={waits ? tokens.colorInkSecondary : tokens.colorAccent}>
            {t('guestList.cancel')}
          </PillWords>
        </Pressable>
        {title != null && !stacked && (
          <View style={styles.between}>
            <View style={[styles.evens, { width: Math.max(0, ended - cancelled) }]} />
            <PillWords
              ref={titleRef}
              nativeID={ids.title}
              size={17}
              weight="bold"
              accessible
              accessibilityRole="header"
              accessibilityLabel={title}
              style={styles.title}
            >
              {title}
            </PillWords>
            <View style={[styles.evens, { width: Math.max(0, cancelled - ended) }]} />
          </View>
        )}
        <View
          nativeID={ids.end}
          style={styles.end}
          onLayout={(event) => setEnded(event.nativeEvent.layout.width)}
        >
          {end}
        </View>
      </View>
      {stacked && named}
      {title != null && stacked && (
        <View nativeID={ids.title}>
          <WholeLine ref={titleRef} size={17} weight="bold" heading>
            {title}
          </WholeLine>
        </View>
      )}
    </View>
  );
}

/** A title that goes with its page, under the event it is about and read before it. `ref` is the title's own place, where a page comes back to. */
export function PageTitle({
  event,
  ref,
  children,
  testID,
}: {
  event: SampleEvent | undefined;
  ref: Ref<ViewInstance>;
  children: ReactNode;
  testID: string;
}) {
  const { language } = useSpeech();
  const ids = { title: `${testID}.titled`, event: `${testID}.named` };

  return (
    <View
      experimental_accessibilityOrder={event && [ids.title, ids.event]}
      style={styles.pageTitle}
    >
      {event != null && (
        <View nativeID={ids.event} style={styles.pageNamed}>
          <EventNamed event={event} language={language} testID={`${testID}.event`} />
        </View>
      )}
      <View ref={ref} nativeID={ids.title}>
        {children}
      </View>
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
  toFoot: boolean,
  homeIndicatorTop: number,
): Promise<number | null> {
  const content = scroll?.getInnerViewRef();
  const host = scroll?.getNativeScrollRef();
  if (content == null || host == null) return null;
  const room = await new Promise<number>((found) => {
    host.measureInWindow((_x, y, _width, height) => found(Math.min(height, homeIndicatorTop - y)));
  });
  const end = await spanIn(content, whole);
  const spans = await Promise.all(tops.map((view) => spanIn(content, view)));

  return end == null
    ? null
    : landsAt(
        spans.flatMap((span) => (span == null ? [] : [span.top])),
        end.foot,
        room - 2 * ABOVE_ROW,
        toFoot,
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
  const phone = useShellLayout() === 'phone';
  const keysUp = useKeysUp();
  const gutter = useGutter();
  const { bottom } = useSafeAreaInsets();
  const { height: tall } = useWindowDimensions();
  const homeTop = useRef(0);
  useEffect(() => {
    homeTop.current = tall - bottom;
  }, [tall, bottom]);
  const clear = fades && phone ? Math.max(foot, bottom + tokens.spaceMd) : foot;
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
      land: (tops, whole, toFoot = false) =>
        goAndStay(() => {
          void landingOf(scroll.current, tops, whole, toFoot, homeTop.current).then((y) => {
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
        // On an iPad with the keys up, iOS takes a press on Add or Done for its own way to the top.
        scrollsToTop={phone}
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
      {/* Over the keys the edge is where the field being typed in, or its reason, comes to rest. */}
      {fades && more && !keysUp && (
        <View style={[styles.fade, styles.fadeEnd]} pointerEvents="none" />
      )}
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
  ask = null,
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
  ask?: ReactNode;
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
    <Behind
      covered={covered || away}
      style={[StyleSheet.absoluteFill, !phone && styles.scrim, away && styles.away]}
      pointerEvents={away ? 'none' : 'auto'}
    >
      <UnderKeys />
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
            <Asked ask={ask}>{children}</Asked>
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Behind>
  );
}

/** A phone's keys are glass, and Done stands clear of a number's: behind them is the sheet's own colour, not the page it covers. */
function UnderKeys() {
  const phone = useShellLayout() === 'phone';
  const keysUp = useKeysUp();
  if (!phone || !keysUp) return null;

  return <View style={[styles.page, styles.underKeys]} pointerEvents="none" />;
}

function Asked({ ask, children }: { ask: ReactNode; children: ReactNode }) {
  return (
    <>
      <Behind covered={ask != null} style={styles.fill}>
        {children}
      </Behind>
      {ask}
    </>
  );
}

const EDGE = 37;
const UNDER_STATUS = 12;
export const DOCKED_FROM = 49;

export function DockedSheet({
  onEscape,
  ask = null,
  children,
  testID,
}: {
  onEscape: () => void;
  ask?: ReactNode;
  children: ReactNode;
  testID: string;
}) {
  const layout = useShellLayout();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const keysUp = useKeysUp();
  const rise = useRise(layout === 'phone' ? height / 2 : tokens.motionRise);
  const { scrim, room, sheet } = {
    phone: {
      scrim: styles.scrimSheet,
      room: null,
      sheet: [styles.fill, styles.small, { marginTop: insets.top + DOCKED_FROM }],
    },
    landscape: {
      scrim: styles.scrimBeside,
      room: null,
      sheet: [styles.fill, styles.panel, { paddingTop: insets.top }],
    },
    portrait: {
      scrim: styles.scrimOver,
      room: [styles.centred, { paddingTop: keysUp ? insets.top + tokens.spaceSm : 0 }],
      sheet: [styles.sheet, styles.over],
    },
  }[layout];

  return (
    <View style={[StyleSheet.absoluteFill, scrim]} testID={testID}>
      <UnderKeys />
      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        <View style={[styles.fill, room]}>
          <Animated.View
            style={[styles.page, sheet, { transform: [{ translateY: rise }] }]}
            accessibilityViewIsModal
            onAccessibilityEscape={onEscape}
          >
            <Asked ask={ask}>{children}</Asked>
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

export function SmallSheet({
  title,
  onClose,
  cancels = true,
  children,
  testID,
}: {
  title: string;
  onClose: () => void;
  /** Without Cancel its one way out is at its end, and at the largest text the title scrolls with the rest. */
  cancels?: boolean;
  children: ReactNode;
  testID: string;
}) {
  const stacked = useStacked();
  const phone = useShellLayout() === 'phone';
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const titleRef = useArrival(false);
  const rise = useRise(phone ? height / 2 : tokens.motionRise);
  const pull = usePullToClose(rise, true, onClose);
  const scrolls = stacked && !cancels;
  const ends = phone ? insets.bottom + tokens.spaceMd : 44;
  const { under, seen } = useUnder(scrolls, ends);
  const heading = {
    ref: titleRef,
    size: 17,
    weight: 'bold',
    accessible: true,
    accessibilityRole: 'header',
  } as const;

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.scrim, phone ? styles.docked : styles.centred]}
      testID={testID}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessible={false}
        focusable={false}
        testID={`${testID}.outside`}
      />
      <Animated.View
        style={[
          styles.page,
          phone
            ? [
                styles.small,
                { maxHeight: height - insets.top - EDGE },
                scrolls && [styles.whole, { height: height - insets.top - UNDER_STATUS }],
              ]
            : [styles.sheet, styles.smallWide],
          { transform: [{ translateY: rise }] },
        ]}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
      >
        {!scrolls && (
          <View {...pull}>
            <View style={styles.handle} />
            {cancels ? (
              <Bar title={title} titleRef={titleRef} onCancel={onClose} small testID={testID} />
            ) : (
              <Words {...heading} style={styles.titleAlone}>
                {title}
              </Words>
            )}
          </View>
        )}
        <ScrollView
          style={styles.shrink}
          bounces={false}
          contentContainerStyle={{ paddingBottom: ends }}
          {...seen}
          testID={`${testID}.body`}
        >
          {scrolls && (
            <Words {...heading} style={styles.titleInside}>
              {title}
            </Words>
          )}
          {children}
        </ScrollView>
        {scrolls && (
          <View
            style={[styles.fade, styles.fadeEnd, !under && styles.away]}
            pointerEvents="none"
            testID={`${testID}.under`}
          />
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexGrow: 0, flexShrink: 1 },
  page: { backgroundColor: LOOK.page },
  underKeys: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '50%' },
  scrim: { backgroundColor: tokens.scrimDialog },
  scrimSheet: { backgroundColor: tokens.scrimSheet },
  scrimBeside: { backgroundColor: 'rgba(21,23,28,0.2)' },
  scrimOver: { backgroundColor: 'rgba(21,23,28,0.3)' },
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
  whole: { maxHeight: '100%', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  smallWide: { width: 440, maxHeight: '86%' },
  over: { width: 520, height: 900 },
  // Clipped like the sheet it turns into: where only one of the two is, iOS moves what is inside and the field being typed in loses the keys.
  panel: {
    alignSelf: 'flex-end',
    width: 420,
    overflow: 'hidden',
    borderLeftWidth: 1,
    borderLeftColor: tokens.colorBorder,
    boxShadow: '-16px 0 48px rgba(13,13,18,0.22)',
  },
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
  barNamed: { paddingTop: tokens.spaceXxs, marginBottom: -tokens.spaceXxs },
  barCentred: { textAlign: 'center' },
  pageTitle: { gap: ABOVE_ROW },
  pageNamed: { paddingTop: tokens.spaceXxs },
  barRow: { minHeight: 55, flexDirection: 'row', alignItems: 'center', gap: 8 },
  barWraps: { flexWrap: 'wrap', rowGap: 0 },
  between: { flex: 1, minWidth: 0, flexDirection: 'row', justifyContent: 'center' },
  evens: { flexShrink: 1 },
  end: { flexShrink: 0, marginLeft: 'auto' },
  titleAlone: { paddingVertical: 17, paddingHorizontal: GUTTER, textAlign: 'center' },
  titleInside: { paddingTop: 12, paddingBottom: 6, paddingHorizontal: GUTTER },
  title: { flexShrink: 0, maxWidth: '100%', textAlign: 'center' },
  cancel: { flexShrink: 0, minHeight: 44, minWidth: 44, justifyContent: 'center' },
  cancelWaits: { opacity: 0.55 },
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
