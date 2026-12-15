import { type BillingState, type Currency, WAIT_MS } from './billing.ts';
import type { PlanAskKind, Talk } from './ComparePlans.tsx';
import {
  type Buyer,
  ENTERPRISE_METER,
  FREE_METER,
  type Meter,
  NEXT_MONTH,
  NEXT_YEAR,
  PERIOD_END,
  type Period,
} from './comparePlans.ts';

/** sc-3935's states, drawn on sc-3934's Plan and billing (qa2, #122771). */
export const PLAN_CHANGE_STATES = [
  'compare',
  'talk_sent',
  'talk_repeat',
  'price_off',
  'self_serve',
  'upgrade_preview',
  'upgrade_checkout',
  'confirming_plan',
  'plan_slow',
  'plan_confirmed',
  'on_enterprise',
  'compare_enterprise',
  'downgrade_ask',
  'cancel_ask',
  'yearly_ask',
  'yearly_refused',
  'yearly',
  'scheduled',
  'downgraded',
] as const satisfies readonly BillingState[];

export type PlanChangeState = (typeof PLAN_CHANGE_STATES)[number];

export function planChangeOf(state: BillingState): PlanChangeState | null {
  return PLAN_CHANGE_STATES.find((one) => one === state) ?? null;
}

export interface PlanChangeStart {
  state: PlanChangeState;
  currency: Currency;
  buyer: Buyer;
}

export type Plan = 'free' | 'confirming' | 'enterprise';

export interface Start {
  plan: Plan;
  paidAgo: number | null;
  /** The test catalogue's self-serve Enterprise, which sc-3933's sandbox checkout sells; at launch it is sold by contract. */
  selfServe: boolean;
  fromLine: boolean;
  period: Period;
  renews: string;
  scheduled: boolean;
  downgraded: boolean;
  meter: Meter;
  compare: boolean;
  ask: PlanAskKind | null;
  previewed: boolean;
  declined: boolean;
  checkout: boolean;
  talk: Talk;
}

/** Whether the state starts on Enterprise, so Plan and billing reads sc-3934's Enterprise sample under it. */
export function startsOnEnterprise(state: PlanChangeState): boolean {
  const plan = startOf(state, 0).plan;

  return plan === 'enterprise';
}

function startOf(state: PlanChangeState, now: number): Start {
  const base: Start = {
    plan: 'free',
    paidAgo: null,
    selfServe: false,
    fromLine: true,
    period: 'month',
    renews: NEXT_MONTH,
    scheduled: false,
    downgraded: false,
    meter: FREE_METER,
    compare: false,
    ask: null,
    previewed: false,
    declined: false,
    checkout: false,
    talk: { lastAt: null, say: null },
  };
  const selfServe = { ...base, selfServe: true };
  const onEnterprise: Start = {
    ...selfServe,
    plan: 'enterprise',
    renews: PERIOD_END,
    meter: ENTERPRISE_METER,
  };

  switch (state) {
    case 'compare':
      return { ...base, compare: true };
    case 'talk_sent':
      return { ...base, compare: true, talk: { lastAt: now - 60_000, say: 'thanks' } };
    case 'talk_repeat':
      return { ...base, compare: true, talk: { lastAt: now - 3 * 60 * 60_000, say: null } };
    case 'price_off':
      return { ...base, compare: true, fromLine: false };
    case 'self_serve':
      return { ...selfServe, compare: true };
    case 'upgrade_preview':
      return { ...selfServe, compare: true, ask: 'upgrade', previewed: true };
    case 'upgrade_checkout':
      return { ...selfServe, checkout: true };
    case 'confirming_plan':
      return { ...selfServe, plan: 'confirming', paidAgo: 4000 };
    case 'plan_slow':
      return { ...selfServe, plan: 'confirming', paidAgo: WAIT_MS };
    case 'plan_confirmed':
      return { ...selfServe, plan: 'enterprise' };
    case 'on_enterprise':
      return onEnterprise;
    case 'compare_enterprise':
      return { ...onEnterprise, compare: true };
    case 'downgrade_ask':
      return { ...onEnterprise, compare: true, ask: 'downgrade' };
    case 'cancel_ask':
      return { ...onEnterprise, ask: 'cancel' };
    case 'yearly_ask':
      return { ...onEnterprise, ask: 'yearly', previewed: true };
    case 'yearly_refused':
      return { ...onEnterprise, ask: 'yearly', previewed: true, declined: true };
    case 'yearly':
      return { ...onEnterprise, period: 'year', renews: NEXT_YEAR };
    case 'scheduled':
      return { ...onEnterprise, scheduled: true };
    case 'downgraded':
      return { ...onEnterprise, plan: 'free', downgraded: true };
  }
}

/** What only the tab that opened a change shows, which a role that cannot open one never has. */
export function startFor(state: PlanChangeState, manages: boolean, now: number): Start {
  const start = startOf(state, now);
  if (manages) return start;

  return {
    ...start,
    plan: start.plan === 'confirming' ? 'free' : start.plan,
    paidAgo: null,
    compare: false,
    ask: null,
    checkout: false,
  };
}
