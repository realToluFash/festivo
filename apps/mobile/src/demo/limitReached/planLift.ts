/** sc-181860: the lowest plan that lifts a wall, by sc-181851's catalogue, and as the app names it: the app buys nothing (billing.md). */

export type OrgPlan = 'free' | 'solo' | 'agency';

export type Lifter = 'Solo' | 'Agency' | 'Enterprise';

export type LimitKind = 'live' | 'people' | 'seats';

export type LockedFeature = 'margin' | 'enquiries' | 'branding' | 'emailDomains' | 'auditLog';

export const PLAN_NAME: Record<OrgPlan, string> = { free: 'Free', solo: 'Solo', agency: 'Agency' };

const ABOVE: Record<OrgPlan, readonly Lifter[]> = {
  free: ['Solo', 'Agency', 'Enterprise'],
  solo: ['Agency', 'Enterprise'],
  agency: ['Enterprise'],
};

/** sc-181851's hard limits; null is no limit. */
export const ALLOWS: Record<LimitKind, Record<OrgPlan | 'enterprise', number | null>> = {
  live: { free: 2, solo: 10, agency: 30, enterprise: null },
  people: { free: 100, solo: null, agency: null, enterprise: null },
  seats: { free: 3, solo: 3, agency: 10, enterprise: null },
};

const allowsOn = (kind: LimitKind, plan: Lifter): number | null =>
  ALLOWS[kind][plan === 'Enterprise' ? 'enterprise' : plan === 'Solo' ? 'solo' : 'agency'];

/** The lowest plan above this one whose amount lets `needed` through; Enterprise when none below it does. */
export function lifterOf(kind: LimitKind, on: OrgPlan, needed: number): Lifter {
  return (
    ABOVE[on].find((plan) => {
      const allows = allowsOn(kind, plan);
      return allows == null || allows >= needed;
    }) ?? 'Enterprise'
  );
}

const FEATURE_FROM: Record<LockedFeature, Lifter> = {
  margin: 'Solo',
  enquiries: 'Solo',
  branding: 'Agency',
  emailDomains: 'Enterprise',
  auditLog: 'Enterprise',
};

const RANK: Record<OrgPlan | Lifter, number> = {
  free: 0,
  solo: 1,
  Solo: 1,
  agency: 2,
  Agency: 2,
  Enterprise: 3,
};

/** The plan a locked feature names, or null where this plan has it and shows no lock. */
export function featureLifterOf(feature: LockedFeature, on: OrgPlan): Lifter | null {
  const from = FEATURE_FROM[feature];

  return RANK[on] >= RANK[from] ? null : from;
}

const NOUN: Record<LimitKind, { one: string; many: string; none: string }> = {
  live: { one: 'live event at once', many: 'live events at once', none: 'live events' },
  people: { one: 'person per event', many: 'people per event', none: 'people per event' },
  seats: { one: 'team seat', many: 'team seats', none: 'team seats' },
};

const NUMBER = new Intl.NumberFormat('en-GB');

/** The AC's line: "Solo allows 10 live events at once." or "Enterprise has no limit on team seats." */
export function liftLine(kind: LimitKind, plan: Lifter): string {
  const allows = allowsOn(kind, plan);
  const noun = NOUN[kind];

  return allows == null
    ? `${plan} has no limit on ${noun.none}.`
    : `${plan} allows ${NUMBER.format(allows)} ${allows === 1 ? noun.one : noun.many}.`;
}

export const lockedLine = (plan: Lifter): string => `Available on ${plan}`;
