import { Fragment, type ReactNode, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { Brand } from '../components/Brand.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { ClockCard } from './ShiftClock.tsx';
import {
  type Lead,
  type Moment,
  type Night,
  type Table,
  MN,
  fresh,
  guestCount,
  headingOf,
  moved,
  myNightStateOf,
  nightOf,
  openFloorOf,
  yoursAlone,
} from './myNight.ts';
import { W as DELETE_WORDS } from './deleteAccount.ts';
import { useClockCard } from './shiftClock.ts';
import { CW, SIGNED_OUT_HREF } from './doorCheckIn.ts';
import { clockOf } from './doorCode.ts';
import './doorCheckIn.css';
import './myNight.css';
import './shiftClock.css';

/** A staff member's whole night on one page (sc-3915): 390 first, two columns from 800, at /demo/my-night?state=… */
export function MyNight() {
  const [params] = useSearchParams();
  const state = myNightStateOf(params.get('state'));

  return <MyNightAt key={state} first={nightOf(state)} />;
}

/** The page itself; sc-28230's shift page at /demo/check-in/shift is this page with Check-in, and its own Sign out. */
export function MyNightAt({
  first,
  checkIn = false,
  onSignOut,
  notice,
  shiftActs,
  laterActs,
}: {
  first: Night;
  checkIn?: boolean;
  onSignOut?: () => void;
  /** sc-112434: a refusal's line above the night, and Can't make it under Your shift and under each Later line. */
  notice?: ReactNode;
  shiftActs?: ReactNode;
  laterActs?: readonly ReactNode[];
}) {
  const [night, setNight] = useState(first);
  const navigate = useNavigate();
  const signOut = onSignOut ?? (() => void navigate(SIGNED_OUT_HREF));
  const checksIn = checkIn || night.checksIn;
  const openFloor = openFloorOf(night);

  return (
    <main id="content" className="myn">
      <header className="myn-bar">
        {night.inApp && (
          <Link className="myn-back" to="/demo">
            <Glyph name="back" size={20} weight={2.4} />
            <span>{MN.overview}</span>
          </Link>
        )}
        <span className="myn-brand">
          <Brand />
        </span>
        <You night={night} place="bar" onSignOut={signOut} />
      </header>
      <div className="myn-live" role="status" aria-live="polite">
        {night.updated != null && (
          <p className="myn-updated">
            <span className="myn-ring" aria-hidden="true">
              <Glyph name="tick" size={14} weight={3} />
            </span>
            <span>{MN.updated(night.updated)}</span>
          </p>
        )}
      </div>
      {night.staleAt != null && (
        <div className="myn-stale" role="status">
          <span className="myn-ring myn-ring-amber" aria-hidden="true">
            !
          </span>
          <div className="myn-stale-words">
            <p className="myn-strong">{MN.staleTitle}</p>
            <p>{MN.staleBody(night.staleAt)}</p>
          </div>
          <button type="button" className="ci-secondary" onClick={() => setNight(fresh(night))}>
            {MN.tryAgain}
          </button>
        </div>
      )}
      <div className="myn-page">
        {night.loading ? (
          <Loading />
        ) : (
          <>
            {notice}
            <div className="myn-head">
              <p className="myn-only">{MN.only(clockOf(night.linkEndsAt))}</p>
              <p className="myn-event">{night.event}</p>
            </div>
            <div className="myn-columns">
              <div className="myn-column">
                <div className="myn-on">
                  <h1>
                    <span className="myn-on-label">{MN.onTonight}</span>{' '}
                    <span className="myn-on-station">{headingOf(night)}</span>
                  </h1>
                </div>
                <Clock night={night} />
                {checksIn && (
                  <Link className="ci-primary myn-check-in" to="/demo/check-in?state=list">
                    {CW.title}
                  </Link>
                )}
                {openFloor != null && (
                  <Link
                    className={`${checksIn ? 'ci-secondary' : 'ci-primary'} myn-check-in`}
                    to={openFloor.href}
                  >
                    {openFloor.label}
                  </Link>
                )}
                <Shift night={night} acts={shiftActs} laterActs={laterActs} />
                <YourLead lead={night.lead} />
                {night.rules != null && (
                  <section className="myn-card" aria-labelledby="myn-rules">
                    <h2 id="myn-rules">{MN.beforeYouStart}</h2>
                    <p className="myn-rules">{night.rules}</p>
                  </section>
                )}
              </div>
              <div className="myn-column">
                {night.timing != null && <Timing moments={night.timing} />}
                {night.tables != null && <Tables night={night} tables={night.tables} />}
                {night.state === 'night' && night.updated == null && (
                  <div className="myn-demo">
                    <p className="myn-strong">{MN.demoMove}</p>
                    <p>{MN.demoMoveBody}</p>
                    <button
                      type="button"
                      className="ci-secondary"
                      onClick={() => setNight(moved(night))}
                    >
                      {MN.demoMoveButton}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
        <You night={night} place="foot" onSignOut={signOut} />
        {!night.inApp && (
          <div className="myn-delete myn-delete-foot">
            <DeleteLink />
          </div>
        )}
      </div>
    </main>
  );
}

/** Floor's way back in a browser (sc-98893): ‹ Your night returns to the person's own link page, still signed in. */
export function MyNightFloor() {
  const [params] = useSearchParams();
  const state = myNightStateOf(params.get('state'));
  const night = nightOf(state);

  return (
    <main id="content" className="myn">
      <header className="myn-bar">
        <Link className="myn-back" to={`/demo/my-night?state=${state}`}>
          <Glyph name="back" size={20} weight={2.4} />
          <span>{MN.title}</span>
        </Link>
        <span className="myn-brand">
          <Brand />
        </span>
      </header>
      <div className="myn-page">
        <h1>{MN.floor}</h1>
        <div className="myn-demo">
          <p>{MN.floorStandsIn(night.name)}</p>
        </div>
      </div>
    </main>
  );
}

function Loading() {
  return (
    <div className="myn-card myn-loading" role="status">
      <p>{MN.loading}</p>
      <span className="myn-bone" aria-hidden="true" />
      <span className="myn-bone myn-bone-short" aria-hidden="true" />
    </div>
  );
}

/** sc-234's clock card, live, above Your shift: its own states are at /demo/shift-clock. */
function Clock({ night }: { night: Night }) {
  const { c, busy, press } = useClockCard(night.clock);

  return <ClockCard c={c} busy={busy} onPress={press} />;
}

function Shift({
  night,
  acts,
  laterActs,
}: {
  night: Night;
  acts?: ReactNode;
  laterActs?: readonly ReactNode[] | undefined;
}) {
  return (
    <section className="myn-card" aria-labelledby="myn-shift">
      <h2 id="myn-shift">{MN.yourShift}</h2>
      <p className="myn-big">{night.job}</p>
      <p className="myn-time">{MN.times(night.starts, night.ends)}</p>
      {night.endsOn != null && (
        <p className="myn-time myn-quiet">{MN.endsOn(night.endsOn, night.ends)}</p>
      )}
      {acts}
      {night.later.map((one, index) => (
        <Fragment key={`${one.job}-${one.from}`}>
          <p className="myn-inset myn-time">{MN.later(one.job, one.from)}</p>
          {laterActs?.[index]}
        </Fragment>
      ))}
    </section>
  );
}

function YourLead({ lead }: { lead: Lead | null }) {
  return (
    <section className="myn-card" aria-labelledby="myn-lead">
      <h2 id="myn-lead">{MN.yourLead}</h2>
      {lead == null ? (
        <p className="myn-quiet">{MN.noLead}</p>
      ) : (
        <div className="myn-lead">
          <div className="myn-lead-who">
            <p className="myn-big">{lead.name}</p>
            {lead.floor && (
              <p className="myn-flag">
                <Flag />
                {MN.floorLead}
              </p>
            )}
          </div>
          {lead.phone != null && (
            <a
              className="button button-primary myn-call"
              href={`tel:${lead.phone}`}
              aria-label={MN.callLabel(lead)}
            >
              <Glyph name="phone" size={18} />
              <span>{MN.call}</span>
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

function Timing({ moments }: { moments: readonly Moment[] }) {
  return (
    <section className="myn-card" aria-labelledby="myn-timing">
      <h2 id="myn-timing">{MN.timing}</h2>
      <ol className="myn-moments">
        {moments.map((moment) => (
          <li key={`${moment.at}${moment.what}`}>
            <span className="myn-time myn-at">{moment.at}</span>
            <span className="myn-what">
              <span>{moment.what}</span>
              <span className="myn-for">
                <span
                  className={moment.for === 'staff' ? 'myn-square' : 'myn-circle'}
                  aria-hidden="true"
                />
                {moment.for === 'staff' ? MN.staff : MN.guests}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Tables({ night, tables }: { night: Night; tables: readonly Table[] }) {
  return (
    <section className="myn-card" aria-labelledby="myn-tables">
      <h2 id="myn-tables">{MN.yourTables}</h2>
      {night.doorsOpen ? (
        tables.map((table) => (
          <div key={table.name} className="myn-table">
            <h3>
              <span>{table.name}</span>
              <span className="myn-count">{guestCount(table)}</span>
            </h3>
            <ul>
              {table.guests.map((guest) => (
                <li key={guest.name}>
                  <span>{guest.name}</span>
                  {guest.diet != null && (
                    <span className="myn-diet">
                      <span className="myn-diamond" aria-hidden="true" />
                      {guest.diet}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))
      ) : (
        <p className="myn-inset myn-opens">
          <Glyph name="clock" size={18} />
          <span>{MN.opensAt(night.doorsAt)}</span>
        </p>
      )}
    </section>
  );
}

/** Signed in as, the browser's line and Sign out: under the page on a phone, in the bar from 800; the app keeps only Sign out. */
function You({
  night,
  place,
  onSignOut,
}: {
  night: Night;
  place: 'bar' | 'foot';
  onSignOut: () => void;
}) {
  return (
    <div className={place === 'bar' ? 'myn-you myn-you-bar' : 'myn-you myn-you-foot'}>
      <p className="myn-strong">{MN.signedInAs(night.name)}</p>
      {!night.inApp && <p className="myn-alone">{yoursAlone(night)}</p>}
      <button type="button" className="ci-secondary" onClick={onSignOut}>
        {MN.signOut}
      </button>
      {place === 'foot' && !night.inApp && (
        <div className="myn-delete">
          <DeleteLink />
        </div>
      )}
    </div>
  );
}

/** sc-206806: apart from Sign out and quieter, so nobody presses it mid-shift by mistake. */
function DeleteLink() {
  return (
    <Link className="myn-delete-link" to="/demo/delete-account?state=from-night">
      {DELETE_WORDS.wayIn}
    </Link>
  );
}
