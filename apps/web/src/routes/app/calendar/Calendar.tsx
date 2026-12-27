import { type CalendarConsultation, type ListedEvent } from '@soirely/api-client';
import {
  CALENDAR_SHOWS,
  type CalendarShow,
  type EventPhase,
  calendarDays,
  calendarPlaceKey,
  calledOff,
  inMonth,
  serverClock,
  shownPhase,
  wallDay,
} from '@soirely/domain';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { type BoardStart, CalendarBoard, CalendarTop } from '../../../components/CalendarBoard.tsx';
import { CalendarSubscribe, type FeedSource } from '../../../components/CalendarSubscribe.tsx';
import {
  type CalEvent,
  type CalendarFrame,
  type Item,
  CalendarFrameContext,
  firstOf,
  readKept,
} from '../../../components/calendarWeeks.ts';
import { needsLens } from '../../../components/calendarNeeds.tsx';
import { Refreshing } from '../../../components/OfflineBand.tsx';
import { DeskPage } from '../../../components/SettingsParts.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { listPhase } from '../../../eventsList.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { useDeskLayers } from '../../../layers.ts';
import { meshFor } from '../../../mesh.ts';
import { keepsWhatLoaded, useOffline } from '../../../offline.ts';
import { useServerNow } from '../../../serverNow.ts';
import { can, useSession } from '../../../session.ts';
import { EventsFirstRun } from '../../../components/EventsList.tsx';

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'loaded'; events: ListedEvent[]; consultations: CalendarConsultation[]; at: Date };

/** The Calendar at a desk in A · Weeks as lanes, as the design demo's /demo/calendar draws it (sc-30413). */
export function Calendar() {
  const session = useSession();
  const organisation = session.organisation;
  const [show, setShow] = useState<CalendarShow>('all');

  if (organisation == null) return null;

  return (
    <CalendarOf
      key={`${session.userId}/${organisation.id}`}
      kept={calendarPlaceKey(session.userId)}
      organisationId={organisation.id}
      organisationName={organisation.name}
      show={show}
      onShow={setShow}
      creates={can(session, 'events.create')}
    />
  );
}

function CalendarOf({
  kept,
  organisationId,
  organisationName,
  show: shown,
  onShow,
  creates,
}: {
  kept: string;
  organisationId: string;
  organisationName: string;
  /** Show, kept by the page above so switching organisation, which remounts this, keeps it. */
  show: CalendarShow;
  onShow: (show: CalendarShow) => void;
  creates: boolean;
}) {
  const { t } = useTranslation();
  const desk = useDeskTop();
  const now = useServerNow();
  const zone = readerZone();
  const today = wallDay(now, zone);
  const locale = dateLocale();
  const { layers, covered, setHost } = useDeskLayers();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [feed, setFeed] = useState(false);
  const [start] = useState<BoardStart<CalendarShow>>(() => {
    const place = readKept(kept);

    return {
      view: place?.view ?? 'month',
      at: place == null || inMonth(today, place.month) ? today : firstOf(place.month),
      show: shown,
      menu: false,
      open: null,
    };
  });
  const title = useRef<HTMLHeadingElement>(null);
  const subscribe = useRef<HTMLButtonElement>(null);
  const { watch, refreshing } = useOffline({
    loaded: load.kind === 'loaded',
    reload: () => setRefresh((n) => n + 1),
    title,
  });

  useEffect(() => {
    let current = true;

    watch(
      Promise.all([api.allEvents(organisationId), api.calendarConsultations(organisationId)]),
    ).then(
      ([events, consultations]) =>
        current && setLoad({ kind: 'loaded', events, consultations, at: serverClock.now() }),
      (error: unknown) =>
        current &&
        setLoad((was) =>
          was.kind === 'loaded' && keepsWhatLoaded(error) ? was : { kind: 'failed' },
        ),
    );

    return () => {
      current = false;
    };
  }, [organisationId, attempt, refresh, watch]);

  const events = useMemo(
    () =>
      load.kind === 'loaded'
        ? load.events.map((event) => calEvent(event, shownPhase(event, load.at, now)))
        : [],
    [load, now],
  );
  const consultations = useMemo(() => (load.kind === 'loaded' ? load.consultations : []), [load]);
  const frame = useMemo<CalendarFrame>(() => ({ now, today, zone, linkOf }), [now, today, zone]);
  const needs = useMemo(() => needsLens(t, frame, locale), [t, frame, locale]);
  const source = useMemo<FeedSource>(
    () => ({
      read: () => api.calendarFeed(organisationId),
      reset: () => api.resetCalendarFeed(organisationId),
      copy: (url) => navigator.clipboard.writeText(url),
    }),
    [organisationId],
  );

  return (
    <DeskPage layers={layers}>
      <CalendarFrameContext value={frame}>
        <div className="ev cal-page" inert={covered}>
          <div className="rn-stack">{desk.above}</div>
          <CalendarTop
            titleRef={title}
            subscribe={subscribe}
            onSubscribe={() => setFeed(true)}
            bell={desk.bell}
          >
            {refreshing && <Refreshing />}
          </CalendarTop>
          {desk.said}
          {load.kind === 'loaded' && events.length === 0 && consultations.length === 0 ? (
            <div className="cal-first">
              <EventsFirstRun create={creates ? '/app/events/new' : undefined} />
            </div>
          ) : (
            <CalendarBoard
              start={start}
              kept={kept}
              events={events}
              load={load.kind}
              shows={CALENDAR_SHOWS}
              onShow={onShow}
              showWords={{
                all: t('calendar.showAll'),
                events: t('calendar.showEvents'),
                needs: t('calendar.showNeedsYou'),
              }}
              daysFor={(shown, show) => calendarDays(shown, show, now, consultations)}
              lensOf={(show: CalendarShow) => (show === 'needs' ? needs : null)}
              held={covered}
              locale={locale}
              onRetry={() => {
                setLoad({ kind: 'loading' });
                setAttempt((n) => n + 1);
              }}
            />
          )}
        </div>
      </CalendarFrameContext>
      <div ref={setHost} className="desk-layers" />
      {feed && (
        <CalendarSubscribe
          organisationName={organisationName}
          source={source}
          onClose={() => {
            setFeed(false);
            subscribe.current?.focus();
          }}
        />
      )}
    </DeskPage>
  );
}

function calEvent(event: ListedEvent, phase: EventPhase): CalEvent {
  return {
    ...event,
    shown: listPhase({ phase, calledOff: calledOff(event) }),
    mesh: meshFor(event.id),
    photo: event.cover,
  };
}

/** An event opens its page; a milestone its action's link, or else its event's All dates; a consultation its enquiry. */
function linkOf(item: Item): string {
  if (item.kind === 'consultation')
    return `/app/enquiries/${encodeURIComponent(item.consultation.enquiryId)}`;

  const page = `/app/events/${encodeURIComponent(item.event.id)}`;

  return item.kind === 'event' ? page : (item.milestone.action?.link ?? `${page}/dates`);
}

function readerZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
