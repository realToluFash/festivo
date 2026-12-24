import type { CalendarFeedLink } from '@soirely/api-client';
import { firstDayOfWeek, wallDay } from '@soirely/domain';
import { type Href, router, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import {
  type BoardLoad,
  type BoardStart,
  CalendarBoard,
  type ShowParts,
} from '../../components/CalendarBoard.tsx';
import { type ShowChoice, Subscribe } from '../../components/CalendarControls.tsx';
import {
  DayRow,
  MilestoneLead,
  type RowProps,
  RowLine,
  YouTag,
  leadSide,
} from '../../components/CalendarDay.tsx';
import { CalendarFeed, type FeedSource } from '../../components/CalendarSubscribe.tsx';
import { onArrival } from '../../components/arrivalFocus.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { PHONE_TAB_BAR, PhoneTabBar, TabBarFade } from '../../components/TodayCover.tsx';
import { type Item as ProductItem, nothingToShow } from '../../kit/calendar.ts';
import { tokens } from '../../theme/tokens.ts';
import { useCurrentPlace } from '../OrgSwitcher.tsx';
import { SAMPLE } from '../samples.ts';
import { openEvent } from '../events/openEvent.ts';
import { CLOCKS, READER_ZONE } from '../events/EventsSample.ts';
import { W } from '../events/EventsWords.ts';
import { Landscape, ListTopEnd, OrgPill, PortraitTop } from '../settings/Frame.tsx';
import {
  type CalEvent,
  type CalendarState,
  type Feed,
  NOW,
  type Show,
  type Start,
  calendarEvents,
  daysOf,
  itemHref,
  needsLabel,
  needsLanding,
  needsWhen,
  opensApp,
  overdueIn,
  sampleOf,
  showWords,
  startOf,
} from './CalendarModel.ts';
import { calendarOf, orgDays, orgsOf } from './CalendarOrgs.ts';
import { CW } from './CalendarWords.ts';
import { kindOf, useShell } from '../../components/settingsShell.ts';
import { SwitchedNotice } from '../../components/SwitchedNotice.tsx';
import { ListTop } from '../../components/ListTop.tsx';
import { sideInsets } from '../../components/bodyEdges.ts';
import { LIST_EDGES } from '../../components/listFrame.ts';
import { dateLocale } from '../../i18n/index.ts';
import { withFrom } from '../events/opener.ts';

/** The demo keeps its own place, so it never moves the real Calendar's. */
const DEMO_PERSON = 'demo';
const TODAY = wallDay(CLOCKS.reader, READER_ZONE);
const RETRY_MS = 900;

const LINKS = [
  'https://soirely.app/api/calendar-feeds/pV3kQ8sLm2Xr7TnB0cYw5Hd9JfAe4GuZ1oKi6bRtNqM.ics',
  'https://soirely.app/api/calendar-feeds/Zt4bWq9Lr2Hk7Vx0Ns5Jd8Fc3Gm6Pa1YuEo4TiRyQwB.ics',
].map((url) => ({ url, webcal: url.replace(/^https:/, 'webcal:') }));

const NEEDS_LATE = (item: ProductItem) => overdueIn(item, 'needs');

/** A row under Only what needs you: the title and You, its time (the clock and Overdue once due), then the event it is for. */
function NeedsRow({ item, locale, big, onOpen }: RowProps) {
  const late = overdueIn(item, 'needs');

  return (
    <DayRow
      item={item}
      big={big}
      lead={<MilestoneLead item={item} side={leadSide(big)} />}
      tag={<YouTag />}
      label={needsLabel(item, locale)}
      onOpen={onOpen}
    >
      <View style={styles.when}>
        {late && <Glyph name="clock" size={13} ink={tokens.colorBroken} weight={2.4} />}
        <RowLine words={needsWhen(item, locale)} figures late={late} />
      </View>
      {item.kind !== 'consultation' && <RowLine words={item.event.name} />}
    </DayRow>
  );
}

/** The organisation being looked at in the states that have two, loading each time it is switched to. */
function useCalendarOrg(state: CalendarState | null) {
  const place = useCurrentPlace();
  const orgs = orgsOf(state);
  const org = orgs?.find((one) => one.place.id === place?.id) ?? orgs?.[0] ?? null;
  const id = org?.place.id ?? null;
  const [shown, setShown] = useState({ id: orgs?.[0].place.id ?? null, switched: false });
  const loading = shown.id !== id;

  useEffect(() => {
    if (!loading) return undefined;
    const wait = setTimeout(() => setShown({ id, switched: true }), RETRY_MS);

    return () => clearTimeout(wait);
  }, [loading, id]);

  return { org, loading, switched: loading || shown.switched };
}

const openItem = (item: ProductItem) => router.push(withFrom(itemHref(item), 'calendar') as Href);

/** After a switch the board opens on the view and month it kept, as the product's does. */
function startIn(start: Start, settled: boolean, switched: boolean): BoardStart {
  if (switched) return { view: null, at: null, open: null, menu: false };

  return settled ? start : { ...start, open: null, menu: false };
}

/** The Calendar in B, weeks as lanes, on the demo's sample: every state the AC names, by ?state=. */
export function CalendarPage({ state }: { state: CalendarState | null }) {
  const { t } = useTranslation();
  const shell = useShell();
  const insets = useSafeAreaInsets();
  const phone = shell.layout === 'phone';
  const locale = dateLocale();
  const firstDay = firstDayOfWeek(locale);
  const start = useMemo(() => startOf(state, TODAY), [state]);
  const { org, loading, switched } = useCalendarOrg(state);
  const own = useMemo(() => (org == null ? null : calendarOf(org)), [org]);
  const events = useMemo(
    () => (own == null ? calendarEvents(sampleOf(state), NOW, start.needs) : own.events),
    [own, state, start],
  );
  const boardDays = useCallback(
    (given: readonly CalEvent[], show: Show) =>
      own == null ? daysOf(given, show) : orgDays(own, show),
    [own],
  );

  const [feed, setFeed] = useState(start.feed != null);
  const [feedStart, setFeedStart] = useState<Feed>(start.feed ?? 'panel');
  const [load, setLoad] = useState<BoardLoad>(start.load);
  const [show, setShow] = useState<Show>(start.show);
  const [settled, setSettled] = useState(start.load !== 'loaded');
  const subscribeRef = useRef<ViewInstance>(null);
  const navigation = useNavigation<Parameters<typeof onArrival>[0]>();
  const tell = shell.tell;

  useEffect(() => {
    if (settled) return undefined;

    return onArrival(navigation, () => setSettled(true));
  }, [navigation, settled]);

  const retry = () => {
    setLoad('loading');
    setTimeout(() => setLoad('loaded'), RETRY_MS);
  };
  const subscribe = () => {
    setFeedStart('panel');
    setFeed(true);
  };
  const closeFeed = useCallback(() => setFeed(false), []);
  const reads = useRef(0);
  const source = useMemo<FeedSource>(
    () => ({
      ...(state === 'subscribeLoading' || state === 'subscribeUnreadable'
        ? {}
        : { known: LINKS[0]! }),
      read: () => {
        reads.current += 1;
        if (state === 'subscribeLoading') return new Promise<CalendarFeedLink>(() => undefined);
        if (state === 'subscribeUnreadable' && reads.current === 1)
          return Promise.reject(new Error());
        return Promise.resolve(LINKS[0]!);
      },
      reset: async () => LINKS[1]!,
      openInApp: async () => {
        if (!opensApp(state)) throw new Error();
        setFeed(false);
        tell(CW.openApp);
      },
    }),
    [state, tell],
  );

  const choices = useMemo<ShowChoice<Show>[]>(
    () => [
      { value: 'all', word: t('calendar.showAll') },
      { value: 'events', word: t('calendar.showEvents') },
      { value: 'needs', word: CW.showNeedsYou },
    ],
    [t],
  );
  const partsOf = useCallback(
    (show: Show): ShowParts =>
      show === 'needs'
        ? {
            Row: NeedsRow,
            lateOf: NEEDS_LATE,
            ...showWords(show),
            everyMonth: true,
            landing: needsLanding,
          }
        : showWords(show),
    [t],
  );

  const foot = Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg);
  const bottom = phone ? foot + PHONE_TAB_BAR + tokens.space3xl : insets.bottom + tokens.space3xl;

  const title = (
    <ListTop
      kind={kindOf(shell.layout)}
      title={t('calendar.title')}
      pill={<OrgPill />}
      bell={<ListTopEnd />}
      beside={<Subscribe phone={phone} onPress={subscribe} ref={subscribeRef} />}
    />
  );

  const board = (
    <CalendarBoard
      key={`${settled ? 'settled' : 'opening'}:${org?.place.id ?? ''}`}
      load={settled && !loading ? load : 'loading'}
      events={events}
      empty={nothingToShow(events, own?.consultations ?? [])}
      daysOf={boardDays}
      choices={choices}
      firstShow={show}
      onShow={setShow}
      partsOf={partsOf}
      layout={shell.layout}
      today={TODAY}
      readerZone={READER_ZONE}
      now={NOW}
      locale={locale}
      firstDay={firstDay}
      personId={DEMO_PERSON}
      start={startIn(start, settled, switched)}
      bottom={bottom}
      head={
        <>
          {title}
          <SwitchedNotice />
        </>
      }
      onOpen={openItem}
      onRetry={retry}
      onCreate={
        state === 'noneAsk' || org?.place.role === 'Member'
          ? undefined
          : () => tell(`${W.firstRunCreate} has its own design.`)
      }
    />
  );

  const feedPanel = (
    <CalendarFeed
      open={feed}
      onClose={closeFeed}
      opener={subscribeRef}
      phone={phone}
      upright={shell.layout === 'portrait'}
      organisationName={org?.place.name ?? SAMPLE.organisation}
      source={source}
      start={feedStart}
    />
  );

  if (shell.layout === 'landscape')
    return (
      <Landscape
        column={null}
        at="Calendar"
        overlay={feedPanel}
        events={org?.events.length === 0 ? [] : undefined}
        role={org?.place.role}
      >
        <View style={[styles.grow, LIST_EDGES.tabletLandscape]}>{board}</View>
      </Landscape>
    );

  if (shell.layout === 'portrait')
    return (
      <View style={styles.page}>
        <PortraitTop at="Calendar" />
        <View style={[styles.grow, LIST_EDGES.tabletPortrait]}>{board}</View>
        {feedPanel}
      </View>
    );

  return (
    <View style={styles.page}>
      <View style={{ height: insets.top }} />
      <View style={[styles.grow, sideInsets('phone', insets)]}>
        <View style={[styles.grow, LIST_EDGES.phone]}>{board}</View>
      </View>
      <TabBarFade />
      <PhoneTabBar bottom={foot} onTab={shell.onTab} at="Calendar" />
      {feedPanel}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.colorCard },
  grow: { flex: 1 },
  when: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxs },
});
