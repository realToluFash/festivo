import {
  ApiError,
  ApiUnreachableError,
  type ClockAction,
  type ClockOutcome,
  type MyNight,
  type MyNightTable,
  type OwnShift,
} from '@soirely/api-client';
import { formatEventClock } from '@soirely/domain';
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { api } from '../../api.ts';
import { Brand } from '../../components/Brand.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { StillSignedIn } from '../../components/StillSignedIn.tsx';
import { dateLocale } from '../../i18n/index.ts';
import { forgetSession } from '../../session.ts';
import { type Refusal, useCantMakeIt } from './CantMakeIt.tsx';
import { clockAt, crossesMidnight, dietaryOf, headingOf, weekdayOf } from './myNight.ts';
import { doorAddress, floorAddress } from './doorCheckIn.ts';
import { atWords } from '../app/events/doorCodes.ts';
import {
  type ClockLine,
  type ClockSeen,
  ClockCard,
  ClockedOutEnded,
  PastAccess,
} from './ShiftClock.tsx';
import './myNight.css';

/** Changes to their station, shift or lead show within 10 seconds (sc-3915). */
const EVERY_MS = 10_000;

type Seen =
  | { kind: 'loading' }
  | {
      kind: 'shown';
      night: MyNight;
      updated: string | null;
      readAt: string;
      /** When it was read, the page's now until the next read. */
      at: number;
      stale: boolean;
    };

/** The person's whole night at their own link, signed in (sc-3915), as the web demo's /demo/my-night draws it. */
export function MyNightPage({
  source,
  read: readNight,
  clockTap,
  token,
  question = null,
  onQuestion,
  refusal = null,
  onRefusal,
  name,
  onSignOut,
  stillSignedIn = false,
  onLost,
}: {
  /** Names what `read` reads, so a change of it starts again. */
  source: string;
  read: () => Promise<MyNight>;
  /** Sends a tap on their clock card (sc-234). */
  clockTap: (action: ClockAction) => Promise<ClockOutcome>;
  /** The person's own link: Can't make it on their shifts still to start (sc-112434). */
  token?: string;
  /** Can't make it's open question, held by the link's page so a reload of the night keeps it (sc-115840). */
  question?: string | null;
  onQuestion?: ((shiftId: string | null) => void) | undefined;
  refusal?: Refusal | null;
  onRefusal?: ((refusal: Refusal | null) => void) | undefined;
  name: string;
  onSignOut: () => void;
  stillSignedIn?: boolean;
  /** The link no longer answers this account: read it again for what it says now. */
  onLost: () => void;
}) {
  const { t } = useTranslation();
  const [seen, setSeen] = useState<Seen>({ kind: 'loading' });
  const [round, setRound] = useState(0);
  const [tap, setTap] = useState<{ line: ClockLine; busy: boolean }>({ line: null, busy: false });
  const [ended, setEnded] = useState<ClockSeen | null>(null);
  const lost = useRef(onLost);
  const reads = useRef(readNight);

  useEffect(() => {
    lost.current = onLost;
    reads.current = readNight;
  });

  useEffect(() => {
    if (ended != null) return undefined;
    let current = true;
    const read = () =>
      reads.current().then(
        (night) => current && setSeen((was) => shown(was, night)),
        (error: unknown) => {
          if (!current) return;
          if (error instanceof ApiError && error.status === 404) lost.current();
          else setSeen((was) => (was.kind === 'shown' ? { ...was, stale: true } : was));
        },
      );
    void read();
    const every = window.setInterval(() => void read(), EVERY_MS);

    return () => {
      current = false;
      window.clearInterval(every);
    };
  }, [source, round, ended]);

  const night = seen.kind === 'shown' ? seen.night : null;
  const now = seen.kind === 'shown' ? seen.at : 0;
  const cant = useCantMakeIt({
    token: token ?? '',
    organisation: night?.organisation ?? '',
    longEvent: night?.longEvent ?? false,
    signedIn: true,
    shifts: night == null ? null : ownShifts(night),
    over: night?.pastAccess === true,
    question,
    onQuestion: onQuestion ?? noQuestion,
    refusal,
    onRefusal: onRefusal ?? noRefusal,
    onSignInFirst: () => undefined,
    onMarked: (shiftId, cantMakeIt) =>
      setSeen((was) =>
        was.kind === 'shown' ? { ...was, night: marked(was.night, shiftId, cantMakeIt) } : was,
      ),
    onReload: () => setRound((n) => n + 1),
  });
  const acts = token == null ? undefined : cant.acts;

  /** Sent as the tap, at Soirely's time when it arrives: nothing is kept to send later. */
  async function press(): Promise<void> {
    const card = night?.clock;
    if (card == null || tap.busy || (card.phase !== 'ready' && card.phase !== 'on')) return;
    const action: ClockAction = card.phase === 'ready' ? 'in' : 'out';
    setTap({ line: null, busy: true });
    try {
      const outcome = await clockTap(action);
      const line: ClockLine =
        outcome.outcome === 'already' ? (action === 'in' ? 'alreadyIn' : 'alreadyOut') : null;
      setSeen((was) =>
        was.kind === 'shown'
          ? { ...was, night: { ...was.night, clock: outcome.clock }, at: Date.now() }
          : was,
      );
      setTap({ line, busy: false });
      if (outcome.signedOut) {
        setEnded({ card: outcome.clock, line, busy: false });
        void api
          .signOut()
          .catch(() => undefined)
          .finally(() => forgetSession());
      }
    } catch (error) {
      const offline = error instanceof TypeError || error instanceof ApiUnreachableError;
      setTap({ line: offline ? (action === 'in' ? 'offIn' : 'offOut') : null, busy: false });
      if (error instanceof ApiError && error.status === 409) setRound((n) => n + 1);
    }
  }

  if (ended != null && night != null)
    return <ClockedOutEnded seen={ended} now={now} timeZone={night.event.timeZone} />;

  const clock =
    night?.clock == null ? null : (
      <Clock
        night={night}
        seen={{ card: night.clock, ...tap }}
        now={now}
        onPress={() => void press()}
      />
    );

  if (night?.pastAccess === true)
    return (
      <PastAccess name={night.event.name} notice={acts != null && cant.notice}>
        {clock}
      </PastAccess>
    );

  return (
    <main id="content" className="myn">
      <header className="myn-bar">
        <span className="myn-brand">
          <Brand />
        </span>
        <You
          name={name}
          night={night}
          now={now}
          place="bar"
          onSignOut={onSignOut}
          stillSignedIn={stillSignedIn}
        />
      </header>
      <div className="myn-live" role="status" aria-live="polite">
        {seen.kind === 'shown' && seen.updated != null && (
          <p className="myn-updated">
            <span className="myn-ring" aria-hidden="true">
              <Glyph name="tick" size={14} weight={3} />
            </span>
            <span>{t('staffLink.night.updated', { station: seen.updated })}</span>
          </p>
        )}
      </div>
      {seen.kind === 'shown' && seen.stale && (
        <div className="myn-stale" role="status">
          <span className="myn-ring myn-ring-amber" aria-hidden="true">
            !
          </span>
          <div className="myn-stale-words">
            <p className="myn-strong">{t('staffLink.night.staleTitle')}</p>
            <p>{t('staffLink.night.staleBody', { time: seen.readAt })}</p>
          </div>
          <button type="button" className="myn-secondary" onClick={() => setRound((n) => n + 1)}>
            {t('staffLink.night.tryAgain')}
          </button>
        </div>
      )}
      <div className="myn-page">
        {night == null ? (
          <Loading />
        ) : (
          <>
            {acts != null && cant.notice}
            <Night night={night} now={now} clock={clock} acts={acts} />
          </>
        )}
        <You
          name={name}
          night={night}
          now={now}
          place="foot"
          onSignOut={onSignOut}
          stillSignedIn={stillSignedIn}
        />
        <div className="myn-delete myn-delete-foot">
          <DeleteLink />
        </div>
      </div>
      {acts != null && night != null && cant.layer}
    </main>
  );
}

const noQuestion = () => undefined;
const noRefusal = () => undefined;

function ownShifts(night: MyNight): OwnShift[] {
  return [night.shift, ...night.later].filter((one): one is OwnShift => one != null);
}

/** The night with one of its shifts marked or unmarked, as the press left it. */
function marked(night: MyNight, shiftId: string, cantMakeIt: boolean): MyNight {
  const mark = (one: OwnShift): OwnShift => (one.id === shiftId ? { ...one, cantMakeIt } : one);

  return {
    ...night,
    shift: night.shift == null ? null : mark(night.shift),
    later: night.later.map(mark),
  };
}

/** The night as it now reads, announcing a move to another station; the lead and the tables move with it. */
function shown(was: Seen, night: MyNight): Seen {
  const before = was.kind === 'shown' ? headingOf(was.night) : null;
  const kept = was.kind === 'shown' ? was.updated : null;
  const moved = before != null && before !== headingOf(night);

  return {
    kind: 'shown',
    night,
    updated: night.station == null ? null : moved ? night.station : kept,
    readAt: formatEventClock(new Date().toISOString(), night.event.timeZone, dateLocale()),
    at: Date.now(),
    stale: false,
  };
}

function Night({
  night,
  now,
  clock,
  acts,
}: {
  night: MyNight;
  now: number;
  clock: ReactNode;
  acts?: ((shift: OwnShift) => ReactNode) | undefined;
}) {
  const { t } = useTranslation();

  return (
    <>
      <div className="myn-head">
        <p className="myn-only">
          {t('staffLink.night.only', {
            time: formatEventClock(night.endsAt, night.event.timeZone, dateLocale()),
          })}
        </p>
        <p className="myn-event">{night.event.name}</p>
      </div>
      <div className="myn-columns">
        <div className="myn-column">
          <div className="myn-on">
            <h1>
              <span className="myn-on-label">{t('staffLink.night.onTonight')}</span>{' '}
              <span className="myn-on-station">{headingOf(night)}</span>
            </h1>
          </div>
          {clock}
          {night.checksIn && (
            <Link className="button button-primary myn-check-in" to={doorAddress(night.event.id)}>
              {t('checkIn.title')}
            </Link>
          )}
          {night.floor && (
            <Link
              className={
                night.checksIn ? 'myn-secondary myn-check-in' : 'button button-primary myn-check-in'
              }
              to={floorAddress(night.event.id)}
            >
              {t('staffLink.night.openFloor')}
            </Link>
          )}
          {night.shift != null && <NightShift night={night} shift={night.shift} acts={acts} />}
          <NightLead lead={night.lead} />
          {night.rules != null && (
            <section className="myn-card" aria-labelledby="myn-rules">
              <h2 id="myn-rules">{t('staffLink.night.beforeYouStart')}</h2>
              <p className="myn-rules">{night.rules}</p>
            </section>
          )}
        </div>
        <div className="myn-column">
          {night.timing.length > 0 && <Timing night={night} />}
          {night.tables != null && <Tables night={night} tables={night.tables} now={now} />}
        </div>
      </div>
    </>
  );
}

/** Clock in opens at keeps sc-3915's look before the window; from then on it is sc-234's card. */
function Clock({
  night,
  seen,
  now,
  onPress,
}: {
  night: MyNight;
  seen: ClockSeen;
  now: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();

  if (seen.card.phase === 'before') {
    const opensWords = t('staffLink.night.clockOpensAt', {
      time: formatEventClock(seen.card.opensAt, night.event.timeZone, dateLocale()),
    });

    return (
      <section className="myn-clock" aria-label={opensWords}>
        <button type="button" className="myn-clock-button" disabled>
          {opensWords}
        </button>
        <p className="myn-clock-help">{t('staffLink.night.clockOpensLine')}</p>
      </section>
    );
  }

  return (
    <ClockCard
      seen={seen}
      past={night.pastAccess}
      now={now}
      timeZone={night.event.timeZone}
      onPress={onPress}
    />
  );
}

function Loading() {
  const { t } = useTranslation();

  return (
    <div className="myn-card myn-loading" role="status">
      <p>{t('staffLink.night.loading')}</p>
      <span className="myn-bone" aria-hidden="true" />
      <span className="myn-bone myn-bone-short" aria-hidden="true" />
    </div>
  );
}

/** Also the briefing's Preview as (sc-3917). */
export function NightShift({
  night,
  shift,
  acts,
}: {
  night: MyNight;
  shift: NonNullable<MyNight['shift']>;
  /** Can't make it under Your shift, and under each Later line its own (sc-112434). */
  acts?: ((shift: OwnShift) => ReactNode) | undefined;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const end = clockAt(shift.endsAt, locale);

  return (
    <section className="myn-card" aria-labelledby="myn-shift">
      <h2 id="myn-shift">{t('staffLink.night.yourShift')}</h2>
      <p className="myn-big">{shift.job}</p>
      <p className="myn-time">
        {t('staffLink.night.times', { start: clockAt(shift.startsAt, locale), end })}
      </p>
      {crossesMidnight(shift) && (
        <p className="myn-time myn-quiet">
          {t('staffLink.night.endsOn', { day: weekdayOf(shift.endsAt, locale), time: end })}
        </p>
      )}
      {acts?.(shift)}
      {night.later.map((later) => (
        <Fragment key={later.id}>
          <p className="myn-inset myn-time">
            {t('staffLink.night.later', { job: later.job, time: clockAt(later.startsAt, locale) })}
          </p>
          {acts?.(later)}
        </Fragment>
      ))}
    </section>
  );
}

export function NightLead({ lead }: { lead: MyNight['lead'] }) {
  const { t } = useTranslation();

  return (
    <section className="myn-card" aria-labelledby="myn-lead">
      <h2 id="myn-lead">{t('staffLink.night.yourLead')}</h2>
      {lead == null ? (
        <p className="myn-quiet">{t('staffLink.night.noLead')}</p>
      ) : (
        <div className="myn-lead">
          <div className="myn-lead-who">
            <p className="myn-big">{lead.name}</p>
            {lead.floor && (
              <p className="myn-flag">
                <Flag />
                {t('staffLink.night.floorLead')}
              </p>
            )}
          </div>
          {lead.phone != null && (
            <a
              className="button button-primary myn-call"
              href={`tel:${lead.phone}`}
              aria-label={t(
                lead.floor ? 'staffLink.night.callFloorLead' : 'staffLink.night.callLead',
                {
                  name: lead.name,
                },
              )}
            >
              <Glyph name="phone" size={18} />
              <span>{t('staffLink.night.call')}</span>
            </a>
          )}
        </div>
      )}
    </section>
  );
}

function Flag() {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 22V3" />
      <path d="M5 4h13l-3 4.5L18 13H5" />
    </svg>
  );
}

function Timing({ night }: { night: MyNight }) {
  const { t } = useTranslation();
  const locale = dateLocale();

  return (
    <section className="myn-card" aria-labelledby="myn-timing">
      <h2 id="myn-timing">{t('staffLink.night.timing')}</h2>
      <ol className="myn-moments">
        {night.timing.map((moment) => (
          <li key={`${moment.at}${moment.title}`}>
            <span className="myn-time myn-at">{clockAt(moment.at, locale)}</span>
            <span className="myn-what">
              <span>{moment.title}</span>
              <span className="myn-for">
                <span
                  className={moment.for === 'staff' ? 'myn-square' : 'myn-circle'}
                  aria-hidden="true"
                />
                {moment.for === 'staff' ? t('staffLink.night.staff') : t('staffLink.night.guests')}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Tables({ night, tables, now }: { night: MyNight; tables: MyNightTable[]; now: number }) {
  const { t } = useTranslation();
  const open = now >= Date.parse(night.doorsAt);

  return (
    <section className="myn-card" aria-labelledby="myn-tables">
      <h2 id="myn-tables">{t('staffLink.night.yourTables')}</h2>
      {open ? (
        tables.map((table) => (
          <div key={table.name} className="myn-table">
            <h3>
              <span>{table.name}</span>
              <span className="myn-count">
                {t('staffLink.night.guestCount', { count: table.guests.length })}
              </span>
            </h3>
            <ul>
              {table.guests.map((guest, index) => {
                const dietary = dietaryOf(t, guest);

                return (
                  <li key={`${guest.name}${index}`}>
                    <span>{guest.name}</span>
                    {dietary != null && (
                      <span className="myn-diet">
                        <span className="myn-diamond" aria-hidden="true" />
                        {dietary}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      ) : (
        <p className="myn-inset myn-opens">
          <Glyph name="clock" size={18} />
          <span>
            {t('staffLink.night.opensAt', { time: clockAt(night.doorsAt, dateLocale()) })}
          </span>
        </p>
      )}
    </section>
  );
}

/** The link's end, with its day whenever that is not today on the event's clock. */
function endsWords(night: MyNight, now: number, t: ReturnType<typeof useTranslation>['t']): string {
  return atWords(
    night.endsAt,
    {
      endsAt: night.endsAt,
      timeZone: night.event.timeZone,
      locale: dateLocale(),
      now: new Date(now),
    },
    t,
  );
}

/** Signed in as, the browser's line and Sign out: under the page on a phone, in the bar from 800. */
function You({
  name,
  night,
  now,
  place,
  onSignOut,
  stillSignedIn,
}: {
  name: string;
  night: MyNight | null;
  now: number;
  place: 'bar' | 'foot';
  onSignOut: () => void;
  stillSignedIn: boolean;
}) {
  const { t } = useTranslation();

  return (
    <div className={place === 'bar' ? 'myn-you myn-you-bar' : 'myn-you myn-you-foot'}>
      <p className="myn-strong">{t('redeem.signedInAs', { name })}</p>
      {night != null && (
        <p className="myn-alone">
          {t('staffLink.night.alone', { time: endsWords(night, now, t) })}
        </p>
      )}
      <button type="button" className="myn-secondary" onClick={onSignOut}>
        {t('redeem.signOut')}
      </button>
      {stillSignedIn && <StillSignedIn />}
      {place === 'foot' && (
        <div className="myn-delete">
          <DeleteLink />
        </div>
      )}
    </div>
  );
}

/** sc-206806: apart from Sign out and quieter, so nobody presses it mid-shift by mistake. */
function DeleteLink() {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();

  return (
    <Link className="myn-delete-link" to="/delete-account" state={{ from: `${pathname}${search}` }}>
      {t('deleteAccount.wayIn')}
    </Link>
  );
}
