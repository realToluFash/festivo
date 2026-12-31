import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';

import { useShell } from '../../components/settingsShell.ts';
import { dateLocale } from '../../i18n/index.ts';
import { goBack } from '../DemoScreen.tsx';
import { AssistantProvider, useAssistant } from '../assistant/AssistantState.tsx';
import { DraftProvider, useDraftMessage } from '../assistant/DraftState.tsx';
import { InsideEvent } from '../doorCode/Inside.tsx';
import { AREA_WORDS } from '../doorCode/RedeemModel.ts';
import { EventScreen } from '../events/EventPage.tsx';
import { OfflineBand } from '../events/EventsList.tsx';
import { EventsShell } from '../events/Route.tsx';
import { floorOverviewOf, floorWayInStateOf } from '../floor/floorWayInBoards.ts';
import { wentOverviewOf, wentRowStateOf } from '../service/HowServiceWentRowBoards.ts';
import { nightOf, rowLineOf } from '../myNight/myNightModel.ts';
import { EVENT } from './stationModel.ts';
import { rowAreasOf, rowDatesOf, wayInAssistantOf } from './wayInAssistant.ts';
import { overviewOf, wayInStateOf } from './wayInBoards.ts';
import { ORGANISER_EVENT, type ServiceLink, type WayInOverview, readsAt } from './wayInShown.ts';

/** /demo/kitchen-way-in: the event's Overview with Kitchen station under Your night, or in its place (sc-95382). */
export function WayInRoute() {
  const { state } = useLocalSearchParams<{ state?: string }>();

  return <WayIn key={state} shown={overviewOf(wayInStateOf(state))} />;
}

/** /demo/floor-way-in: the same Overview, its states drawn for Floor (sc-98893). */
export function FloorWayInRoute() {
  const { state } = useLocalSearchParams<{ state?: string }>();

  return <WayIn key={state} shown={floorOverviewOf(floorWayInStateOf(state))} />;
}

/** /demo/how-service-went-row: the same Overview once service has ended, with How service went (sc-4029). */
export function WentRowRoute() {
  const { state } = useLocalSearchParams<{ state?: string }>();

  return <WayIn key={state} shown={wentOverviewOf(wentRowStateOf(state))} />;
}

function WayIn({ shown }: { shown: WayInOverview }) {
  return (
    <EventsShell>
      <Asks shown={shown} />
    </EventsShell>
  );
}

function Asks({ shown }: { shown: WayInOverview }) {
  const { tell } = useShell();
  const [{ start, draft }] = useState(() => wayInAssistantOf(shown));

  return (
    <AssistantProvider start={start}>
      <DraftProvider start={draft} onChip={tell}>
        {shown.page === 'organiser' ? (
          <OrganiserOverview shown={shown} />
        ) : (
          <RowListOverview shown={shown} />
        )}
      </DraftProvider>
    </AssistantProvider>
  );
}

/** The Offline band's read, until the connection comes back, which also turns Ask on again. */
function useOffline(shown: WayInOverview): WayInOverview['offline'] {
  const assistant = useAssistant();
  const [back, setBack] = useState(false);
  const backIn = shown.offline?.backIn;
  const reconnect = useEffectEvent(() => {
    setBack(true);
    assistant?.setOffline(false);
  });

  useEffect(() => {
    if (backIn == null) return;
    const timer = setTimeout(() => reconnect(), backIn);

    return () => clearTimeout(timer);
  }, [backIn]);

  return back ? undefined : shown.offline;
}

/** The row list has no New message to fill, so Use it in Messages leaves the assistant and says so, as its Messages does. */
function useMessagesElsewhere() {
  const { tell } = useShell();
  const register = useDraftMessage()?.register;
  const setOpen = useAssistant()?.setOpen;

  useEffect(() => {
    register?.({
      fields: null,
      shown: false,
      beside: true,
      open: () => {
        setOpen?.(false);
        tell(`${AREA_WORDS.messages} has its own design.`);
      },
      set: () => undefined,
      toSubject: () => undefined,
      keepFocus: () => undefined,
    });
  }, [register, setOpen, tell]);
}

/** No row until the read answers; then the line, the next one when a move or a read lands, and none once a read is refused. */
function useLine(link: ServiceLink | null): string | null {
  const waits = link?.answersIn;
  const moves = link?.moves;
  const goes = link?.goesIn;
  const [answered, setAnswered] = useState(waits == null);
  const [gone, setGone] = useState(false);
  const [line, setLine] = useState(link?.line ?? null);

  useEffect(() => {
    if (waits == null) return;
    const timer = setTimeout(() => setAnswered(true), waits);

    return () => clearTimeout(timer);
  }, [waits]);

  useEffect(() => {
    if (moves == null) return;
    const timer = setTimeout(() => setLine(moves.line), moves.in);

    return () => clearTimeout(timer);
  }, [moves]);

  useEffect(() => {
    if (goes == null) return;
    const timer = setTimeout(() => setGone(true), goes);

    return () => clearTimeout(timer);
  }, [goes]);

  return answered && !gone ? line : null;
}

function row(link: ServiceLink | null, line: string | null) {
  return link == null || line == null
    ? undefined
    : {
        line,
        onOpen: () => router.push(link.href as Href),
        fades: link.answersIn != null,
      };
}

function useRows(shown: WayInOverview) {
  const night = nightOf(shown.night);
  const stationLine = useLine(shown.station);
  const floorLine = useLine(shown.floor);
  const station = row(shown.station, stationLine);
  const floor = row(shown.floor, floorLine);
  const went = row(shown.went ?? null, shown.went?.line ?? null);

  return {
    ...(shown.rostered && {
      night: {
        line: rowLineOf(night),
        onOpen: () => router.push(`/demo/my-night?state=${shown.night}` as Href),
      },
    }),
    ...(station != null && { station }),
    ...(floor != null && { floor }),
    ...(went != null && { went }),
  };
}

function OrganiserOverview({ shown }: { shown: Extract<WayInOverview, { page: 'organiser' }> }) {
  const rows = useRows(shown);

  return (
    <EventScreen
      id={ORGANISER_EVENT}
      state={null}
      area={null}
      clock={shown.now}
      reader={readsAt(shown)}
      {...rows}
    />
  );
}

function RowListOverview({ shown }: { shown: Extract<WayInOverview, { page: 'rows' }> }) {
  const [at, setAt] = useState<'overview' | 'people'>('overview');
  const night = nightOf(shown.night);
  const rows = useRows(shown);
  const offline = useOffline(shown);
  useMessagesElsewhere();
  const dates = useMemo(() => rowDatesOf(shown.now), [shown.now]);

  return (
    <InsideEvent
      at={at}
      role={shown.role}
      who={shown.who}
      locale={dateLocale()}
      shown={{
        id: 'evt-adaeze-tunde',
        name: EVENT,
        day: '2026-11-07',
        starts: '17:00',
        ends: { date: '2026-11-08', time: '01:00' },
        venue: 'The Ashcombe Rooms, London',
        job: shown.rostered ? night.job : null,
      }}
      {...rows}
      {...(offline != null && {
        band: (
          <OfflineBand
            at={offline.at}
            onRetry={() => router.setParams({ state: offline.answered })}
          />
        ),
      })}
      asks={rowAreasOf(shown)}
      dates={dates}
      onAt={setAt}
      onSignOut={goBack}
      onAccount={() => router.push('/demo/settings/account?as=noOrg')}
    />
  );
}
