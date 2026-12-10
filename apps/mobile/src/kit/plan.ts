import { ApiError, type BillingPlan, type BillingUsage } from '@soirely/api-client';
import type { TFunction } from 'i18next';

import type { PlanRowWords } from '../components/PlanParts.tsx';

/** What Plan reads when it opens: the plan's card and the hard limits' counts, nothing metered (sc-3948). */
export interface PlanRead {
  plan: BillingPlan;
  usage: Pick<BillingUsage, 'liveEvents' | 'teamSeats' | 'peoplePerEvent'>;
}

export type PlanLoad =
  { kind: 'loading' } | { kind: 'loaded'; read: PlanRead } | { kind: 'failed' };

/** A refusal is not a load failure: billing.read was taken away, so Plan closes rather than offer Try again. */
export function planRefused(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

/** Only a subscription that is past due or read-only shows a status, in the web's words (sc-3934). */
export function planStatus(
  t: TFunction,
  plan: Pick<BillingPlan, 'status' | 'invoiced'>,
): { word: string; shape: 'alert' | 'lock'; line: string | null } | null {
  if (plan.status === 'read_only')
    return { word: t('plan.status.readOnly'), shape: 'lock', line: t('plan.readOnlyLine') };
  if (plan.status === 'past_due')
    return {
      word: plan.invoiced ? t('plan.status.overdue') : t('plan.status.failed'),
      shape: 'alert',
      line: null,
    };

  return null;
}

/** Live events and team seats as counted against the plan, over the allowance as they are; people per event as the allowance, Enterprise's the ceiling. */
export function planRows(t: TFunction, usage: PlanRead['usage']): PlanRowWords[] {
  const { liveEvents, teamSeats, peoplePerEvent } = usage;

  return [
    {
      key: 'liveEvents',
      label: t('plan.rows.liveEvents'),
      figure:
        liveEvents.allowed == null
          ? t('plan.liveEventsUnlimited', { count: liveEvents.used })
          : t('plan.liveEventsOf', { used: liveEvents.used, count: liveEvents.allowed }),
      source: t('plan.sources.liveEvents'),
    },
    {
      key: 'seats',
      label: t('plan.rows.seats'),
      figure:
        teamSeats.allowed == null
          ? t('plan.seatsUnlimited', { count: teamSeats.used })
          : t('plan.seatsOf', { used: teamSeats.used, count: teamSeats.allowed }),
      source: t('plan.sources.seats'),
    },
    {
      key: 'peoplePerEvent',
      label: t('plan.rows.people'),
      figure: t('plan.upTo', { count: peoplePerEvent.allowed }),
      source: peoplePerEvent.plan ? t('plan.sources.people') : t('plan.sources.ceiling'),
    },
  ];
}

/** One line below the rows for whoever reads it; billing.manage is never told to ask. */
export function planReaderLine(t: TFunction, manages: boolean): string {
  return manages ? t('plan.manages') : t('plan.asks');
}
