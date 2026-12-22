import { realtimeTopic } from '@soirely/api-client';
import {
  type Choice,
  type EventsFilters,
  type EventsSearch,
  type EventsTab,
  type GuestTile,
  NO_EVENTS_FILTERS,
  eventsSearchOf,
  firstDayOfWeek,
  followedIds,
  rememberEventsTab,
  rememberedEventsTab,
  roleHolds,
  serverClock,
  takesCardStep,
  wallDay,
  withFiguresFrom,
  withPastPage,
} from '@soirely/domain';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Dimensions,
  Keyboard,
  type LayoutChangeEvent,
  Platform,
  RefreshControl,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import {
  discardEventsLoadOnFailure,
  EVENTS_LOADING,
  eventsRead,
  initialEventsLoad,
  keepEventsLoad,
} from '../eventsRead.ts';
import { dateLocale } from '../i18n/index.ts';
import { DESTINATION_HREF } from '../kit/appNav.ts';
import { changeDatesHref, eventHref, guestsHref } from '../kit/eventNav.ts';
import { followReadingAgain } from '../followTopic.ts';
import { DUPLICATING } from '../kit/eventDuplicate.ts';
import { ENQUIRIES_HREF, enquiriesUnlocked } from '../kit/enquiries.ts';
import { takeDeleted } from '../kit/eventSaved.ts';
import { hasNoEvents } from '../kit/eventsOpen.ts';
import { barAwayForSearch } from '../kit/eventsSearchKeyboard.ts';
import { useServerNow } from '../kit/serverNow.ts';
import { useOffline, usePullToRefresh } from '../offline.ts';
import { afterFailedLoad } from '../offlineLoad.ts';
import { useSignedIn } from '../signedIn.ts';
import { tokens } from '../theme/tokens.ts';
import { AppFrame } from './AppFrame.tsx';
import { EventsFailed } from './Events.tsx';
import { EnquiriesWayIn } from './EnquiriesWayIn.tsx';
import {
  EventsFound,
  EventsGuestTiles,
  EventsHome,
  EventsSummary,
  type FoundLoad,
} from './EventsHome.tsx';
import {
  type Calendar,
  EventsFilterMenu,
  FilterButton,
  SearchField,
  SearchRow,
  useFilterWords,
} from './EventsSearch.tsx';
import { EventsFirstRun } from './EventsList.tsx';
import { useKeysOn, useSearchAtTop } from './eventsSearchKeyboard.ts';
import { type ListAndPageSpacing, ListAndPage, useListAndPageLayout } from './ListAndPage.tsx';
import { phoneTabBarClearance } from './TodayCover.tsx';
import { LIST_EDGES, LIST_GAP } from './listFrame.ts';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { NewEventScreen } from './NewEvent.tsx';
import { Text, type TextHandle } from './Text.tsx';
import { Arrived } from './Skeleton.tsx';
import { type Anchor, LoadingBlock, SunkTabs, PageToast, anchorUnder } from './Summary.tsx';

const PAST_PAGE = 10;

/** How often each event's guest figures are read again while no live line to the hub is open: a reply shows within 10 seconds (sc-3786). */
const FIGURES_AGAIN_MS = 10_000;

/** How long typing rests before it searches; Return searches at once. */
const SEARCH_PAUSE_MS = 300;

const SEARCH_WIDTH: Record<'phone' | 'tabletPortrait' | 'tabletLandscape', number | null> = {
  phone: null,
  tabletPortrait: 420,
  tabletLandscape: 440,
};

type Found =
  | { search: string; kind: 'loading' }
  | { search: string; kind: 'failed' }
  | ({ search: string; kind: 'loaded' } & FoundLoad);

function readerZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Events, `EventsHome-*` (sc-1593): the organisation's events; an event's page is pushed over it (sc-22103). The search and Filter stay while the person stays in Events (sc-30302). */
/** `searched` is the term it opens searched for, as Search's Show all opens it (sc-39534). */
export function EventsScreen({
  searched: opened = '',
  opensNew = false,
}: {
  searched?: string | undefined;
  /** Opened at /events/new: New event over the list (sc-48607). */
  opensNew?: boolean;
} = {}) {
  const { organisation } = useSignedIn();
  const read = eventsRead();
  const [openingReadKey] = useState(read.key);

  return (
    <EventsForOrganisation
      key={read.key}
      organisation={organisation}
      read={read}
      opened={read.key === openingReadKey ? opened : ''}
      opensNew={opensNew}
    />
  );
}

function EventsForOrganisation({
  organisation,
  read,
  opened,
  opensNew,
}: {
  organisation: ReturnType<typeof useSignedIn>['organisation'];
  read: ReturnType<typeof eventsRead>;
  opened: string;
  opensNew: boolean;
}) {
  const { t } = useTranslation();
  const { kind } = useListAndPageLayout(SPACING, 'nothing');
  const insets = useSafeAreaInsets();
  const underTabs = phoneTabBarClearance(insets.bottom);
  const organisationId = organisation?.id;
  const reads = organisation != null;
  const creates = organisation != null && roleHolds(organisation, 'events.create');
  const [deleted, setDeleted] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(opensNew);
  const [newKey, setNewKey] = useState(0);
  const newOpener = useRef<ViewInstance>(null);

  const [load, setLoad] = useState(() => initialEventsLoad(read));
  const [attempt, setAttempt] = useState(0);
  const title = useRef<TextHandle>(null);
  const now = useServerNow();
  const locale = dateLocale();
  const calendar: Calendar = {
    today: wallDay(now, readerZone()),
    firstDay: firstDayOfWeek(locale),
    locale,
  };
  const [typed, setTyped] = useState(opened);
  const [searched, setSearched] = useState(opened);
  const [filters, setFilters] = useState<EventsFilters>(NO_EVENTS_FILTERS);
  const [hosts, setHosts] = useState<readonly string[]>([]);
  const [found, setFound] = useState<Found | null>(null);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [menuAt, setMenuAt] = useState<Anchor | null>(null);
  const filterRef = useRef<ViewInstance>(null);
  const searchInput = useRef<TextInputInstance>(null);
  const searchBox = useRef<ViewInstance>(null);
  const listScroll = useRef<ScrollViewInstance>(null);
  const listHeightBeforeKeyboard = useRef<{ screenHeight: number; height: number }>(null);
  const searchKeysUp = useKeysOn(searchInput);
  const filterWords = useFilterWords(filters, locale);
  // The rows stay in place while they reload; a failed load gives way to loading.
  const reload = useCallback(() => {
    setLoad((before) =>
      before.kind === 'loaded' ? { ...before, refreshing: true } : EVENTS_LOADING,
    );
    setAttempt((n) => n + 1);
  }, []);

  const { watch, freshen, stale } = useOffline({
    loaded: load.kind === 'loaded',
    since: load.kind === 'loaded' ? load.at : null,
    reload,
    focusTitle: () => moveScreenReaderFocus(title.current),
  });
  const pull = usePullToRefresh(load.kind === 'loaded' && load.refreshing, stale?.retry ?? freshen);

  const searchOff = stale != null;
  const showsSearch = load.kind === 'loaded' && !hasNoEvents(load);
  const portraitSearch = barAwayForSearch(
    Platform.OS,
    kind === 'phone',
    true,
    Dimensions.get('screen'),
  );
  const keyboardSearch =
    reads && showsSearch && !searchOff && !newOpen && portraitSearch && searchKeysUp;
  const searchRest = useSearchAtTop(
    listScroll,
    keyboardSearch ? searchBox : null,
    undefined,
    listHeightBeforeKeyboard,
  );
  function recordListLayout({ nativeEvent: { layout } }: LayoutChangeEvent) {
    if (Keyboard.isVisible()) return;
    const { height: screenHeight } = Dimensions.get('screen');
    const before = listHeightBeforeKeyboard.current;
    // Android can lay out the smaller list before it reports that the keyboard opened.
    const height =
      before?.screenHeight === screenHeight
        ? Math.max(before.height, layout.height)
        : layout.height;
    listHeightBeforeKeyboard.current = { screenHeight, height };
  }
  const search = searchOff
    ? null
    : eventsSearchOf({ q: searched, filters }, calendar.today, calendar.firstDay);
  const searchKey = search == null ? null : JSON.stringify(search);

  useEffect(() => {
    if (typed === searched) return;
    const wait = setTimeout(() => setSearched(typed), SEARCH_PAUSE_MS);

    return () => clearTimeout(wait);
  }, [typed, searched]);

  useEffect(() => {
    if (organisationId == null || !reads || attempt === 0) return;
    let live = true;

    api.eventHosts(organisationId).then(
      (names) => live && setHosts(names),
      () => undefined,
    );

    return () => {
      live = false;
    };
  }, [organisationId, reads, attempt]);

  useEffect(() => {
    if (organisationId == null || searchKey == null) return;
    let live = true;

    watch(api.searchedEvents(organisationId, JSON.parse(searchKey) as EventsSearch)).then(
      ({ unfinished, past }) =>
        live &&
        setFound({ search: searchKey, kind: 'loaded', unfinished, past, at: serverClock.now() }),
      () => live && setFound({ search: searchKey, kind: 'failed' }),
    );

    return () => {
      live = false;
    };
  }, [organisationId, searchKey, searchAttempt, watch]);

  const clearSearch = () => {
    setTyped('');
    setSearched('');
  };

  const [tile, setTile] = useState<GuestTile | null>(null);
  const [tab, setTab] = useState<EventsTab>(() =>
    organisationId == null ? 'upcoming' : rememberedEventsTab(organisationId),
  );

  useFocusEffect(
    useCallback(() => {
      const gone = takeDeleted();
      setDeleted(gone);
      // Back from an event's page lands on the tab that now holds it.
      if (organisationId != null) {
        setTab(rememberedEventsTab(organisationId));
      }
      // A load already out may have left before the delete, so it cannot be joined.
      if (gone != null) reload();
      else freshen();
    }, [reload, freshen, organisationId, setTab]),
  );

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') freshen();
    });

    return () => listener.remove();
  }, [freshen]);

  useEffect(() => {
    if (organisationId == null || !reads || attempt === 0) return;
    let live = true;
    const previous = read.load;

    watch(
      Promise.all([
        api.unfinishedEvents(organisationId),
        api.events(organisationId, { finished: true, itemsPerPage: PAST_PAGE }),
      ]),
    ).then(
      ([unfinished, past]) => {
        if (!live) return;
        const loaded = {
          unfinished,
          past: past.events,
          pastTotal: past.total,
          pastPages: 1,
          at: serverClock.now(),
        };
        setLoad(keepEventsLoad(read, loaded));
      },
      (error: unknown) => {
        if (!live) return;
        discardEventsLoadOnFailure(read, previous, error);
        setLoad((before) =>
          afterFailedLoad(
            before.kind === 'loaded' ? { ...before, refreshing: false } : before,
            error,
            { kind: 'failed' },
          ),
        );
      },
    );

    return () => {
      live = false;
    };
  }, [organisationId, reads, attempt, read, watch]);

  const followed =
    load.kind === 'loaded' && organisationId != null ? followedIds(load.unfinished).join(',') : '';

  useEffect(() => {
    if (organisationId == null || followed === '') return;
    const ids = followed.split(',');
    let live = true;
    const readFigures = () =>
      api.unfinishedEvents(organisationId).then(
        (figures) => {
          if (!live) return;
          setLoad((before) =>
            before.kind === 'loaded'
              ? {
                  ...before,
                  unfinished: withFiguresFrom(before.unfinished, figures),
                }
              : before,
          );
          setFound((before) =>
            before?.kind === 'loaded'
              ? { ...before, unfinished: withFiguresFrom(before.unfinished, figures) }
              : before,
          );
        },
        () => undefined,
      );
    const stop = followReadingAgain(
      ids.flatMap((id) => [realtimeTopic('EventHeadcount', id), realtimeTopic('EventCheckIn', id)]),
      () => api.headcountsSubscription(organisationId, ids),
      () => void readFigures(),
      FIGURES_AGAIN_MS,
    );

    return () => {
      live = false;
      stop();
    };
  }, [organisationId, followed]);

  const [more, setMore] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [moreShown, setMoreShown] = useState<string | null>(null);
  const showMore = () => {
    if (organisationId == null || load.kind !== 'loaded') return;
    const loaded = load;

    setMore('loading');
    api
      .events(organisationId, {
        finished: true,
        page: loaded.pastPages + 1,
        itemsPerPage: PAST_PAGE,
      })
      .then(
        (page) => {
          const paged = withPastPage(loaded, page, PAST_PAGE);

          setLoad(paged.load);
          setMoreShown(t('eventsScreen.moreShown', { count: paged.added }));
          setMore('idle');
        },
        () => setMore('failed'),
      );
  };

  if (organisation != null && !reads) {
    return <Redirect href={DESTINATION_HREF.home} />;
  }

  const newEvent = () => {
    setNewKey((was) => was + 1);
    setNewOpen(true);
  };
  const closeNew = () => {
    setNewOpen(false);
    if (opensNew && router.canGoBack()) router.back();
  };
  const createdNew = (eventId: string) => {
    setNewOpen(false);
    if (opensNew) router.replace(eventHref(eventId));
    else router.push(eventHref(eventId));
  };
  const openEvent = (id: string, fromHappeningNow: boolean) => {
    setDeleted(null);
    router.push(eventHref(id, fromHappeningNow));
  };
  const openFigure = (id: string, filter: Choice) => {
    setDeleted(null);
    router.push(guestsHref(id, filter));
  };

  const searchRow = (off: boolean, filterUnseen = false) => (
    <SearchRow
      offline={searchOff}
      withBand
      field={
        <SearchField
          ref={searchInput}
          boxRef={searchBox}
          typed={typed}
          off={off}
          width={SEARCH_WIDTH[kind]}
          onTyped={setTyped}
          onSearch={() => setSearched(typed)}
          onClear={clearSearch}
        />
      }
      filter={
        <FilterButton
          ref={filterRef}
          {...filterWords}
          wraps={SEARCH_WIDTH[kind] == null}
          off={off}
          open={menuAt != null}
          onPress={() => anchorUnder(filterRef, setMenuAt)}
          unseen={filterUnseen}
        />
      }
    />
  );
  const results =
    search == null ? null : found == null ||
      found.kind === 'loading' ||
      (found.kind === 'failed' && found.search !== searchKey) ? (
      <LoadingBlock words={t('eventsScreen.loading')} />
    ) : found.kind === 'failed' ? (
      <EventsFailed
        onRetry={() => {
          setFound({ search: found.search, kind: 'loading' });
          setSearchAttempt((n) => n + 1);
        }}
        testID="events.search.retry"
      />
    ) : (
      <EventsFound
        kind={kind}
        found={found}
        typed={searched}
        filters={filters}
        onOpen={openEvent}
        onFigure={openFigure}
        onClearSearch={clearSearch}
        onClearFilters={() => setFilters(NO_EVENTS_FILTERS)}
      />
    );

  const tiles =
    load.kind !== 'loaded' ? null : (
      <EventsGuestTiles
        load={load}
        chosen={tile}
        onTile={(next) => setTile(tile === next ? null : next)}
      />
    );
  const list = !reads ? null : load.kind === 'loading' ? (
    <View style={styles.loading}>
      {searchRow(true, true)}
      <SunkTabs />
      <LoadingBlock words={t('eventsScreen.loading')} />
    </View>
  ) : load.kind === 'failed' ? (
    <EventsFailed onRetry={reload} testID="events.retry" />
  ) : (
    <Arrived style={styles.stack}>
      {showsSearch ? (
        <>
          {tiles}
          {searchRow(results == null && searchOff)}
        </>
      ) : (
        <EventsFirstRun wide={kind !== 'phone'} onCreate={creates ? newEvent : undefined} />
      )}
      <EventsFilterMenu
        at={menuAt}
        onAt={setMenuAt}
        opener={filterRef}
        filters={filters}
        onFilters={setFilters}
        hosts={hosts}
        calendar={calendar}
      />
    </Arrived>
  );
  const anchoredRows =
    reads && load.kind === 'loaded' && showsSearch ? (
      <Arrived style={styles.afterSearch}>
        {results ?? (
          <EventsHome
            kind={kind}
            load={load}
            tab={tab}
            onTab={(next) => {
              if (organisationId != null) rememberEventsTab(organisationId, next);
              setTab(next);
            }}
            onOpen={openEvent}
            onFigure={openFigure}
            takes={(id, action) => {
              const listed = [...load.unfinished, ...load.past].find((event) => event.id === id);

              return listed != null && takesCardStep(listed, action);
            }}
            onStep={(event, step) => {
              const id = encodeURIComponent(event.id);

              if (step.action === 'changeDates') {
                setDeleted(null);
                router.push(changeDatesHref(event.id));
              } else if (step.action === 'duplicate') {
                setDeleted(null);
                router.push(`/events/${id}?${DUPLICATING}=1`);
              } else {
                openEvent(event.id, event.phase === 'happening_now');
              }
            }}
            more={more}
            shown={moreShown}
            onShowMore={showMore}
            tile={tile}
            onClearTile={() => setTile(null)}
          />
        )}
      </Arrived>
    ) : null;
  const wayIn = enquiriesUnlocked(organisation) && (
    <EnquiriesWayIn onPress={() => router.push(ENQUIRIES_HREF)} />
  );
  const firstVisit = load.kind === 'loaded' && hasNoEvents(load);
  const underTitle =
    !reads || load.kind !== 'loaded' ? null : !firstVisit ? (
      <EventsSummary load={load} />
    ) : load.refreshing ? (
      <Text
        size={tokens.typeBodyPhone.size}
        muted
        style={styles.underTitle}
        accessibilityRole="text"
        testID="events.refreshing"
      >
        {t('eventsScreen.refreshing')}
      </Text>
    ) : null;

  return (
    <AppFrame
      current="events"
      top="scrolls"
      title={t('eventsScreen.title')}
      titleRef={title}
      offline={stale}
      anchorOfflineRows
      underTitle={underTitle}
      primary={
        creates
          ? {
              label: t('eventsScreen.newEvent'),
              onPress: newEvent,
              testID: 'events.new',
              ref: newOpener,
            }
          : undefined
      }
      listUnderTabs
      hidePhoneTabs={keyboardSearch}
    >
      <ListAndPage
        kind={kind}
        hideListScrollIndicator={keyboardSearch}
        listScrollRef={listScroll}
        onListLayout={portraitSearch ? recordListLayout : undefined}
        listContentStyle={
          searchRest == null
            ? undefined
            : {
                paddingBottom: searchRest.covered + tokens.space6xl,
                minHeight: searchRest.minHeight,
              }
        }
        list={
          <>
            {wayIn}
            {list}
          </>
        }
        listRefresh={reads && load.kind === 'loaded' ? <RefreshControl {...pull} /> : undefined}
        page={null}
        pageInFront={false}
        pageless
        offlineAnchoredRows={anchoredRows}
        pageKey=""
        back={{ label: t('eventsScreen.back'), onPress: () => undefined, testID: 'events.back' }}
        spacing={SPACING}
      />
      {deleted != null && (
        <PageToast
          words={t('eventDelete.deleted', { event: deleted })}
          onClose={() => setDeleted(null)}
          bottom={
            kind === 'phone'
              ? underTabs + tokens.spaceMd
              : kind === 'tabletLandscape'
                ? Math.max(insets.bottom, tokens.spaceLg) - Math.max(insets.bottom, tokens.spaceMd)
                : Math.max(insets.bottom, tokens.spaceLg)
          }
        />
      )}
      {organisation != null && creates && (
        <NewEventScreen
          key={`${organisation.id}:${newKey}`}
          open={newOpen}
          organisation={organisation}
          opener={newOpener}
          onClose={closeNew}
          onCreated={createdNew}
        />
      )}
    </AppFrame>
  );
}

const styles = StyleSheet.create({
  stack: { gap: LIST_GAP },
  afterSearch: { marginTop: LIST_GAP },
  underTitle: { marginTop: tokens.spaceHair },
  loading: { gap: LIST_GAP },
  phone: { ...LIST_EDGES.phone, gap: LIST_GAP, paddingBottom: tokens.space6xl * 2 },
  portrait: { ...LIST_EDGES.tabletPortrait, gap: LIST_GAP, paddingBottom: tokens.space6xl * 2 },
  landscape: { ...LIST_EDGES.tabletLandscape, gap: LIST_GAP },
  column: { gap: LIST_GAP, paddingBottom: tokens.space6xl * 2 },
});

const SPACING: ListAndPageSpacing = {
  phone: styles.phone,
  tabletPortrait: styles.portrait,
  landscape: styles.landscape,
  column: styles.column,
  listWidth: 360,
  between: tokens.spaceXxl,
};
