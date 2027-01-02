import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SETTLED_MS } from '../../components/intoView.ts';
import { useReadOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { SwitchedNotice } from '../../components/SwitchedNotice.tsx';
import { type TextHandle, TitleCap } from '../../components/Text.tsx';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { titleSize } from '../../layout/textSize.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { BandFirst, BandOver, useBandFitted, useBandOver } from '../BandPlace.tsx';
import { OfflineBandBox } from '../OfflineBandBox.tsx';
import { useCurrentPlace } from '../OrgSwitcher.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { FootScroll, PhoneFoot, TabFade, bandOf } from '../phoneFoot.tsx';
import { Landscape } from '../settings/Frame.tsx';
import { PhoneTabs, PhoneTop, TopBell, UprightTop } from '../TopBars.tsx';
import { tabFoot } from '../tabFoot.ts';
import { HomeAlso } from './HomeAlso.tsx';
import { HomeEvents } from './HomeEvents.tsx';
import { FirstSteps, NoEventsYet } from './HomeFirst.tsx';
import { HomeFolded } from './HomeFolded.tsx';
import { HomeGreeting } from './HomeGreeting.tsx';
import { HomeNeeds } from './HomeNeeds.tsx';
import { HomeNow } from './HomeNow.tsx';
import { BESIDE, useHomePlaces } from './homePlaces.ts';
import { HomeSide } from './HomeSide.tsx';
import { HomeWeek } from './HomeWeek.tsx';
import { homeSpot, useStaysPut } from './staysPut.ts';
import { alsoLiveOf, endingBy, endsAlsoLive, needsOf, panelOf, todayAt } from './todayHomeRules.ts';
import type { HomeEvent } from './todayHomeSample.ts';
import { type Language, longDay, speechIn } from './todayHomeSpeech.ts';
import { STATES, type StateName } from './todayHomeStates.ts';
import { asOfWords, greetingWords, helloWords } from './todayHomeWords.ts';
import { ALSO, useEndedRow } from './useEndedRow.ts';
import { useJump } from './useJump.ts';
import { useTodayClock } from './useTodayClock.ts';

const PHONE_FADE = 112;
const PAD_FADE = 56;
const FOLDED = 58;
const PAGE_TOP = tokens.spaceSm;
const TRIES_MS = 900;
const PLACED_WITHIN_MS = 1500;

const NONE: readonly HomeEvent[] = [];

/** /demo/today in the approved look. `holds` is false in an organisation with no events of its own. */
export function TodayHomeScreen({
  state,
  language,
  holds,
}: {
  state: StateName;
  language: Language;
  holds: boolean;
}) {
  const speech = useMemo(() => speechIn(language), [language]);
  const { t } = speech;
  const start = STATES[state];
  const events = holds ? start.events : NONE;
  const { layout } = useShell();
  const place = useCurrentPlace();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const reduced = useReducedMotion();
  const phone = layout === 'phone';
  const landscape = layout === 'landscape';
  const side = phone ? tokens.spaceXxl : tokens.space5xl;
  const gap = phone ? tokens.spacePillEnd : tokens.spaceXl;
  const clock = useRef(new Date(start.at));
  const opens = useHomePlaces(phone, state, clock);

  const scroll = useRef<ScrollViewInstance>(null);
  const under = useRef<ViewInstance>(null);
  const title = useRef<ViewInstance>(null);
  const yoursCard = useRef<ViewInstance>(null);
  const yoursTitle = useRef<TextHandle>(null);
  const at = useRef(0);
  const cards = useRef({ week: 0, cards: 0 });
  const placing = useRef(true);
  const foldedTall = useRef(FOLDED);
  const [up, setUp] = useState(false);
  const [room, setRoom] = useState(0);

  const covered = () => (up && panel != null ? foldedTall.current : 0);
  const scrollTo = (y: number, animated = false) => scroll.current?.scrollTo({ y, animated });
  const beforeChange = useStaysPut({
    nodes: opens.nodes,
    frame: under,
    at,
    covered,
    scrolls: (key) => !key.startsWith(BESIDE),
    scrollTo,
  });
  const jump = useJump({ at, smooth: !reduced, scrollTo });
  /** Your events under the folded line, or as far on as it takes for `event` to stand whole over the fade. */
  const yoursAt = (event: ViewInstance | null) => {
    const [frame, card, row] = [under.current, yoursCard.current, event].map(bandOf);
    if (frame == null || card == null) return null;
    const from = frame.top + foldedTall.current + PAGE_TOP;
    const until = frame.bottom - PHONE_FADE - PAGE_TOP;
    const on = row == null ? 0 : Math.min(row.bottom - until, row.top - from);

    return Math.max(0, at.current + Math.max(card.top - from, on));
  };
  const leaves = useEndedRow({
    nodes: opens.nodes,
    heading: yoursTitle,
    settled: jump.settled,
    bring: () => {
      jump.go({ to: () => yoursAt(null), lands: () => undefined });

      return jump.settled();
    },
    words: ({ name }) => speech.story('ended', { event: name }),
  });
  const now = useTodayClock(start.at, beforeChange, (from, to) =>
    leaves(endingBy(events, from, to), endsAlsoLive(events, from, to)),
  );
  useLayoutEffect(() => {
    clock.current = now;
  }, [now]);
  const panel = panelOf(events, now);

  const [asOf, setAsOf] = useState(start.asOf);
  const [tries, setTries] = useState(false);
  useEffect(() => {
    if (!tries) return undefined;
    const back = setTimeout(() => {
      beforeChange();
      setTries(false);
      setAsOf(null);
    }, TRIES_MS);

    return () => clearTimeout(back);
  });
  const offline = asOf == null ? null : asOfWords(asOf, panel?.event ?? null, speech);
  useReadOut(offline);
  const band = useBandOver(
    offline == null ? null : (
      <OfflineBand
        words={offline}
        retry={t('eventsScreen.retry')}
        side={side}
        onRetry={() => setTries(true)}
      />
    ),
    { foot: phone ? PHONE_FADE : 0 },
  );

  const [spot] = useState(homeSpot);
  const look = () =>
    setUp(
      at.current > 0 && at.current >= spot.coverEnd() - (panel == null ? 0 : foldedTall.current),
    );
  useEffect(() => spot.moves((y) => scroll.current?.scrollTo({ y, animated: false })), [spot]);

  const opensAt = start.opensAt[phone ? 'phone' : landscape ? 'onItsSide' : 'upright'];
  const target = () => {
    const top = opensAt === 'week' ? cards.current.week : cards.current.cards;

    return Math.max(0, top - (panel == null ? 0 : foldedTall.current) - PAGE_TOP);
  };
  const bring = () => {
    if (!placing.current || opensAt === 'top') return;
    if (opensAt === 'end') scroll.current?.scrollToEnd({ animated: false });
    else {
      setRoom(target());
      scrollTo(target());
    }
  };
  useEffect(() => {
    const placed = setTimeout(() => {
      placing.current = false;
    }, PLACED_WITHIN_MS);

    return () => clearTimeout(placed);
  }, []);
  const [tall, setTall] = useState(0);

  const others = phone ? alsoLiveOf(events, now) : NONE;
  const toOthers = () => {
    const [only, more] = others;
    const row = () =>
      only == null || more != null ? null : (opens.nodes.get(`event.${only.id}`) ?? null);
    jump.go({
      to: () => yoursAt(row()),
      lands: () => moveScreenReaderFocus(row() ?? yoursTitle.current),
    });
  };
  const toTop = () => {
    if (jump.isGoing()) return;
    scrollTo(0, !reduced);
    setTimeout(() => moveScreenReaderFocus(title.current), SETTLED_MS);
  };

  const none = events.length === 0;
  const creates = (place?.role ?? start.who.role) !== 'Member';
  const { name } = start.who;
  const greeting = none
    ? {
        day: longDay(todayAt(now), speech),
        hello: helloWords(now, name, true, speech),
        next: creates ? t('todayScreen.firstSub') : null,
      }
    : greetingWords(events, now, name, speech);
  const shown = { now, speech, opens };
  const week = (
    <View
      onLayout={({ nativeEvent }) => {
        cards.current.week = nativeEvent.layout.y;
        bring();
      }}
      testID="demo.todayHome.weekAt"
    >
      <HomeWeek events={events} {...shown} />
    </View>
  );
  const needs = <HomeNeeds needs={needsOf(events, now)} {...shown} />;
  const yours = <HomeEvents events={events} titleRef={yoursTitle} {...shown} />;

  const foot = phone
    ? tabFoot(insets.bottom) + PHONE_TAB_BAR + tokens.sizeHit
    : PAD_FADE + insets.bottom;
  const page = (
    <View style={[styles.grow, styles.page]}>
      {landscape && (
        <View style={[styles.bell, { paddingHorizontal: side }]}>
          <TopBell />
        </View>
      )}
      <BandOver over={band}>
        <View
          ref={under}
          collapsable={false}
          style={styles.grow}
          onLayout={({ nativeEvent }) => setTall(nativeEvent.layout.height)}
          testID="demo.todayHome.under"
        >
          {panel != null && (
            <HomeFolded
              {...{ up, panel, now, phone, speech }}
              onTall={(folded) => {
                foldedTall.current = folded;
                bring();
              }}
              onPress={toTop}
            />
          )}
          <FootScroll
            ref={scroll}
            foot={foot}
            covered={covered}
            tapGoesOn={jump.isGoing}
            style={styles.grow}
            contentContainerStyle={{
              paddingTop: PAGE_TOP,
              paddingHorizontal: side,
              gap,
              ...(room > 0 && { minHeight: tall + room - (phone ? foot : 0) }),
            }}
            onScroll={({ nativeEvent }) => {
              spot.scrolled(nativeEvent.contentOffset.y, nativeEvent.layoutMeasurement.width);
              at.current = nativeEvent.contentOffset.y;
              look();
            }}
            onLayout={({ nativeEvent }) =>
              spot.laidOut(nativeEvent.layout.width, nativeEvent.layout.height)
            }
            onTouchStart={() => {
              placing.current = false;
              spot.touched();
            }}
            onScrollBeginDrag={jump.stop}
            onContentSizeChange={(width, height) => {
              spot.grew(width, height);
              bring();
            }}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            testID="demo.todayHome.page"
          >
            <BandFirst band={band} above={PAGE_TOP} side={side} gap={gap} />
            <SwitchedNotice />
            {others.length > 0 && (
              <HomeAlso
                others={others}
                speech={speech}
                rowRef={opens.from(ALSO)}
                onPress={toOthers}
              />
            )}
            <View
              onLayout={({ nativeEvent: { layout: laid } }) => {
                spot.coverEnds(laid.y + laid.height);
                look();
              }}
              testID="demo.todayHome.cover"
            >
              {panel == null ? (
                <HomeGreeting ref={title} phone={phone} {...greeting} />
              ) : (
                <HomeNow ref={title} {...{ panel, phone }} asOf={offline} {...shown} />
              )}
            </View>
            {none ? (
              creates ? (
                <FirstSteps
                  speech={speech}
                  createRef={opens.from('create')}
                  onCreate={() => opens.create('create')}
                />
              ) : (
                <NoEventsYet organisation={place?.name ?? ''} speech={speech} />
              )
            ) : phone ? (
              <>
                {needs}
                {week}
                <View ref={yoursCard} collapsable={false}>
                  {yours}
                </View>
              </>
            ) : (
              <View
                style={styles.columns}
                onLayout={({ nativeEvent }) => {
                  cards.current.cards = nativeEvent.layout.y;
                  bring();
                }}
                testID="demo.todayHome.cards"
              >
                <View style={[styles.left, { gap }]}>
                  {needs}
                  {week}
                </View>
                <View style={styles.right}>{yours}</View>
              </View>
            )}
          </FootScroll>
          {!phone && <View style={styles.fade} pointerEvents="none" />}
        </View>
      </BandOver>
    </View>
  );

  return (
    <TitleCap.Provider value={titleSize(phone ? 28 : 30, fontScale)}>
      {phone ? (
        <PhoneFoot tall={PHONE_FADE}>
          <View style={[styles.grow, styles.page]}>
            <View style={{ paddingTop: insets.top }}>
              <PhoneTop title={up ? t('todayScreen.tab.today') : null} />
            </View>
            {page}
            <TabFade testID="demo.todayHome.fade" />
            <PhoneTabs at="Today" bottom={tabFoot(insets.bottom)} />
          </View>
        </PhoneFoot>
      ) : (
        <Landscape
          column={null}
          at="Today"
          sidebar={<HomeSide events={events} {...shown} />}
          uprightTop={landscape ? undefined : <UprightTop at="Today" />}
        >
          {page}
        </Landscape>
      )}
    </TitleCap.Provider>
  );
}

function OfflineBand({
  words,
  retry,
  side,
  onRetry,
}: {
  words: string;
  retry: string;
  side: number;
  onRetry: () => void;
}) {
  return (
    <OfflineBandBox
      words={words}
      retry={retry}
      start={side}
      end={side}
      pillPadding={tokens.spacePillEnd}
      least={48}
      style={styles.band}
      onFitted={useBandFitted()}
      onRetry={onRetry}
      testID="demo.todayHome.offline"
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, minHeight: 0 },
  page: { backgroundColor: BOARD.colorPage },
  bell: { height: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  band: { backgroundImage: BOARD.bandFill },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXxl },
  left: { flex: 1.25, minWidth: 0 },
  right: { flex: 1, minWidth: 0 },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: PAD_FADE,
    backgroundImage: `linear-gradient(180deg, rgba(244, 244, 247, 0) 0px, ${BOARD.colorPage} 40px)`,
  },
});
