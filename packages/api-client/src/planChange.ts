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
  /** `most` is how many people an event on the other plan can hold (sc-223959). */
  peopleFreed: { events: number; allowed: number; most: number } | null;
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
  'current' | 'talk' | 'upgrade' | 'downgrade' | 'buy' | 'compare_only' | 'elsewhere';

export interface ComparedPlan {
  plan: Plan;
  step: PlanStep;
  sales: 'self_serve' | 'contract';
  /** A contract plan's "From {price} a month" shows only with this (sc-3935). */
  listPricePublished: boolean;
  price: { month: number; year: number } | null;
  /** Before tax, in the currency's minor unit. */
  basePrice: { month: number; year: number } | null;
  limits: PlanLimits;
  features: string[];
  /** Null on the organisation's own plan. */
  changes: PlanDifference | null;
}

export interface PlanComparison {
  current: Plan;
  billingCountry: string;
  country: string;
  sold: boolean;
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

export interface PublicPrice {
  month: number | null;
  year: number | null;
}

export function asPublicPricingOffer(raw: unknown): FoundingOffer | null {
  if (raw != null && typeof raw === 'object' && 'offer' in raw) {
    const { offer } = raw;
    if (offer === null) return null;
    if (
      offer != null &&
      typeof offer === 'object' &&
      'discountBasisPoints' in offer &&
      typeof offer.discountBasisPoints === 'number' &&
      'months' in offer &&
      typeof offer.months === 'number' &&
      'lastStart' in offer &&
      typeof offer.lastStart === 'string'
    ) {
      return {
        discountBasisPoints: offer.discountBasisPoints,
        months: offer.months,
        lastStart: offer.lastStart,
      };
    }
  }

  throw new Error('The API answered /api/pricing/offer in a shape this client does not know.');
}

export interface PricedPlan {
  plan: Plan;
  sales: 'self_serve' | 'contract';
  /** In the currency's minor unit, in the form `tax.shown` says; null where the plans are not sold or the catalogue withholds the list price. */
  price: PublicPrice | null;
  /** The price less the founding offer's discount, in the same form; only on the plan the offer is for, while it shows. */
  foundingPrice: PublicPrice | null;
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

export interface AgencyQuote {
  due: number;
  dueBeforeTax: number;
  next: number;
  nextBeforeTax: number;
  currency: string;
  nextPaymentAt: string;
}

export interface AgencyConfirmation {
  status: 'changed' | 'unavailable';
  preview: AgencyQuote;
}

export interface YearlyPreview extends UpgradePreview {
  price: number;
}

export function asPlanComparison(raw: unknown): PlanComparison {
  const body = raw as Partial<PlanComparison> | null;
  if (
    body == null ||
    typeof body.billingCountry !== 'string' ||
    typeof body.country !== 'string' ||
    typeof body.sold !== 'boolean' ||
    typeof body.currency !== 'string' ||
    !Array.isArray(body.plans)
  )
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
