import { type EventsFilters, NO_EVENTS_FILTERS, filtered, searching } from '@soirely/domain';
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  RefreshControl,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeysOn, useSearchAtTop } from '../../components/eventsSearchKeyboard.ts';
import { SETTLED_MS } from '../../components/intoView.ts';
import { useReadOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { type Anchor, anchorUnder } from '../../components/SummaryOverlays.tsx';
import { SwitchedNotice } from '../../components/SwitchedNotice.tsx';
import { TitleCap } from '../../components/Text.tsx';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { barAwayForSearch } from '../../kit/eventsSearchKeyboard.ts';
import { titleSize } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { BandFirst, BandOver, useBandFitted, useBandNeeds, useBandOver } from '../BandPlace.tsx';
import { Behind } from '../Behind.tsx';
import { PillButton } from '../coverEditor/CoverEditorKit.tsx';
import { FirstEventCard } from '../FirstEventCard.tsx';
import { openOnceSettled } from '../menuSettles.ts';
import { OfflineBandBox } from '../OfflineBandBox.tsx';
import { useCurrentPlace } from '../OrgSwitcher.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { FootScroll, PhoneFoot, TabFade } from '../phoneFoot.tsx';
import { Landscape } from '../settings/Frame.tsx';
import { NoEventsYet } from '../todayHome/HomeFirst.tsx';
import { BESIDE } from '../todayHome/homePlaces.ts';
import { PageSide } from '../todayHome/HomeSide.tsx';
import { homeSpot, topInWindow, useStaysPut } from '../todayHome/staysPut.ts';
import { type Language, speechIn } from '../todayHome/todayHomeSpeech.ts';
import { useTodayClock } from '../todayHome/useTodayClock.ts';
import { PhoneTabs, PhoneTop, UprightTop } from '../TopBars.tsx';
import { useFirstTall } from '../useFirstTall.ts';
import { tabFoot } from '../tabFoot.ts';
import { EventsCard, type OnPage } from './EventsCard.tsx';
import {
  EmptyTab,
  EmptyTile,
  ListFailed,
  ListLoading,
  NothingMatches,
  TabFoot,
} from './EventsEmpty.tsx';
import { FilterMenu, FilterSheet } from './EventsFilter.tsx';
import {
  EnquiriesRow,
  GuestTotals,
  SearchRow,
  ShownHead,
  TabsRow,
  TitleRow,
} from './EventsHead.tsx';
import { cueAsOf, keptAt, knownUntil, readOf } from './eventsHomeReads.ts';
import {
  type Can,
  type Listed,
  PAST_PAGE,
  type Tab,
  type Tile,
  cueOf,
  eventsOfTile,
  figuresOf,
  homeOf,
  hostsOf,
  pageOf,
  repliesOf,
  resultsOf,
  rowStepOf,
  stepOf,
  totalsOf,
} from './eventsHomeRules.ts';
import type { ListEvent } from './eventsHomeSample.ts';
import { type Held, type Level, type StateName, startOf } from './eventsHomeStates.ts';
import type { AsListed } from './eventsHomeTold.ts';
import {
  filterWords,
  groupsWords,
  matchesWords,
  offlineWords,
  shownWords,
  story,
  summaryWords,
} from './eventsHomeWords.ts';
import { useEventsPlaces } from './eventsPlaces.ts';
import { RowsCard } from './EventsParts.tsx';
import { EventsRow, ResultsGroup } from './EventsRows.tsx';
import { useEventsReads } from './useEventsReads.ts';
import { useAsLeft } from './useAsLeft.ts';

const PHONE_FADE = 112;
const PAD_FADE = 56;
const PLACED_AT = tokens.spaceSm;
const PLACED_WITHIN_MS = 1500;
const PLACES_EVERY_MS = 250;
const SEARCH_PAUSE_MS = 300;
const MORE_MS = 700;
const MENU_AFTER_MS = 400;
const NONE: readonly ListEvent[] = [];
const REPLIES_ALONE = { cue: null, cueOld: null, step: null, countOld: null };
/** What comes first where no event is listed. */
const NO_ROWS = 'none';

const HELD = {
  phone: 'phone',
  portrait: 'upright',
  landscape: 'onItsSide',
} as const satisfies Record<string, Held>;

/** /demo/events in the approved look. `holds` is false in an organisation with no events of its own. */
export function EventsHomeScreen({
  state,
  language,
  holds,
}: {
  state: StateName;
  language: Language;
  holds: boolean;
}) {
  const speech = useMemo(() => speechIn(language), [language]);
  const { t, locale } = speech;
  const start = startOf(state);
  const { events, list, read } = useAsLeft(holds ? start.events : NONE, state);
  const { layout, tell } = useShell();
  const place = useCurrentPlace();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const phone = layout === 'phone';
  const landscape = layout === 'landscape';
  const held = HELD[layout];
  const side = phone ? tokens.spaceXxl : tokens.space5xl;
  const gap = phone ? tokens.spaceLg : tokens.spaceXl;
  const above = phone ? tokens.spaceXxs : landscape ? tokens.spaceXxl : tokens.spaceSm;
  const asListed = useRef<AsListed>({
    now: new Date(start.at),
    reads: start.reads,
    can: start.can,
    resumeFails: start.resumeFails,
  });
  const goes = useEventsPlaces(phone, tell, list, asListed);
  const may = place == null ? start.can.create : place.role !== 'Member';
  const can: Can = { ...start.can, create: may, edit: place == null ? start.can.edit : may };

  const scroll = useRef<ScrollViewInstance>(null);
  const page = useRef<ViewInstance>(null);
  const title = useRef<ViewInstance>(null);
  const field = useRef<TextInputInstance>(null);
  const searchBox = useRef<ViewInstance>(null);
  const filterButton = useRef<ViewInstance>(null);
  const tabs = useRef<ViewInstance>(null);
  const at = useRef(0);
  const bandTall = useRef(0);
  const bandStays = useRef(false);
  const placing = useRef(true);
  const [up, setUp] = useState(false);
  const [room, setRoom] = useState(0);
  const [tall, setTall] = useState(0);

  const scrollTo = (y: number) => scroll.current?.scrollTo({ y, animated: false });
  const beforeChange = useStaysPut({
    nodes: goes.nodes,
    frame: page,
    at,
    covered: () => (bandStays.current ? bandTall.current : 0),
    scrolls: (key) => !key.startsWith(BESIDE),
    scrollTo,
  });
  const now = useTodayClock(start.at, beforeChange);
  const home = useMemo(() => homeOf(events, now, locale), [events, now, locale]);
  const live = home.upcoming.slice(0, home.on).map(({ id }) => id);
  const asked = useEventsReads(start, can, live, beforeChange);
  const { reads } = asked;
  useLayoutEffect(() => {
    asListed.current = { now, reads, can, resumeFails: start.resumeFails };
  });
  const load = holds ? asked.load : 'loaded';

  const [tab, setTab] = useState(start.tab);
  const [tile, setTile] = useState<Tile | null>(start.tile);
  const [typed, setTyped] = useState(start.query);
  const [searched, setSearched] = useState(start.query);
  const [filters, setFilters] = useState<EventsFilters>(start.filters);
  const [pastShown, setPastShown] = useState(start.pastShown);
  const [more, setMore] = useState<'rests' | 'loads' | 'failed'>(
    start.moreFailed ? 'failed' : 'rests',
  );
  const fails = useRef(start.moreFails);
  const [filterLevel, setFilterLevel] = useState<Level | null>(
    phone ? (start.filterAt.phone ?? null) : null,
  );
  const [menuAt, setMenuAt] = useState<Anchor | null>(null);
  const [menu, setMenu] = useState({ times: 0, level: start.filterAt[held] ?? 'top' });
  const [typedDates, setTypedDates] = useState(start.typedDates);

  useEffect(() => {
    if (typed === searched) return undefined;
    const wait = setTimeout(() => setSearched(typed), SEARCH_PAUSE_MS);

    return () => clearTimeout(wait);
  }, [typed, searched]);

  const listOld = holds ? keptAt(reads.list) : null;
  const offline = listOld == null ? null : offlineWords(listOld, now, speech);
  useReadOut(offline);
  const takeRead = useEffectEvent(() => {
    if (read.length > 0) asked.take(read);
  });
  useEffect(() => takeRead(), [read]);
  const tried = useRef(false);
  useEffect(() => {
    if (offline != null || !tried.current) return undefined;
    tried.current = false;
    const wait = setTimeout(() => moveScreenReaderFocus(title.current), SETTLED_MS);

    return () => clearTimeout(wait);
  }, [offline]);
  const band = useBandOver(
    offline == null ? null : (
      <OfflineBand
        words={offline}
        retry={t('eventsScreen.retry')}
        side={side}
        onTall={(height) => {
          bandTall.current = height;
        }}
        onRetry={() => {
          tried.current = true;
          asked.tryAgain();
        }}
      />
    ),
    { foot: phone ? PHONE_FADE : PAD_FADE },
  );
  const stays = band.staying != null;
  useLayoutEffect(() => {
    bandStays.current = stays;
  }, [stays]);

  const opensMenu = !phone && start.filterAt[held] != null;
  useEffect(() => {
    if (!opensMenu) return undefined;

    return openOnceSettled((then) => anchorUnder(filterButton, then), setMenuAt, MENU_AFTER_MS);
  }, [opensMenu]);

  const [spot] = useState(homeSpot);
  useEffect(() => spot.moves((y) => scroll.current?.scrollTo({ y, animated: false })), [spot]);
  const look = () => setUp(at.current > 0 && at.current >= spot.coverEnd());
  const opensAt = start.opensAt[held];
  const target = () => {
    const node =
      opensAt === 'field'
        ? searchBox.current
        : opensAt === 'tabs'
          ? tabs.current
          : typeof opensAt === 'object'
            ? goes.nodes.get(`event.${opensAt.row}`)
            : null;
    const [top, content] = [
      topInWindow(node),
      topInWindow(scroll.current?.getInnerViewRef() ?? null),
    ];

    return top == null || content == null ? null : Math.max(0, top - content - PLACED_AT);
  };
  const bring = () => {
    if (!placing.current || opensAt === 'top') return;
    if (opensAt === 'end') return void scroll.current?.scrollToEnd({ animated: false });
    const to = target();
    if (to == null) return;
    setRoom(to);
    scrollTo(to);
  };
  const placeAgain = useEffectEvent(bring);
  useEffect(() => {
    const settles = setInterval(() => placeAgain(), PLACES_EVERY_MS);
    const placed = setTimeout(() => {
      placing.current = false;
      clearInterval(settles);
    }, PLACED_WITHIN_MS);

    return () => {
      clearInterval(settles);
      clearTimeout(placed);
    };
  }, []);

  const leftAt = useRef<Partial<Record<Tab, number>>>({});
  const backTo = useRef<number | null>(null);
  const onTab = (next: Tab) => {
    if (next === tab) return;
    leftAt.current[tab] = at.current;
    backTo.current = leftAt.current[next] ?? at.current;
    placing.current = false;
    setTab(next);
  };
  useLayoutEffect(() => {
    const to = backTo.current;
    backTo.current = null;
    if (to != null) scroll.current?.scrollTo({ y: to, animated: false });
  }, [tab]);

  const clearSearch = () => {
    setTyped('');
    setSearched('');
  };
  const clearFilters = () => setFilters(NO_EVENTS_FILTERS);
  const openFilter = () => {
    Keyboard.dismiss();
    if (phone) setFilterLevel('top');
    else
      anchorUnder(filterButton, (under) => {
        setMenu(({ times }) => ({ times: times + 1, level: 'top' }));
        setMenuAt(under);
      });
  };
  const closeFilter = () => {
    setTypedDates(null);
    setMenuAt(null);
    if (filterLevel == null) return;
    setFilterLevel(null);
    setTimeout(() => moveScreenReaderFocus(filterButton.current), SETTLED_MS);
  };
  const off = offline != null;
  const filterOpen = filterLevel != null || menuAt != null;
  useEffect(() => {
    if (!off || !filterOpen) return undefined;
    const closes = setTimeout(closeFilter, 0);

    return () => clearTimeout(closes);
  });
  useEffect(() => {
    if (more !== 'loads') return undefined;
    const lands = setTimeout(() => {
      const lost = off || fails.current > 0;
      if (lost) fails.current -= 1;
      else setPastShown((shown) => shown + PAST_PAGE);
      setMore(lost ? 'failed' : 'rests');
    }, MORE_MS);

    return () => clearTimeout(lands);
  }, [more, off]);

  const results = useMemo(
    () => resultsOf(events, searched, filters, now, locale),
    [events, searched, filters, now, locale],
  );
  useReadOut(results == null ? null : matchesWords(results, speech));
  const listedNow =
    results != null
      ? results.groups.flatMap((group) => group.events)
      : tile == null
        ? home[tab]
        : eventsOfTile(home, tile);
  /** The same event is a card in one list and a row in another. */
  const inList = (id: string) => `${results != null ? 'results' : (tile ?? tab)}.${id}`;
  const {
    tall: firstTall,
    onRow,
    scrolled: firstScrolled,
  } = useFirstTall(inList(listedNow[0]?.id ?? NO_ROWS), at);
  const onFirst = (id: string) => onRow(inList(id));
  const hosts = useMemo(() => hostsOf(events, locale), [events, locale]);
  const loaded = load === 'loaded';
  const none = loaded && events.length === 0;
  const listed = loaded && !none;
  const totals = listed ? totalsOf(home, can) : null;
  const shown = { now, speech, goes, wide: !phone };

  const onPage = (event: Listed, lead: boolean): OnPage => {
    const [run, people] = [readOf(reads, `runs.${event.id}`), readOf(reads, `people.${event.id}`)];
    const cue = cueOf(event, knownUntil(run, now), now, can);
    const figures = figuresOf(event, knownUntil(people, now), can);

    return {
      cue,
      cueOld: cue == null ? null : cueAsOf(run, now),
      step: cue == null ? (lead ? stepOf : rowStepOf)(event, now, can) : null,
      figures,
      countOld: figures == null || figures.kind === 'replies' ? null : keptAt(people),
    };
  };
  const row = (event: Listed) => (
    <View onLayout={onFirst(event.id)}>
      <EventsRow event={event} on={onPage(event, false)} among="tab" {...shown} />
    </View>
  );
  const counted = (event: Listed) => (
    <View onLayout={onFirst(event.id)}>
      <EventsRow
        event={event}
        on={{ ...REPLIES_ALONE, figures: repliesOf(event, can) }}
        among="tab"
        {...shown}
      />
    </View>
  );

  const tabList = () => {
    const all = home[tab];
    const { shown: here, more: next } =
      tab === 'past' ? pageOf(all.length, pastShown) : { shown: all.length, more: 0 };
    const [lead] = tab === 'past' ? [] : all;
    const rows = lead == null ? all.slice(0, here) : all.slice(1);
    const drafts = home.drafts.length;

    return (
      <>
        <View ref={tabs} collapsable={false}>
          <TabsRow
            tab={tab}
            counts={{ upcoming: home.upcoming.length, drafts, past: home.past.length }}
            speech={speech}
            onTab={onTab}
          />
        </View>
        {all.length === 0 && (
          <EmptyTab
            key={tab}
            tab={tab}
            speech={speech}
            onFirst={onFirst(NO_ROWS)}
            action={
              tab !== 'upcoming' || drafts === 0 ? null : (
                <PillButton
                  label={story('viewDrafts', speech, { count: drafts })}
                  kind="primary"
                  onPress={() => onTab('drafts')}
                  testID="demo.eventsHome.viewDrafts"
                />
              )
            }
          />
        )}
        {lead != null && (
          <View key={lead.id} onLayout={onFirst(lead.id)}>
            <EventsCard event={lead} on={onPage(lead, true)} {...shown} />
          </View>
        )}
        {rows.length > 0 && (
          <RowsCard items={rows} testID="demo.eventsHome.rows">
            {row}
          </RowsCard>
        )}
        {all.length > 0 && (
          <TabFoot
            shown={here}
            total={all.length}
            more={next}
            busy={more === 'loads'}
            failed={tab === 'past' && more === 'failed'}
            speech={speech}
            onMore={() => setMore('loads')}
          />
        )}
      </>
    );
  };

  const tileList = (chosen: Tile) => {
    const found = eventsOfTile(home, chosen);

    return (
      <>
        <ShownHead
          words={shownWords(chosen, found.length, home.upcoming.length, speech)}
          action={t('eventsScreen.tileClear')}
          onPress={() => setTile(null)}
          testID="demo.eventsHome.tile.clear"
        />
        {found.length === 0 ? (
          <EmptyTile key={chosen} tile={chosen} speech={speech} onFirst={onFirst(NO_ROWS)} />
        ) : (
          <RowsCard key={chosen} items={found} testID="demo.eventsHome.rows">
            {counted}
          </RowsCard>
        )}
      </>
    );
  };

  const found = () => {
    if (results == null) return tile == null ? tabList() : tileList(tile);
    const query = searching(searched) ? searched : null;
    if (results.count === 0)
      return (
        <NothingMatches
          {...{ query, filters, now, speech }}
          onClearSearch={clearSearch}
          onClearFilters={clearFilters}
          onFirst={onFirst(NO_ROWS)}
        />
      );
    const [groups, chosen] = [groupsWords(results, speech), filtered(filters)];

    return (
      <>
        {(groups != null || chosen) && (
          <ShownHead
            words={groups}
            action={chosen ? t('eventsSearch.clearFilters') : null}
            onPress={clearFilters}
            testID="demo.eventsHome.clearFilters"
          />
        )}
        {results.groups.map((group) => (
          <ResultsGroup key={group.tab} {...group} speech={speech}>
            {(event) => (
              <View onLayout={onFirst(event.id)}>
                <EventsRow
                  event={event}
                  on={onPage(event, false)}
                  among="results"
                  query={query}
                  {...shown}
                />
              </View>
            )}
          </ResultsGroup>
        ))}
      </>
    );
  };

  const summary = !listed
    ? null
    : results == null
      ? summaryWords(home, speech)
      : matchesWords(results, speech);
  const chosenWords = filterWords(filters, now, speech);
  const keysUp = useKeysOn(field);
  const barAway = barAwayForSearch(Platform.OS, phone, keysUp);
  const rest = useSearchAtTop(scroll, barAway ? searchBox : null, typed);
  const foot = barAway
    ? tokens.spaceXl + (rest?.covered ?? 0)
    : phone
      ? tabFoot(insets.bottom) + PHONE_TAB_BAR + tokens.sizeHit
      : PAD_FADE + insets.bottom;
  const leastTall = Math.max(room > 0 ? tall + room - (phone ? foot : 0) : 0, rest?.minHeight ?? 0);

  const filterProps = {
    filters,
    typed: typedDates,
    hosts,
    now,
    speech,
    onFilters: setFilters,
    onClose: closeFilter,
  };
  const body = (
    <View ref={page} collapsable={false} style={[styles.grow, styles.page]}>
      <BandOver over={band}>
        <View
          style={styles.grow}
          onLayout={({ nativeEvent }) => setTall(nativeEvent.layout.height)}
          testID="demo.eventsHome.under"
        >
          <FootScroll
            ref={scroll}
            foot={foot}
            style={styles.grow}
            contentContainerStyle={{
              paddingTop: above,
              paddingHorizontal: side,
              gap,
              ...(leastTall > 0 && { minHeight: leastTall }),
            }}
            onScroll={({ nativeEvent }) => {
              spot.scrolled(nativeEvent.contentOffset.y, nativeEvent.layoutMeasurement.width);
              at.current = nativeEvent.contentOffset.y;
              firstScrolled();
              look();
            }}
            onLayout={({ nativeEvent }) =>
              spot.laidOut(nativeEvent.layout.width, nativeEvent.layout.height)
            }
            onTouchStart={() => {
              placing.current = false;
              spot.touched();
            }}
            onContentSizeChange={(width, height) => {
              spot.grew(width, height);
              bring();
            }}
            {...(listed && {
              refreshControl: (
                <RefreshControl
                  refreshing={asked.pulled}
                  onRefresh={asked.pull}
                  tintColor={tokens.colorInkSecondary}
                />
              ),
            })}
            automaticallyAdjustKeyboardInsets
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            testID="demo.eventsHome.page"
          >
            <BandLeaves tall={firstTall} />
            <BandFirst band={band} above={above} side={side} gap={gap} />
            <SwitchedNotice />
            <View
              onLayout={({ nativeEvent: { layout: laid } }) => {
                spot.coverEnds(laid.y + laid.height);
                look();
              }}
            >
              <TitleRow
                {...{ summary, speech }}
                wide={!phone}
                bell={landscape}
                creates={can.create}
                titleRef={title}
                newRef={goes.from('new')}
                onNew={() => goes.create('new')}
              />
            </View>
            {load === 'loading' && <ListLoading speech={speech} />}
            {load === 'failed' && <ListFailed speech={speech} onRetry={asked.tryAgain} />}
            {none &&
              (can.create ? (
                <FirstEventCard
                  wide={!phone}
                  last={t('eventsScreen.firstRunStepOpen')}
                  t={t}
                  createRef={goes.from('create')}
                  onCreate={() => goes.create('create')}
                  testID="demo.eventsHome.first"
                />
              ) : (
                <NoEventsYet organisation={place?.name ?? ''} speech={speech} />
              ))}
            {listed && (
              <>
                {start.enquiries && (
                  <EnquiriesRow
                    speech={speech}
                    placed={goes.from('enquiries')}
                    onPress={() => goes.enquiries('enquiries')}
                  />
                )}
                {totals != null && (
                  <GuestTotals
                    totals={totals}
                    chosen={tile}
                    scoped={results != null || (tile == null && tab !== 'upcoming')}
                    speech={speech}
                    onTile={(next) => setTile((was) => (was === next ? null : next))}
                  />
                )}
                <SearchRow
                  typed={typed}
                  words={chosenWords.button}
                  said={chosenWords.said}
                  chosen={filtered(filters)}
                  open={filterOpen}
                  off={off}
                  speech={speech}
                  field={field}
                  box={searchBox}
                  filterRef={filterButton}
                  onTyped={setTyped}
                  onSearch={() => setSearched(typed)}
                  onClear={clearSearch}
                  onFilter={openFilter}
                />
                {found()}
              </>
            )}
          </FootScroll>
          {!phone && <View style={styles.fade} pointerEvents="none" />}
        </View>
      </BandOver>
    </View>
  );
  const sheet = phone && filterLevel != null && !off;

  return (
    <TitleCap.Provider value={titleSize(phone ? 28 : 30, fontScale)}>
      {phone ? (
        <>
          <Behind covered={sheet} style={styles.grow}>
            <PhoneFoot tall={barAway ? 0 : PHONE_FADE}>
              <View style={[styles.grow, styles.page]}>
                <View style={{ paddingTop: insets.top }}>
                  <PhoneTop title={up ? t('eventsScreen.title') : null} />
                </View>
                {body}
                {!barAway && (
                  <>
                    <TabFade testID="demo.eventsHome.fade" />
                    <PhoneTabs at="Events" bottom={tabFoot(insets.bottom)} />
                  </>
                )}
              </View>
            </PhoneFoot>
          </Behind>
          {sheet && <FilterSheet {...filterProps} level={filterLevel} />}
        </>
      ) : (
        <Landscape
          column={null}
          at="Events"
          sidebar={
            <PageSide
              at="Events"
              names={loaded ? [...home.upcoming, ...home.drafts] : []}
              speech={speech}
              opens={{
                from: goes.from,
                onEvent: (id, from) => {
                  const event = [...home.upcoming, ...home.drafts].find((one) => one.id === id);
                  if (event != null) goes.event(event, from);
                },
              }}
              testID="demo.eventsHome.side"
            />
          }
          uprightTop={landscape ? undefined : <UprightTop at="Events" />}
        >
          {body}
        </Landscape>
      )}
      {!phone && (
        <FilterMenu
          key={menu.times}
          {...filterProps}
          at={off ? null : menuAt}
          onAt={setMenuAt}
          opener={filterButton}
          level={menu.level}
        />
      )}
    </TitleCap.Provider>
  );
}

function BandLeaves({ tall }: { tall: number | null }) {
  useBandNeeds(tall);

  return null;
}

function OfflineBand({
  words,
  retry,
  side,
  onTall,
  onRetry,
}: {
  words: string;
  retry: string;
  side: number;
  onTall: (tall: number) => void;
  onRetry: () => void;
}) {
  const onFitted = useBandFitted();

  return (
    <OfflineBandBox
      words={words}
      retry={retry}
      start={side}
      end={side}
      pillPadding={tokens.spacePillEnd}
      least={48}
      style={styles.band}
      drawn
      onFitted={(tall) => {
        onTall(tall);
        onFitted(tall);
      }}
      onRetry={onRetry}
      testID="demo.eventsHome.offline"
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, minHeight: 0 },
  page: { backgroundColor: BOARD.colorPage },
  band: { backgroundImage: BOARD.bandFill },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: PAD_FADE,
    backgroundImage: `linear-gradient(180deg, rgba(244, 244, 247, 0) 0px, ${BOARD.colorPage} 40px)`,
  },
});
