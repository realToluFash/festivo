/** sc-181860: the lowest plan that lifts a wall, read from sc-181851's catalogue, and what the wall's button does on the web. */

import {
  CATALOGUE,
  COMPARE_WORDS,
  type Feature,
  type LimitKey,
  PLAN_ORDER,
  type PlanKey,
  shownAmount,
  stepOf,
} from './comparePlans.ts';

export type OrgPlan = 'free' | 'solo' | 'agency';

export type Lifter = 'Solo' | 'Agency' | 'Enterprise';

export type LimitKind = 'live' | 'people' | 'seats';

export type LockedFeature = Extract<
  Feature,
  'margin' | 'enquiries' | 'branding' | 'email_domains' | 'audit_log'
>;

const WORDS = COMPARE_WORDS.en;

export const PLAN_NAME: Record<OrgPlan, string> = {
  free: WORDS.names.free,
  solo: WORDS.names.solo,
  agency: WORDS.names.agency,
};

const LIMIT_OF: Record<LimitKind, LimitKey> = {
  live: 'liveEvents',
  people: 'peoplePerEvent',
  seats: 'seats',
};

const keyOf = (lifter: Lifter): PlanKey =>
  PLAN_ORDER.find((key) => WORDS.names[key] === lifter) ?? 'enterprise';

const lifterNamed = (key: PlanKey): Lifter => WORDS.names[key] as Lifter;

const above = (on: OrgPlan): readonly PlanKey[] => PLAN_ORDER.slice(PLAN_ORDER.indexOf(on) + 1);

/** What this plan allows of a limit, people up to the most any event holds; null is no limit. */
export function allowsOn(kind: LimitKind, plan: PlanKey): number | null {
  const amount = shownAmount(CATALOGUE[plan], LIMIT_OF[kind]);

  return amount === 'unlimited' ? null : amount;
}

/** The lowest plan above this one whose amount lets `needed` through; Enterprise when none below it does. */
export function lifterOf(kind: LimitKind, on: OrgPlan, needed: number): Lifter {
  const key = above(on).find((plan) => {
    const allows = allowsOn(kind, plan);
    return allows == null || allows >= needed;
  });

  return lifterNamed(key ?? 'enterprise');
}

/** The lowest plan the catalogue gives a feature, or null where this plan has it and shows no lock. */
export function featureLifterOf(feature: LockedFeature, on: OrgPlan): Lifter | null {
  if (CATALOGUE[on].features.includes(feature)) return null;
  const key = above(on).find((plan) => CATALOGUE[plan].features.includes(feature));

  return lifterNamed(key ?? 'enterprise');
}

const NOUN: Record<LimitKind, { one: string; many: string; none: string }> = {
  live: { one: 'live event at once', many: 'live events at once', none: 'live events' },
  people: { one: 'person per event', many: 'people per event', none: 'people per event' },
  seats: { one: 'team seat', many: 'team seats', none: 'team seats' },
};

const NUMBER = new Intl.NumberFormat('en-GB');

/** The AC's line: "Solo allows 10 live events at once." or "Enterprise has no limit on team seats." */
export function liftLine(kind: LimitKind, plan: Lifter): string {
  const allows = allowsOn(kind, keyOf(plan));
  const noun = NOUN[kind];

  return allows == null
    ? `${plan} has no limit on ${noun.none}.`
    : `${plan} allows ${NUMBER.format(allows)} ${allows === 1 ? noun.one : noun.many}.`;
}

export const lockedLine = (plan: Lifter): string => `Available on ${plan}`;

/** On the web, for billing.manage: Compare plans' step to the lifter (checkout from Free, the move up from Solo), Talk to us where paid plans are not sold, and Change plan for Enterprise or no lifter. */
export type PlanButton =
  | { kind: 'buy'; plan: Lifter }
  | { kind: 'move_up'; plan: Lifter }
  | { kind: 'compare' }
  | { kind: 'talk' };

export function planButtonOf(lifter: Lifter | null, on: OrgPlan, sold: boolean): PlanButton {
  if (lifter == null || lifter === 'Enterprise') return { kind: 'compare' };
  if (!sold) return { kind: 'talk' };
  const step = stepOf(CATALOGUE[keyOf(lifter)], on);
  if (step === 'buy' || step === 'move_up') return { kind: step, plan: lifter };

  return { kind: 'compare' };
}

export function planButtonLabel(button: PlanButton): string {
  switch (button.kind) {
    case 'buy':
      return WORDS.buy(button.plan);
    case 'move_up':
      return WORDS.moveUp(button.plan);
    case 'compare':
      return 'Change plan';
    case 'talk':
      return WORDS.talk;
  }
}

/** What the demo's toast says the press would open, since the demo opens nothing. */
export function planButtonTell(button: PlanButton): string {
  switch (button.kind) {
    case 'buy':
      return `Paddle's checkout opens for ${button.plan}, as sc-181851 builds it.`;
    case 'move_up':
      return `The move up to ${button.plan} opens its confirmation, as sc-181853 builds it.`;
    case 'compare':
      return 'Compare plans opens with Enterprise’s Talk to us, as sc-3935 draws it.';
    case 'talk':
      return 'Talk to us sends Soirely the organisation, your name and email. No checkout opens.';
  }
}
