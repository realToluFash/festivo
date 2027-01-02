import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { PlanLockCard as Card } from '../components/FeatureLock.tsx';
import {
  Card as SettingsCard,
  CardStep,
  OnCard,
  Says,
  type Tell,
  TitleRow,
} from '../components/SettingsParts.tsx';
import { ORGANISATION } from './events.ts';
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
        <PlanLockCard feature={feature} on={on} role={role} sold={sold} tell={tell} />
      </div>
    </div>
  );
}

/** The card in the feature's place: the plan that has it, and the button the AC gives this person; with no lock where the plan has it. Budget's See margin and the Enquiries page show it on Free too (pm, 17 Dec, #184924). */
export function PlanLockCard({ feature, on, role, sold, tell }: LockState & { tell: Tell }) {
  const lifter = featureLifterOf(feature, on);
  const [offline, setOffline] = useState(false);
  const [owners, setOwners] = useState<Owners>('several');

  if (feature === 'audit_log' && lifter === 'Enterprise') {
    return (
      <SettingsCard>
        <Says>{lockedLine(lifter)}</Says>
        <OnCard>See who did what in {ORGANISATION}, for 365 days, and export it.</OnCard>
        <CardStep
          label={CONTACT_ENTERPRISE}
          onClick={() => tell('Compare plans opens with Enterprise’s Talk to us, as today.')}
        />
      </SettingsCard>
    );
  }

  return (
    <Card title={FEATURE_NAME[feature]} line={lifter == null ? null : lockedLine(lifter)}>
      {lifter == null ? (
        <p className="desk-line">
          In the demo only: {PLAN_NAME[on]} has {FEATURE_NAME[feature]}, so it opens with no lock.
        </p>
      ) : (
        <>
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
  );
}
