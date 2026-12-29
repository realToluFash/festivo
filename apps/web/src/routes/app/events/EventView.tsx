import {
  ApiError,
  type EventEnquiry,
  type OrganisationEvent,
  eventVersion,
} from '@soirely/api-client';
import {
  type PlaceholderEventArea,
  eventMovesInto,
  formatEventRange,
  googleMapsLink,
  isPlaceholderEventArea,
  placeWords,
  rememberTabHolding,
  shownPhase,
  venueCity,
} from '@soirely/domain';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useParams } from 'react-router';

import { api } from '../../../api.ts';
import { RunningNormally } from '../../../components/BillingStatus.tsx';
import { Refreshing } from '../../../components/OfflineBand.tsx';
import { keepsWhatLoaded, useOffline } from '../../../offline.ts';
import { keepLoaded, keptFor, keptKeys, rekeep } from '../../../tabKept.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { ArrivalNotice } from '../../../components/PageArrival.tsx';
import { pageTitle, usePageTitle } from '../../../pageTitle.ts';
import { LayersContext, useDeskLayers } from '../../../layers.ts';
import { useDeskTop } from '../../../deskTop.ts';
import { useLoadedAt, useServerNow } from '../../../serverNow.ts';
import { canOn, outsideOn, switchOrganisation, useSession } from '../../../session.ts';
import { useFocusOnceShown } from '../../../stepFocus.ts';
import { DuplicateEvent } from './DuplicateEvent.tsx';
import { DraftRow, StatusPill } from './MakeLive.tsx';
import { PausedRow } from './PauseEvent.tsx';
import { OutcomeLine } from './OutcomeLine.tsx';
import { EventPeople } from './EventPeople.tsx';
import { GuestsArea, GuestsGone } from './GuestsArea.tsx';
import { GuestImport } from './GuestImport.tsx';
import { RunArea } from './RunArea.tsx';
import { BudgetArea } from './BudgetArea.tsx';
import { BudgetWithheld } from './BudgetWithheld.tsx';
import { MenuArea } from './MenuArea.tsx';
import { SeePicksArea } from './SeePicksArea.tsx';
import { MenuCostsArea } from './MenuCostsArea.tsx';
import { KitchenSheetArea, KitchenSheetRefused } from './KitchenSheetArea.tsx';
import { ScheduleOrNight } from './NightArea.tsx';
import { SeatingArea } from './SeatingArea.tsx';
import { JobsShiftsArea } from './JobsShiftsArea.tsx';
import { RosterArea, StaffRefused } from './RosterArea.tsx';
import { RosterPaste } from './RosterPaste.tsx';
import { SeatFromList } from './SeatFromList.tsx';
import { StationsArea } from './StationsArea.tsx';
import { HoursWorkedArea } from './HoursWorkedArea.tsx';
import { StartScheduleArea } from './StartScheduleArea.tsx';
import { PAGE_NEEDS, seesHowServiceWent } from './handoff.ts';
import { HowServiceWentArea } from './HowServiceWentArea.tsx';
import { MessagesArea } from './MessagesArea.tsx';
import { MessagesWaiting } from './MessagesWaiting.tsx';
import { ServiceArea } from './ServiceArea.tsx';
import { Forbidden } from '../Forbidden.tsx';
import { typeLabel } from './eventTypes.ts';
import { AllDates, type Beside } from './Timeline.tsx';
import { EventCrumb, Overview, PhaseChange } from './EventOverview.tsx';
import { MovedHere, MovedNotice } from './MovedHere.tsx';
import { OutsideOverview } from './OutsideOverview.tsx';
import { ReportsCosts } from './ReportsCosts.tsx';
import { OutsideGone } from '../OutsideShell.tsx';
import { useGoneEvent, useShowEvent, useShownEvent } from './EventNav.tsx';
import { Arrived, Skeleton } from '../../../components/Skeleton.tsx';
import { Switched } from '../../../components/Switched.tsx';
import { NotFound } from '../../public/NotFound.tsx';
import '../../../components/eventsDesk.css';
import './budget.css';
import './messages.css';

type Load =
  | { kind: 'loading' }
  | { kind: 'failed'; offline?: boolean }
  | { kind: 'notFound' }
  | { kind: 'loaded'; event: OrganisationEvent; tag: string };

type Page =
  | 'event'
  | 'guests'
  | 'guestImport'
  | 'dates'
  | 'people'
  | 'run'
  | 'scheduleStart'
  | 'staffPaste'
  | 'seatingList'
  | 'staffJobs'
  | 'staffStations'
  | 'staffHours'
  | 'menuPicks'
  | 'menuCosts'
  | 'kitchenSheet'
  | 'service'
  | 'howServiceWent'
  | PlaceholderEventArea;

export function EventView() {
  return <ForEvent page="event" />;
}

export function EventGuests() {
  return <ForEvent page="guests" />;
}

/** Import guests from a spreadsheet (sc-3781), for anyone with guests.manage. */
export function EventGuestImport() {
  return <ForEvent page="guestImport" />;
}

export function EventDates() {
  return <ForEvent page="dates" />;
}

export function EventPeoplePage() {
  return <ForEvent page="people" />;
}

/** The run view: the schedule as the night runs (sc-1404). */
export function EventRun() {
  return <ForEvent page="run" />;
}

/** Start from an earlier schedule (sc-206154), behind the empty Schedule's card. */
export function EventScheduleStart() {
  return <ForEvent page="scheduleStart" />;
}

export function EventRoster() {
  return <ForEvent page="staff" />;
}

/** Seat from a list (sc-214481), for anyone with seating.manage. */
export function EventSeatFromList() {
  return <ForEvent page="seatingList" />;
}

/** Paste a list (sc-209812), for anyone with staff.manage. */
export function EventRosterPaste() {
  return <ForEvent page="staffPaste" />;
}

export function EventJobsShifts() {
  return <ForEvent page="staffJobs" />;
}

export function EventStations() {
  return <ForEvent page="staffStations" />;
}

export function EventHoursWorked() {
  return <ForEvent page="staffHours" />;
}

export function EventMenuPicks() {
  return <ForEvent page="menuPicks" />;
}

/** Costs (sc-164045), behind Price the menu on the Menu. */
export function EventMenuCosts() {
  return <ForEvent page="menuCosts" />;
}

/** The kitchen sheet (sc-3911), behind Kitchen sheet on the Menu. */
export function EventMessages() {
  return <ForEvent page="messages" />;
}

export function EventService() {
  return <ForEvent page="service" />;
}

export function EventHowServiceWent() {
  return <ForEvent page="howServiceWent" />;
}

export function EventKitchenSheet() {
  return <ForEvent page="kitchenSheet" />;
}

/** Staff opens its first tab, the Roster (sc-3906). */
export function EventStaff() {
  const { eventId = '' } = useParams();

  return <Navigate replace to={`/app/events/${encodeURIComponent(eventId)}/staff/roster`} />;
}

/** Budget, with its pages for everything due and for each vendor quoted (sc-87). */
export function EventBudget() {
  return <ForEvent page="budget" />;
}

/** One of the areas not built yet: its panel says it is coming (sc-22103). */
export function EventAreaPage() {
  const { area = '' } = useParams();

  return isPlaceholderEventArea(area) ? <ForEvent page={area} /> : <Withheld />;
}

/** The event its link opened in another organisation, whichever area it names, carried into that organisation so it shows at once, with Now working in above the area's head (sc-80863, sc-133431). */
interface Moved {
  organisationId: string;
  name: string;
  event: OrganisationEvent;
  tag: string;
}

function ForEvent({ page }: { page: Page }) {
  const session = useSession();
  const { eventId = '' } = useParams();
  const outside = outsideOn(session, eventId);
  const organisationId = outside == null ? (session.organisation?.id ?? null) : OUTSIDE;
  const [moved, setMoved] = useState<Moved | null>(null);
  // The link moves the account once, from the organisation it was opened in: a pick in the switcher after that is the person's, and stays (sc-46032).
  const [link, setLink] = useState({ eventId, openIn: organisationId });

  if (moved != null && (moved.organisationId !== organisationId || moved.event.id !== eventId))
    setMoved(null);
  if (link.eventId !== eventId) setLink({ eventId, openIn: organisationId });
  else if (link.openIn != null && link.openIn !== organisationId)
    setLink({ eventId, openIn: null });

  if (organisationId == null) return null;

  const movesInto =
    outside == null && link.openIn === organisationId
      ? (event: OrganisationEvent, tag: string): boolean => {
          const into = eventMovesInto(event, organisationId, session.organisations);
          const membership = session.organisations.find(({ id }) => id === into);

          if (membership == null) return false;
          setLink({ eventId, openIn: null });
          setMoved({ organisationId: membership.id, name: membership.name, event, tag });
          switchOrganisation(membership.id);

          return true;
        }
      : null;

  return (
    <EventOf
      key={`${organisationId}:${eventId}`}
      organisationId={organisationId}
      eventId={eventId}
      page={page}
      moved={moved?.organisationId === organisationId ? moved : null}
      movesInto={movesInto}
    />
  );
}

/** Held from outside an organisation (sc-71), by a member of another as much as by an account in none (sc-68438): the event is the account's whichever organisation it belongs to. */
const OUTSIDE = 'outside';

function ofOrganisation(event: OrganisationEvent, organisationId: string): boolean {
  return organisationId === OUTSIDE || event.organisationId === organisationId;
}

function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

interface Tagged {
  event: OrganisationEvent;
  tag: string;
}

/** A start or an end that passes changes the phase and not the version. A tag that names no version changes nothing. */
function changes(shown: Tagged, read: Tagged): boolean {
  try {
    const by = eventVersion(read.tag) - eventVersion(shown.tag);

    return by > 0 || (by === 0 && read.event.phase !== shown.event.phase);
  } catch {
    return false;
  }
}

function Withheld() {
  return (
    <div className="event-page">
      <EventCrumb name={null} />
      <MovedHere />
      <NotFound />
    </div>
  );
}

function EventOf({
  organisationId,
  eventId,
  page,
  moved,
  movesInto,
}: {
  organisationId: string;
  eventId: string;
  page: Page;
  moved: Moved | null;
  /** Moves the account into the event's organisation, or answers false when it may not. */
  movesInto: ((event: OrganisationEvent, tag: string) => boolean) | null;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const outside = outsideOn(session, eventId);
  const noOrganisation = session.organisation == null && session.pausedIn == null;
  const looking = outside != null && outside.role !== 'can_edit' ? outside : null;
  const [load, setLoad] = useState<Load>(
    moved == null ? { kind: 'loading' } : { kind: 'loaded', event: moved.event, tag: moved.tag },
  );
  const [origin, setOrigin] = useState<{ eventId: string; enquiry: EventEnquiry | null } | null>(
    null,
  );
  const moves = useRef(movesInto);
  const keepsShown = useRef(page === 'schedule');
  useEffect(() => {
    moves.current = movesInto;
    keepsShown.current = page === 'schedule';
  });
  const [attempt, setAttempt] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const failedLine = useRef<HTMLParagraphElement>(null);
  const land = useFocusOnceShown();
  const answered = useRef<Date | null>(null);
  const {
    watch,
    beside: read,
    keep,
    stale,
    refreshing,
  } = useOffline({
    loaded: load.kind === 'loaded',
    reload: () => setRefresh((n) => n + 1),
    title: heading,
    event: true,
  });
  const beside: Beside = { reloads: refresh, underBand: stale != null, read };

  useEffect(() => {
    let current = true;

    watch(api.taggedEvent(eventId)).then(
      ({ event, tag, fromEnquiry }) => {
        if (!current) return;
        setOrigin({ eventId, enquiry: fromEnquiry ?? null });
        if (!ofOrganisation(event, organisationId) && moves.current?.(event, tag) === true) return;
        answered.current = new Date();
        setLoad((was) => {
          if (!ofOrganisation(event, organisationId)) return { kind: 'notFound' };

          try {
            return was.kind === 'loaded' && eventVersion(tag) < eventVersion(was.tag)
              ? was
              : { kind: 'loaded', event, tag };
          } catch {
            return keepsShown.current && was.kind === 'loaded' ? was : { kind: 'failed' };
          }
        });
      },
      (error: unknown) => {
        if (!current) return;
        const found = keepsWhatLoaded(error)
          ? keptFor<{ event: OrganisationEvent; tag: string }>(keptKeys.event(eventId), error)
          : null;
        const kept =
          found != null && ofOrganisation(found.value.event, organisationId) ? found : null;

        if (kept != null) keep(kept.at);
        setLoad((was) =>
          was.kind === 'loaded' &&
          (keepsWhatLoaded(error) || (keepsShown.current && !isNotFound(error)))
            ? was
            : kept != null
              ? { kind: 'loaded', ...kept.value }
              : isNotFound(error)
                ? { kind: 'notFound' }
                : { kind: 'failed', offline: keepsWhatLoaded(error) },
        );
      },
    );

    return () => {
      current = false;
    };
  }, [organisationId, eventId, attempt, refresh, watch, keep]);

  useEffect(() => {
    if (load.kind !== 'loaded') return;

    const shown = { event: load.event, tag: load.tag };
    const key = keptKeys.event(eventId);

    if (answered.current == null) rekeep(key, shown);
    else keepLoaded(key, shown, answered.current);
    answered.current = null;
  }, [load, eventId]);
  const budgetUnseen =
    page === 'budget' && load.kind === 'loaded' && !canOn(load.event, PAGE_NEEDS.budget);
  const shownBefore = useShownEvent(eventId);
  const [cameFromInside] = useState(shownBefore != null);
  useShowEvent(eventId, load.kind === 'loaded' ? load.event : undefined);
  // Until the page has the event, Overview or an area opened from outside it stands under the organisation's sidebar, the switcher still naming the one worked in (sc-80863, sc-133431); a move between its areas keeps the event's sidebar, and the focus on it.
  useGoneEvent(
    eventId,
    (outside == null && !cameFromInside && load.kind !== 'loaded') ||
      load.kind === 'notFound' ||
      (load.kind === 'failed' && load.offline === true),
  );

  if (noOrganisation && load.kind === 'notFound') return <OutsideGone eventId={eventId} />;

  if (page === 'guests' && load.kind === 'notFound')
    return (
      <GuestsGone heading={heading}>
        <EventCrumb name={null} />
      </GuestsGone>
    );

  if (page === 'messages' && load.kind === 'loading') return <MessagesWaiting />;

  const switched = moved == null ? null : <Switched name={moved.name} />;
  const shown = (area: ReactNode) => <MovedNotice value={switched}>{area}</MovedNotice>;

  if (page === 'messages' && load.kind === 'loaded')
    return canOn(load.event, PAGE_NEEDS.messages) ? (
      <MessagesArea event={load.event} moved={switched} />
    ) : switched == null ? (
      <Forbidden />
    ) : (
      <div className="ev-msgs">
        <div className="mg-moved">{switched}</div>
        <Forbidden />
      </div>
    );

  if (page === 'service' && load.kind === 'loaded')
    return shown(
      canOn(load.event, PAGE_NEEDS.service) ? <ServiceArea event={load.event} /> : <Withheld />,
    );

  if (page === 'howServiceWent' && load.kind === 'loaded')
    return shown(
      seesHowServiceWent(load.event) ? (
        <HowServiceWentArea event={load.event} notYet={<Withheld />} />
      ) : (
        <Withheld />
      ),
    );

  if (page === 'seating' && load.kind === 'loaded')
    return shown(
      canOn(load.event, PAGE_NEEDS.seating) ? <SeatingArea event={load.event} /> : <Withheld />,
    );

  if (page === 'seatingList' && load.kind === 'loaded')
    return shown(
      canOn(load.event, 'seating.manage') ? (
        <SeatFromList key={load.event.id} event={load.event} />
      ) : (
        <Withheld />
      ),
    );

  if (page === 'menu' && load.kind === 'loaded')
    return shown(
      canOn(load.event, PAGE_NEEDS.menu) ? <MenuArea event={load.event} /> : <Withheld />,
    );

  if (page === 'menuPicks' && load.kind === 'loaded')
    return shown(
      canOn(load.event, PAGE_NEEDS.menu) ? <SeePicksArea event={load.event} /> : <Withheld />,
    );

  if (page === 'menuCosts' && load.kind === 'loaded')
    return shown(
      canOn(load.event, 'menu.manage') && canOn(load.event, 'budget.read') ? (
        <MenuCostsArea event={load.event} />
      ) : (
        <Withheld />
      ),
    );

  if (page === 'kitchenSheet' && load.kind === 'loaded')
    return shown(
      canOn(load.event, PAGE_NEEDS.menu) ? (
        <KitchenSheetArea event={load.event} />
      ) : (
        <KitchenSheetRefused event={load.event} />
      ),
    );

  if (page === 'budget' && load.kind === 'loaded')
    return shown(
      budgetUnseen ? <BudgetWithheld event={load.event} /> : <BudgetArea event={load.event} />,
    );

  if (page === 'schedule' && load.kind === 'loaded')
    return shown(
      canOn(load.event, PAGE_NEEDS.schedule) ? (
        <ScheduleOrNight
          event={load.event}
          onReread={(event, tag) =>
            setLoad((was) =>
              was.kind === 'loaded' && changes(was, { event, tag })
                ? { kind: 'loaded', event, tag }
                : was,
            )
          }
        />
      ) : (
        <Withheld />
      ),
    );

  if (page === 'scheduleStart' && load.kind === 'loaded')
    return shown(
      canOn(load.event, 'run_of_show.manage') ? (
        <StartScheduleArea event={load.event} />
      ) : (
        <Withheld />
      ),
    );

  if (page === 'run' && load.kind === 'loaded')
    return shown(canOn(load.event, PAGE_NEEDS.run) ? <RunArea event={load.event} /> : <Withheld />);

  if (page === 'staff' && load.kind === 'loaded')
    return shown(
      canOn(load.event, PAGE_NEEDS.staff) ? (
        <RosterArea
          event={load.event}
          onChange={(event, tag) => setLoad({ kind: 'loaded', event, tag })}
        />
      ) : (
        <StaffRefused event={load.event} />
      ),
    );

  if (page === 'staffPaste' && load.kind === 'loaded')
    return shown(
      canOn(load.event, 'staff.manage') ? (
        <RosterPaste key={load.event.id} event={load.event} />
      ) : (
        <Withheld />
      ),
    );

  if (page === 'staffJobs' && load.kind === 'loaded')
    return shown(
      canOn(load.event, PAGE_NEEDS.staff) ? <JobsShiftsArea event={load.event} /> : <Withheld />,
    );

  if (page === 'staffStations' && load.kind === 'loaded')
    return shown(
      canOn(load.event, PAGE_NEEDS.staff) ? <StationsArea event={load.event} /> : <Withheld />,
    );

  if (page === 'staffHours' && load.kind === 'loaded')
    return shown(
      canOn(load.event, PAGE_NEEDS.staff) ? <HoursWorkedArea event={load.event} /> : <Withheld />,
    );

  if (page === 'guestImport' && load.kind === 'loaded')
    return shown(
      canOn(load.event, 'guests.manage') ? (
        <GuestImport key={load.event.id} event={load.event} />
      ) : (
        <Withheld />
      ),
    );

  if (page === 'guests' && load.kind === 'loaded')
    return shown(
      canOn(load.event, PAGE_NEEDS.guests) ? (
        <GuestsArea
          event={load.event}
          tag={load.tag}
          heading={heading}
          onChange={(event, tag) => setLoad({ kind: 'loaded', event, tag })}
        />
      ) : (
        <Withheld />
      ),
    );

  const states = (
    <>
      {load.kind === 'loading' &&
        (page === 'event' ? (
          <Skeleton
            words={t('eventPage.loading')}
            shape="cards"
            titled
            cards={[{ cover: true, lines: 2 }, { lines: 3 }, { lines: 2 }]}
          />
        ) : (
          <Skeleton words={t('eventPage.loading')} shape="rows" rowHeight={56} />
        ))}

      {load.kind === 'failed' && (
        <ArrivalNotice
          role={attempt > 0 ? undefined : 'alert'}
          line={t('eventPage.failed')}
          lineRef={failedLine}
          focusable
          retry={t('events.retry')}
          onRetry={() => {
            setLoad({ kind: 'loading' });
            setAttempt((n) => n + 1);
            land(() => heading.current ?? failedLine.current);
          }}
        />
      )}

      {load.kind === 'notFound' && (
        <section className="card">
          <h1 ref={heading} tabIndex={-1}>
            {t('eventPage.notFound')}
          </h1>
        </section>
      )}
    </>
  );

  if (page === 'event')
    return (
      <EventDesk>
        {(covered) => (
          <div className="event-page ev-wide" inert={covered}>
            {looking == null ? (
              <EventCrumb name={load.kind === 'loaded' ? load.event.name : null}>
                {refreshing && <Refreshing />}
              </EventCrumb>
            ) : load.kind === 'notFound' ? (
              refreshing && <Refreshing />
            ) : (
              <OutsideTop refreshing={refreshing} />
            )}
            {switched}
            {states}
            {load.kind === 'loaded' && (
              <Arrived>
                {looking != null ? (
                  <OutsideOverview event={load.event} held={looking} heading={heading} />
                ) : (
                  <Overview
                    event={load.event}
                    tag={load.tag}
                    fromEnquiry={origin?.eventId === eventId ? origin.enquiry : null}
                    heading={heading}
                    beside={beside}
                    onChange={(event, tag) => setLoad({ kind: 'loaded', event, tag })}
                  />
                )}
              </Arrived>
            )}
          </div>
        )}
      </EventDesk>
    );

  if (page === 'dates')
    return (
      <EventDesk>
        {(covered) => (
          <div className="event-page ev-wide" inert={covered}>
            <EventCrumb name={load.kind === 'loaded' ? load.event.name : null}>
              {refreshing && <Refreshing />}
            </EventCrumb>
            {switched}
            {states}
            {load.kind === 'loaded' && (
              <Arrived>
                <AllDatesPage event={load.event} heading={heading} beside={beside} />
              </Arrived>
            )}
          </div>
        )}
      </EventDesk>
    );

  return (
    <AskHost>
      {(covered) => (
        <div className={page === 'people' ? 'event-page is-people' : 'event-page'} inert={covered}>
          <EventCrumb
            name={load.kind === 'loaded' ? load.event.name : null}
            area={
              page === 'people'
                ? {
                    label: t('eventPeople.title'),
                    event: `/app/events/${encodeURIComponent(eventId)}`,
                  }
                : undefined
            }
          >
            {refreshing && <Refreshing />}
          </EventCrumb>
          {switched}

          {states}

          {load.kind === 'loaded' && (
            <Arrived>
              {page !== 'people' && (
                <EventTop
                  event={load.event}
                  tag={load.tag}
                  heading={heading}
                  onChange={(event, tag) => setLoad({ kind: 'loaded', event, tag })}
                />
              )}
              {page === 'people' && <PeoplePage event={load.event} />}
              {isPlaceholderEventArea(page) &&
                page !== 'menu' &&
                page !== 'seating' &&
                page !== 'schedule' &&
                (page === 'reports' && canOn(load.event, 'budget.read') ? (
                  <ReportsPage event={load.event} />
                ) : (
                  <AreaComing event={load.event} area={page} />
                ))}
            </Arrived>
          )}
        </div>
      )}
    </AskHost>
  );
}

/** Above every area but Overview, whose cover card is its top, and People and All dates, which open on their own title (sc-69635, sc-98187): the name, the phase, the dates, the venue, and the phase's one primary (sc-22103). */
function EventTop({
  event,
  tag,
  heading,
  onChange,
}: {
  event: OrganisationEvent;
  tag: string;
  heading: RefObject<HTMLHeadingElement | null>;
  onChange: (event: OrganisationEvent, tag: string) => void;
}) {
  const { t } = useTranslation();
  const [madeLive, setMadeLive] = useState(false);
  const [resumed, setResumed] = useState(false);
  const now = useServerNow();
  const loadedAt = useLoadedAt(event);
  const phase = shownPhase(event, loadedAt, now);
  const manages = canOn(event, 'events.manage');

  useEffect(() => rememberTabHolding(event.organisationId, phase), [event.organisationId, phase]);

  return (
    <section className="event-top" aria-labelledby="event-title">
      <div className="event-top-head">
        <div className="event-top-title">
          <h1 id="event-title" ref={heading} tabIndex={-1}>
            {event.name}
          </h1>
          <StatusPill phase={phase} />
          <RunningNormally phase={phase} />
          <PhaseChange key={loadedAt.getTime()} phase={phase} />
        </div>
        {phase === 'finished' && canOn(event, 'events.create') && (
          <div className="event-top-primary">
            <DuplicateEvent event={event} primary />
          </div>
        )}
      </div>
      <p className="event-top-type">{typeLabel(event.type, t)}</p>
      <p className="event-top-when">
        {t('eventPage.when', {
          range: formatEventRange(event.startsAt, event.endsAt, event.timeZone, dateLocale()),
          timeZone: event.timeZone,
        })}
      </p>
      <TopVenue event={event} />
      <DraftRow
        event={event}
        tag={tag}
        now={now}
        manages={manages}
        heading={heading}
        onChange={onChange}
        onMadeLive={() => setMadeLive(true)}
      />
      {madeLive && <OutcomeLine words={t('eventLive.madeLive')} />}
      <PausedRow
        event={event}
        phase={phase}
        manages={manages}
        heading={heading}
        onChange={onChange}
        onResumed={() => setResumed(true)}
      />
      {resumed && <OutcomeLine words={t('eventPause.resumed', { name: event.name })} />}
    </section>
  );
}

/** The venue's name, else its address, else Venue to be confirmed; Open in maps, on Google Maps, whenever it has an address (sc-141233). */
function TopVenue({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const venue = event.venue;
  const address = venue?.address ?? null;
  const place = venue?.name ?? address?.formatted ?? null;
  const placeLine = placeWords(place, venueCity(venue), (key, values) => t(key, values ?? {}));

  return (
    <div className="event-top-venue" role="group" aria-label={t('eventPage.venue')}>
      <p>{placeLine}</p>
      {address != null && (
        <a
          className="link-button"
          href={googleMapsLink(address)}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('eventPage.openInMaps')}
        </a>
      )}
    </div>
  );
}

function AllDatesPage({
  event,
  heading,
  beside,
}: {
  event: OrganisationEvent;
  heading: RefObject<HTMLHeadingElement | null>;
  beside: Beside;
}) {
  const { t } = useTranslation();
  const now = useServerNow();

  usePageTitle(pageTitle(t, [t('timeline.allDates'), event.name]));

  return <AllDates event={event} now={now} heading={heading} beside={beside} />;
}

function PeoplePage({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();

  usePageTitle(pageTitle(t, [t('eventPeople.title'), event.name]));

  return <EventPeople event={event} />;
}

/** Reports for anyone with budget.read: What it costs in place of the coming panel (sc-106). */
function ReportsPage({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();

  usePageTitle(pageTitle(t, [t('eventNav.reports'), event.name]));

  return <ReportsCosts event={event} />;
}

function AreaComing({ event, area }: { event: OrganisationEvent; area: PlaceholderEventArea }) {
  const { t } = useTranslation();

  usePageTitle(pageTitle(t, [t(`eventNav.${area}`), event.name]));

  return (
    <section className="card event-area" aria-labelledby="event-area-title">
      <h2 id="event-area-title">{t(`eventNav.${area}`)}</h2>
      <p>{t(`eventNav.${area}Coming`)}</p>
    </section>
  );
}

function OutsideTop({ refreshing }: { refreshing: boolean }) {
  const { bell } = useDeskTop();

  return (
    <div className="ev-crumb-row outside-top">
      {refreshing && <Refreshing />}
      {bell}
    </div>
  );
}

/** A desk for the event's page and its All dates: the dialogs its edits ask in, over the page they make inert, and the desk's variables and list reset the demo draws both under. */
function EventDesk({ children }: { children: (covered: boolean) => ReactNode }) {
  const { layers, covered, setHost } = useDeskLayers();

  return (
    <LayersContext value={layers}>
      <div className="desk ev event-desk">
        {children(covered)}
        <div ref={setHost} className="desk-layers" />
      </div>
    </LayersContext>
  );
}

/** Where Make live asks from the row heading an area (sc-48603): the desk's dialog over a page that keeps its own look. */
function AskHost({ children }: { children: (covered: boolean) => ReactNode }) {
  const { layers, covered, setHost } = useDeskLayers();

  return (
    <LayersContext value={layers}>
      {children(covered)}
      <div ref={setHost} className="desk desk-layers" />
    </LayersContext>
  );
}
