import { filtered, formattingLocale, searching, wallDay } from '@soirely/domain';
import { getLocales } from 'expo-localization';
import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { dateLocale } from '../../i18n/index.ts';
import { tokens } from '../../theme/tokens.ts';
import {
  FIGURE_OPENS,
  type GuestCounts,
  type Guests,
  type GuestsTile,
  GUEST_WORDS as G,
  eventsOfTile,
  figureOf,
  guestCountsOf,
  rowGuests,
  sampleGuestsOf,
  tileNoneOf,
  withReply,
} from './GuestCounts.ts';
import { PHONE_TAB_BAR, PhoneTabBar, TabBarFade } from '../../components/TodayCover.tsx';
import { Landscape, ListTopEnd, OrgPill, PortraitTop } from '../settings/Frame.tsx';
import { EventCard } from '../../components/EventCard.tsx';
import { EventThumb } from '../../components/EventThumb.tsx';
import {
  EventsEmptyTab,
  EventsFirstRun,
  EventsSummaryLine,
  EventsTabs,
  Said,
  SaidLine,
} from '../../components/EventsList.tsx';
import {
  type Calendar,
  EventsFilterMenu,
  EventsResults,
  FilterButton,
  SearchField,
  SearchRow,
  useFilterWords,
} from '../../components/EventsSearch.tsx';
import {
  type CardStep,
  type Filters,
  type ListState,
  NO_FILTERS,
  PAST_PAGE,
  type Shown,
  emptyTabOf,
  homeOf,
  hostNames,
  howSoon,
  listStart,
  pausedFirst,
  resultsOf,
  rowLine,
  rowTag,
  stateEventsOf,
  summaryLine,
  withoutTab,
} from './EventsModel.ts';
import {
  CLOCKS,
  DINER,
  EVENTS,
  OFFLINE_AS_OF,
  READER_ZONE,
  type SampleEvent,
} from './EventsSample.ts';
import { liveOneDayClock, seedRunOfShow, stepless } from './LiveOneDay.ts';
import { KeepsHeight } from './LiveOneDayParts.tsx';
import { W, say } from './EventsWords.ts';
import { NewEventScreen } from './NewEvent.tsx';
import { isNewState } from './NewEventModel.ts';
import { kindOf, useShell } from '../../components/settingsShell.ts';
import {
  type Anchor,
  anchorUnder,
  LoadingBlock,
  Row,
  RowList,
  SunkTabs,
  TextAction,
} from '../../components/Summary.tsx';
import { openOnceSettled } from '../menuSettles.ts';
import { SwitchedNotice } from '../../components/SwitchedNotice.tsx';
import { Notice } from '../../components/Notice.tsx';
import { EventsFailed } from '../../components/Events.tsx';
import { ListTop } from '../../components/ListTop.tsx';
import { sideInsets } from '../../components/bodyEdges.ts';
import {
  OfflineBand as ProductOfflineBand,
  useOfflineBand,
} from '../../components/OfflineBand.tsx';
import { LIST_EDGES, LIST_GAP } from '../../components/listFrame.ts';
import { openEvent } from './openEvent.ts';
import {
  OfflineAnchoredRows,
  OfflineBandMeasure,
  OfflineBandOverlay,
  useOfflineRowsAnchor,
  useOfflineScrollInset,
} from '../../components/OfflineScrollHold.tsx';
import { BandBounds, useReach } from '../bandHolds/Reach.tsx';
import { useKeysOn, useSearchAtTop } from '../../components/eventsSearchKeyboard.ts';
import { barAwayForSearch } from '../../kit/eventsSearchKeyboard.ts';
import { createsIn, readerTakes, readsOnly } from './Reader.ts';
import { ReaderWords } from './ReaderWords.tsx';

const SEARCH_PAUSE_MS = 300;
const MENU_AFTER_MS = 700;
const REPLY_AFTER_MS = 2500;
const REPLYING = 'evt-wed-4';

const TILE_OF: Partial<Record<ListState, GuestsTile>> = {
  tileInvited: 'invited',
  tileReplied: 'replied',
  tileRepliedNone: 'replied',
};

type Opens = (id: string, query?: Readonly<Record<string, string>>) => void;

export interface ListFeed {
  events: readonly SampleEvent[];
  now: Date;
  guests: Readonly<Record<string, Guests>>;
  reads: boolean;
  creates: boolean;
  open: Opens;
}

/** The card's step from the list: the event opens where the step is. */
export function stepFrom(
  event: Shown,
  step: Extract<CardStep, { kind: 'button' }>,
  tell: (words: string) => void,
) {
  if (step.action === 'makeLive') tell(say.ownDesign(W.makeLive));
  else if (step.action === 'changeDates') openEvent(event.id, { state: 'dates' });
  else if (step.action === 'duplicate') openEvent(event.id, { state: 'duplicate' });
  else openEvent(event.id);
}

/** Events in A, Summary first: search and Filter, the tabs, the soonest event as the card, then its rows. */
export function EventsList({
  state,
  deleted,
  wayIn = null,
  feed = null,
}: {
  state: ListState | null;
  deleted: string | null;
  wayIn?: ReactNode;
  feed?: ListFeed | null;
}) {
  const shell = useShell();
  const viewing = feed?.reads ?? readsOnly(state);
  const open: Opens = feed?.open ?? openEvent;
  const takes = viewing ? readerTakes : () => true;
  const locale = formattingLocale('en', getLocales()[0]?.languageTag);
  const shownLocale = dateLocale();
  const sampleNow = useMemo(
    () => (state === 'liveOneDay' ? liveOneDayClock(state) : new Date(CLOCKS.reader)),
    [state],
  );
  const now = feed?.now ?? sampleNow;
  const start = useMemo(() => listStart(state), [state]);
  const [tab, setTab] = useState(start.tab);
  const [typed, setTyped] = useState(start.typed);
  const [searched, setSearched] = useState(start.typed);
  const [filters, setFilters] = useState<Filters>(start.filters);
  const [pastShown, setPastShown] = useState(start.pastShown);
  const [offlineState, setOffline] = useState(state === 'offline' || state === 'eventsOffline');
  const reach = useReach();
  const offline = offlineState || reach?.band != null;
  const titleRef = useRef<TextHandle>(null);

  // An answered Try again moves focus to the page's title, as the product's band does (sc-22586).
  useEffect(() => {
    reach?.onAnswered(() => moveScreenReaderFocus(titleRef.current));

    return () => reach?.onAnswered(null);
  }, [reach]);
  const [failed, setFailed] = useState(state === 'failed');
  const [moreFailed, setMoreFailed] = useState(state === 'pastFailed');
  const [menuAt, setMenuAt] = useState<Anchor | null>(null);
  const filterRef = useRef<ViewInstance>(null);
  const field = useRef<TextInputInstance>(null);
  const searchBox = useRef<ViewInstance>(null);
  const searchKeysUp = useKeysOn(field);
  const asks = state === 'firstAsk';
  const [making, setMaking] = useState(() => (isNewState(state) ? 1 : 0));
  const [newOpen, setNewOpen] = useState(() => isNewState(state));
  const newOpener = useRef<ViewInstance>(null);
  const openNew = () => {
    setMaking((times) => times + 1);
    setNewOpen(true);
  };
  const loading = state === 'loading';
  const first = state === 'first' || state === 'eventsFirst' || asks;
  const wide = shell.layout !== 'phone';
  const fed = feed?.events;
  const events = useMemo(() => {
    if (fed != null) return fed;
    if (first) return [];
    seedRunOfShow(state);
    const all = stateEventsOf(state, deleted);
    const emptied = emptyTabOf(state);
    if (state === 'pausedCard' || state === 'pausedReader') return pausedFirst(all, now, locale);

    return emptied == null ? all : withoutTab(all, emptied, now, locale);
  }, [fed, first, deleted, state, now, locale]);
  const home = useMemo(() => homeOf(events, now, locale), [events, now, locale]);
  const looking = searching(searched) || filtered(filters);
  const [sampled, setSample] = useState(() => sampleGuestsOf(state));
  const sample = feed?.guests ?? sampled;
  const [tile, setTile] = useState<GuestsTile | null>(
    state == null ? null : (TILE_OF[state] ?? null),
  );
  const reads = state !== 'noGuestsRead';
  const guests = useMemo(() => guestCountsOf(events, sample, now), [events, sample, now]);
  const tileEvents = useMemo(
    () =>
      tile == null ? [] : eventsOfTile(tile, homeOf(events, now, locale).upcoming, sample, now),
    [tile, events, sample, now, locale],
  );
  const tileNone = tile == null ? null : tileNoneOf(tile, tileEvents.length, guests.invited);
  const results = useMemo(
    () => (looking ? resultsOf(events, searched, filters, now, locale) : null),
    [looking, events, searched, filters, now, locale],
  );
  const hosts = useMemo(() => hostNames(fed ?? EVENTS, locale), [fed, locale]);
  const filterWords = useFilterWords(filters, shownLocale);
  const calendar: Calendar = {
    today: wallDay(now, READER_ZONE),
    firstDay: 1,
    locale: shownLocale,
  };

  useEffect(() => {
    if (typed === searched) return;
    const wait = setTimeout(() => setSearched(typed), SEARCH_PAUSE_MS);

    return () => clearTimeout(wait);
  }, [typed, searched]);

  useEffect(() => {
    if (state !== 'replyLands') return;
    const wait = setTimeout(() => setSample((was) => withReply(was, REPLYING)), REPLY_AFTER_MS);

    return () => clearTimeout(wait);
  }, [state]);

  useEffect(() => {
    if (state !== 'filterOpen' && state !== 'manyFiltersOpen') return;
    return openOnceSettled((then) => anchorUnder(filterRef, then), setMenuAt, MENU_AFTER_MS);
  }, [state]);

  const clearSearch = () => {
    setTyped('');
    setSearched('');
  };
  const guestLine = (event: Shown, inset: number) => {
    const figures = reads ? rowGuests(event, sample, now) : null;

    return (
      figures != null && (
        <GuestLine
          event={event}
          coming={figures.coming}
          notReplied={figures.notReplied}
          locale={locale}
          inset={inset}
          open={open}
        />
      )
    );
  };
  const onStep = (event: Shown, step: Extract<CardStep, { kind: 'button' }>) =>
    feed == null ? stepFrom(event, step, shell.tell) : feed.open(event.id);
  const row = (event: Shown, everyPhase: boolean) => ({
    key: event.id,
    inset: 60,
    row: (
      <View>
        <Row
          title={event.name}
          line={rowLine(event, shownLocale)}
          lead={<EventThumb event={event} />}
          tag={rowTag(event, everyPhase)}
          value={wide ? (howSoon(event, now) ?? undefined) : undefined}
          opens
          onPress={() => open(event.id)}
          testID={`events.row.${event.id}`}
        />
        {guestLine(event, 60)}
      </View>
    ),
  });

  const summary = first || loading || failed ? null : summaryLine(home);
  const newScreen = making > 0 && (
    <NewEventScreen
      key={making}
      open={newOpen}
      start={making === 1 && isNewState(state) ? state : null}
      locale={locale}
      opener={newOpener}
      onClose={() => setNewOpen(false)}
    />
  );
  const top = (
    <>
      <ListTop
        kind={kindOf(shell.layout)}
        title={W.events}
        titleRef={titleRef}
        pill={<OrgPill />}
        bell={<ListTopEnd />}
        primary={
          asks || !(feed?.creates ?? createsIn(state))
            ? undefined
            : {
                label: W.newEvent,
                onPress: openNew,
                testID: 'events.new',
              }
        }
        under={summary != null && <EventsSummaryLine words={summary} />}
      />
      {wayIn}
      {!first && !loading && !failed && reads && (
        <GuestTiles
          counts={guests}
          locale={locale}
          chosen={tile}
          onTile={(next) => setTile((was) => (was === next ? null : next))}
        />
      )}
      <SwitchedNotice />
    </>
  );

  if (loading)
    return (
      <ListFrame offline={null}>
        {top}
        <SearchRow
          offline={false}
          field={
            <SearchField
              typed=""
              off
              width={shell.layout === 'portrait' ? 420 : shell.layout === 'landscape' ? 440 : null}
              onTyped={setTyped}
              onSearch={() => undefined}
              onClear={clearSearch}
              ref={field}
            />
          }
          filter={
            <FilterButton
              ref={filterRef}
              {...filterWords}
              wraps={!wide}
              off
              open={false}
              onPress={() => undefined}
              unseen
            />
          }
        />
        <SunkTabs />
        <LoadingBlock words={W.loading} />
      </ListFrame>
    );

  if (failed)
    return (
      <ListFrame offline={null}>
        {top}
        <EventsFailed onRetry={() => setFailed(false)} testID="events.failed.retry" />
      </ListFrame>
    );

  if (first)
    return (
      <ListFrame offline={null} overlay={newScreen}>
        {top}
        <EventsFirstRun wide={wide} onCreate={asks ? undefined : openNew} />
      </ListFrame>
    );

  const tabEvents = home[tab];
  const card = tab === 'past' ? null : (tabEvents[0] ?? null);
  const rows = tab === 'past' ? tabEvents.slice(0, pastShown) : tabEvents.slice(1);
  const more = tab === 'past' && pastShown < tabEvents.length;
  const shownMore =
    tab === 'past' ? Math.max(0, Math.min(pastShown, tabEvents.length) - PAST_PAGE) : 0;

  const afterSearch = (
    <View style={styles.blocks}>
      {tile != null && results == null ? (
        <>
          <View style={styles.tileShown}>
            <Text size={14} weight="medium" style={[styles.secondary, styles.figures, styles.grow]}>
              {G.tileShown[tile](tileEvents.length, home.upcoming.length)}
            </Text>
            <TextAction
              label={G.clear}
              onPress={() => setTile(null)}
              testID="events.guests.clear"
            />
          </View>
          {tileNone != null ? (
            <TileNone words={G.tileNone[tileNone]} />
          ) : (
            <RowList items={tileEvents.map((event) => row(event, false))} />
          )}
        </>
      ) : results == null ? (
        <>
          <EventsTabs
            tab={tab}
            counts={{
              upcoming: home.upcoming.length,
              drafts: home.drafts.length,
              past: home.past.length,
            }}
            onTab={setTab}
          />
          {tabEvents.length === 0 && <EventsEmptyTab tab={tab} />}
          {card != null && (
            <ReaderWords reads={viewing}>
              <View>
                {stepless(card.phase, card.milestones ?? [], now, card.status === 'ended') ? (
                  <KeepsHeight
                    footed={
                      <EventCard
                        event={{ ...card, phase: 'finished' }}
                        now={now}
                        locale={shownLocale}
                        wide={wide}
                        takes={takes}
                        onStep={() => undefined}
                        testID="events.card.unseen"
                      />
                    }
                  >
                    {(height) => (
                      <EventCard
                        event={{ ...card, milestones: null }}
                        now={now}
                        locale={shownLocale}
                        wide={wide}
                        {...(height != null && { height })}
                        onOpen={() =>
                          open(card.id, card.id === DINER.id ? { state: 'liveOneDay' } : undefined)
                        }
                        takes={takes}
                        onStep={(step) => onStep(card, step)}
                        testID="events.card"
                      />
                    )}
                  </KeepsHeight>
                ) : (
                  <EventCard
                    event={card}
                    now={now}
                    locale={shownLocale}
                    wide={wide}
                    onOpen={() => open(card.id)}
                    takes={takes}
                    onStep={(step) => onStep(card, step)}
                    testID="events.card"
                  />
                )}
                {guestLine(card, 0)}
              </View>
            </ReaderWords>
          )}
          {rows.length > 0 && <RowList items={rows.map((event) => row(event, false))} />}
          {more && (
            <TextAction
              label={W.showMore}
              onPress={() => {
                setMoreFailed(false);
                setPastShown((shown) => shown + PAST_PAGE);
              }}
              testID="events.showMore"
            />
          )}
          {tab === 'past' && moreFailed && (
            <Notice tone="broken" mark={tokens.marks.broken.glyph} body={W.moreFailed} announce />
          )}
          {shownMore > 0 && <Said words={say.moreShown(shownMore)} />}
          {tabEvents.length > 0 && <SaidLine words={say.footer(tabEvents.length)} />}
        </>
      ) : (
        <EventsResults
          typed={searched}
          filters={filters}
          groups={results.groups.map((group) => ({
            tab: group.tab,
            count: group.events.length,
            rows: <RowList items={group.events.map((event) => row(event, true))} />,
          }))}
          locale={shownLocale}
          onClearSearch={clearSearch}
          onClearFilters={() => setFilters(NO_FILTERS)}
        />
      )}
    </View>
  );

  return (
    <ListFrame
      offline={offlineState ? () => setOffline(false) : null}
      held
      typing={
        barAwayForSearch(Platform.OS, shell.layout === 'phone', searchKeysUp) ? searchBox : null
      }
      typed={typed}
      rows={afterSearch}
      overlay={
        <>
          <EventsFilterMenu
            at={menuAt}
            onAt={setMenuAt}
            opener={filterRef}
            filters={filters}
            onFilters={setFilters}
            hosts={hosts}
            calendar={calendar}
          />
          {newScreen}
        </>
      }
    >
      {top}
      <SearchRow
        offline={offline}
        withBand
        field={
          <View ref={searchBox} style={shell.layout === 'phone' && styles.searchBox}>
            <SearchField
              typed={typed}
              off={offline}
              width={shell.layout === 'portrait' ? 420 : shell.layout === 'landscape' ? 440 : null}
              onTyped={setTyped}
              onSearch={() => setSearched(typed)}
              onClear={clearSearch}
              ref={field}
            />
          </View>
        }
        filter={
          <FilterButton
            ref={filterRef}
            {...filterWords}
            wraps={!wide}
            off={offline}
            open={menuAt != null}
            onPress={() => anchorUnder(filterRef, setMenuAt)}
          />
        }
      />
    </ListFrame>
  );
}

/** The list in its frame: the tab bar on the phone, the capsule upright, the app's sidebar on its side. */
export function ListFrame({
  offline,
  held = false,
  typing = null,
  typed = '',
  rows,
  overlay,
  children,
}: {
  offline: (() => void) | null;
  /** The loaded list: with the demo's connection on, its band comes and goes with the rows held still, and it pulls to refresh (sc-188919). */
  held?: boolean;
  /** Search, while an Android phone's keyboard is up for it: the bottom navigation hides and the field goes to the top of the list (sc-201410). */
  typing?: RefObject<ViewInstance | null> | null;
  typed?: string;
  rows?: ReactNode;
  overlay?: ReactNode;
  children: ReactNode;
}) {
  const shell = useShell();
  const insets = useSafeAreaInsets();
  const reach = useReach();
  const reaching = reach != null && held;
  const list = useRef<ScrollViewInstance>(null);
  const rest = useSearchAtTop(list, typing, typed);
  const at = useSampleOfflineTime(OFFLINE_AS_OF);
  const stale =
    offline != null
      ? { at, retry: offline, unanswered: 0 }
      : reaching && reach.band != null
        ? { ...reach.band, retry: reach.tryAgain }
        : null;
  const offlineBand = useOfflineBand(stale, true);
  const scrollInset = useOfflineScrollInset(reaching && offlineBand.drawn);
  const bandExpected = stale != null;
  const anchor = useOfflineRowsAnchor(scrollInset.inset);
  const bandDrawn = reaching ? scrollInset.inset > 0 : offlineBand.drawn;
  const bandLayout = useMemo(
    () => ({ expected: bandExpected, drawn: bandDrawn }),
    [bandExpected, bandDrawn],
  );
  const band = reaching ? (
    <OfflineBandOverlay {...scrollInset}>
      <BandBounds>{offlineBand.band}</BandBounds>
    </OfflineBandOverlay>
  ) : (
    offlineBand.band
  );
  const content = (
    <OfflineBandMeasure.Provider value={bandLayout}>
      {rows === undefined ? (
        children
      ) : (
        <>
          <View collapsable={false} style={styles.blocks}>
            {children}
          </View>
          <OfflineAnchoredRows
            inset={reaching ? scrollInset.inset : undefined}
            onLayout={reaching ? anchor.onRowsLayout : undefined}
          >
            {rows}
          </OfflineAnchoredRows>
        </>
      )}
    </OfflineBandMeasure.Provider>
  );
  const scroll = {
    maintainVisibleContentPosition: reaching ? anchor.maintainVisibleContentPosition : undefined,
    onContentSizeChange: reaching ? anchor.onContentSizeChange : undefined,
    onScrollBeginDrag: reaching ? anchor.onScrollBeginDrag : undefined,
    onScroll: reaching ? anchor.onScroll : undefined,
    scrollEventThrottle: 16,
    refreshControl: reaching ? (
      <RefreshControl refreshing={reach.refreshing} onRefresh={reach.refresh} />
    ) : undefined,
  };

  if (shell.layout === 'landscape')
    return (
      <Landscape column={null} at="Events" overlay={overlay}>
        {!reaching && band}
        <View style={styles.grow}>
          {reaching && band}
          <ScrollView
            {...scroll}
            style={styles.grow}
            contentContainerStyle={[
              styles.pane,
              LIST_EDGES.tabletLandscape,
              reaching && {
                paddingTop: LIST_EDGES.tabletLandscape.paddingTop + scrollInset.inset,
                minHeight: anchor.minHeight,
              },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {content}
          </ScrollView>
        </View>
      </Landscape>
    );

  const phone = shell.layout === 'phone';
  const foot = Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg);

  return (
    <View style={styles.page}>
      {phone ? <View style={{ height: insets.top }} /> : <PortraitTop at="Events" />}
      {!reaching && band}
      <View style={styles.grow}>
        {reaching && band}
        <View style={[styles.grow, phone && sideInsets('phone', insets)]}>
          <ScrollView
            ref={list}
            {...scroll}
            style={styles.grow}
            contentContainerStyle={[
              styles.blocks,
              phone
                ? [LIST_EDGES.phone, { paddingBottom: foot + PHONE_TAB_BAR + tokens.space6xl * 2 }]
                : [
                    LIST_EDGES.tabletPortrait,
                    { paddingBottom: insets.bottom + tokens.space6xl * 2 },
                  ],
              reaching && {
                paddingTop:
                  (phone ? LIST_EDGES.phone.paddingTop : LIST_EDGES.tabletPortrait.paddingTop) +
                  scrollInset.inset,
                minHeight: anchor.minHeight,
              },
              rest != null && {
                paddingBottom: rest.covered + tokens.space6xl,
                minHeight: Math.max(rest.minHeight, anchor.minHeight ?? 0),
              },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {content}
          </ScrollView>
        </View>
      </View>
      {phone && typing == null && (
        <>
          <TabBarFade />
          <PhoneTabBar bottom={foot} onTab={shell.onTab} at="Events" />
        </>
      )}
      {overlay}
    </View>
  );
}

/** sc-3786: under the event's card or row, beside its link and never inside it, each figure its own link into the event's Guests. */
function GuestLine({
  event,
  coming,
  notReplied,
  locale,
  inset,
  open,
}: {
  event: Shown;
  coming: number;
  notReplied: number;
  locale: string;
  inset: number;
  open: Opens;
}) {
  return (
    <View style={[styles.line, { marginLeft: inset }]} testID={`events.line.${event.id}`}>
      <FigureLink
        words={G.coming(coming, locale)}
        opens={G.comingOpens(event.name)}
        onPress={() => open(event.id, { area: 'guests', filter: FIGURE_OPENS.coming })}
        testID={`events.line.${event.id}.coming`}
      />
      <Text
        size={14}
        weight="medium"
        style={styles.secondary}
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        ·
      </Text>
      <FigureLink
        words={G.notReplied(notReplied, locale)}
        opens={G.notRepliedOpens(event.name)}
        onPress={() => open(event.id, { area: 'guests', filter: FIGURE_OPENS.notReplied })}
        testID={`events.line.${event.id}.notReplied`}
      />
    </View>
  );
}

function FigureLink({
  words,
  opens,
  onPress,
  testID,
}: {
  words: string;
  opens: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={`${words}, ${opens}`}
      style={({ pressed }) => [styles.figureLink, pressed && styles.pressed]}
      testID={testID}
    >
      <Text size={14} weight="semibold" style={[styles.accent, styles.figures]}>
        {words}
      </Text>
    </Pressable>
  );
}

function GuestTiles({
  counts,
  locale,
  chosen,
  onTile,
}: {
  counts: GuestCounts;
  locale: string;
  chosen: GuestsTile | null;
  onTile: (tile: GuestsTile) => void;
}) {
  return (
    <View style={styles.guests} testID="events.guests">
      <GuestTile
        id="invited"
        name={G.invited}
        figure={figureOf(counts.invited, locale)}
        line={G.coming(counts.coming, locale)}
        on={chosen === 'invited'}
        onPress={() => onTile('invited')}
      />
      <GuestTile
        id="replied"
        name={G.replied}
        figure={figureOf(counts.replied, locale)}
        line={G.notReplied(counts.notReplied, locale)}
        on={chosen === 'replied'}
        onPress={() => onTile('replied')}
      />
    </View>
  );
}

function GuestTile({
  id,
  name,
  figure,
  line,
  on,
  onPress,
}: {
  id: GuestsTile;
  name: string;
  figure: string;
  line: string;
  on: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.guest, on && styles.guestOn, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="togglebutton"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${name}, ${figure}, ${line}, ${G.tileOpens[id]}`}
      testID={`events.guests.${id}`}
    >
      <View style={styles.tileName}>
        <Text size={14} weight="semibold" style={[styles.secondary, styles.grow]}>
          {name}
        </Text>
        {on && <Glyph name="tick" size={16} ink={tokens.colorAccentText} weight={2.6} />}
      </View>
      <Text size={28} weight="bold" style={[styles.figures, styles.guestFigure]}>
        {figure}
      </Text>
      <Text size={14} weight="medium" style={[styles.secondary, styles.figures, styles.said]}>
        {line}
      </Text>
    </Pressable>
  );
}

/** The product's band (sc-22586) over a sample Stale, its Try again clearing the demo's state and reaching no server. */
export function OfflineBand({
  onRetry,
  at: clock = OFFLINE_AS_OF,
}: {
  onRetry: () => void;
  at?: string;
}) {
  const at = useSampleOfflineTime(clock);

  return <ProductOfflineBand stale={{ at, retry: onRetry, unanswered: 0 }} inFront />;
}

function useSampleOfflineTime(clock: string) {
  const [at] = useState(() => {
    const day = new Date();
    day.setHours(Number(clock.slice(0, 2)), Number(clock.slice(3)), 0, 0);

    return day;
  });

  return at;
}

/** sc-23284: a tile that narrows Events to no event says why, as an emptied tab does; Clear stays beside the line above. */
function TileNone({ words }: { words: { title: string; line: string } }) {
  return (
    <View style={styles.none} testID="events.guests.none">
      <Text size={18} weight="bold" accessibilityRole="header" style={styles.noneTitle}>
        {words.title}
      </Text>
      <Text size={15} weight="medium" style={styles.noneLine}>
        {words.line}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  none: { gap: tokens.spaceXs, paddingTop: tokens.spaceXxs },
  noneTitle: { letterSpacing: -0.18, lineHeight: 18 * 1.25 },
  noneLine: { color: tokens.colorInkSecondary, lineHeight: 15 * 1.45 },
  grow: { flex: 1, minWidth: 0 },
  page: { flex: 1, backgroundColor: tokens.colorCard },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  figures: { fontVariant: ['tabular-nums'] },
  blocks: { gap: LIST_GAP },
  searchBox: { flexDirection: 'row', flexGrow: 1, flexBasis: 220 },
  pane: { paddingBottom: tokens.space6xl * 2, gap: LIST_GAP },
  guests: { flexDirection: 'row', gap: tokens.spaceMd },
  guest: {
    flex: 1,
    minWidth: 0,
    gap: tokens.spaceHair,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
  guestOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccentTint },
  guestFigure: { lineHeight: 28 * 1.15 },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: tokens.spaceXs },
  figureLink: { minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  tileName: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  tileShown: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  said: { lineHeight: 14 * 1.45 },
});
