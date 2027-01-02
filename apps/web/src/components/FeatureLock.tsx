import type { Plan } from '@soirely/api-client';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { planName } from '../routes/app/settings/planChange.ts';
import { can, useSession } from '../session.ts';

import { Glyph } from './Glyph.tsx';
import { AskOwnerWay, PlanWallAction } from './LimitPlanWay.tsx';
import { Card, Head, Says } from './SettingsParts.tsx';

export function PlanLockCard({
  title,
  line,
  children,
}: {
  title: string;
  line: string | null;
  children: ReactNode;
}) {
  return (
    <Card>
      <Head title={title} />
      {line != null && (
        <Says>
          <Glyph name="lock" size={14} /> {line}
        </Says>
      )}
      {children}
    </Card>
  );
}

export function FeatureLock({
  title,
  plan,
  feature,
}: {
  title: string;
  plan: Plan;
  feature: { kind: 'margin'; eventId: string } | { kind: 'enquiries' };
}) {
  const { t } = useTranslation();
  const session = useSession();
  const organisation = session.organisation;
  if (organisation == null) return null;

  return (
    <PlanLockCard title={title} line={t('planLock.availableOn', { plan: planName(plan, t) })}>
      {can(session, 'billing.manage') ? (
        <PlanWallAction organisation={organisation} target={plan} met={plan} card />
      ) : (
        <AskOwnerWay
          send={() =>
            feature.kind === 'margin'
              ? api.askOwnersForMargin(feature.eventId)
              : api.askOwnersForEnquiries(organisation.id)
          }
        />
      )}
    </PlanLockCard>
  );
}
