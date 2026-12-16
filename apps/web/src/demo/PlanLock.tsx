import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Card, CardStep, Head, Says, type Tell, TitleRow } from '../components/SettingsParts.tsx';
import { EventsShell } from './EventParts.tsx';
import { AskOwner, AskSwitches } from './LimitAsk.tsx';
import type { Owners } from './limitReached.ts';
import {
  PLAN_NAME,
  featureLifterOf,
  lockedLine,
  planButtonLabel,
  planButtonOf,
  planButtonTell,
} from './planLift.ts';
import {
  CONTACT_ENTERPRISE,
  FEATURE_NAME,
  type LockState,
  lockState,
  lockStateOf,
} from './planLock.ts';
import { SIDEBAR_EVENTS } from './settings.ts';
import { TodaySidebar } from './TodaySidebar.tsx';

/** sc-181860: the locked card in the place of the feature, naming the lowest plan that has it. */
export function PlanLock() {
  const [params] = useSearchParams();
  const name = lockStateOf(params.get('state'));

  return (
    <EventsShell
      fit
      renderSide={(tell, covered) => (
        <TodaySidebar events={SIDEBAR_EVENTS} tell={tell} settings inert={covered} />
      )}
    >
      {(tell) => <LockPage key={name} {...lockState(name)} tell={tell} />}
    </EventsShell>
  );
}

function LockPage({ feature, on, role, sold, tell }: LockState & { tell: Tell }) {
  const lifter = featureLifterOf(feature, on);
  const [offline, setOffline] = useState(false);
  const [owners, setOwners] = useState<Owners>('several');

  return (
    <div className="desk-page">
      <div className="desk-column">
        <TitleRow title={FEATURE_NAME[feature]} />
        <p className="desk-line">
          In the demo only. Plan: <strong>{PLAN_NAME[on]}</strong>
          {sold ? '' : ', paid plans not sold here'}. Role:{' '}
          <strong>{role === 'manage' ? 'billing.manage' : 'anyone else'}</strong>.{' '}
          <Link to="/demo#demo-page-37">All the walls’ states</Link>
        </p>
        <Card>
          <Head title={FEATURE_NAME[feature]} />
          {lifter == null ? (
            <p className="desk-line">
              In the demo only: {PLAN_NAME[on]} has {FEATURE_NAME[feature]}, so it opens with no
              lock.
            </p>
          ) : (
            <>
              <Says>{lockedLine(lifter)}</Says>
              {role === 'manage' ? (
                <CardStep
                  label={
                    lifter === 'Enterprise'
                      ? CONTACT_ENTERPRISE
                      : planButtonLabel(planButtonOf(lifter, on, sold))
                  }
                  onClick={() =>
                    tell(
                      lifter === 'Enterprise'
                        ? 'Compare plans opens with Enterprise’s Talk to us, as today.'
                        : planButtonTell(planButtonOf(lifter, on, sold)),
                    )
                  }
                />
              ) : (
                <>
                  <AskOwner start={{ now: 'ready' }} offline={offline} owners={owners} />
                  <AskSwitches
                    offline={offline}
                    owners={owners}
                    onOffline={setOffline}
                    onOwners={setOwners}
                  />
                </>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
