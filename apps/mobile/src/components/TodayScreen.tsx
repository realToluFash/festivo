import {
  type ReactNode,
  type RefCallback,
  type RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Dimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { WORDS_GO, restingPlaces, wordsGoFrom } from '../layout/todayFold.ts';
import { useLayout } from '../layout/useLayout.ts';
import { tokens } from '../theme/tokens.ts';
import type { Moment, ShownEvent } from '../kit/today.ts';
import { SKELETON_AFTER_MS } from '../kit/skeleton.ts';
import {
  Band,
  bandBody,
  coverBody,
  PhoneTabBar,
  phoneTabBarClearance,
  SHEET_RISE,
  type Tab,
  TodayCover,
  TabBarFade,
  tabBarFoot,
} from './TodayCover.tsx';
import { sidePadding } from './bodyEdges.ts';
import type { SightScroll } from './intoView.ts';
import { EventsFailed } from './Events.tsx';
import { Pending } from './Pending.tsx';
import type { ScreenReaderTarget } from './screenReaderFocus.ts';
import { TitleCap } from './Text.tsx';
import { FirstRun, NeedsYou, ThisWeek, YourEvents } from './TodayParts.tsx';
import { TodaySidebar } from './TodaySidebar.tsx';

export const TAB_BAR = 64;
type FirstHeading = RefCallback<ScreenReaderTarget> | undefined;
const BELOW_HEAD = 28;

/** Today's events still on their way, or refused: only the body waits (sc-87600). On its side the sidebar lists what its own last read listed. */
export interface TodayWaiting {
  state: 'loading' | 'failed';
  onRetry: () => void;
  sidebar: readonly ShownEvent[];
}

/** Today, drawn for the device: a cover the sheet rises over on a phone and an upright iPad, a sidebar and a banner on its side. */
export function TodayScreen({
  moment,
  onTab,
  notices,
  firstHeading,
  noticeScroll,
  waiting,
}: {
  moment: Moment;
  onTab: (tab: Tab) => void;
  /** The account's and the organisation's notices, at the top of the page. */
  notices?: ReactNode;
  /** Given the first heading under the notices, where focus goes once the last of them is closed. */
  firstHeading?: RefCallback<ScreenReaderTarget> | undefined;
  noticeScroll?: RefObject<SightScroll | null> | undefined;
  /** In place of the body, under the same cover and tabs, so the notices above it stay mounted when the events land. */
  waiting?: TodayWaiting | undefined;
}) {
  const { kind } = useLayout();

  return kind === 'tabletLandscape' ? (
    <Landscape
      moment={moment}
      onTab={onTab}
      notices={notices}
      firstHeading={firstHeading}
      waiting={waiting}
    />
  ) : (
    <Scrolled
      moment={moment}
      onTab={onTab}
      phone={kind === 'phone'}
      notices={notices}
      firstHeading={firstHeading}
      noticeScroll={noticeScroll}
      waiting={waiting}
    />
  );
}

function Waiting({ waiting }: { waiting: TodayWaiting }) {
  return waiting.state === 'loading' ? (
    <View style={styles.loading}>
      <Pending after={SKELETON_AFTER_MS} stacked />
    </View>
  ) : (
    <EventsFailed onRetry={waiting.onRetry} testID="today.retry" />
  );
}

function Body({
  moment,
  wide,
  firstHeading,
}: {
  moment: Moment;
  wide: boolean;
  firstHeading: FirstHeading;
}) {
  const { width } = useWindowDimensions();

  if (moment.kind === 'first') return <FirstRun wide={wide} headingRef={firstHeading} />;

  const below = moment.needs == null ? tokens.spaceXxs : BELOW_HEAD;
  const needs = (
    <NeedsYou moment={moment} wide={wide} top={tokens.spaceXxs} headingRef={firstHeading} />
  );
  const weekHeading = moment.needs == null ? firstHeading : undefined;

  if (!wide)
    return (
      <>
        {needs}
        <ThisWeek moment={moment} wide={false} top={below} headingRef={weekHeading} />
        <YourEvents moment={moment} layout="carousel" top={BELOW_HEAD} />
      </>
    );

  // The board's 440 for the week, given up on a narrower iPad so Your events keeps its share.
  const week = Math.min(440, Math.round((width - 2 * BELOW_HEAD - BELOW_HEAD) * 0.58));

  return (
    <>
      {needs}
      <View style={styles.side}>
        <View style={{ width: week }}>
          <ThisWeek moment={moment} wide top={below} headingRef={weekHeading} />
        </View>
        <View style={styles.grow}>
          <YourEvents moment={moment} layout="list" top={below} />
        </View>
      </View>
    </>
  );
}

function Scrolled({
  moment,
  onTab,
  phone,
  notices,
  firstHeading,
  noticeScroll,
  waiting,
}: {
  moment: Moment;
  onTab: (tab: Tab) => void;
  phone: boolean;
  notices: ReactNode;
  firstHeading: FirstHeading;
  noticeScroll: RefObject<SightScroll | null> | undefined;
  waiting: TodayWaiting | undefined;
}) {
  const insets = useSafeAreaInsets();
  const layout = phone ? 'phone' : 'portrait';
  const [offset] = useState(() => new Animated.Value(0));
  const [scrolledPastFold, setScrolledPastFold] = useState(false);
  const scroller = useRef<ScrollViewInstance>(null);
  const scrollY = useRef(0);
  const origin = useRef(0);
  // The cover grows past the board's height when its words wrap, so the fold follows what it measures.
  const [body, setBody] = useState(() => coverBody(moment, layout));
  // At the accessibility sizes the tablet's band grows past its body to keep the live line whole, so the fold follows what the band measures.
  const [bandHeight, setBandHeight] = useState(() => bandBody(moment, layout));
  // The scroller's own height, not the window's: on an edge-to-edge Android tablet the window leaves out the system bars, and a short page would stop before it folds.
  const [height, setHeight] = useState(() => Dimensions.get('window').height);
  const fold = {
    coverFoot: insets.top + body,
    sheetRise: SHEET_RISE,
    bandFoot: insets.top + bandHeight,
    screen: height,
  };
  useImperativeHandle(
    noticeScroll,
    () => ({
      ref: scroller,
      offset: scrollY,
      origin,
      topInset: phone ? fold.bandFoot : 0,
      bottomInset: phone ? phoneTabBarClearance(insets.bottom) : 0,
    }),
    [fold.bandFoot, insets.bottom, phone],
  );
  const foldAt = body - bandHeight - SHEET_RISE;
  const bandFrom = foldAt - tokens.space3xl;
  const places = phone ? restingPlaces(fold) : [0, foldAt];
  const wordsFrom = phone ? wordsGoFrom(fold) : Math.max(0, bandFrom - WORDS_GO);
  const band = offset.interpolate({
    inputRange: [bandFrom, foldAt],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  // The words are gone before the band comes, so the two never show through each other.
  const words = offset.interpolate({
    inputRange: [wordsFrom, bandFrom],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
  useEffect(() => {
    if (noticeScroll == null) return;
    const listener = offset.addListener(({ value }) => {
      scrollY.current = value;
    });
    return () => offset.removeListener(listener);
  }, [noticeScroll, offset]);
  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: offset } } }], {
        useNativeDriver: true,
        listener: (event: NativeSyntheticEvent<NativeScrollEvent>) =>
          setScrolledPastFold(event.nativeEvent.contentOffset.y >= foldAt - tokens.spaceLg),
      }),
    [offset, foldAt],
  );
  const tabs = useCallback(
    (tab: Tab) => {
      if (tab === 'Today') scroller.current?.scrollTo({ y: 0, animated: true });
      else onTab(tab);
    },
    [onTab],
  );
  const isWaiting = waiting != null;
  // A body that shrinks under the offset does not reliably scroll on iOS, so a Today that starts waiting is put back open itself.
  useEffect(() => {
    if (!isWaiting) return;
    scroller.current?.scrollTo({ y: 0, animated: false });
    offset.setValue(0);
    scrollY.current = 0;
  }, [isWaiting, offset]);
  const [waitedBefore, setWaitedBefore] = useState(isWaiting);
  if (waitedBefore !== isWaiting) {
    setWaitedBefore(isWaiting);
    if (isWaiting) setScrolledPastFold(false);
  }
  const folded = scrolledPastFold && !isWaiting;
  const foot = tabBarFoot(insets.bottom);
  const [greeting, setGreeting] = useState<number | null>(null);

  return (
    <View style={styles.page}>
      {/* Like a large title, the cover is open or folded: a scroll that stops between snaps to one, and a short page still has the room to fold. A phone cover taller than the screen also rests with Open the event above the tabs. */}
      <Animated.ScrollView
        ref={scroller}
        onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        // A waiting body is too short to fold under, so the cover stays open at its full height.
        snapToOffsets={waiting == null ? places : undefined}
        snapToEnd={false}
        contentContainerStyle={{
          minHeight: waiting != null ? undefined : height + foldAt,
          paddingBottom: phone ? foot + TAB_BAR + tokens.space6xl : insets.bottom + tokens.space6xl,
        }}
      >
        <View onLayout={(event) => setBody(event.nativeEvent.layout.height - insets.top)}>
          <TodayCover
            moment={moment}
            layout={layout}
            top={insets.top}
            onTab={tabs}
            words={words}
            onGreeting={setGreeting}
          />
        </View>
        <View
          style={[
            styles.sheet,
            phone ? [styles.sheetPhone, sidePadding(tokens.spaceXxl, insets)] : styles.sheetTablet,
          ]}
        >
          {notices}
          <TitleCap.Provider value={greeting}>
            {waiting != null ? (
              <Waiting waiting={waiting} />
            ) : (
              <Body moment={moment} wide={!phone} firstHeading={firstHeading} />
            )}
          </TitleCap.Provider>
        </View>
      </Animated.ScrollView>
      <Animated.View
        style={[styles.band, { opacity: band }]}
        onLayout={(event) => setBandHeight(event.nativeEvent.layout.height - insets.top)}
        pointerEvents={folded ? 'box-none' : 'none'}
        accessibilityElementsHidden={!folded}
        importantForAccessibility={folded ? 'auto' : 'no-hide-descendants'}
      >
        <Band moment={moment} layout={layout} top={insets.top} onTab={tabs} />
      </Animated.View>
      {phone && (
        <>
          <TabBarFade />
          <PhoneTabBar bottom={foot} onTab={tabs} />
        </>
      )}
    </View>
  );
}

function Landscape({
  moment,
  onTab,
  notices,
  firstHeading,
  waiting,
}: {
  moment: Moment;
  onTab: (tab: Tab) => void;
  notices: ReactNode;
  firstHeading: FirstHeading;
  waiting: TodayWaiting | undefined;
}) {
  const insets = useSafeAreaInsets();
  const events = waiting?.sidebar ?? moment.events.map(({ event }) => event);
  const below = moment.needs == null ? 0 : BELOW_HEAD;
  const [greeting, setGreeting] = useState<number | null>(null);

  return (
    <View style={[styles.chrome, { paddingTop: insets.top }]}>
      <TodaySidebar events={events} onTab={onTab} />
      <View style={[styles.pageCard, { marginBottom: Math.max(insets.bottom, tokens.spaceMd) }]}>
        <ScrollView contentContainerStyle={styles.cardPage} showsVerticalScrollIndicator={false}>
          <TodayCover
            moment={moment}
            layout="landscape"
            top={0}
            onTab={onTab}
            onGreeting={setGreeting}
          />
          {notices}
          <TitleCap.Provider value={greeting}>
            {waiting != null ? (
              <View style={styles.waitingPad}>
                <Waiting waiting={waiting} />
              </View>
            ) : moment.kind === 'first' ? (
              <View style={styles.firstPad}>
                <FirstRun wide headingRef={firstHeading} />
              </View>
            ) : (
              <View style={styles.columns}>
                <View style={styles.grow}>
                  <NeedsYou moment={moment} wide top={0} headingRef={firstHeading} />
                  <ThisWeek
                    moment={moment}
                    wide
                    top={below}
                    headingRef={moment.needs == null ? firstHeading : undefined}
                  />
                </View>
                <View style={styles.events}>
                  <YourEvents moment={moment} layout="list" top={0} />
                </View>
              </View>
            )}
          </TitleCap.Provider>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  page: { flex: 1, backgroundColor: tokens.colorCard },
  sheet: {
    marginTop: -SHEET_RISE,
    borderTopLeftRadius: SHEET_RISE,
    borderTopRightRadius: SHEET_RISE,
    backgroundColor: tokens.colorCard,
  },
  sheetPhone: { paddingTop: 22 },
  sheetTablet: { paddingTop: 26, paddingHorizontal: BELOW_HEAD },
  side: { flexDirection: 'row', alignItems: 'flex-start', gap: BELOW_HEAD },
  band: { position: 'absolute', left: 0, right: 0, top: 0 },
  chrome: { flex: 1, flexDirection: 'row', backgroundColor: tokens.colorNeutralFill },
  pageCard: {
    flex: 1,
    marginRight: tokens.spaceMd,
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    overflow: 'hidden',
  },
  cardPage: {
    paddingTop: tokens.spaceXxl,
    paddingHorizontal: tokens.space3xl,
    paddingBottom: tokens.space6xl,
    gap: 18,
  },
  firstPad: { paddingTop: tokens.spaceSm },
  waitingPad: { marginTop: tokens.spaceSm },
  loading: { alignItems: 'center', paddingVertical: tokens.space5xl },
  columns: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.space3xl,
    marginTop: tokens.spaceSm,
  },
  events: { width: 316 },
});
