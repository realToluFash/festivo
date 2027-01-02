import { type BillingState, type Currency, WAIT_MS } from './billing.ts';
import { type Purchase, type WindowKey, purchaseOf, readAt } from './cancelNow.ts';
import type { AskPhase, Lookup, PlanAskKind, Talk } from './ComparePlans.tsx';
import {
  AGENCY_METER,
  type Buyer,
  ENTERPRISE_METER,
  MID_PERIOD,
  FREE_METER,
  FREE_MONTH_END,
  FREE_TODAY,
  FREE_YEAR_END,
  type Meter,
  type MoveClock,
  NEXT_MONTH,
  NEXT_YEAR,
  type PaidKey,
  PERIOD_END,
  type Period,
  type PlanKey,
  SOLO_METER,
  TODAY,
  overFree,
  periodEndAfter,
  renewalAfter,
} from './comparePlans.ts';
import { CEILING } from './eventCeiling.ts';
import type { LegalLang } from './legal.ts';

/** sc-3935's states, drawn on sc-3934's Plan and billing (qa2, #122771). */
export const PLAN_CHANGE_STATES = [
  'compare',
  'compare_event_full',
  'compare_events_mixed',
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
  'compare_yearly',
  'buy_checkout',
  'buy_confirming',
  'on_solo',
  'on_solo_yearly',
  'compare_solo',
  'compare_solo_before_move',
  'compare_elsewhere',
  'compare_lookup',
  'compare_lookup_failed',
  'buy_elsewhere',
  'on_agency',
  'on_agency_yearly',
  'compare_agency',
  'compare_agency_before_move',
  'move_up_ask',
  'move_up_refused',
  'move_up_changed',
  'move_up_unconfirmed',
  'move_up_late',
  'moved_up',
  'compare_solo_renewing',
  'move_down_ask',
  'move_down_late',
  'move_scheduled',
  'move_scheduled_renewing',
  'keep_late',
  'compare_agency_renewing',
  'compare_agency_renewing_yearly',
  'plan_renewing',
  'plan_renewing_yearly',
  'cancel_late',
  'free_downgrade_late',
  'moved_down',
  'free_cancel_solo',
  'free_cancel_solo_yearly',
  'free_cancel_agency',
  'free_cancel_agency_yearly',
  'free_downgrade_solo',
  'free_downgrade_solo_yearly',
  'free_downgrade_agency',
  'free_downgrade_agency_yearly',
  'free_scheduled_solo',
  'free_scheduled_solo_yearly',
  'free_scheduled_agency',
  'free_scheduled_agency_yearly',
  'free_cancel_enterprise',
  'free_cancel_enterprise_yearly',
  'free_downgrade_enterprise',
  'free_downgrade_enterprise_yearly',
  'free_scheduled_enterprise',
  'free_scheduled_enterprise_yearly',
  'now_cancel_solo',
  'now_cancel_solo_yearly',
  'now_cancel_agency',
  'now_cancel_agency_yearly',
  'now_downgrade_solo',
  'now_downgrade_solo_yearly',
  'now_downgrade_agency',
  'now_downgrade_agency_yearly',
  'now_downgrade_agency_solo',
  'now_scheduled',
  'now_scheduled_solo',
  'now_cutoff',
  'now_cutoff_yearly',
  'now_cancel_closing',
  'now_cancel_late',
  'now_downgrade_late',
] as const satisfies readonly BillingState[];

export type PlanChangeState = (typeof PLAN_CHANGE_STATES)[number];

export function planChangeOf(state: BillingState): PlanChangeState | null {
  return PLAN_CHANGE_STATES.find((one) => one === state) ?? null;
}

export interface PlanChangeStart {
  state: PlanChangeState;
  currency: Currency;
  buyer: Buyer;
  /** The billing account's country (sc-181855), which prices checkout. */
  country: string;
  /** The country Compare plans' picker shows when it opens, where the buyer browsed another. */
  shown: string | null;
  /** The viewer's zone and the period end's time of day, which date a move between Solo and Agency (sc-191451). */
  clock: MoveClock;
  /** The purchase sc-201662's states stand on. */
  window: WindowKey;
  /** The language of sc-201662's words, which are settled in all four; the rest of the page has English and French. */
  copy: LegalLang;
}

export type Plan = 'free' | 'confirming' | PaidKey;

/** What Buy opened Paddle's checkout for (sc-181851), kept while the payment is confirmed. */
export interface Buying {
  plan: PaidKey;
  period: Period;
}

export interface Start {
  plan: Plan;
  paidAgo: number | null;
  /** The test catalogue's self-serve Enterprise, which sc-3933's sandbox checkout sells; at launch it is sold by contract. */
  selfServe: boolean;
  fromLine: boolean;
  period: Period;
  renews: string;
  /** The sample's today, which moves to the landing day once a scheduled move down lands. */
  today: string;
  scheduled: boolean;
  downgraded: boolean;
  meter: Meter;
  compare: boolean;
  ask: PlanAskKind | null;
  previewed: boolean;
  declined: boolean;
  checkout: boolean;
  talk: Talk;
  /** Compare plans' interval when it opens. */
  comparePeriod: Period;
  buying: Buying | null;
  /** Where a move up or a downgrade goes, and where a scheduled move lands (sc-181853). */
  to: PlanKey;
  /** Buy asked first, as the billing country's price differs from the one shown (sc-181855). */
  confirm: Buying | null;
  /** The country Compare plans opens on, when not the billing account's. */
  browsed: string | null;
  /** A country chosen on the picker whose prices are loading, or did not load, when Compare plans opens (sc-181855). */
  lookup: Lookup | null;
  /** Whether Compare plans offers sc-181853's moves between Solo and Agency; without them it shows sc-181851 on its own. */
  moves: boolean;
  /** Within 30 minutes of the renewal: no move between paid plans, and no Keep (sc-181853). */
  renewing: boolean;
  /** The page or confirmation was opened before the cutoff, so it still offers what a submission now is refused. */
  late: boolean;
  /** Where a move's confirmation opens. */
  phase: AskPhase;
  /** The purchase that decides whether the immediate route shows (sc-201662). */
  purchase: Purchase | null;
}

/** Whether the state starts on Enterprise, so Plan and billing reads sc-3934's Enterprise sample under it. */
export function startsOnEnterprise(state: PlanChangeState): boolean {
  const plan = startOf(state, 0).plan;

  return plan === 'enterprise';
}

function startOf(state: PlanChangeState, now: number, window: WindowKey = 'gb'): Start {
  const base: Start = {
    plan: 'free',
    paidAgo: null,
    selfServe: false,
    fromLine: true,
    period: 'month',
    renews: NEXT_MONTH,
    today: TODAY,
    scheduled: false,
    downgraded: false,
    meter: FREE_METER,
    compare: false,
    ask: null,
    previewed: false,
    declined: false,
    checkout: false,
    talk: { lastAt: null, say: null },
    comparePeriod: 'month',
    buying: null,
    to: 'free',
    confirm: null,
    browsed: null,
    lookup: null,
    moves: true,
    renewing: false,
    late: false,
    phase: 'ask',
    purchase: null,
  };
  const buyingSolo: Buying = { plan: 'solo', period: 'month' };
  const onSolo: Start = { ...base, plan: 'solo', meter: SOLO_METER };
  const selfServe = { ...base, selfServe: true };
  const soloMid: Start = { ...onSolo, renews: MID_PERIOD, to: 'agency' };
  const onAgency: Start = {
    ...base,
    plan: 'agency',
    renews: MID_PERIOD,
    meter: AGENCY_METER,
    to: 'solo',
  };
  const agencyYearly: Start = { ...onAgency, period: 'year', renews: NEXT_YEAR };
  /** sc-193875's fixtures: Solo, Agency or Enterprise, read on 18 Dec 2026, its period ending 31 Dec 2026 or, yearly, 19 Dec 2027. */
  const toFree = (on: Start, period: Period): Start => ({
    ...on,
    period,
    renews: period === 'year' ? FREE_YEAR_END : FREE_MONTH_END,
    today: FREE_TODAY,
    to: 'free',
  });
  const freeSolo = toFree(onSolo, 'month');
  const freeSoloYearly = toFree(onSolo, 'year');
  const freeAgency = toFree(onAgency, 'month');
  const freeAgencyYearly = toFree(onAgency, 'year');
  const onEnterprise: Start = {
    ...selfServe,
    plan: 'enterprise',
    renews: PERIOD_END,
    meter: ENTERPRISE_METER,
  };
  const comparesOver = (people: readonly number[]): Start => ({
    ...onEnterprise,
    plan: 'free',
    downgraded: true,
    meter: { ...ENTERPRISE_METER, overPeople: overFree(people) },
    compare: true,
  });
  const freeEnterprise = toFree(onEnterprise, 'month');
  const freeEnterpriseYearly = toFree(onEnterprise, 'year');
  const cooling = (on: Start, period: Period = 'month'): Start => {
    const purchase = purchaseOf(window, period);

    return {
      ...toFree(on, period),
      renews: periodEndAfter(purchase.switchedAt ?? purchase.boughtAt, period, readAt(window)),
      today: readAt(window).slice(0, 10),
      purchase,
    };
  };
  const closing: Start = { ...cooling(onAgency), renewing: true, late: true };

  switch (state) {
    case 'compare':
      return { ...base, compare: true };
    case 'compare_event_full':
      return comparesOver([CEILING]);
    case 'compare_events_mixed':
      return comparesOver([101, CEILING]);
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
    case 'compare_yearly':
      return { ...base, compare: true, comparePeriod: 'year' };
    case 'buy_checkout':
      return { ...base, checkout: true, buying: buyingSolo };
    case 'buy_confirming':
      return { ...base, plan: 'confirming', paidAgo: 4000, buying: buyingSolo };
    case 'on_solo':
      return onSolo;
    case 'on_solo_yearly':
      return { ...onSolo, period: 'year', renews: NEXT_YEAR };
    case 'compare_solo':
      return { ...soloMid, compare: true };
    case 'compare_solo_before_move':
      return { ...onSolo, compare: true, moves: false };
    case 'move_up_ask':
      return { ...soloMid, compare: true, ask: 'move_up', previewed: true };
    case 'move_up_refused':
      return { ...soloMid, compare: true, ask: 'move_up', previewed: true, declined: true };
    case 'move_up_changed':
      return { ...soloMid, compare: true, ask: 'move_up', previewed: true, phase: 'changed' };
    case 'move_up_unconfirmed':
      return { ...soloMid, compare: true, ask: 'move_up', previewed: true, phase: 'unconfirmed' };
    case 'move_up_late':
      return {
        ...soloMid,
        compare: true,
        ask: 'move_up',
        previewed: true,
        renewing: true,
        late: true,
        phase: 'late',
      };
    case 'compare_solo_renewing':
      return { ...soloMid, compare: true, renewing: true };
    case 'moved_up':
      return { ...soloMid, plan: 'agency' };
    case 'on_agency':
      return onAgency;
    case 'on_agency_yearly':
      return agencyYearly;
    case 'compare_agency':
      return { ...onAgency, compare: true };
    case 'compare_agency_before_move':
      return { ...onAgency, compare: true, moves: false };
    case 'move_down_ask':
      return { ...onAgency, compare: true, ask: 'downgrade' };
    case 'move_down_late':
      return {
        ...onAgency,
        compare: true,
        ask: 'downgrade',
        renewing: true,
        late: true,
        phase: 'late',
      };
    case 'move_scheduled':
      return { ...onAgency, scheduled: true };
    case 'move_scheduled_renewing':
      return { ...onAgency, scheduled: true, renewing: true };
    case 'keep_late':
      return { ...onAgency, scheduled: true, renewing: true, late: true };
    case 'compare_agency_renewing':
      return { ...onAgency, compare: true, renewing: true };
    case 'compare_agency_renewing_yearly':
      return { ...agencyYearly, compare: true, renewing: true };
    case 'plan_renewing':
      return { ...onAgency, renewing: true };
    case 'plan_renewing_yearly':
      return { ...agencyYearly, renewing: true };
    case 'cancel_late':
      return { ...onAgency, ask: 'cancel', to: 'free', renewing: true, late: true, phase: 'late' };
    case 'free_downgrade_late':
      return {
        ...onAgency,
        compare: true,
        ask: 'downgrade',
        to: 'free',
        renewing: true,
        late: true,
        phase: 'late',
      };
    case 'moved_down':
      return {
        ...onAgency,
        plan: 'solo',
        downgraded: true,
        today: MID_PERIOD,
        renews: renewalAfter(MID_PERIOD, 'month'),
      };
    case 'free_cancel_solo':
      return { ...freeSolo, ask: 'cancel' };
    case 'free_cancel_solo_yearly':
      return { ...freeSoloYearly, ask: 'cancel' };
    case 'free_cancel_agency':
      return { ...freeAgency, ask: 'cancel' };
    case 'free_cancel_agency_yearly':
      return { ...freeAgencyYearly, ask: 'cancel' };
    case 'free_downgrade_solo':
      return { ...freeSolo, compare: true, ask: 'downgrade' };
    case 'free_downgrade_solo_yearly':
      return { ...freeSoloYearly, compare: true, ask: 'downgrade' };
    case 'free_downgrade_agency':
      return { ...freeAgency, compare: true, ask: 'downgrade' };
    case 'free_downgrade_agency_yearly':
      return { ...freeAgencyYearly, compare: true, ask: 'downgrade' };
    case 'free_scheduled_solo':
      return { ...freeSolo, scheduled: true };
    case 'free_scheduled_solo_yearly':
      return { ...freeSoloYearly, scheduled: true };
    case 'free_scheduled_agency':
      return { ...freeAgency, scheduled: true };
    case 'free_scheduled_agency_yearly':
      return { ...freeAgencyYearly, scheduled: true };
    case 'free_cancel_enterprise':
      return { ...freeEnterprise, ask: 'cancel' };
    case 'free_cancel_enterprise_yearly':
      return { ...freeEnterpriseYearly, ask: 'cancel' };
    case 'free_downgrade_enterprise':
      return { ...freeEnterprise, compare: true, ask: 'downgrade' };
    case 'free_downgrade_enterprise_yearly':
      return { ...freeEnterpriseYearly, compare: true, ask: 'downgrade' };
    case 'free_scheduled_enterprise':
      return { ...freeEnterprise, scheduled: true };
    case 'free_scheduled_enterprise_yearly':
      return { ...freeEnterpriseYearly, scheduled: true };
    case 'now_cancel_solo':
      return { ...cooling(onSolo), ask: 'cancel' };
    case 'now_cancel_solo_yearly':
      return { ...cooling(onSolo, 'year'), ask: 'cancel' };
    case 'now_cancel_agency':
      return { ...cooling(onAgency), ask: 'cancel' };
    case 'now_cancel_agency_yearly':
      return { ...cooling(onAgency, 'year'), ask: 'cancel' };
    case 'now_downgrade_solo':
      return { ...cooling(onSolo), compare: true, ask: 'downgrade' };
    case 'now_downgrade_solo_yearly':
      return { ...cooling(onSolo, 'year'), compare: true, ask: 'downgrade' };
    case 'now_downgrade_agency':
      return { ...cooling(onAgency), compare: true, ask: 'downgrade' };
    case 'now_downgrade_agency_yearly':
      return { ...cooling(onAgency, 'year'), compare: true, ask: 'downgrade' };
    case 'now_downgrade_agency_solo':
      return { ...cooling(onAgency), compare: true, ask: 'downgrade', to: 'solo' };
    case 'now_scheduled':
      return { ...cooling(onAgency), scheduled: true };
    case 'now_scheduled_solo':
      return { ...cooling(onAgency), scheduled: true, to: 'solo' };
    case 'now_cutoff':
      return { ...cooling(onAgency), renewing: true };
    case 'now_cutoff_yearly':
      return { ...cooling(onAgency, 'year'), renewing: true };
    case 'now_cancel_closing':
      return { ...closing, ask: 'cancel' };
    case 'now_cancel_late':
      return { ...closing, ask: 'cancel', phase: 'late' };
    case 'now_downgrade_late':
      return { ...closing, compare: true, ask: 'downgrade', phase: 'late' };
    case 'compare_elsewhere':
      return { ...base, compare: true, browsed: 'GB' };
    case 'compare_lookup':
      return { ...base, compare: true, lookup: { country: 'BR', failed: false, held: true } };
    case 'compare_lookup_failed':
      return { ...base, compare: true, lookup: { country: 'BR', failed: true } };
    case 'buy_elsewhere':
      return { ...base, compare: true, browsed: 'GB', confirm: buyingSolo };
  }
}

/** What only the tab that opened a change shows, which a role that cannot open one never has. */
export function startFor(
  state: PlanChangeState,
  manages: boolean,
  now: number,
  window?: WindowKey,
): Start {
  const start = startOf(state, now, window);
  if (manages) return start;

  return {
    ...start,
    plan: start.plan === 'confirming' ? 'free' : start.plan,
    paidAgo: null,
    compare: false,
    ask: null,
    checkout: false,
    confirm: null,
    buying: start.plan === 'confirming' ? null : start.buying,
  };
}
