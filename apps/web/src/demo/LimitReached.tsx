import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { Dialog, type Tell, TitleRow } from '../components/SettingsParts.tsx';
import { EventsShell } from './EventParts.tsx';
import {
  type Ask,
  type FirstToEnd,
  type Limit,
  LW,
  type Override,
  type Owners,
  type Refusal,
  type Role,
  type Way,
  type Withheld,
  answerOf,
  endOf,
  limitState,
  limitStateOf,
  planWayOf,
  refusalOf,
  refusedOn,
  withheldLine,
} from './limitReached.ts';
import {
  type OrgPlan,
  PLAN_NAME,
  planButtonLabel,
  planButtonOf,
  planButtonTell,
} from './planLift.ts';
import { SIDEBAR_EVENTS } from './settings.ts';
import { TodaySidebar } from './TodaySidebar.tsx';
import { SAMPLE_RETRY_AFTER, limitEndsAt } from './askLimited.ts';
import { AskOwner, AskSwitches } from './LimitAsk.tsx';
import './limitReached.css';

const GUESTS_AT = '/demo/guests';
const MEMBERS_AT = '/demo/settings/members';
const BILLING_AT = '/demo/settings/plan-and-billing?state=scheduled';

/** sc-3930: the refusal, a dialog over the page it was met on at 1280, the web's sheet once reflowed under 40rem. */
export function LimitReached() {
  const [params] = useSearchParams();
  const name = limitStateOf(params.get('state'));

  return (
    <EventsShell
      fit
      renderSide={(tell, covered) => (
        <TodaySidebar events={SIDEBAR_EVENTS} tell={tell} settings inert={covered} />
      )}
    >
      {(tell) => <LimitPage key={name} {...limitState(name)} tell={tell} />}
    </EventsShell>
  );
}

function LimitPage({
  limit,
  role,
  ask,
  override,
  firstToEnd,
  limited = false,
  on = 'free',
  sold = true,
  withheld,
  tell,
}: {
  limit: Limit;
  role: Role;
  ask: Ask;
  limited?: boolean;
  override?: Override;
  firstToEnd?: FirstToEnd;
  on?: OrgPlan;
  sold?: boolean;
  withheld?: Withheld | undefined;
  tell: Tell;
}) {
  const [open, setOpen] = useState(true);
  const refusal = refusalOf(limit, override, firstToEnd, on);

  return (
    <div className="desk-page">
      <div className="desk-column lr-page">
        <TitleRow title={refusedOn(limit)} />
        <p className="desk-line">
          The page the refusal was met on, as a shell. Nothing on it changed: the work is where it
          was.
        </p>
        <div className="lr-demo-only">
          <p>
            In the demo only. Role:{' '}
            <strong>{role === 'manage' ? 'billing.manage' : 'anyone else'}</strong>. Plan:{' '}
            <strong>{PLAN_NAME[on]}</strong>
            {sold ? '' : ', paid plans not sold here'}
            {withheld === 'renewing' ? ', in the renewal cutoff' : ''}
            {withheld === 'cancelling' ? ', a cancellation to Free scheduled' : ''}.{' '}
            <Link to="/demo#demo-page-37">All the refusal’s states</Link>
          </p>
          {!open && (
            <button type="button" className="desk-text" onClick={() => setOpen(true)}>
              Show the refusal again
            </button>
          )}
        </div>
      </div>
      {open && (
        <LimitRefusal
          refusal={refusal}
          role={role}
          start={ask}
          limited={limited}
          on={on}
          sold={sold}
          withheld={withheld}
          tell={tell}
          onBack={() => {
            setOpen(false);
            tell(`${refusal.back}: the work is as it was.`);
          }}
        />
      )}
    </div>
  );
}

/** The four parts in the AC's order: what happened, what is safe, the ways past (free first, the plan's last), and the one way back. */
export function LimitRefusal({
  refusal,
  role,
  start,
  limited = false,
  on = 'free',
  sold = true,
  withheld,
  tell,
  onBack,
}: {
  refusal: Refusal;
  role: Role;
  start: Ask;
  on?: OrgPlan;
  sold?: boolean;
  /** The billing rules withhold the move up: its line takes the button's place. */
  withheld?: Withheld | undefined;
  /** Opens past the hourly limit, its line already naming the minute (sc-171229). */
  limited?: boolean;
  tell: Tell;
  onBack: () => void;
}) {
  const planWay = planWayOf(refusal, role);
  // A raised limit names no plan, so its button stays Change plan.
  const button = planButtonOf(refusal.plan?.line == null ? null : refusal.plan.lifter, on, sold);
  const [offline, setOffline] = useState(false);
  const [owners, setOwners] = useState<Owners>(start.now === 'sent' ? start.owners : 'several');
  const [opened] = useState(Date.now);
  const [limitUntil, setLimitUntil] = useState(() => (limited ? limitEndsAt(opened) : null));
  const [first] = useState(() =>
    limited ? answerOf(false, owners, SAMPLE_RETRY_AFTER, opened) : start,
  );

  return (
    <Dialog title={refusal.title} verb={null} cancel={false} onDismiss={onBack} onConfirm={onBack}>
      <div className="lr lr-hard-limit">
        {refusal.line != null && <p className="desk-line is-ink">{refusal.line}</p>}
        {refusal.raised != null && <p className="desk-line is-ink">{refusal.raised}</p>}
        {refusal.figure != null && <p className="lr-figure">{refusal.figure}</p>}
        <p className="lr-safe">
          <Glyph name="shield" size={16} weight={2.2} />
          {refusal.safe}
        </p>
        {refusal.ways.length > 0 && (
          <ul className="lr-ways">
            {refusal.ways.map((way) => (
              <li key={way}>
                <WayPast way={way} firstToEnd={refusal.firstToEnd} tell={tell} />
              </li>
            ))}
          </ul>
        )}
        {planWay === 'change' && (
          <div
            className={
              withheld != null && button.kind === 'move_up' ? 'lr-plan is-stacked' : 'lr-plan'
            }
          >
            {refusal.plan?.line != null && <p className="desk-line is-ink">{refusal.plan.line}</p>}
            {button.kind === 'move_up' && withheld != null ? (
              <>
                <p className="desk-line">{withheldLine(withheld)}</p>
                {withheld === 'cancelling' && (
                  <a
                    href={BILLING_AT}
                    className="desk-text"
                    onClick={(click) => {
                      click.preventDefault();
                      tell('Plan and billing opens, where Keep Solo stands before the cutoff.');
                    }}
                  >
                    {LW.toBilling}
                  </a>
                )}
              </>
            ) : (
              <button
                type="button"
                className="button button-primary"
                onClick={() => tell(planButtonTell(button))}
              >
                <span className="button-label">{planButtonLabel(button)}</span>
              </button>
            )}
          </div>
        )}
        {planWay === 'ask' && refusal.plan?.line != null && (
          <p className="desk-line is-ink">{refusal.plan.line}</p>
        )}
        {planWay === 'ask' && (
          <AskOwner start={first} offline={offline} owners={owners} limitUntil={limitUntil} />
        )}
        <div className="lr-back">
          <button type="button" className="button" onClick={onBack}>
            <span className="button-label">{refusal.back}</span>
          </button>
        </div>
        {planWay === 'ask' && (
          <AskSwitches
            offline={offline}
            owners={owners}
            limited={limitUntil != null}
            onOffline={setOffline}
            onOwners={setOwners}
            onLimited={(on) => setLimitUntil(on ? limitEndsAt(Date.now()) : null)}
          />
        )}
      </div>
    </Dialog>
  );
}

function WayPast({
  way,
  firstToEnd,
  tell,
}: {
  way: Way;
  firstToEnd: FirstToEnd | null;
  tell: Tell;
}) {
  switch (way) {
    case 'goLive': {
      if (firstToEnd == null) return null;
      const { date, time } = endOf(firstToEnd.endsAt, firstToEnd.timeZone);
      return (
        <p className="lr-inset">
          <Glyph name="clock" size={16} weight={2.2} />
          {LW.goLive(firstToEnd.name, date, time)}
        </p>
      );
    }
    case 'removeGuest':
      return (
        <div className="lr-row">
          <div className="lr-row-words">
            <p className="lr-row-title">{LW.removeGuest}</p>
            <p className="desk-line is-small">{LW.removeGuestLine}</p>
          </div>
          <a
            href={GUESTS_AT}
            className="desk-text"
            onClick={(click) => {
              click.preventDefault();
              tell('The guest list opens, with the form kept.');
            }}
          >
            {LW.toGuestList}
          </a>
        </div>
      );
    case 'withdraw':
    case 'removeMember':
      return (
        <a
          href={MEMBERS_AT}
          className="lr-row lr-row-link"
          onClick={(click) => {
            click.preventDefault();
            tell('Members opens, with the invitation kept.');
          }}
        >
          <span className="lr-row-words">
            <span className="lr-row-title">
              {way === 'withdraw' ? LW.withdraw : LW.removeMember}
            </span>
            <span className="desk-line is-small">
              {way === 'withdraw' ? LW.withdrawLine : LW.removeMemberLine}
            </span>
          </span>
          <Glyph name="chevron" size={16} weight={2.2} />
        </a>
      );
  }
}
