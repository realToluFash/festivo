import type { TaxName } from './taxAndInvoices.ts';

export const PLANS = ['free', 'solo', 'agency', 'enterprise'] as const;
export type Plan = (typeof PLANS)[number];

export function isPlan(value: unknown): value is Plan {
  return PLANS.some((plan) => plan === value);
}

/** A hard limit or a monthly amount a plan allows; null is unlimited. */
export type PlanAmount = number | null;

export interface PlanLimits {
  liveEvents: PlanAmount;
  peoplePerEvent: PlanAmount;
  teamSeats: PlanAmount;
  email: PlanAmount;
  assistantDrafts: PlanAmount;
  storageBytes: PlanAmount;
  credits: PlanAmount;
}

export type MonthlyAmounts = Pick<
  PlanLimits,
  'email' | 'assistantDrafts' | 'storageBytes' | 'credits'
>;

/** What changes for this organisation on another plan, in its own numbers (sc-3935). */
export interface PlanDifference {
  eventsOver: { have: number; allowed: number } | null;
  peopleOver: { events: number; allowed: number } | null;
  seatsOver: { have: number; allowed: number } | null;
  eventsFreed: { have: number; allowed: number } | null;
  peopleFreed: { events: number; allowed: number } | null;
  seatsFreed: { have: number; allowed: number } | null;
  monthly: MonthlyAmounts;
  monthlyWas: MonthlyAmounts;
  settingsOff: string[];
  settingsBack: string[];
  adds: string[];
  eventsAllowed?: PlanAmount;
  seatsAllowed?: PlanAmount;
}

export type PlanStep =
  'current' | 'talk' | 'upgrade' | 'downgrade' | 'buy' | 'compare_only' | 'elsewhere' | 'move_up';

export interface ComparedPlan {
  plan: Plan;
  step: PlanStep;
  sales: 'self_serve' | 'contract';
  /** A contract plan's "From {price} a month" shows only with this (sc-3935). */
  listPricePublished: boolean;
  /** In the currency's minor unit, excluding tax. */
  price: { month: number; year: number } | null;
  limits: PlanLimits;
  features: string[];
  /** Null on the organisation's own plan. */
  changes: PlanDifference | null;
}

export interface PlanComparison {
  current: Plan;
  currency: string;
  /** How its prices are shown (sc-3940): `included` with the tax, or `plus`, before it, followed by "plus" the tax's name. */
  tax: { name: TaxName; shown: 'included' | 'plus' };
  /** Every feature a plan may include, in the catalogue's order. */
  features: string[];
  plans: ComparedPlan[];
}

/** The founding offer, where it shows (sc-131639): the owner's discount, the longest contract, and the last start date (YYYY-MM-DD, UTC). */
export interface FoundingOffer {
  discountBasisPoints: number;
  months: number;
  lastStart: string;
}

export interface PricedPlan {
  plan: Plan;
  sales: 'self_serve' | 'contract';
  /** In the currency's minor unit, in the form `tax.shown` says; null where the plans are not sold or the catalogue withholds the list price. */
  price: { month: number; year: number } | null;
  /** The price less the founding offer's discount, in the same form; only on the plan the offer is for, while it shows. */
  foundingPrice: { month: number; year: number } | null;
  limits: PlanLimits;
  features: string[];
}

/** What the plans cost a visitor with no account and no tax ID in a country, as Compare plans shows an owner billed there (sc-131639). */
export interface PublicPricing {
  country: string;
  sold: boolean;
  currency: string;
  tax: PlanComparison['tax'];
  features: string[];
  offer: FoundingOffer | null;
  plans: PricedPlan[];
}

export function asPublicPricing(raw: unknown): PublicPricing {
  const body = raw as Partial<PublicPricing> | null;
  if (
    body == null ||
    typeof body.currency !== 'string' ||
    typeof body.sold !== 'boolean' ||
    !Array.isArray(body.plans)
  )
    throw new Error(
      'The API answered /api/pricing in a shape this client does not know. Check PricingController in services/api.',
    );

  return body as PublicPricing;
}

export interface PlanEnquiryAnswer {
  /** False when one went within 24 hours: nothing was sent, and `sentAt` is the first one's. */
  sent: boolean;
  sentAt: string;
}

export interface UpgradePreview {
  due: number;
  currency: string;
  nextPaymentAt: string;
}

export interface PaidUpgradePreview extends UpgradePreview {
  dueBeforeTax: number;
  next: number;
  nextBeforeTax: number;
}

export function asPaidUpgradePreview(raw: unknown): PaidUpgradePreview {
  if (
    raw == null ||
    typeof raw !== 'object' ||
    !('due' in raw) ||
    typeof raw.due !== 'number' ||
    !('dueBeforeTax' in raw) ||
    typeof raw.dueBeforeTax !== 'number' ||
    !('next' in raw) ||
    typeof raw.next !== 'number' ||
    !('nextBeforeTax' in raw) ||
    typeof raw.nextBeforeTax !== 'number' ||
    !('currency' in raw) ||
    typeof raw.currency !== 'string' ||
    !('nextPaymentAt' in raw) ||
    typeof raw.nextPaymentAt !== 'string'
  )
    throw new Error('The plan move preview is incomplete.');

  return {
    due: raw.due,
    dueBeforeTax: raw.dueBeforeTax,
    next: raw.next,
    nextBeforeTax: raw.nextBeforeTax,
    currency: raw.currency,
    nextPaymentAt: raw.nextPaymentAt,
  };
}

export interface YearlyPreview extends UpgradePreview {
  price: number;
}

export function asPlanComparison(raw: unknown): PlanComparison {
  const body = raw as Partial<PlanComparison> | null;
  if (body == null || typeof body.currency !== 'string' || !Array.isArray(body.plans))
    throw new Error(
      'The API answered /api/orgs/{id}/billing/plans in a shape this client does not know. Check PlanChangeController in services/api.',
    );

  return body as PlanComparison;
}

export function asUpgradePreview(raw: unknown): UpgradePreview {
  const body = raw as Partial<UpgradePreview> | null;
  if (body == null || typeof body.due !== 'number' || typeof body.currency !== 'string')
    throw new Error(
      'The API answered a plan change preview in a shape this client does not know. Check PlanChangeController in services/api.',
    );

  return body as UpgradePreview;
}
